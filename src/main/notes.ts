// Notes ("Sổ tay"): plain markdown files with a small front-matter block, in a folder the user owns
// (default ~/Documents/NEXORA Notes) — readable by Obsidian or any editor; NEXORA keeps no copy.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { shell } from 'electron';
import { getSetting, setSetting } from './db';
import { emit } from './core';

export const notesDir = () => getSetting<string | null>('notesDir', null) || path.join(os.homedir(), 'Documents', 'NEXORA Notes');
export function setNotesDir(d: string) { setSetting('notesDir', d); emit('notes:changed', {}); }
const inDir = (p: string) => { const r = path.resolve(p); const d = path.resolve(notesDir()); return r.startsWith(d + path.sep) && r.endsWith('.md'); };
export const isNotePath = inDir;

export type Note = { path: string; title: string; tags: string[]; created: string | null; source: string | null; convId: string | null; mtime: number; excerpt: string; body: string };

function parse(text: string): { meta: Record<string, string>; body: string } {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta: Record<string, string> = {};
  for (const l of m[1].split('\n')) { const i = l.indexOf(':'); if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
  return { meta, body: text.slice(m[0].length) };
}
const unq = (s?: string) => (s || '').replace(/^["']|["']$/g, '');
const tagsOf = (s?: string) => (s || '').replace(/^\[|\]$/g, '').split(',').map(t => unq(t.trim()).replace(/^#/, '')).filter(Boolean);
const yq = (s: string) => JSON.stringify(s);

function walk(d: string, depth: number, out: string[]) {
  let ents: fs.Dirent[] = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(d, e.name);
    if (e.isDirectory() && depth > 0) walk(p, depth - 1, out); else if (e.isFile() && e.name.endsWith('.md')) out.push(p);
  }
}

export function listNotes(): Note[] {
  const files: string[] = []; walk(notesDir(), 2, files);
  return files.map(f => {
    let text = ''; let st: fs.Stats; try { text = fs.readFileSync(f, 'utf8'); st = fs.statSync(f); } catch { return null; }
    const { meta, body } = parse(text);
    const title = unq(meta.title) || /^#\s+(.+)$/m.exec(body)?.[1] || path.basename(f, '.md');
    return { path: f, title, tags: tagsOf(meta.tags), created: unq(meta.created) || null, source: unq(meta.source) || null, convId: unq(meta.conv) || null, mtime: st!.mtimeMs, excerpt: body.replace(/[#>*`_\-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200), body };
  }).filter(Boolean).sort((a, b) => b!.mtime - a!.mtime) as Note[];
}

const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60) || 'ghi-chu';

export function saveNote(n: { path?: string; title: string; tags: string[]; body: string; source?: string | null; convId?: string | null; created?: string | null }) {
  const dir = notesDir(); fs.mkdirSync(dir, { recursive: true });
  let file = n.path;
  if (file && !inDir(file)) throw new Error('Ghi chú phải nằm trong thư mục Sổ tay.');
  if (!file) {
    const base = `${new Date().toISOString().slice(0, 10)}-${slug(n.title)}`;
    file = path.join(dir, `${base}.md`); let i = 2; while (fs.existsSync(file)) file = path.join(dir, `${base}-${i++}.md`);
  }
  const meta = [`title: ${yq(n.title.trim() || 'Ghi chú')}`, `tags: [${n.tags.map(t => t.trim().replace(/^#/, '')).filter(Boolean).join(', ')}]`, `created: ${n.created || new Date().toISOString()}`];
  if (n.source) meta.push(`source: ${yq(n.source)}`);
  if (n.convId) meta.push(`conv: ${n.convId}`);
  fs.writeFileSync(file, `---\n${meta.join('\n')}\n---\n\n${n.body.trim()}\n`);
  emit('notes:changed', {}); return file;
}
export async function trashNote(p: string) { if (!inDir(p)) throw new Error('Không phải ghi chú.'); await shell.trashItem(p); emit('notes:changed', {}); }

// ---- Finished media in a working folder (videos, images, audio), newest first ----
const MEDIA: Record<string, string> = { mp4: 'video', mov: 'video', m4v: 'video', webm: 'video', mkv: 'video', png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', gif: 'image', heic: 'image', wav: 'audio', mp3: 'audio', m4a: 'audio', aac: 'audio' };
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.cache', '__pycache__', 'venv', '.venv', 'Library', 'release']);
export function scanMedia(root: string, max = 3000) {
  const out: { path: string; rel: string; name: string; kind: string; size: number; mtime: number }[] = [];
  const go = (d: string, depth: number) => {
    if (out.length >= max) return;
    let ents: fs.Dirent[] = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.name.startsWith('.') || out.length >= max) continue;
      const p = path.join(d, e.name);
      // code projects inside a work folder (they hold icons/fixtures, not finished media) are skipped
      if (e.isDirectory()) { if (depth > 0 && !SKIP.has(e.name) && !fs.existsSync(path.join(p, 'package.json'))) go(p, depth - 1); continue; }
      const k = MEDIA[path.extname(e.name).slice(1).toLowerCase()]; if (!k) continue;
      try { const st = fs.statSync(p); if (st.size < 2048) continue; out.push({ path: p, rel: path.relative(root, p), name: e.name, kind: k, size: st.size, mtime: st.mtimeMs }); } catch { /* */ }
    }
  };
  go(root, 5);
  return out.sort((a, b) => b.mtime - a.mtime);
}
