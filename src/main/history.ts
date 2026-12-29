// Local history indexing: Claude Code sessions (<config>/projects/**/<id>.jsonl, read-only)
// and Codex threads (app-server thread/list + thread/read). Native data stays the source of truth;
// NEXORA keeps an index (title, cwd, dates) and caches message text when a conversation is opened.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { q } from './db';
import { emit, log, now } from './core';
import { listAccounts, effectiveConfigDir, type Account } from './accounts';
import { createConv, patchConv, replaceItems, getConv, deletedSet } from './store';
import { codexServer, mapItem } from './codex';
import { Tail } from './tail';
import type { ChatItem } from '../shared/types';

const isNoise = (t: string) => /^\s*<(command-|local-command|system-reminder|bash-|user-prompt-submit-hook|task-notification)/.test(t) || /^Caveat:/.test(t);

function userText(content: any): string | null {
  if (typeof content === 'string') return isNoise(content) ? null : content;
  if (Array.isArray(content)) {
    const t = content.filter((b: any) => b.type === 'text' && !isNoise(b.text)).map((b: any) => b.text).join('\n');
    return t || null;
  }
  return null;
}

type Head = { title: string | null; first: string | null; cwd: string | null; created: number | null };
const heads = new Tail<Head>(() => ({ title: null, first: null, cwd: null, created: null }), (s, l) => {
  if (l.includes('"custom-title"')) { try { const d = JSON.parse(l.toString('utf8')); if (d.type === 'custom-title' && d.customTitle) s.title = d.customTitle; } catch { /* */ } return; }
  if (s.first || !l.includes('"type":"user"') || l.includes('"isSidechain":true')) return;
  try {
    const d = JSON.parse(l.toString('utf8'));
    if (d.type === 'user') { const t = userText(d.message?.content); if (t) { s.first = t; s.cwd = d.cwd || s.cwd; s.created = Date.parse(d.timestamp) || s.created; } }
  } catch { /* */ }
});

// Claude Desktop (Code tab) runs every signed-in account against the same ~/.claude, so a session file
// there says nothing about which account made it. The desktop app keeps its own record per account+org
// (claude-code-sessions/<accountUuid>/<orgUuid>/local_*.json → cliSessionId); we use that to put each
// session under the right NEXORA account and never show a work session under a personal one.
type Owner = { acc: string; org: string };
function desktopOwners(): Map<string, Owner> {
  const m = new Map<string, Owner>();
  const root = path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude-code-sessions');
  let accs: string[] = []; try { accs = fs.readdirSync(root); } catch { return m; }
  for (const a of accs) {
    let orgs: string[] = []; try { orgs = fs.readdirSync(path.join(root, a)); } catch { continue; }
    for (const o of orgs) {
      let files: string[] = []; try { files = fs.readdirSync(path.join(root, a, o)).filter(f => f.startsWith('local_') && f.endsWith('.json')); } catch { continue; }
      for (const f of files) {
        try { const head = fs.readFileSync(path.join(root, a, o, f), 'utf8'); const sid = /"cliSessionId"\s*:\s*"([^"]+)"/.exec(head)?.[1]; if (sid) m.set(sid, { acc: a, org: o }); } catch { /* */ }
      }
    }
  }
  return m;
}
/** accountUuid/orgUuid the CLI is signed in with for this NEXORA account (from its .claude.json). */
export function claudeIdentity(a: Account): Owner | null {
  const f = a.config_dir ? path.join(a.config_dir, '.claude.json') : path.join(os.homedir(), '.claude.json');
  try { const o = JSON.parse(fs.readFileSync(f, 'utf8')).oauthAccount; return o?.accountUuid ? { acc: o.accountUuid, org: o.organizationUuid || '' } : null; } catch { return null; }
}
function ownerAccount(owner: Owner, accs: { a: Account; id: Owner | null }[]): Account | null {
  return accs.find(x => x.id && x.id.acc === owner.acc && x.id.org === owner.org)?.a
    ?? accs.find(x => x.id && x.id.acc === owner.acc)?.a ?? null;
}
const under = (file: string | null, dir: string) => !!file && path.resolve(file).startsWith(path.resolve(dir) + path.sep);

export async function indexClaude(acc: Account) {
  const root = path.join(effectiveConfigDir(acc), 'projects');
  if (!fs.existsSync(root)) return 0;
  let n = 0;
  const owners = desktopOwners();
  const claudeAccs = listAccounts().filter(a => a.provider === 'claude').map(a => ({ a, id: claudeIdentity(a) }));
  const gone = deletedSet();
  const known = new Map(q.all<{ session_id: string; updated_at: number; id: string; account_id: string; native_path: string | null }>('SELECT id, session_id, updated_at, account_id, native_path FROM conversations WHERE provider=\'claude\'').map(r => [r.session_id, r]));
  for (const dir of fs.readdirSync(root)) {
    const d = path.join(root, dir);
    let files: string[] = []; try { files = fs.readdirSync(d).filter(f => f.endsWith('.jsonl')); } catch { continue; }
    for (const f of files) {
      const file = path.join(d, f); const sid = path.basename(f, '.jsonl'); if (gone.has(sid)) continue; const st = fs.statSync(file);
      const ow = owners.get(sid);
      const target = ow ? ownerAccount(ow, claudeAccs) : acc;
      const ex = known.get(sid);
      if (!target) { // made by a Claude account that is not added to NEXORA: keep it out of every list
        if (ex) { q.run('DELETE FROM messages WHERE conversation_id=?', ex.id); q.run('DELETE FROM search WHERE conversation_id=?', ex.id); q.run('DELETE FROM conversations WHERE id=?', ex.id); n++; }
        continue;
      }
      // continued from NEXORA inside that account's own profile → the profile copy is the live one
      if (ex && ex.native_path !== file && target.config_dir && under(ex.native_path, target.config_dir) && !under(file, target.config_dir)) continue;
      if (ex && ex.account_id !== target.id) { patchConv(ex.id, { account_id: target.id }); n++; }
      if (ex && ex.updated_at >= Math.floor(st.mtimeMs) - 1000) continue;
      try {
        const s = await heads.read(file);
        if (!s.first && !s.title) continue; // empty / tool-only sessions
        if (ex) patchConv(ex.id, { updated_at: Math.floor(st.mtimeMs), native_path: file, ...(s.title ? { title: s.title } : {}) });
        else { const c = createConv({ provider: 'claude', account_id: target.id, source: 'claude-local', session_id: sid, title: s.title || trimTitle(s.first!), preview: s.first?.slice(0, 200) || null, cwd: s.cwd, native_path: file, created_at: s.created || Math.floor(st.birthtimeMs), updated_at: Math.floor(st.mtimeMs) }); known.set(sid, { id: c.id, session_id: sid, updated_at: c.updated_at, account_id: target.id, native_path: file }); }
        n++;
      } catch (e) { log('warn', 'scan claude', file, String(e)); }
    }
  }
  return n;
}
const trimTitle = (t: string) => { const s = t.replace(/\s+/g, ' ').trim(); return s.length > 60 ? s.slice(0, 57) + '…' : s; };

export async function loadClaudeNative(convId: string): Promise<ChatItem[]> {
  const c = getConv(convId)!;
  let file = c.native_path;
  if (!file || !fs.existsSync(file)) {
    const acc = listAccounts().find(a => a.id === c.account_id)!;
    const root = path.join(effectiveConfigDir(acc), 'projects');
    for (const d of fs.existsSync(root) ? fs.readdirSync(root) : []) { const p = path.join(root, d, `${c.session_id}.jsonl`); if (fs.existsSync(p)) { file = p; break; } }
  }
  if (!file) return [];
  const items: ChatItem[] = []; const tools = new Map<string, ChatItem>();
  const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of rl) {
    const queued = line.includes('"queued_command"');
    if (!queued && !line.includes('"type":"user"') && !line.includes('"type":"assistant"')) continue;
    let d: any; try { d = JSON.parse(line); } catch { continue; }
    // A message the user sent while a turn was running is stored as an attachment, not as a user line.
    if (queued && d.type === 'attachment' && d.attachment?.type === 'queued_command') {
      const at = d.attachment; const t = !d.isSidechain && at.commandMode === 'prompt' && (!at.origin || at.origin.kind === 'human') ? userText(at.prompt) : null;
      if (t) items.push({ id: d.uuid, role: 'user', kind: 'text', text: t, ts: Date.parse(d.timestamp) || now() });
      continue;
    }
    if (d.isSidechain || (d.type !== 'user' && d.type !== 'assistant')) continue;
    const ts = Date.parse(d.timestamp) || now();
    const content = d.message?.content;
    if (d.type === 'user') {
      const t = userText(content);
      if (t && !d.isMeta) items.push({ id: d.uuid, role: 'user', kind: 'text', text: t, ts });
      if (Array.isArray(content)) for (const b of content) if (b.type === 'tool_result') {
        const it = tools.get(b.tool_use_id); if (!it) continue;
        const out = typeof b.content === 'string' ? b.content : (b.content || []).map((x: any) => (x.type === 'text' ? x.text : `[${x.type}]`)).join('\n');
        it.tool = { ...it.tool!, output: out.slice(0, 8000), status: b.is_error ? 'error' : 'done' };
      }
    } else if (Array.isArray(content)) {
      content.forEach((b: any, i: number) => {
        const id = `${d.uuid}:${i}`;
        if (b.type === 'text' && b.text) items.push({ id, role: 'assistant', kind: 'text', text: b.text, ts });
        else if (b.type === 'thinking' && b.thinking) items.push({ id, role: 'assistant', kind: 'thinking', text: b.thinking, ts });
        else if (b.type === 'tool_use') { const it: ChatItem = { id: `tool:${b.id}`, role: 'tool', kind: 'tool', ts, tool: { name: b.name, input: b.input, status: 'done', files: b.input?.file_path ? [{ path: b.input.file_path }] : undefined } }; tools.set(b.id, it); items.push(it); }
      });
    }
  }
  return items;
}

export async function indexCodex(acc: Account) {
  const s = await codexServer(acc.id);
  let cursor: string | null = null; let n = 0; let pages = 0;
  const gone = deletedSet();
  const known = new Map(q.all<{ session_id: string; updated_at: number; id: string; title_auto: number }>('SELECT id, session_id, updated_at, title_auto FROM conversations WHERE provider=\'codex\' AND account_id=?', acc.id).map(r => [r.session_id, r]));
  do {
    const r: any = await s.request('thread/list', { limit: 100, cursor, sortKey: 'updated_at' });
    for (const t of r.data || []) {
      if (t.ephemeral || t.parentThreadId || gone.has(t.id)) continue;
      const upd = (t.updatedAt || t.createdAt) * 1000; const ex = known.get(t.id);
      if (ex) { if (ex.updated_at < upd) { patchConv(ex.id, { updated_at: upd, ...(t.name && ex.title_auto ? { title: t.name } : {}) }); n++; } continue; }
      known.set(t.id, { id: '', session_id: t.id, updated_at: upd, title_auto: 0 });
      try { createConv({ provider: 'codex', account_id: acc.id, source: 'codex-local', session_id: t.id, title: t.name || trimTitle(t.preview || 'Codex thread'), preview: (t.preview || '').slice(0, 200), cwd: t.cwd, native_path: t.path, model: null, created_at: t.createdAt * 1000, updated_at: upd }); n++; }
      catch (e) { log('warn', 'codex thread skipped', t.id, String(e)); }
    }
    cursor = r.nextCursor; pages++;
  } while (cursor && pages < 30);
  return n;
}

export async function loadCodexNative(convId: string): Promise<ChatItem[]> {
  const c = getConv(convId)!;
  const s = await codexServer(c.account_id);
  const r: any = await s.request('thread/read', { threadId: c.session_id, includeTurns: true });
  const items: ChatItem[] = [];
  for (const turn of r.thread?.turns || []) for (const it of turn.items || []) { const m = mapItem(it, true); if (m) items.push({ ...m, ts: it.startedAtMs || (turn.startedAt ? turn.startedAt * 1000 : now()) }); }
  return items;
}

/** Refresh cached messages for a native conversation (called when the user opens it). */
export async function hydrate(convId: string, force = false) {
  const c = getConv(convId); if (!c || !c.session_id) return;
  const cached = q.get<{ n: number }>('SELECT COUNT(*) n FROM messages WHERE conversation_id=?', convId)!.n;
  if (c.source === 'nexora' && cached > 0 && !force) return;
  const items = c.provider === 'claude' ? await loadClaudeNative(convId) : await loadCodexNative(convId);
  if (items.length) replaceItems(convId, items);
}

let indexing = false;
export async function indexAll() {
  if (indexing) return; indexing = true;
  try {
    for (const a of listAccounts()) {
      if (a.auth_state === 'not_installed') continue;
      try { const n = a.provider === 'claude' ? await indexClaude(a) : a.provider === 'codex' ? await indexCodex(a) : 0; if (n) log('info', `indexed ${n} from ${a.label}`); }
      catch (e) { log('warn', 'index failed', a.id, String(e)); }
    }
  } finally { indexing = false; emit('convs:changed', {}); }
}
