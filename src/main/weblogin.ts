// Web sign-in for platforms that have no official API/CLI: each NEXORA account gets its own browser window with its own
// cookie jar (persist:web-<account>), so two ChatGPT accounts never share a login. The user signs in on the platform's
// own page; NEXORA never sees or stores the password. It only checks, inside that account's own cookie jar, whether a
// session cookie exists (and, where the site has a "who am I" endpoint, reads the email shown in the account list).
import { BrowserWindow, session as eSession, shell } from 'electron';
import { q } from './db';
import { log, now, emit } from './core';
import type { Account, ProviderDef } from './accounts';

export type WebAuth = { login: string; host: string; cookie?: RegExp; me?: string };
const part = (id: string) => `persist:web-${id}`;
const wins = new Map<string, BrowserWindow>();
// cookies that every visitor gets (analytics, CDN, consent, CSRF) — never a sign of being signed in
const NOISE = /^(_ga|_gid|_gat|_gcl|_fbp|_fbc|_hj|_clck|_clsk|__cf|cf_|__stripe|ajs_|intercom|optimizely|OptanonConsent|OptanonAlert|AMP_|amp_|mp_|ph_|__hs|hubspot|_uetsid|_uetvid|NID|AEC|__Secure-ENID|csrf|__Host-csrf|_csrf|XSRF|xsrf|oai-did|__cflb|_dd_s|datadome|ARRAffinity|lang|locale|i18n|theme|country|__Host-next-auth\.csrf|next-auth\.csrf|next-auth\.callback|__Secure-next-auth\.callback)/i;
const AUTHISH = /(^|[_.-])(session|sess|auth|token|jwt|sid|sso|access|refresh|logged|user|login|account|clerk|client)/i;

async function cookiesFor(id: string, host: string) {
  const all = await eSession.fromPartition(part(id)).cookies.get({});
  return all.filter(c => (c.domain || '').replace(/^\./, '').endsWith(host) && c.value && c.value.length > 8);
}
function emailIn(j: any, depth = 0): string | null {
  if (!j || depth > 4) return null;
  if (typeof j === 'string') return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(j) ? j : null;
  if (typeof j !== 'object') return null;
  for (const [k, v] of Object.entries(j)) if (/email/i.test(k) && typeof v === 'string' && v.includes('@')) return v;
  for (const v of Object.values(j)) { const e = emailIn(v, depth + 1); if (e) return e; }
  return null;
}

/** Signed in? Looks only at this account's own cookie jar. */
export async function webStatus(a: Account, w: WebAuth): Promise<{ ok: boolean; email: string | null }> {
  const cs = await cookiesFor(a.id, w.host);
  const ok = cs.some(c => (w.cookie ? w.cookie.test(c.name) : AUTHISH.test(c.name) && !NOISE.test(c.name)));
  let email: string | null = null;
  if (ok && w.me) {
    try {
      const r = await eSession.fromPartition(part(a.id)).fetch(w.me, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) } as any);
      if (r.ok) email = emailIn(await r.json().catch(() => null));
    } catch { /* site unreachable: keep cookie-based answer */ }
  }
  return { ok, email };
}

async function sync(a: Account, w: WebAuth) {
  const s = await webStatus(a, w).catch(() => ({ ok: false, email: null }));
  const prev = q.get<Account>('SELECT * FROM accounts WHERE id=?', a.id); if (!prev) return s;
  const state = s.ok ? 'ok' : 'logged_out';
  if (prev.auth_state !== state || (s.email && s.email !== prev.email)) {
    q.run('UPDATE accounts SET auth_state=?, email=COALESCE(?,email), auth_checked_at=?, updated_at=? WHERE id=?', state, s.email, now(), now(), a.id);
    emit('accounts:changed', null);
    if (s.ok && prev.auth_state !== 'ok') { emit('toast', { text: `${a.label}: đã đăng nhập${s.email ? ` (${s.email})` : ''}` }); log('info', 'web login ok', a.id, a.provider); }
  }
  return s;
}

/** Opens (or focuses) this account's own window on the platform. Used both to sign in and to use the site. */
export function openWeb(a: Account, def: ProviderDef, w: WebAuth, target: 'login' | 'home' = 'home') {
  const ex = wins.get(a.id);
  if (ex && !ex.isDestroyed()) { ex.show(); ex.focus(); return; }
  const win = new BrowserWindow({ width: 1240, height: 860, title: `${def.name} — ${a.label}`, autoHideMenuBar: true, backgroundColor: '#111',
    webPreferences: { partition: part(a.id), sandbox: true, contextIsolation: true, nodeIntegration: false } });
  wins.set(a.id, win);
  win.on('page-title-updated', e => { e.preventDefault(); });
  // popups (e.g. "Continue with Microsoft/Apple/Discord") stay in the same cookie jar
  win.webContents.setWindowOpenHandler(({ url }) => /^https?:/i.test(url) ? { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { partition: part(a.id), sandbox: true, contextIsolation: true, nodeIntegration: false } } } : { action: 'deny' });
  const tick = () => { if (!win.isDestroyed()) sync(a, w); };
  win.webContents.on('did-navigate', tick); win.webContents.on('did-navigate-in-page', tick);
  const iv = setInterval(tick, 4000);
  win.on('closed', () => { clearInterval(iv); wins.delete(a.id); sync(a, w); });
  win.loadURL(target === 'login' ? w.login : def.website).catch(e => log('warn', 'web window load failed', a.provider, String(e).slice(0, 120)));
}
export const webCheck = (a: Account, w: WebAuth) => sync(a, w);
/** Signs this account out of the site inside NEXORA only (clears its own cookie jar). Other accounts are untouched. */
export async function webLogout(a: Account) {
  const win = wins.get(a.id); if (win && !win.isDestroyed()) win.close();
  await eSession.fromPartition(part(a.id)).clearStorageData();
  q.run("UPDATE accounts SET auth_state='logged_out', auth_checked_at=?, updated_at=? WHERE id=?", now(), now(), a.id);
  emit('accounts:changed', null);
}
export const openInBrowser = (url: string) => shell.openExternal(url);
