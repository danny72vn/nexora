// What's new in Claude Code / Codex: when the CLI installed on this Mac changes version (they update themselves),
// read that version's official release notes and show them on Trang chủ. No AI call, no account: plain public pages.
//   Claude Code: the CHANGELOG.md in anthropics/claude-code (first ~160 KB only, newest versions are at the top)
//   Codex:       the GitHub release page of that exact version (the API is rate-limited, the page is not)
// Fetched only when the version on the machine changed, so it costs a few hundred KB a day at most.
import { getSetting, setSetting } from './db';
import { detectCli } from './shellenv';
import { emit, log, now } from './core';
import { notify } from './store';

export type UpItem = { sec: string; text: string };
export type UpNews = { id: string; tool: 'claude' | 'codex'; version: string; items: UpItem[]; at: number; read?: boolean; url: string };
type State = { seen: Partial<Record<'claude' | 'codex', string>>; news: UpNews[] };

const UA = { 'User-Agent': 'NEXORA (desktop app)' };
const NOISE = /^(bug fixes and reliability improvements\.?|minor (bug )?fixes\.?)$/i;
const cmp = (a: string, b: string) => { const x = a.split(/[.-]/).map(n => parseInt(n) || 0), y = b.split(/[.-]/).map(n => parseInt(n) || 0); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
const ver = (s: string | null) => (s || '').match(/\d+\.\d+\.\d+/)?.[0] || '';
const st = (): State => getSetting<State>('upstream', { seen: {}, news: [] });
const save = (s: State) => { s.news = s.news.sort((a, b) => b.at - a.at).slice(0, 20); setSetting('upstream', s); emit('upstream:changed', null); };
const unhtml = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;|&rsquo;/g, "'").replace(/\s+/g, ' ').trim();

/** Claude Code sections newer than `from` up to `to` (or the last few when `from` is empty). */
async function claudeNotes(from: string, to: string): Promise<{ version: string; items: UpItem[] }[]> {
  const r = await fetch('https://raw.githubusercontent.com/anthropics/claude-code/main/CHANGELOG.md', { headers: { ...UA, Range: 'bytes=0-160000' } });
  if (!r.ok && r.status !== 206) throw new Error('changelog ' + r.status);
  const md = await r.text(); const out: { version: string; items: UpItem[] }[] = [];
  for (const part of md.split(/^## /m).slice(1)) {
    const v = part.split('\n')[0].trim(); if (!/^\d+\.\d+\.\d+/.test(v)) continue;
    if (cmp(v, to) > 0) continue; if (from && cmp(v, from) <= 0) break;
    const items = part.split('\n').filter(l => /^- /.test(l)).map(l => l.slice(2).trim()).filter(t => !NOISE.test(t))
      .map(t => ({ sec: /^Added\b/.test(t) ? 'Mới' : /^Fixed\b/.test(t) ? 'Sửa lỗi' : /^(Changed|Improved)\b/.test(t) ? 'Thay đổi' : 'Khác', text: t }));
    out.push({ version: v, items });
    if (!from && out.length >= 5) break;
  }
  return out;
}

/** Codex release notes for one version, from its GitHub release page. */
async function codexNotes(v: string): Promise<UpItem[]> {
  const r = await fetch(`https://github.com/openai/codex/releases/tag/rust-v${v}`, { headers: UA });
  if (!r.ok) throw new Error('codex release ' + r.status);
  const html = await r.text();
  const i = html.indexOf('markdown-body'); if (i < 0) return [];
  const body = html.slice(i, html.indexOf('</div>', i));
  const items: UpItem[] = []; let sec = 'Khác';
  for (const m of body.matchAll(/<(h[1-4]|li)[^>]*>([\s\S]*?)<\/\1>/g)) {
    const t = unhtml(m[2]); if (!t) continue;
    if (m[1] !== 'li' && /changelog|merged|pull request|contributors/i.test(t)) break; // the long PR list at the bottom
    if (m[1] !== 'li') { sec = /feature|new/i.test(t) ? 'Mới' : /fix/i.test(t) ? 'Sửa lỗi' : /change|improve/i.test(t) ? 'Thay đổi' : 'Khác'; continue; }
    items.push({ sec, text: t.replace(/\s*\(#\d+(, #\d+)*\)$/, '') });
  }
  return items;
}

let busy = false;
export async function check() {
  if (busy) return; busy = true;
  try {
    const s = st();
    for (const tool of ['claude', 'codex'] as const) {
      const v = ver((await detectCli(tool, true)).version); if (!v) continue;
      const old = s.seen[tool] || '';
      if (old === v) continue;
      try {
        if (tool === 'claude') {
          for (const n of await claudeNotes(old, v)) if (n.items.length && !s.news.some(x => x.tool === tool && x.version === n.version))
            s.news.push({ id: `claude-${n.version}`, tool, version: n.version, items: n.items, at: now(), url: 'https://code.claude.com/docs/en/changelog', read: false });
        } else {
          const items = await codexNotes(v);
          if (items.length && !s.news.some(x => x.tool === tool && x.version === v)) s.news.push({ id: `codex-${v}`, tool, version: v, items, at: now(), url: `https://github.com/openai/codex/releases/tag/rust-v${v}`, read: false });
        }
        s.seen[tool] = v;
        if (old) notify('update', `${tool === 'claude' ? 'Claude Code' : 'Codex'} vừa lên bản ${v}`, 'Xem có gì mới ở Trang chủ');
        log('info', 'upstream', tool, old || '(first)', '->', v);
      } catch (e) { log('warn', 'upstream fetch', tool, String(e)); }
    }
    save(s);
  } finally { busy = false; }
}

export const list = () => st().news;
export function markRead(id?: string) { const s = st(); for (const n of s.news) if (!id || n.id === id) n.read = true; save(s); }
export function dismiss(id: string) { const s = st(); s.news = s.news.filter(n => n.id !== id); save(s); }
/** Text for "Nhờ Claude giải thích": the notes of one update, ready to paste into a chat. */
export function explainPrompt(id: string) {
  const n = st().news.find(x => x.id === id); if (!n) return '';
  const name = n.tool === 'claude' ? 'Claude Code' : 'Codex';
  return `${name} vừa cập nhật lên bản ${n.version}. Giải thích ngắn bằng tiếng Việt dễ hiểu: có gì mới, cái nào hữu ích cho người làm video/content như tôi, và cách dùng. Ghi chú gốc:\n\n` + n.items.map(i => `- ${i.text}`).join('\n');
}
