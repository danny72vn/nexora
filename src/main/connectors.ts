// Credit connectors for video / marketing platforms. Official sources only; numbers are never invented.
//  • cli  — the platform's own CLI prints the balance (Dreamina: `dreamina-canvas auth account`). One CLI profile per NEXORA account.
//  • mcp  — the platform's official remote MCP server, signed in with OAuth (PKCE + dynamic client registration),
//           asking only for the read-credit scope. Tokens live in the Keychain-backed secrets table, never in logs.
// To add a platform with an official remote MCP: add a `connector: { type: 'mcp', … }` entry in PROVIDERS (accounts.ts).
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { shell, BrowserWindow, session as eSession, app } from 'electron';
import { q, getSetting, setSetting } from './db';
import { log, now, sub } from './core';
import { getSecret, setSecret, deleteSecret, type Account } from './accounts';
import { openTerminal } from './plat';
import { findField, getPath } from './creditparse';
import { run, loadLoginEnv } from './shellenv';

export type McpConnector = { type: 'mcp'; url: string; scope: string; tool: string; parse: (j: any) => CreditReading };
export type CliConnector = { type: 'cli'; bin: string; known: string[] };
export type Connector = McpConnector | CliConnector;
export type CreditReading = { left: number | null; total?: number | null; unit: string; plan?: string | null; planEndsAt?: number | null; resetsAt?: number | null; extra?: Record<string, unknown> };

// ---------- CLI (Dreamina) ----------
async function findBin(c: CliConnector): Promise<string | null> {
  await loadLoginEnv();
  const w = await run('/bin/sh', ['-c', `command -v ${c.bin}`]);
  const cands = [w.stdout.trim(), ...c.known.map(p => p.replace(/^~/, os.homedir()))].filter(Boolean);
  for (const p of cands) { try { fs.accessSync(p, fs.constants.X_OK); return p; } catch {} }
  return null;
}
/** First Dreamina account in NEXORA reads the CLI's existing "default" sign-in; any further account gets its own profile. */
export function cliProfile(a: Account): string {
  const k = `connector.profile.${a.id}`;
  let p = getSetting<string | null>(k, null);
  if (!p) {
    const taken = new Set(q.all<{ value: string }>("SELECT value FROM settings WHERE key LIKE 'connector.profile.%'").map(r => { try { return JSON.parse(r.value); } catch { return r.value; } }));
    p = taken.has('default') ? `nexora-${a.id.slice(-8)}` : 'default';
    setSetting(k, p);
  }
  return p;
}
async function cliJson(c: CliConnector, a: Account, args: string[]) {
  const bin = await findBin(c); if (!bin) return { notInstalled: true as const };
  const r = await run(bin, [...args, '--profile', cliProfile(a), '--format', 'json', '--non-interactive'], { timeout: 30000 });
  // Successful replies go to stdout, errors ({ok:false,error:{code,message}}) to stderr.
  for (const t of [r.stdout, r.stderr]) { const i = t.indexOf('{'); if (i >= 0) try { return { j: JSON.parse(t.slice(i)) }; } catch {} }
  throw new Error((r.stderr || r.stdout).trim().slice(0, 300) || `exit ${r.code}`);
}
/** The CLI's error when the platform's server refuses the saved sign-in, even if `auth status` (local only) still says signed in. */
const authRefused = (j: any) => j?.ok === false && (Number(j.error?.code) === 3 || /authentication is required/i.test(j.error?.message || ''));
export async function cliStatus(c: CliConnector, a: Account): Promise<Account['auth_state']> {
  const st = await cliLocalStatus(c, a);
  if (st !== 'ok') return st;
  const r = await cliJson(c, a, ['auth', 'account']);
  return !('notInstalled' in r) && authRefused(r.j) ? 'expired' : 'ok';
}
async function cliLocalStatus(c: CliConnector, a: Account): Promise<Account['auth_state']> {
  const r = await cliJson(c, a, ['auth', 'status']);
  if ('notInstalled' in r) return 'not_installed';
  if (r.j?.ok === false && !authRefused(r.j)) throw new Error(r.j.error?.message || 'CLI báo lỗi');
  const d = r.j?.data; if (!d?.loggedIn) return 'logged_out';
  return d.expiresAt && Date.parse(d.expiresAt) < now() ? 'expired' : 'ok';
}
export async function cliReadCredits(c: CliConnector, a: Account): Promise<CreditReading | { reason: string }> {
  const st = await cliLocalStatus(c, a);
  if (st !== 'ok') return { reason: st === 'not_installed' ? 'not_installed' : st === 'expired' ? 'expired' : 'auth' };
  const r = await cliJson(c, a, ['auth', 'account']);
  if ('notInstalled' in r) return { reason: 'not_installed' };
  if (authRefused(r.j)) return { reason: 'expired' };
  if (!r.j?.ok) throw new Error(r.j?.error?.message || 'Dreamina CLI báo lỗi');
  const d = r.j.data || {};
  const packs = (d.credits?.details || []).filter((x: any) => x.available > 0).map((x: any) => ({ available: x.available, expiresAt: x.expiresAt ? Date.parse(x.expiresAt) : null }));
  const soonest = packs.map((p: any) => p.expiresAt).filter(Boolean).sort()[0] ?? null;
  return { left: Number(d.credits?.available ?? d.availableCredits ?? 0), unit: 'credit', plan: d.vipLevel ? `${d.vipLevel}${d.isVip ? '' : ' (hết hạn)'}` : null, planEndsAt: d.vipLevelExpiresAt ? Date.parse(d.vipLevelExpiresAt) : null, resetsAt: soonest, extra: { packs } };
}
export function cliOpenLogin(c: CliConnector, a: Account) {
  return findBin(c).then(bin => {
    if (!bin) throw new Error(`Chưa cài ${c.bin}.`);
    return openTerminal({ name: `login-${a.id}`, title: `NEXORA — đăng nhập: ${a.label} (profile ${cliProfile(a)})`, cmd: [bin, 'auth', 'login', ...(a.auth_state === 'expired' ? ['--force'] : []), '--profile', cliProfile(a)], after: 'Xong. Quay lại NEXORA và bấm Refresh.' });
  });
}

// ---------- Remote MCP over OAuth (Kling, …) ----------
type Tokens = { access_token: string; refresh_token?: string; id_token?: string; expires_at?: number; token_endpoint: string; client_id: string; resource: string };
const tokKey = (accId: string) => `${accId}:oauth`;
const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Our own name as user-agent (some MCP hosts behind Cloudflare refuse clients with none), and our icon for consent screens.
const UA = () => ({ 'user-agent': `NEXORA/${app.getVersion()}` });
async function getJson(url: string) { const r = await fetch(url, { headers: { accept: 'application/json', ...UA() }, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(`${url} → ${r.status}`); return r.json() as Promise<any>; }
export async function discover(mcpUrl: string) {
  const probe = await fetch(mcpUrl, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...UA() }, body: '{}', signal: AbortSignal.timeout(15000) });
  const wa = probe.headers.get('www-authenticate') || '';
  const u = new URL(mcpUrl);
  const prmUrl = /resource_metadata="?([^",\s]+)/.exec(wa)?.[1] || `${u.origin}/.well-known/oauth-protected-resource${u.pathname}`;
  const prm = await getJson(prmUrl);
  const as = String(prm.authorization_servers?.[0] || u.origin).replace(/\/$/, '');
  const asu = new URL(as);
  let meta: any;
  for (const w of [`${asu.origin}/.well-known/oauth-authorization-server${asu.pathname === '/' ? '' : asu.pathname}`, `${as}/.well-known/oauth-authorization-server`, `${as}/.well-known/openid-configuration`]) {
    try { meta = await getJson(w); break; } catch {}
  }
  if (!meta?.authorization_endpoint || !meta?.token_endpoint) throw new Error('Không đọc được cấu hình OAuth của máy chủ.');
  return { resource: prm.resource || mcpUrl, meta };
}

let pendingLogin: { server: http.Server; reject: (e: Error) => void } | null = null;
/** Browser sign-in with PKCE. A loopback listener on 127.0.0.1 receives the code; nothing else is exposed. */
/** Each NEXORA account signs in inside its own window with its own cookie jar (persist:conn-<account>), so two Kling
 *  accounts never share a browser login. `external` uses the default browser instead (one login shared by all). */
export async function mcpConnect(c: McpConnector, a: Account, opts: { external?: boolean } = {}): Promise<void> {
  if (pendingLogin) { pendingLogin.reject(new Error('Đã huỷ để bắt đầu lần đăng nhập mới.')); pendingLogin.server.close(); pendingLogin = null; }
  const { resource, meta } = await discover(c.url);
  const server = http.createServer();
  await new Promise<void>(res => server.listen(0, '127.0.0.1', res));
  const port = (server.address() as any).port; const redirect = `http://127.0.0.1:${port}/callback`;
  try {
    if (!meta.registration_endpoint) throw new Error('Máy chủ không cho đăng ký ứng dụng tự động (thiếu dynamic client registration).');
    const reg = await fetch(meta.registration_endpoint, { method: 'POST', headers: { 'content-type': 'application/json', ...UA() }, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ client_name: 'NEXORA', redirect_uris: [redirect], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', ...(c.scope ? { scope: c.scope } : {}) }) });
    if (!reg.ok) throw new Error(`Đăng ký ứng dụng thất bại (${reg.status}).`);
    const client: any = await reg.json();
    const verifier = b64url(crypto.randomBytes(32)); const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(crypto.randomBytes(16));
    const au = new URL(meta.authorization_endpoint);
    Object.entries({ response_type: 'code', client_id: client.client_id, redirect_uri: redirect, ...(c.scope ? { scope: c.scope } : {}), state, code_challenge: challenge, code_challenge_method: 'S256', resource }).forEach(([k, v]) => au.searchParams.set(k, v as string));
    let win: BrowserWindow | null = null;
    const code = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Hết thời gian chờ đăng nhập (5 phút).')), 5 * 60_000);
      pendingLogin = { server, reject: e => { clearTimeout(timer); reject(e); } };
      server.on('request', (req, res) => {
        const u = new URL(req.url || '/', redirect);
        if (u.pathname !== '/callback') { res.writeHead(404).end(); return; }
        const ok = u.searchParams.get('state') === state && u.searchParams.get('code');
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<html><body style="font-family:-apple-system;background:#111;color:#eee;display:grid;place-items:center;height:90vh"><div><h2>${ok ? 'Đã kết nối với NEXORA' : 'Đăng nhập không thành công'}</h2><p>Bạn có thể đóng tab này và quay lại NEXORA.</p></div></body></html>`);
        clearTimeout(timer);
        if (ok) resolve(u.searchParams.get('code')!); else reject(new Error(u.searchParams.get('error_description') || u.searchParams.get('error') || 'Sai state, đã từ chối.'));
        setTimeout(() => { if (win && !win.isDestroyed()) win.close(); }, 1500);
      });
      if (opts.external) shell.openExternal(au.toString());
      else {
        win = new BrowserWindow({ width: 560, height: 760, title: `Đăng nhập — ${a.label}`, autoHideMenuBar: true, webPreferences: { partition: `persist:conn-${a.id}`, sandbox: true, contextIsolation: true, nodeIntegration: false } });
        win.on('closed', () => { win = null; reject(new Error('Đã đóng cửa sổ đăng nhập.')); });
        win.loadURL(au.toString());
      }
    });
    const tr = await fetch(meta.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...UA() }, signal: AbortSignal.timeout(15000),
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirect, client_id: client.client_id, code_verifier: verifier, resource }) });
    const tj: any = await tr.json().catch(() => ({}));
    if (!tr.ok || !tj.access_token) throw new Error(`Đổi mã đăng nhập thất bại (${tr.status}).`);
    saveTokens(a.id, { access_token: tj.access_token, refresh_token: tj.refresh_token, id_token: tj.id_token, expires_at: tj.expires_in ? now() + tj.expires_in * 1000 : undefined, token_endpoint: meta.token_endpoint, client_id: client.client_id, resource });
    log('info', 'connector connected', a.id, a.provider);
  } finally { server.close(); pendingLogin = null; }
}
const saveTokens = (id: string, t: Tokens) => setSecret(tokKey(id), JSON.stringify(t));
export const mcpConnected = (id: string) => !!getSecret(tokKey(id));
export const mcpDisconnect = (id: string) => { deleteSecret(tokKey(id)); eSession.fromPartition(`persist:conn-${id}`).clearStorageData().catch(() => {}); };

async function accessToken(id: string): Promise<string | null> {
  const raw = getSecret(tokKey(id)); if (!raw) return null;
  const t: Tokens = JSON.parse(raw);
  if (!t.expires_at || t.expires_at - 60_000 > now()) return t.access_token;
  if (!t.refresh_token) return null;
  const r = await fetch(t.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...UA() }, signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: t.client_id, resource: t.resource }) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) return null;
  saveTokens(id, { ...t, access_token: j.access_token, refresh_token: j.refresh_token || t.refresh_token, id_token: j.id_token || t.id_token, expires_at: j.expires_in ? now() + j.expires_in * 1000 : undefined });
  return j.access_token;
}
/** Streamable-HTTP MCP: the reply is either JSON or an SSE stream carrying the JSON-RPC message. */
async function rpc(url: string, token: string, session: string | null, msg: any) {
  const h: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}`, 'mcp-protocol-version': '2025-06-18', ...UA() };
  if (session) h['mcp-session-id'] = session;
  const r = await fetch(url, { method: 'POST', headers: h, body: JSON.stringify(msg), signal: AbortSignal.timeout(30000) });
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error('auth'), { auth: true });
  const sid = r.headers.get('mcp-session-id') || session;
  if (msg.id == null) return { sid, body: null };
  if (!r.ok) throw new Error(`MCP ${r.status}`);
  const text = await r.text();
  let body: any = null;
  if ((r.headers.get('content-type') || '').includes('text/event-stream')) {
    for (const line of text.split('\n')) if (line.startsWith('data:')) { try { const m = JSON.parse(line.slice(5)); if (m.id === msg.id) body = m; } catch {} }
  } else body = JSON.parse(text);
  if (body?.error) throw new Error(body.error.message || 'MCP error');
  return { sid, body: body?.result };
}
async function openMcp(url: string, token: string) {
  const init = await rpc(url, token, null, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'NEXORA', version: '1.0.0' } } });
  await rpc(url, token, init.sid, { jsonrpc: '2.0', method: 'notifications/initialized' });
  let n = 10;
  return {
    tools: async () => ((await rpc(url, token, init.sid, { jsonrpc: '2.0', id: n++, method: 'tools/list' })).body?.tools || []) as any[],
    call: async (name: string) => { const r = await rpc(url, token, init.sid, { jsonrpc: '2.0', id: n++, method: 'tools/call', params: { name, arguments: {} } }); const txt = (r.body?.content || []).find((x: any) => x.type === 'text')?.text; try { return r.body?.structuredContent ?? (txt ? JSON.parse(txt) : null); } catch { return null; } },
  };
}
// Only read-looking tools with no required arguments are ever called automatically.
const noArgs = (t: any) => !(t.inputSchema?.required || []).length;
const WRITE = /(generat|creat|delet|upload|updat|submit|cancel|logout|send|edit|remove|buy|pay|image|video|audio|feedback)/i;
const pickCreditTool = (tools: any[]) => tools.find(t => noArgs(t) && !WRITE.test(t.name) && /(credit|balance|quota|usage|membership|subscription|points)/i.test(t.name))?.name as string | undefined;
const pickWhoTool = (tools: any[]) => tools.find(t => noArgs(t) && /^(who_?am_?i|whoami|get_?me|me|user_?info|get_?(current_?)?user(_?info)?|(get_?)?account_?(info|overview)|get_?account|profile|get_?profile)$/i.test(t.name))?.name as string | undefined;
/** Claims inside a sign-in token (JWT), read only to show which platform account it belongs to. Never logged. */
function jwtClaims(tok?: string): any { try { const p = (tok || '').split('.')[1]; return p ? JSON.parse(Buffer.from(p.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')) : null; } catch { return null; } }

/** Which platform account this sign-in belongs to (shown in NEXORA, used to warn about two NEXORA accounts on one login). */
export async function mcpIdentity(c: McpConnector, a: Account): Promise<{ email?: string; name?: string; id?: string } | null> {
  const token = await accessToken(a.id); if (!token) return null;
  // 1) the sign-in itself: OpenID id_token / JWT access token usually carry the email (scope "openid email")
  try {
    const t: Tokens = JSON.parse(getSecret(tokKey(a.id)) || '{}');
    for (const cl of [jwtClaims(t.id_token), jwtClaims(t.access_token)]) {
      if (cl && (cl.email || cl.preferred_username || cl.name)) return { email: cl.email || (String(cl.preferred_username || '').includes('@') ? cl.preferred_username : undefined), name: cl.name || cl.nickname || cl.preferred_username, id: cl.sub ? String(cl.sub) : undefined };
    }
  } catch {}
  // 2) OpenID userinfo next to the token endpoint (…/token → …/userinfo), asked with the same sign-in
  try {
    const t: Tokens = JSON.parse(getSecret(tokKey(a.id)) || '{}');
    if (t.token_endpoint && /\/token$/.test(t.token_endpoint)) {
      const r = await fetch(t.token_endpoint.replace(/\/token$/, '/userinfo'), { headers: { authorization: `Bearer ${token}`, accept: 'application/json', ...UA() }, signal: AbortSignal.timeout(10000) });
      const u: any = r.ok ? await r.json().catch(() => null) : null;
      if (u && (u.email || u.name || u.preferred_username)) return { email: u.email, name: u.name || u.preferred_username, id: u.sub ? String(u.sub) : undefined };
    }
  } catch {}
  // 3) a read-only "who am I" tool on the platform's MCP
  try {
    const s = await openMcp(c.url, token); const who = pickWhoTool(await s.tools()); if (!who) return null;
    const j = await s.call(who); if (!j) return null;
    const pick = (re: RegExp, avoid?: RegExp) => { const p = findField(j, re, avoid, 'str') || findField(j, re, avoid, 'num'); return p ? String(getPath(j, p)) : undefined; };
    return { email: pick(/e-?mail/i), name: pick(/(nick_?name|user_?name|display_?name|^name$)/i), id: pick(/(user_?id|uid|account_?id|^id$)/i) };
  } catch { return null; }
}
export async function mcpReadCredits(c: McpConnector, a: Account): Promise<CreditReading | { reason: string }> {
  const token = await accessToken(a.id); if (!token) return { reason: 'auth' };
  try {
    const s = await openMcp(c.url, token);
    const list = await s.tools();
    const tool = c.tool || pickCreditTool(list);
    // Connected, but this platform's MCP has no read-only balance tool: keep the sign-in, show no number (never a guess).
    if (!tool) return { left: null, total: null, unit: 'credit', plan: null, extra: { noCreditTool: true } };
    const data = await s.call(tool);
    if (!data) throw new Error('Máy chủ không trả về số liệu credit.');
    return c.parse(data);
  } catch (e: any) { if (e?.auth) return { reason: 'auth' }; throw e; }
}
