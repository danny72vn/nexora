// Conversation + message persistence, full-text search, artifacts registry, notifications.
import fs from 'node:fs';
import path from 'node:path';
import { BrowserWindow, app } from 'electron';
import { showPopup, isPopup } from './popup';
import { isBuddy, buddyOn, buddyNotice } from './buddy';
import { q, getSetting } from './db';
import { emit, now, uid } from './core';
import type { ChatItem, Conversation, ConvState } from '../shared/types';

export const getConv = (id: string) => q.get<Conversation>('SELECT * FROM conversations WHERE id=?', id);

export function createConv(c: Partial<Conversation> & { provider: Conversation['provider']; account_id: string; source: Conversation['source'] }): Conversation {
  const id = c.id || uid('c_');
  const t = c.created_at || now();
  q.run(`INSERT INTO conversations(id,provider,account_id,source,session_id,title,title_auto,preview,cwd,project_id,model,effort,permission_mode,state,native_path,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, c.provider, c.account_id, c.source, c.session_id ?? null, c.title ?? null, c.title ? 0 : 1, c.preview ?? null, c.cwd ?? null,
    c.project_id ?? projectForPath(c.cwd ?? null), c.model ?? null, c.effort ?? null, c.permission_mode ?? null, c.state ?? 'idle', c.native_path ?? null, t, c.updated_at || t);
  indexTitle(id);
  emit('convs:changed', { id });
  return getConv(id)!;
}

export function patchConv(id: string, patch: Partial<Conversation> & { title_auto?: number }) {
  const cols = Object.keys(patch).filter(k => ['session_id', 'title', 'title_auto', 'preview', 'cwd', 'project_id', 'model', 'effort', 'permission_mode', 'pinned', 'archived', 'saved', 'state', 'native_path', 'updated_at', 'account_id'].includes(k));
  if (!cols.length) return;
  q.run(`UPDATE conversations SET ${cols.map(c => `${c}=?`).join(',')} WHERE id=?`, ...cols.map(c => (patch as any)[c] ?? null), id);
  if ('title' in patch) indexTitle(id);
  emit('convs:changed', { id });
}
export function setState(id: string, state: ConvState) { q.run('UPDATE conversations SET state=? WHERE id=?', state, id); emit('convs:changed', { id }); }

function indexTitle(id: string) {
  const c = getConv(id); if (!c) return;
  q.run("DELETE FROM search WHERE conversation_id=? AND msg_id='_title'", id);
  q.run("INSERT INTO search(conversation_id,msg_id,title,body) VALUES(?,?,?,?)", id, '_title', c.title || '', c.preview || '');
}

// ---- messages ----
export function upsertItem(convId: string, item: ChatItem) {
  const existing = q.get<{ seq: number }>('SELECT seq FROM messages WHERE conversation_id=? AND id=?', convId, item.id);
  const seq = existing?.seq ?? ((q.get<{ m: number }>('SELECT COALESCE(MAX(seq),0) m FROM messages WHERE conversation_id=?', convId)!.m) + 1);
  const data = JSON.stringify({ tool: item.tool, attachments: item.attachments });
  q.run(`INSERT INTO messages(id,conversation_id,seq,role,kind,text,data,ts) VALUES(?,?,?,?,?,?,?,?)
         ON CONFLICT(conversation_id,id) DO UPDATE SET role=excluded.role, kind=excluded.kind, text=excluded.text, data=excluded.data`,
    item.id, convId, seq, item.role, item.kind, item.text ?? null, data, item.ts);
  if (!item.streaming && (item.kind === 'text' || item.kind === 'tool')) {
    const body = item.kind === 'text' ? item.text || '' : `${item.tool?.name || ''} ${typeof item.tool?.input === 'string' ? item.tool.input : JSON.stringify(item.tool?.input ?? '')}`.slice(0, 4000);
    q.run('DELETE FROM search WHERE conversation_id=? AND msg_id=?', convId, item.id);
    q.run('INSERT INTO search(conversation_id,msg_id,title,body) VALUES(?,?,?,?)', convId, item.id, '', body);
  }
}
export function replaceItems(convId: string, items: ChatItem[]) {
  q.tx(() => {
    q.run('DELETE FROM messages WHERE conversation_id=?', convId);
    q.run("DELETE FROM search WHERE conversation_id=? AND msg_id<>'_title'", convId);
    for (const it of items) upsertItem(convId, it);
    q.run('UPDATE conversations SET full_indexed=1 WHERE id=?', convId);
  });
}
export function loadItems(convId: string, limit = 400, beforeSeq?: number): { items: ChatItem[]; hasMore: boolean } {
  const rows = q.all<any>(`SELECT * FROM messages WHERE conversation_id=? ${beforeSeq ? 'AND seq<?' : ''} ORDER BY seq DESC LIMIT ?`, ...(beforeSeq ? [convId, beforeSeq, limit + 1] : [convId, limit + 1]));
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit).reverse().map(r => { const d = r.data ? JSON.parse(r.data) : {}; return { id: r.id, role: r.role, kind: r.kind, text: r.text ?? undefined, tool: d.tool, attachments: d.attachments, ts: r.ts, seq: r.seq } as ChatItem; });
  return { items, hasMore };
}

/** Auto title from the first user message (local heuristic, no extra AI call = no cost). */
export function autoTitle(convId: string, text: string) {
  const c = getConv(convId) as (Conversation & { title_auto: number }) | undefined;
  if (!c || c.title_auto === 0 || (c.title && c.source !== 'nexora')) return;
  if (c.title && q.get<{ n: number }>("SELECT COUNT(*) n FROM messages WHERE conversation_id=? AND role='user'", convId)!.n > 1) return;
  let t = text.replace(/```[\s\S]*?```/g, ' ').replace(/[#>*_`\[\]]/g, '').replace(/\s+/g, ' ').trim();
  if (!t) return;
  const sentence = t.split(/(?<=[.!?。])\s/)[0];
  t = sentence.length > 8 ? sentence : t;
  if (t.length > 60) t = t.slice(0, 57).replace(/\s\S*$/, '') + '…';
  patchConv(convId, { title: t, preview: text.slice(0, 200) });
}

// ---- search ----
export function search(term: string, filters: { accountIds?: string[]; projectId?: string; from?: number; to?: number; provider?: string; includeArchived?: boolean } = {}) {
  const cleaned = term.trim().replace(/["*^():]/g, ' ').split(/\s+/).filter(Boolean).map(w => `"${w}"*`).join(' ');
  if (!cleaned) return [];
  const where: string[] = []; const params: any[] = [cleaned];
  if (filters.accountIds?.length) { where.push(`c.account_id IN (${filters.accountIds.map(() => '?').join(',')})`); params.push(...filters.accountIds); }
  if (filters.projectId) { where.push('c.project_id=?'); params.push(filters.projectId); }
  if (filters.provider) { where.push('c.provider=?'); params.push(filters.provider); }
  if (filters.from) { where.push('c.updated_at>=?'); params.push(filters.from); }
  if (filters.to) { where.push('c.updated_at<=?'); params.push(filters.to); }
  if (!filters.includeArchived) where.push('c.archived=0');
  // snippet() can't be combined with GROUP BY, so dedupe per conversation here.
  const rows = q.all<any>(`SELECT c.*, snippet(search, 3, '[', ']', '…', 12) AS snippet, s.msg_id AS hit_msg, bm25(search) AS score
                FROM search s JOIN conversations c ON c.id=s.conversation_id
                WHERE search MATCH ? ${where.length ? 'AND ' + where.join(' AND ') : ''}
                ORDER BY c.updated_at DESC LIMIT 2000`, ...params);
  const seen = new Map<string, any>();
  for (const r of rows) { const ex = seen.get(r.id); if (!ex || (ex.hit_msg === '_title' && r.hit_msg !== '_title')) seen.set(r.id, r); }
  return [...seen.values()].slice(0, 200);
}

// ---- projects ----
export function projectForPath(p: string | null): string | null {
  if (!p) return null;
  const ps = q.all<{ id: string; path: string }>('SELECT id, path FROM projects WHERE path IS NOT NULL ORDER BY length(path) DESC');
  for (const pr of ps) if (p === pr.path || p.startsWith(pr.path + path.sep)) return pr.id;
  return null;
}
export function createProject(name: string, p: string | null, color?: string) {
  const id = uid('p_'); const t = now();
  q.run('INSERT INTO projects(id,name,path,color,created_at,updated_at) VALUES(?,?,?,?,?,?)', id, name, p, color || null, t, t);
  if (p) q.run("UPDATE conversations SET project_id=? WHERE project_id IS NULL AND (cwd=? OR cwd LIKE ?)", id, p, p + '/%');
  if (p) q.run("UPDATE artifacts SET project_id=? WHERE project_id IS NULL AND path LIKE ?", id, p + '/%');
  emit('projects:changed', null); emit('convs:changed', {});
  return id;
}

// ---- artifacts ----
const KIND: Record<string, string> = { md: 'markdown', markdown: 'markdown', txt: 'text', pdf: 'pdf', docx: 'docx', doc: 'docx', json: 'json', html: 'html', htm: 'html',
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', svg: 'image', mp3: 'audio', wav: 'audio', m4a: 'audio', aac: 'audio', flac: 'audio',
  mp4: 'video', mov: 'video', webm: 'video', m4v: 'video', srt: 'text', csv: 'text', yaml: 'code', yml: 'code', toml: 'code' };
export function artifactKind(p: string) {
  const ext = path.extname(p).slice(1).toLowerCase();
  const base = path.basename(p).toLowerCase();
  if (/prompt/.test(base)) return 'prompt';
  if (/storyboard/.test(base)) return 'storyboard';
  if (/script|kich-ban|kịch bản|kichban/.test(base) && ['md', 'txt', 'docx'].includes(ext)) return 'script';
  return KIND[ext] || 'code';
}
export function registerArtifact(filePath: string, convId: string | null, origin: string) {
  if (!filePath || !path.isAbsolute(filePath)) return;
  let st: fs.Stats | null = null; try { st = fs.statSync(filePath); } catch { /* may not exist yet */ }
  if (st && st.isDirectory()) return;
  const t = now();
  const ex = q.get<{ id: string; versions: string | null }>('SELECT id, versions FROM artifacts WHERE path=?', filePath);
  const conv = convId ? getConv(convId) : null;
  if (ex) {
    const versions = ex.versions ? JSON.parse(ex.versions) : [];
    versions.push({ ts: t, convId, origin, size: st?.size ?? null });
    q.run('UPDATE artifacts SET size=?, mtime=?, conversation_id=COALESCE(?,conversation_id), versions=?, updated_at=? WHERE id=?', st?.size ?? null, st?.mtimeMs ?? null, convId, JSON.stringify(versions.slice(-50)), t, ex.id);
  } else {
    q.run('INSERT INTO artifacts(id,path,name,kind,size,mtime,conversation_id,project_id,origin,versions,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
      uid('a_'), filePath, path.basename(filePath), artifactKind(filePath), st?.size ?? null, st?.mtimeMs ?? null, convId, conv?.project_id ?? projectForPath(filePath), origin,
      JSON.stringify([{ ts: t, convId, origin, size: st?.size ?? null }]), t, t);
  }
  emit('artifacts:changed', null);
}

// ---- notifications ----
const NOTIF_DEFAULTS: Record<string, boolean> = { task_done: true, approval: true, quota_low: true, quota_reset: true, disconnected: true, mcp_error: true, renewal: true };
export function notify(type: keyof typeof NOTIF_DEFAULTS | string, title: string, body = '', ref: string | null = null) {
  const prefs = getSetting<Record<string, boolean>>('notifications', NOTIF_DEFAULTS);
  if (prefs[type] === false) return;
  const id = uid('n_');
  q.run('INSERT INTO notifications(id,type,title,body,ref,ts) VALUES(?,?,?,?,?,?)', id, type, title, body, ref, now());
  q.run('DELETE FROM notifications WHERE id NOT IN (SELECT id FROM notifications ORDER BY ts DESC LIMIT 300)');
  emit('notifications:changed', null);
  const focused = BrowserWindow.getAllWindows().some(w => w.isFocused());
  // Not in NEXORA right now: a card pops up in the bottom-right corner (like Zalo); click it to jump to that chat.
  // corner card only for what you'd act on (AI finished / needs approval); other notices stay in the bell list
  // with the desktop Nexo out, it tells you in its own speech bubble instead of the corner card
  if (!focused && (type === 'task_done' || type === 'approval') && buddyOn()) buddyNotice(type === 'approval' ? 'approval' : 'done', title, body, ref);
  else if (!focused && (type === 'task_done' || type === 'approval')) showPopup({ title, body, kind: type === 'approval' ? 'approval' : type === 'task_done' ? 'done' : 'info', onClick: () => {
    const w = BrowserWindow.getAllWindows().find(x => !isPopup(x) && !isBuddy(x) && x.getTitle() === 'NEXORA') || BrowserWindow.getAllWindows().find(x => !isPopup(x) && !isBuddy(x));
    if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); app.focus({ steal: true }); if (ref) emit('navigate', { convId: ref }); }
  } });
  if (type === 'approval') app.dock?.bounce('informational');
}
export { NOTIF_DEFAULTS };

// ---------- deleted sessions ----------
/** Sessions the user deleted from NEXORA: history scans must not bring them back. */
let delReady = false;
function delTable() { if (!delReady) { q.run('CREATE TABLE IF NOT EXISTS deleted_sessions (session_id TEXT PRIMARY KEY, at INTEGER NOT NULL)'); delReady = true; } }
export function markDeleted(sid: string) { delTable(); q.run('INSERT OR REPLACE INTO deleted_sessions(session_id, at) VALUES(?, ?)', sid, Date.now()); }
export function deletedSet(): Set<string> { delTable(); return new Set(q.all<{ session_id: string }>('SELECT session_id FROM deleted_sessions').map(r => r.session_id)); }
