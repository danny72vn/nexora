// Speech-to-text on this Mac only: ffmpeg converts the recording, whisper.cpp (whisper-cli) transcribes it with a
// local model. Nothing is uploaded. Temp files are deleted right after.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { systemPreferences } from 'electron';
import { dataDir, uid } from './core';
import { getSetting } from './db';

const first = (xs: string[]) => xs.find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || null;
const bin = (n: string) => process.platform === 'win32'
  ? first((process.env.Path || process.env.PATH || '').split(';').filter(Boolean).map(d => path.join(d, n + '.exe')))
  : first(['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'].map(d => path.join(d, n)));

function model() {
  const set = getSetting<string | null>('whisperModel', null); if (set && fs.existsSync(set)) return set;
  const dirs = [path.join(os.homedir(), 'whisper-models'), path.join(os.homedir(), '.cache', 'whisper'), '/opt/homebrew/share/whisper-cpp'];
  const all: string[] = [];
  for (const d of dirs) { try { for (const f of fs.readdirSync(d)) if (/^ggml-.*\.bin$/.test(f) && !/for-tests/.test(f)) all.push(path.join(d, f)); } catch { /* */ } }
  const rank = (p: string) => (/large-v3-turbo/.test(p) ? 0 : /large/.test(p) ? 1 : /medium/.test(p) ? 2 : /small/.test(p) ? 3 : 4);
  return all.sort((a, b) => rank(a) - rank(b))[0] || null;
}

export function voiceStatus() {
  return { whisper: bin('whisper-cli'), ffmpeg: bin('ffmpeg'), model: model(), mic: systemPreferences.getMediaAccessStatus('microphone') };
}
export async function askMic() {
  if (systemPreferences.getMediaAccessStatus('microphone') === 'granted') return true;
  if (process.platform !== 'darwin') return true; // Windows asks in its own privacy settings; there is no prompt API
  return systemPreferences.askForMediaAccess('microphone');
}

const exec = (cmd: string, args: string[], timeout = 120000) => new Promise<string>((res, rej) => execFile(cmd, args, { timeout, maxBuffer: 8 << 20 }, (e, out, err) => (e ? rej(new Error((err || e.message).toString().slice(-400))) : res(out.toString()))));

export async function transcribe(bytes: Uint8Array, lang = 'vi') {
  const st = voiceStatus();
  if (!st.whisper || !st.model) throw new Error('Chưa có whisper-cli hoặc model Whisper trên máy (cần ~/whisper-models/ggml-*.bin).');
  if (!st.ffmpeg) throw new Error('Chưa có ffmpeg trên máy.');
  const dir = path.join(dataDir(), 'tmp'); fs.mkdirSync(dir, { recursive: true });
  const id = uid(); const src = path.join(dir, `${id}.webm`); const wav = path.join(dir, `${id}.wav`);
  fs.writeFileSync(src, Buffer.from(bytes));
  try {
    await exec(st.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], 60000);
    const out = await exec(st.whisper, ['-m', st.model, '-l', lang, '-nt', '-np', '-t', String(Math.max(2, Math.min(8, os.cpus().length - 2))), '-f', wav]);
    return out.split('\n').map(l => l.trim()).filter(l => l && !/^\[.*\]$/.test(l)).join(' ').replace(/\s+/g, ' ').trim();
  } finally { for (const f of [src, wav]) fs.rmSync(f, { force: true }); }
}
