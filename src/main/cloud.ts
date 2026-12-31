// NEXORA cloud (Supabase): Google sign-in to enter the app, a "who uses NEXORA" profile table, and community chat.
// - Sign-in opens Google in the user's default browser (PKCE); Supabase redirects back to a one-shot local server on
//   127.0.0.1. Nothing is typed into NEXORA, no password ever passes through it.
// - The session (refresh token) is kept only in macOS Keychain via safeStorage — never plaintext, never logged.
// - When cloud.config.json has no url/anonKey yet, the gate stays off and the app works as before.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import { app, shell } from 'electron';
import { createClient, type SupabaseClient, type Session, type RealtimeChannel } from '@supabase/supabase-js';
import CFG from './cloud.config.json';
import { setSecret, getSecret, deleteSecret } from './accounts';
import { preview as linkPreview } from './news';
import { videoMeta, guessTopic, guessLang } from './videos';
import { emit, log } from './core';
import { notify } from './store';

const SECRET = 'cloud:session';
export const configured = () => !!(CFG.url && CFG.anonKey);
// Admin flag comes from the server (public.app_admins via nexora_is_admin()), so no admin email lives in the app.
const adminOf = new Map<string, boolean>();
async function refreshAdmin(id: string) { try { const { data } = await client().rpc('nexora_is_admin'); adminOf.set(id, !!data); } catch { /* keep last */ } return !!adminOf.get(id); }

// Keychain-backed storage for the Supabase auth client (it stores one JSON blob per key)
const mem = new Map<string, string>();
const storage = {
  getItem: (k: string) => { if (mem.has(k)) return mem.get(k)!; const v = getSecret(`${SECRET}:${k}`); if (v != null) mem.set(k, v); return v; },
  setItem: (k: string, v: string) => { mem.set(k, v); try { setSecret(`${SECRET}:${k}`, v); } catch { log('warn', 'cloud: keychain write failed'); } },
  removeItem: (k: string) => { mem.delete(k); deleteSecret(`${SECRET}:${k}`); },
};

let sb: SupabaseClient | null = null;
function client() {
  if (!configured()) throw new Error('Máy chủ NEXORA chưa được cấu hình.');
  if (!sb) {
    sb = createClient(CFG.url, CFG.anonKey, { global: { fetch: (u: any, o: any = {}) => fetch(u, { ...o, signal: o.signal || AbortSignal.timeout(30000) }) }, auth: { flowType: 'pkce', storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    sb.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_OUT' || ev === 'SIGNED_IN' || ev === 'TOKEN_REFRESHED') emit('cloud:auth', view(s)); });
  }
  return sb;
}

type Me = { id: string; email: string; name: string; avatar: string | null; admin: boolean };
function view(s: Session | null): Me | null {
  const u = s?.user; if (!u) return null;
  const m: any = u.user_metadata || {};
  return { id: u.id, email: u.email || '', name: m.full_name || m.name || (u.email || '').split('@')[0], avatar: m.avatar_url || m.picture || null, admin: !!adminOf.get(u.id) };
}

export async function status(): Promise<{ configured: boolean; me: Me | null }> {
  if (!configured()) return { configured: false, me: null };
  const { data } = await client().auth.getSession().catch(() => ({ data: { session: null } as any }));
  let me = view(data.session);
  if (me) { me = { ...me, admin: await refreshAdmin(me.id) }; touchProfile(me).catch(() => {}); }
  return { configured: true, me };
}

let pending: http.Server | null = null;
export async function signIn(): Promise<Me> {
  const c = client();
  pending?.close();
  const port = CFG.redirectPort || 48763;
  const redirectTo = `http://127.0.0.1:${port}/auth/callback`;
  const code = await new Promise<string>((resolve, reject) => {
    const page = (ok: boolean, msg: string) => `<!doctype html><meta charset="utf-8"><title>NEXORA</title><body style="font-family:-apple-system;background:#0b0d1c;color:#e8ebff;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h2>${ok ? '✓ Đã đăng nhập NEXORA' : 'Đăng nhập chưa xong'}</h2><p style="opacity:.7">${msg}</p></div>`;
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url || '/', redirectTo);
      if (u.pathname !== '/auth/callback') { res.writeHead(404).end(); return; }
      const code = u.searchParams.get('code'); const err = u.searchParams.get('error_description') || u.searchParams.get('error');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page(!!code, code ? 'Bạn có thể đóng tab này và quay lại NEXORA.' : (err || 'Không nhận được mã đăng nhập.')));
      srv.close(); pending = null;
      code ? resolve(code) : reject(new Error(err || 'Đăng nhập bị huỷ.'));
    });
    srv.on('error', e => reject(new Error(`Không mở được cổng ${port} để nhận đăng nhập: ${(e as any).code || e}`)));
    srv.listen(port, '127.0.0.1', async () => {
      pending = srv;
      const { data, error } = await c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } } });
      if (error || !data?.url) { srv.close(); pending = null; reject(new Error(error?.message || 'Không tạo được link đăng nhập.')); return; }
      shell.openExternal(data.url);
    });
    setTimeout(() => { if (pending === srv) { srv.close(); pending = null; reject(new Error('Hết thời gian chờ đăng nhập (5 phút).')); } }, 5 * 60e3);
  });
  const { data, error } = await c.auth.exchangeCodeForSession(code);
  if (error || !data.session) throw new Error(error?.message || 'Đổi mã đăng nhập thất bại.');
  const me = { ...view(data.session)!, admin: await refreshAdmin(data.session.user.id) };
  await touchProfile(me, true).catch(e => log('warn', 'cloud: profile upsert failed', e?.message || String(e)));
  return me;
}
export function cancelSignIn() { pending?.close(); pending = null; }

export async function signOut() {
  if (!configured()) return true;
  stopChat();
  await client().auth.signOut({ scope: 'local' }).catch(() => {});
  for (const k of [...mem.keys()]) storage.removeItem(k);
  emit('cloud:auth', null);
  return true;
}

// One row per user: who they are, when they first/last opened NEXORA, which version/OS. Visible to admins only.
let lastTouch = 0;
async function touchProfile(me: Me, force = false) {
  if (!force && Date.now() - lastTouch < 100e3) return; lastTouch = Date.now();
  await client().from('profiles').upsert({ id: me.id, email: me.email, name: me.name, avatar: me.avatar, last_seen: new Date().toISOString(), app_version: app.getVersion(), os: `macOS ${os.release()} ${process.arch}` }, { onConflict: 'id' }).throwOnError();
}

export async function me(): Promise<Me> {
  const { data } = await client().auth.getSession(); const m = view(data.session);
  if (!m) throw new Error('Cần đăng nhập NEXORA.');
  return m;
}
const fail = (error: any) => { if (error) throw new Error(error.message || String(error)); };
const pair = (x: string, y: string) => (x < y ? { a: x, b: y } : { a: y, b: x });

// ---- files (Supabase Storage, private bucket "files", 10 MB each) ----
export type FileRef = { path: string; name: string; size: number; type: string; w?: number; h?: number };
const MAX = 5 * 1024 * 1024; // free plan: keep chat light — heavy files/videos go to the Telegram group
export async function upload(name: string, type: string, bytes: Uint8Array, w?: number, h?: number): Promise<FileRef> {
  const m = await me();
  if (!bytes?.byteLength) throw new Error('Tệp rỗng.');
  if (bytes.byteLength > MAX) throw new Error(`"${name}" lớn hơn 5 MB — file nặng/video gửi qua nhóm Telegram nhé.`);
  const safe = String(name || 'file').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.\-]+/g, '_').slice(-80) || 'file';
  const d = new Date(); const p = `${m.id}/${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}/${randomUUID()}-${safe}`;
  const { error } = await client().storage.from('files').upload(p, Buffer.from(bytes), { contentType: type || 'application/octet-stream', upsert: false });
  fail(error);
  return { path: p, name: String(name || safe), size: bytes.byteLength, type: type || 'application/octet-stream', ...(w ? { w, h } : {}) };
}
const urlCache = new Map<string, { url: string; exp: number }>();
export async function signed(paths: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {}; const need: string[] = [];
  for (const p of [...new Set(paths || [])]) { const c = urlCache.get(p); if (c && c.exp > Date.now()) out[p] = c.url; else need.push(p); }
  for (let i = 0; i < need.length; i += 100) {
    const { data, error } = await client().storage.from('files').createSignedUrls(need.slice(i, i + 100), 3600); fail(error);
    for (const r of data || []) if (r.signedUrl && r.path) { out[r.path] = r.signedUrl; urlCache.set(r.path, { url: r.signedUrl, exp: Date.now() + 50 * 60e3 }); }
  }
  return out;
}
export async function download(p: string, name: string) {
  const { data, error } = await client().storage.from('files').download(p); fail(error);
  const dir = app.getPath('downloads'); const ext = path.extname(name); const base = path.basename(name, ext);
  let dest = path.join(dir, name); for (let i = 1; fs.existsSync(dest); i++) dest = path.join(dir, `${base} (${i})${ext}`);
  fs.writeFileSync(dest, Buffer.from(await data!.arrayBuffer()));
  shell.showItemInFolder(dest);
  return dest;
}
const cleanFiles = (f: any): FileRef[] => (Array.isArray(f) ? f : []).slice(0, 10).filter(x => x && typeof x.path === 'string').map(x => ({ path: x.path, name: String(x.name || ''), size: +x.size || 0, type: String(x.type || ''), ...(x.w ? { w: +x.w, h: +x.h } : {}) }));

// ---- community chat (Phòng chung) ----
export const ROOMS = ['chung'];
const MSG_COLS = 'id, room, body, files, created_at, user_id, author_name, author_avatar';
export async function messages(room: string, before?: string) {
  let q = client().from('messages').select(MSG_COLS).eq('room', room || 'chung').order('created_at', { ascending: false }).limit(80);
  if (before) q = q.lt('created_at', before);
  const { data, error } = await q; fail(error);
  return (data || []).reverse();
}
export async function send(room: string, body: string, files?: FileRef[]) {
  const text = String(body || '').trim(); const f = cleanFiles(files);
  if (!text && !f.length) return null;
  if (text.length > 4000) throw new Error('Tin nhắn tối đa 4000 ký tự.');
  const m = await me();
  const { data, error } = await client().from('messages').insert({ room: room || 'chung', body: text, files: f, user_id: m.id, author_name: m.name, author_avatar: m.avatar }).select(MSG_COLS).single();
  fail(error); return data;
}
export async function remove(id: string) {
  const { data } = await client().from('messages').select('files').eq('id', id).maybeSingle();
  const { error } = await client().from('messages').delete().eq('id', id); fail(error);
  dropFiles(data?.files); return true;
}
function dropFiles(files: any) { const ps = cleanFiles(files).map(f => f.path); if (ps.length) client().storage.from('files').remove(ps).catch(() => {}); }

// ---- forum: Hỏi đáp (qa) / Khoe thành phẩm (show) / Góp ý (idea) ----
const KINDS = ['qa', 'show', 'idea'];
const POST_COLS = 'id, kind, title, body, files, user_id, author_name, author_avatar, status, pinned, reply_count, vote_count, created_at, updated_at, link, cover, site';
export async function posts(kind: string, opts: { sort?: 'new' | 'top'; status?: string; q?: string; before?: string } = {}) {
  if (!KINDS.includes(kind)) throw new Error('Mục không tồn tại');
  const m = await me();
  let q = client().from('posts').select(POST_COLS).eq('kind', kind);
  if (opts.status === 'unanswered') q = q.eq('reply_count', 0);
  else if (opts.status) q = q.eq('status', opts.status);
  if (opts.q) q = q.or(`title.ilike.%${opts.q.replace(/[%,()]/g, ' ')}%,body.ilike.%${opts.q.replace(/[%,()]/g, ' ')}%`);
  q = q.order('pinned', { ascending: false });
  q = opts.sort === 'top' ? q.order('vote_count', { ascending: false }).order('created_at', { ascending: false }) : q.order('created_at', { ascending: false });
  if (opts.before) q = q.lt('created_at', opts.before);
  const { data, error } = await q.limit(60); fail(error);
  const ids = (data || []).map(p => p.id);
  const voted = new Set<string>();
  if (ids.length) { const { data: v } = await client().from('post_votes').select('post_id').eq('user_id', m.id).in('post_id', ids); (v || []).forEach(x => voted.add(x.post_id)); }
  return (data || []).map(p => ({ ...p, voted: voted.has(p.id) }));
}
export async function post(id: string) {
  const m = await me();
  const [{ data: p, error }, { data: r, error: e2 }, { data: v }] = await Promise.all([
    client().from('posts').select(POST_COLS).eq('id', id).maybeSingle(),
    client().from('post_replies').select('id, post_id, body, files, user_id, author_name, author_avatar, accepted, created_at').eq('post_id', id).order('created_at', { ascending: true }).limit(500),
    client().from('post_votes').select('post_id').eq('post_id', id).eq('user_id', m.id),
  ]);
  fail(error); fail(e2); if (!p) throw new Error('Bài viết đã bị xoá.');
  return { ...p, voted: !!v?.length, replies: r || [] };
}
export async function createPost(kind: string, title: string, body: string, files?: FileRef[], link?: string) {
  if (!KINDS.includes(kind)) throw new Error('Mục không tồn tại');
  let t = String(title || '').trim(); const b = String(body || '').trim(); let f = cleanFiles(files);
  const extra: any = {};
  if (kind === 'show') {
    // links only — the picture comes from the linked page, nothing is uploaded
    if (!String(link || '').trim()) throw new Error('Dán link thành phẩm (Drive, Behance, YouTube, TikTok, Telegram…).');
    const pv = await linkPreview(String(link));
    extra.link = pv.url; extra.cover = pv.image; extra.site = pv.site; f = [];
    if (t.length < 2) t = pv.title;
  }
  if (t.length < 2) throw new Error('Tiêu đề ngắn quá.');
  const m = await me();
  const { data, error } = await client().from('posts').insert({ kind, title: t.slice(0, 200), body: b.slice(0, 8000), files: f, user_id: m.id, author_name: m.name, author_avatar: m.avatar, ...extra }).select(POST_COLS).single();
  fail(error); return { ...data, voted: false };
}
export const previewLink = (url: string) => linkPreview(url);
export async function updatePost(id: string, patch: { title?: string; body?: string; status?: string; pinned?: boolean }) {
  const p: any = {};
  if (patch.title != null) p.title = String(patch.title).trim().slice(0, 200);
  if (patch.body != null) p.body = String(patch.body).trim().slice(0, 8000);
  if (patch.status != null) p.status = patch.status;
  if (patch.pinned != null) p.pinned = !!patch.pinned;
  const { data, error } = await client().from('posts').update(p).eq('id', id).select(POST_COLS).maybeSingle(); fail(error);
  if (!data) throw new Error('Bạn không có quyền sửa bài này.');
  return data;
}
export async function deletePost(id: string) {
  const { data: p } = await client().from('posts').select('files').eq('id', id).maybeSingle();
  const { data: r } = await client().from('post_replies').select('files').eq('post_id', id);
  const { error } = await client().from('posts').delete().eq('id', id); fail(error);
  dropFiles(p?.files); (r || []).forEach(x => dropFiles(x.files));
  return true;
}
export async function reply(postId: string, body: string, files?: FileRef[]) {
  const b = String(body || '').trim(); const f = cleanFiles(files);
  if (!b && !f.length) return null;
  const m = await me();
  const { data, error } = await client().from('post_replies').insert({ post_id: postId, body: b.slice(0, 8000), files: f, user_id: m.id, author_name: m.name, author_avatar: m.avatar }).select('id, post_id, body, files, user_id, author_name, author_avatar, accepted, created_at').single();
  fail(error); return data;
}
export async function deleteReply(id: string) {
  const { data } = await client().from('post_replies').select('files').eq('id', id).maybeSingle();
  const { error } = await client().from('post_replies').delete().eq('id', id); fail(error);
  dropFiles(data?.files); return true;
}
export async function vote(postId: string, on: boolean) {
  const m = await me();
  const { error } = on ? await client().from('post_votes').insert({ post_id: postId, user_id: m.id }) : await client().from('post_votes').delete().eq('post_id', postId).eq('user_id', m.id);
  if (error && !/duplicate/i.test(error.message)) fail(error);
  const { data } = await client().from('posts').select('vote_count').eq('id', postId).maybeSingle();
  return { voted: on, vote_count: data?.vote_count ?? 0 };
}
export async function accept(replyId: string, on: boolean) { const { error } = await client().rpc('nexora_accept', { reply: replyId, on_: on }); fail(error); return true; }

// ---- people, friends, private messages ----
const peopleCache = new Map<string, any>();
export async function peopleByIds(ids: string[]) {
  const need = [...new Set(ids)].filter(i => i && !peopleCache.has(i));
  if (need.length) { const { data, error } = await client().from('people').select('*').in('id', need); fail(error); (data || []).forEach(p => peopleCache.set(p.id, p)); }
  return Object.fromEntries(ids.filter(i => peopleCache.has(i)).map(i => [i, peopleCache.get(i)]));
}
export async function findPeople(term: string) {
  const t = String(term || '').trim(); if (t.length < 2) return [];
  const m = await me();
  if (t.includes('@')) { const { data, error } = await client().rpc('nexora_find', { q: t }); fail(error); return (data || []).filter((p: any) => p.id !== m.id); }
  const { data, error } = await client().from('people').select('*').ilike('name', `%${t.replace(/[%_]/g, ' ')}%`).neq('id', m.id).order('last_seen', { ascending: false }).limit(20);
  fail(error); return data || [];
}
export async function friends() {
  const m = await me();
  const { data, error } = await client().from('friendships').select('*').or(`a.eq.${m.id},b.eq.${m.id}`); fail(error);
  const rows = (data || []).map(f => ({ other: f.a === m.id ? f.b : f.a, status: f.status, incoming: f.status === 'pending' && f.requester !== m.id, created_at: f.created_at }));
  const ppl = await peopleByIds(rows.map(r => r.other));
  return rows.filter(r => ppl[r.other]).map(r => ({ ...r, person: ppl[r.other] }));
}
export async function befriend(other: string) {
  const m = await me(); if (other === m.id) throw new Error('Không thể kết bạn với chính mình.');
  const k = pair(m.id, other);
  const { data: ex } = await client().from('friendships').select('*').eq('a', k.a).eq('b', k.b).maybeSingle();
  if (ex) { if (ex.status === 'pending' && ex.requester !== m.id) return acceptFriend(other); return ex.status; }
  const { error } = await client().from('friendships').insert({ ...k, requester: m.id, status: 'pending' }); fail(error);
  return 'pending';
}
export async function acceptFriend(other: string) {
  const m = await me(); const k = pair(m.id, other);
  const { error } = await client().from('friendships').update({ status: 'accepted' }).eq('a', k.a).eq('b', k.b); fail(error);
  return 'accepted';
}
export async function unfriend(other: string) {
  const m = await me(); const k = pair(m.id, other);
  const { error } = await client().from('friendships').delete().eq('a', k.a).eq('b', k.b); fail(error);
  return true;
}
const DM_COLS = 'id, a, b, sender, body, files, read_at, created_at';
/** One row per conversation partner: last message + unread count. */
export async function dmInbox() {
  const m = await me();
  const { data, error } = await client().from('dms').select(DM_COLS).or(`a.eq.${m.id},b.eq.${m.id}`).order('created_at', { ascending: false }).limit(600); fail(error);
  const by = new Map<string, { other: string; last: any; unread: number }>();
  for (const d of data || []) {
    const other = d.a === m.id ? d.b : d.a; let c = by.get(other);
    if (!c) by.set(other, (c = { other, last: d, unread: 0 }));
    if (d.sender !== m.id && !d.read_at) c.unread++;
  }
  return [...by.values()];
}
export async function dmThread(other: string, before?: string) {
  const m = await me(); const k = pair(m.id, other);
  let q = client().from('dms').select(DM_COLS).eq('a', k.a).eq('b', k.b).order('created_at', { ascending: false }).limit(80);
  if (before) q = q.lt('created_at', before);
  const { data, error } = await q; fail(error);
  return (data || []).reverse();
}
export async function dmSend(other: string, body: string, files?: FileRef[]) {
  const t = String(body || '').trim(); const f = cleanFiles(files);
  if (!t && !f.length) return null;
  const m = await me(); const k = pair(m.id, other);
  const { data, error } = await client().from('dms').insert({ ...k, sender: m.id, body: t.slice(0, 4000), files: f }).select(DM_COLS).single();
  if (error && /row-level security/i.test(error.message)) throw new Error('Hai bạn cần kết bạn trước khi nhắn riêng.');
  fail(error); return data;
}
export async function dmRead(other: string) {
  const m = await me(); const k = pair(m.id, other);
  const { error } = await client().from('dms').update({ read_at: new Date().toISOString() }).eq('a', k.a).eq('b', k.b).neq('sender', m.id).is('read_at', null); fail(error);
  return true;
}
export async function dmDelete(id: string) {
  const { data } = await client().from('dms').select('files').eq('id', id).maybeSingle();
  const { error } = await client().from('dms').delete().eq('id', id); fail(error);
  dropFiles(data?.files); return true;
}

// ---- admin ----
export async function users() {
  const { data, error } = await client().from('profiles').select('id, email, name, avatar, created_at, last_seen, app_version, os, banned').order('created_at', { ascending: false }).limit(1000);
  fail(error); return data || [];
}
export async function stats() { const { data, error } = await client().rpc('nexora_stats'); fail(error); return data; }
export async function setBan(id: string, b: boolean) { const { error } = await client().rpc('nexora_set_ban', { uid: id, b }); fail(error); return true; }

// ---- realtime: one channel, every change goes to the renderer as cloud:rt; DMs, friend requests and (for admins)
// new sign-ups also become NEXORA notifications ----
let chan: RealtimeChannel | null = null; let beat: NodeJS.Timeout | null = null;
export async function startChat() {
  if (chan || !configured()) return true;
  const c = client(); const { data } = await c.auth.getSession(); if (!data.session) return false;
  const my = view(data.session)!; const mine = my.id;
  c.realtime.setAuth(data.session.access_token);
  const fwd = (table: string) => (p: any) => {
    const ev = { table, type: p.eventType, row: p.new, old: p.old };
    emit('cloud:rt', ev);
    if (table === 'messages' && p.eventType === 'INSERT') emit('cloud:msg', p.new);
    if (table === 'messages' && p.eventType === 'DELETE') emit('cloud:msgdel', p.old?.id);
    if (table === 'dms' && p.eventType === 'INSERT' && p.new.sender !== mine)
      peopleByIds([p.new.sender]).then(pp => notify('community', `Tin nhắn từ ${pp[p.new.sender]?.name || 'bạn bè'}`, (p.new.body || '📎 Tệp đính kèm').slice(0, 120))).catch(() => {});
    if (table === 'friendships' && p.eventType === 'INSERT' && p.new.requester !== mine)
      peopleByIds([p.new.requester]).then(pp => notify('community', 'Lời mời kết bạn', `${pp[p.new.requester]?.name || 'Ai đó'} muốn kết bạn với bạn trên NEXORA`)).catch(() => {});
    if (table === 'profiles' && p.eventType === 'INSERT' && adminOf.get(mine))
      notify('community', 'Người dùng mới', `${p.new.name || ''} (${p.new.email || ''}) vừa đăng nhập NEXORA lần đầu`);
  };
  chan = c.channel('nexora-community');
  for (const t of ['messages', 'posts', 'post_replies', 'friendships', 'dms', 'profiles']) chan.on('postgres_changes' as any, { event: '*', schema: 'public', table: t }, fwd(t));
  chan.subscribe();
  beat = setInterval(() => { me().then(m => touchProfile(m)).catch(() => {}); }, 2 * 60e3); // keeps the online dot fresh
  return true;
}
export function stopChat() { if (chan) { sb?.removeChannel(chan); chan = null; } if (beat) { clearInterval(beat); beat = null; } }

// ---- admin cleanup: free the 1 GB storage without upgrading ----
/** Delete every attachment older than `days` days (null = all), then drop the references from chat/posts/DMs. */
export async function adminCleanFiles(days: number | null) {
  const before = new Date(days == null ? Date.now() + 60e3 : Date.now() - days * 864e5).toISOString();
  const { data, error } = await client().rpc('nexora_admin_old_files', { before }); fail(error);
  const paths: string[] = (data || []).map((x: any) => (typeof x === 'string' ? x : x.nexora_admin_old_files)).filter(Boolean);
  for (let i = 0; i < paths.length; i += 100) { const { error: e } = await client().storage.from('files').remove(paths.slice(i, i + 100)); fail(e); }
  const { error: e2 } = await client().rpc('nexora_admin_strip', { before }); fail(e2);
  urlCache.clear();
  return { removed: paths.length };
}
/** Empty the public room (Phòng chung) together with its attachments. Private messages and the forum stay. */
export async function adminClearChat() {
  const { data } = await client().from('messages').select('files').eq('room', 'chung').neq('files', '[]').limit(10000);
  const paths = (data || []).flatMap(m => cleanFiles(m.files).map(f => f.path));
  for (let i = 0; i < paths.length; i += 100) await client().storage.from('files').remove(paths.slice(i, i + 100)).catch(() => {});
  const { data: n, error } = await client().rpc('nexora_admin_clear_chat'); fail(error);
  return { messages: n || 0, files: paths.length };
}

// ---------- Tin tức: lượt đọc (chỉ tổng số được chia sẻ, không lộ ai đọc gì) ----------
export async function newsRead(i: { link: string; title?: string; source?: string; image?: string | null }) {
  if (!/^https?:\/\//i.test(String(i?.link || ''))) return false;
  await me();
  const row = { link: String(i.link).slice(0, 600), title: String(i.title || '').slice(0, 300) || null, source: String(i.source || '').slice(0, 120) || null, image: i.image && /^https:\/\//i.test(i.image) && i.image.length <= 1200 ? i.image : null };
  const { error } = await client().from('news_reads').upsert(row, { onConflict: 'link,user_id', ignoreDuplicates: true }); fail(error);
  return true;
}
export async function newsTop(days = 7, lim = 12) {
  const { data, error } = await client().rpc('nexora_top_news', { days, lim }); fail(error);
  return (data || []) as { link: string; title: string; source: string; image: string | null; reads: number; last_read: string }[];
}

// ---- announcements (admin → everyone, shown on Trang chủ) ----
export async function announcements() {
  const { data, error } = await client().from('announcements').select('id, title, body, level, link, pinned, created_at, expires_at, files').order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(20);
  fail(error); return data || [];
}
export async function announce(a: { id?: string; title: string; body?: string; level?: string; link?: string | null; pinned?: boolean; expires_at?: string | null; files?: FileRef[] }) {
  const row = { title: String(a.title || '').trim().slice(0, 160), body: String(a.body || '').slice(0, 4000), level: ['info', 'new', 'warn'].includes(a.level || '') ? a.level : 'info', link: a.link && /^https?:\/\//.test(a.link) ? a.link.slice(0, 600) : null, pinned: !!a.pinned, expires_at: a.expires_at || null , ...(a.files ? { files: cleanFiles(a.files).filter(f => /^image\//.test(f.type)).slice(0, 4) } : {}) };
  if (!row.title) throw new Error('Thiếu tiêu đề.');
  const q2 = a.id ? client().from('announcements').update(row).eq('id', a.id) : client().from('announcements').insert(row);
  const { error } = await q2; fail(error); return true;
}
export async function unannounce(id: string) { const { data } = await client().from('announcements').select('files').eq('id', id).maybeSingle(); const { error } = await client().from('announcements').delete().eq('id', id); fail(error); dropFiles(data?.files); return true; }

// ---- usage stats the member chose to share (counts only) ----
export async function usagePush(r: { day: string; minutes: number; ai_msgs: number; convs: number; pages: Record<string, number>; providers: Record<string, number> }) {
  if (!configured()) return false; // community server switched off: nothing to send, not an error
  const { data } = await client().auth.getSession(); if (!data.session) return false;
  const row = { user_id: data.session.user.id, day: r.day, minutes: Math.min(1440, Math.max(0, Math.round(r.minutes))), ai_msgs: Math.max(0, r.ai_msgs | 0), convs: Math.max(0, r.convs | 0), pages: r.pages || {}, providers: r.providers || {}, updated_at: new Date().toISOString() };
  // Not an upsert: ON CONFLICT DO UPDATE would also need UPDATE on user_id/day, which members (rightly) don't have,
  // so every push failed with "permission denied". Update today's row; if there is none yet, insert it.
  const { user_id, day, ...cols } = row;
  const { data: upd, error: e1 } = await client().from('usage_daily').update(cols).eq('user_id', user_id).eq('day', day).select('day'); fail(e1);
  if (upd?.length) return true;
  const { error: e2 } = await client().from('usage_daily').insert(row);
  if (e2 && /duplicate key/i.test(e2.message)) { const { error: e3 } = await client().from('usage_daily').update(cols).eq('user_id', user_id).eq('day', day); fail(e3); return true; }
  fail(e2); return true;
}

// ---- private feedback to the author (table public.feedback, cloud/community-v7.sql): anyone writes, only admins read ----
export async function sendFeedback(f: { message: string; contact?: string; version?: string; language?: string; platform?: string; source?: 'app' | 'community' }) {
  const row = { source: f.source || 'app', message: String(f.message || '').slice(0, 5000), contact: f.contact ? String(f.contact).slice(0, 200) : null, version: f.version ? String(f.version).slice(0, 40) : null, language: f.language ? String(f.language).slice(0, 10) : null, platform: f.platform ? String(f.platform).slice(0, 60) : null };
  const { error } = await client().from('feedback').insert(row); fail(error); return true;
}
export async function feedbackList(limit = 200) {
  const { data, error } = await client().from('feedback').select('id, created_at, user_id, source, message, contact, version, language, platform').order('created_at', { ascending: false }).limit(limit); fail(error); return data || [];
}
export async function usageAdmin(days = 7) {
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const { data, error } = await client().from('usage_daily').select('user_id, day, minutes, ai_msgs, convs, pages, providers').gte('day', since).limit(5000);
  fail(error); return data || [];
}
export async function usageForget() { const { data } = await client().auth.getSession(); if (!data.session) return false; const { error } = await client().from('usage_daily').delete().eq('user_id', data.session.user.id); fail(error); return true; }
/** Members for the Phòng chung side list: name, avatar and when they were last seen (no emails). */
export async function members() {
  const { data, error } = await client().from('people').select('id, name, avatar, last_seen').order('last_seen', { ascending: false, nullsFirst: false }).limit(500);
  fail(error); return data || [];
}

// ---- "Video AI hay": video links members share (links + metadata only) ----
const VID_COLS = 'id, url, platform, title, author, cover, lang, topic, note, user_id, sharer_name, created_at';
export async function sharedVideos() {
  if (!CFG.url) return [];
  const { data: s } = await client().auth.getSession(); if (!s.session) return [];
  const { data, error } = await client().from('shared_videos').select(VID_COLS).order('created_at', { ascending: false }).limit(400); fail(error);
  return data || [];
}
export const videoPreview = (url: string) => videoMeta(url);
export async function shareVideo(v: { url: string; title?: string; topic?: string; lang?: string; note?: string }) {
  const m = await me();
  const meta = await videoMeta(v.url);
  const title = String(v.title || meta.title || '').trim().slice(0, 200);
  if (title.length < 2) throw new Error('Nhập tiêu đề cho video (nền tảng này không cho đọc tiêu đề tự động).');
  const topic = ['news', 'howto', 'aivideo', 'mmo', 'code', 'prompt'].includes(String(v.topic)) ? v.topic : guessTopic(title);
  const lang = v.lang === 'vi' || v.lang === 'en' ? v.lang : guessLang(title);
  const { data, error } = await client().from('shared_videos').insert({ url: meta.url, platform: meta.platform, title, author: meta.author, cover: meta.image, lang, topic, note: String(v.note || '').trim().slice(0, 300), user_id: m.id, sharer_name: m.name }).select(VID_COLS).single();
  if (error && /duplicate|unique/i.test(error.message)) throw new Error('Video này đã có người chia sẻ rồi.');
  fail(error); return data;
}
export async function unshareVideo(id: string) { const { error } = await client().from('shared_videos').delete().eq('id', id); fail(error); return true; }
