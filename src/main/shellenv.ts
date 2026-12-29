// Login-shell environment capture and CLI detection.
// Apps launched from Finder get a minimal PATH, so we read the user's login shell env once.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { log } from './core';
import { getSetting } from './db';

let baseEnv: Record<string, string> | null = null;

// Variables that must never leak into child CLIs: they would redirect auth/billing
// (API key instead of subscription), point at another host's proxy, or confuse nested sessions.
const STRIP = /^(ANTHROPIC_|CLAUDE_|CLAUDECODE$|OPENAI_API_KEY$|OPENAI_BASE_URL$|CODEX_HOME$|CODEX_|ELECTRON_|NODE_OPTIONS$)/;

export async function loadLoginEnv(): Promise<Record<string, string>> {
  if (baseEnv) return baseEnv;
  const shell = process.env.SHELL || '/bin/zsh';
  const env: Record<string, string> = {};
  try {
    const out = await new Promise<string>((res, rej) => {
      const p = spawn(shell, ['-l', '-i', '-c', 'env -0'], { env: { HOME: os.homedir(), USER: os.userInfo().username, TERM: 'dumb' }, stdio: ['ignore', 'pipe', 'ignore'] });
      let s = ''; const t = setTimeout(() => { p.kill(); rej(new Error('login shell timeout')); }, 8000);
      p.stdout.on('data', d => (s += d)); p.on('close', () => { clearTimeout(t); res(s); }); p.on('error', rej);
    });
    for (const kv of out.split('\0')) { const i = kv.indexOf('='); if (i > 0) env[kv.slice(0, i)] = kv.slice(i + 1); }
  } catch (e) { log('warn', 'login env failed, using process env', String(e)); Object.assign(env, process.env); }
  const extra = ['/opt/homebrew/bin', '/usr/local/bin', path.join(os.homedir(), '.local/bin'), path.join(os.homedir(), '.npm-global/bin'), path.join(os.homedir(), '.bun/bin'), '/usr/bin', '/bin', '/usr/sbin', '/sbin'];
  const parts = (env.PATH || '').split(':').filter(Boolean);
  for (const e of extra) if (!parts.includes(e)) parts.push(e);
  env.PATH = parts.join(':');
  for (const k of Object.keys(env)) if (STRIP.test(k)) delete env[k];
  baseEnv = env;
  return env;
}
export function cleanEnv(extra: Record<string, string | undefined> = {}): Record<string, string> {
  const env = { ...(baseEnv || {}) } as Record<string, string>;
  for (const [k, v] of Object.entries(extra)) if (v === undefined) delete env[k]; else env[k] = v;
  return env;
}

export function run(cmd: string, args: string[], opts: { env?: Record<string, string>; cwd?: string; timeout?: number; input?: string } = {}) {
  return new Promise<{ code: number; stdout: string; stderr: string }>(resolve => {
    const p = execFile(cmd, args, { env: opts.env || cleanEnv(), cwd: opts.cwd, timeout: opts.timeout ?? 20000, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ code: err ? ((err as any).code ?? 1) : 0, stdout: String(stdout), stderr: String(stderr) });
    });
    if (opts.input !== undefined) { p.stdin?.write(opts.input); p.stdin?.end(); }
  });
}

export type CliInfo = { name: 'claude' | 'codex'; path: string | null; version: string | null; candidates: string[]; source: 'manual' | 'path' | 'known' | 'none'; error?: string };

const KNOWN: Record<string, string[]> = {
  claude: ['~/.local/bin/claude', '~/.claude/local/claude', '/opt/homebrew/bin/claude', '/usr/local/bin/claude', '~/.npm-global/bin/claude', '~/.bun/bin/claude'],
  codex: ['/opt/homebrew/bin/codex', '/usr/local/bin/codex', '~/.local/bin/codex', '~/.npm-global/bin/codex', '/Applications/Codex.app/Contents/Resources/codex'],
};
const expand = (p: string) => p.replace(/^~/, os.homedir());
const isExec = (p: string) => { try { fs.accessSync(p, fs.constants.X_OK); return fs.statSync(p).isFile() || fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };

const cache: Partial<Record<'claude' | 'codex', CliInfo>> = {};
export async function detectCli(name: 'claude' | 'codex', force = false): Promise<CliInfo> {
  if (!force && cache[name]) return cache[name]!;
  await loadLoginEnv();
  const candidates: string[] = [];
  const manual = getSetting<string | null>(`cli.${name}.path`, null);
  let chosen: string | null = null; let source: CliInfo['source'] = 'none';
  if (manual && isExec(manual)) { chosen = manual; source = 'manual'; }
  const w = await run('/bin/sh', ['-c', `command -v ${name}`]);
  const onPath = w.stdout.trim();
  if (onPath) candidates.push(onPath);
  for (const k of KNOWN[name].map(expand)) if (isExec(k) && !candidates.includes(k)) candidates.push(k);
  if (!chosen && onPath && isExec(onPath)) { chosen = onPath; source = 'path'; }
  if (!chosen && candidates[0]) { chosen = candidates[0]; source = 'known'; }
  let version: string | null = null; let error: string | undefined;
  if (chosen) {
    const v = await run(chosen, ['--version'], { timeout: 15000 });
    if (v.code === 0) version = v.stdout.trim().split('\n')[0]; else error = (v.stderr || v.stdout).trim().slice(0, 300);
  }
  const info: CliInfo = { name, path: chosen, version, candidates, source, error };
  cache[name] = info;
  log('info', 'cli detected', name, chosen, version);
  return info;
}
