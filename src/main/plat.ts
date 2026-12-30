// Platform helpers: the few places where macOS and Windows differ (terminal windows, shells, CLI shims).
import { shell } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { sub } from './core';

export const IS_WIN = process.platform === 'win32';
export const IS_MAC = process.platform === 'darwin';

const shq = (s: string) => `'${s.replace(/'/g, "'\\''")}'`;          // zsh single-quote
const cmq = (s: string) => `"${s.replace(/"/g, '')}"`;              // cmd.exe double-quote (no " allowed inside)

/**
 * Opens a terminal window that runs one command (or just a shell) with extra env vars, in a folder.
 * macOS: a .command file opened by Terminal.app. Windows: a .cmd file in a new console window.
 */
export async function openTerminal(o: { name: string; title?: string; env?: Record<string, string>; cwd?: string; cmd?: string[]; after?: string; keepShell?: boolean }) {
  const env = Object.entries(o.env || {});
  if (IS_WIN) {
    const lines = ['@echo off', 'chcp 65001 >nul'];
    for (const [k, v] of env) lines.push(`set "${k}=${v.replace(/"/g, '')}"`);
    if (o.cwd) lines.push(`cd /d ${cmq(o.cwd)}`);
    if (o.title) lines.push(`echo ${o.title.replace(/[&|<>^%]/g, '')}`);
    if (o.cmd?.length) lines.push(o.cmd.map((a, i) => (i === 0 || /[\s&|<>^]/.test(a) ? cmq(a) : a)).join(' '));
    if (o.after) { lines.push('echo.'); lines.push(`echo ${o.after.replace(/[&|<>^%]/g, '')}`); }
    const file = path.join(sub('tmp'), `${o.name}.cmd`);
    fs.writeFileSync(file, lines.join('\r\n') + '\r\n');
    const p = spawn('cmd.exe', ['/c', 'start', '"NEXORA"', 'cmd.exe', o.keepShell || o.after ? '/k' : '/c', file], { detached: true, stdio: 'ignore', windowsHide: false });
    p.unref();
    return;
  }
  const lines = ['#!/bin/zsh -l'];
  for (const [k, v] of env) lines.push(`export ${k}=${shq(v)}`);
  if (o.cwd) lines.push(`cd ${shq(o.cwd)}`);
  if (o.title) lines.push(`echo ${shq(o.title)}`);
  if (o.cmd?.length) lines.push(o.cmd.map((a, i) => (i === 0 || /[^\w@%+=:,./-]/.test(a) ? shq(a) : a)).join(' '));
  if (o.after) lines.push('echo', `echo ${shq(o.after)}`);
  if (o.keepShell) lines.push('exec $SHELL -l');
  const file = path.join(sub('tmp'), `${o.name}.command`);
  fs.writeFileSync(file, lines.join('\n') + '\n', { mode: 0o700 });
  await shell.openPath(file);
}

/** Runs a command line the user typed, in their shell. */
export function userShell(cmd: string): [string, string[]] {
  if (IS_WIN) return [process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', cmd]];
  return [process.env.SHELL || '/bin/zsh', ['-lc', cmd]];
}

/**
 * Windows npm installs CLIs as .cmd shims, which Node can no longer spawn directly. Resolve a shim to the real
 * program: a native .exe the package ships, or the package's JS entry (run with node).
 */
export function resolveShim(p: string): { file: string; viaNode: boolean } {
  if (!IS_WIN || !/\.(cmd|bat|ps1)$/i.test(p)) return { file: p, viaNode: false };
  try {
    const txt = fs.readFileSync(p.replace(/\.ps1$/i, '.cmd'), 'utf8');
    const m = /%(?:~dp0|dp0%)\\?([^"%\r\n]+?\.(?:js|cjs|mjs|exe))/i.exec(txt);
    if (m) {
      const target = path.resolve(path.dirname(p), m[1]);
      if (fs.existsSync(target)) return { file: target, viaNode: !/\.exe$/i.test(target) };
    }
  } catch {}
  return { file: p, viaNode: false };
}
