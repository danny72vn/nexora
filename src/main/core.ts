// Core utilities: app paths, redacting logger, event bus to renderer.
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

export const APP_NAME = 'NEXORA';

export function dataDir(): string {
  // ~/Library/Application Support/NEXORA (macOS standard). Never inside the .app bundle,
  // so app updates never touch user data.
  // NEXORA_DATA_DIR: run against a separate, empty data folder (first-run tests) without touching the real one.
  const d = process.env.NEXORA_DATA_DIR || path.join(app.getPath('appData'), APP_NAME);
  fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  return d;
}
export const sub = (...p: string[]) => {
  const d = path.join(dataDir(), ...p);
  fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  return d;
};

// ---- logging with secret redaction ----
const SECRET_PATTERNS: RegExp[] = [
  /(sk-ant-[A-Za-z0-9_\-]{8})[A-Za-z0-9_\-]+/g,
  /(sk-[A-Za-z0-9]{6})[A-Za-z0-9_\-]{10,}/g,
  /("?(?:access_token|refresh_token|id_token|api[_-]?key|authorization|xi-api-key|token|password)"?\s*[:=]\s*"?)([^"\s,}]{6,})/gi,
  /(Bearer\s+)[A-Za-z0-9._\-]+/g,
  /(AIza[A-Za-z0-9_\-]{4})[A-Za-z0-9_\-]{20,}/g,
  /(AQ\.[A-Za-z0-9_\-]{4})[A-Za-z0-9._\-]{16,}/g,
  /([?&]key=)[^&\s"]+/g,
];
export function redact(s: string): string {
  let out = s;
  for (const re of SECRET_PATTERNS) out = out.replace(re, (_m, a) => `${a}***`);
  return out;
}
let logStream: fs.WriteStream | null = null;
export function log(level: 'info' | 'warn' | 'error', ...args: unknown[]) {
  const line = `${new Date().toISOString()} [${level}] ${redact(args.map(a => (typeof a === 'string' ? a : safeJson(a))).join(' '))}\n`;
  try {
    if (!logStream) logStream = fs.createWriteStream(path.join(sub('logs'), 'nexora.log'), { flags: 'a', mode: 0o600 });
    logStream.write(line);
  } catch { /* ignore */ }
  if (!app.isPackaged) process.stdout.write(line);
}
export function safeJson(v: unknown): string {
  try { return JSON.stringify(v, (_k, x) => (x instanceof Error ? { message: x.message, stack: x.stack } : x)); } catch { return String(v); }
}

// ---- push events to renderer ----
export function emit(channel: string, payload: unknown) {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('nexora:event', channel, payload);
}

export const now = () => Date.now();
export const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
