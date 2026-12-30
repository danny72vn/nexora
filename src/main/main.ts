// NEXORA main process.
import { initBuddy, setBuddy, buddyOn } from './buddy';
import { IS_WIN, openTerminal, userShell } from './plat';
import { providerLogo, ensureProviderLogo } from './sitelogo';
import { app, BrowserWindow, ipcMain, dialog, shell, protocol, net, nativeTheme, Menu, clipboard, session } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dataDir, sub, log, emit, now, uid } from './core';
import { openDb, q, getSetting, setSetting, backupNow, listBackups, restoreBackup, autoBackupIfDue, integrityCheck, closeDb, DB_FILE } from './db';
import { loadLoginEnv, detectCli, run, cleanEnv } from './shellenv';
import * as acc from './accounts';
import * as store from './store';
import * as tts from './tts';
import { live, decideApproval, pendingApprovals, getRawLog, reapIdle, runningCount, cancelApprovalsFor } from './sessions';
import { getClaudeSession, claudeControlProbe } from './claude';
import { getCodexSession, codexServer, stopAllCodex, reapCodexServers } from './codex';
import { hydrate, indexAll } from './history';
import { scanTokens, tokenStats } from './tokens';
import * as notes from './notes';
import * as voice from './voice';
import { bridge } from './nexoraTools';
import { startGate, stopGate } from './gate';
import * as usage from './usage';
import { mcpConnect, mcpDisconnect, mcpIdentity, discover, cliOpenLogin, cliProfile } from './connectors';
import * as ext from './extensions';
import * as repos from './repos';
import { sysStats } from './sysinfo';
import * as cloud from './cloud';
import * as upstream from './upstream';
import * as news from './news';
import * as videos from './videos';
import * as weblogin from './weblogin';
import { showPopup } from './popup';
import { makeHandoff } from './handoff';
import type { Conversation } from '../shared/types';
let lastFeedback = 0;
// Feedback to the author goes into the private Supabase table public.feedback (only admins can read it).
// It used to go through FormSubmit, which rejects anything not sent from a web page — nothing ever arrived.
// A network error returns ok:false and the caller queues it for retry. Old queued FormSubmit items are mapped over;
// the e-mail copies of Community “Góp ý” posts are dropped (the post itself is already stored in Community).
async function postFeedback(body: any): Promise<{ ok: boolean; activation: boolean; message: string }> {
  if (body?.title !== undefined && !body?.contact) return { ok: true, activation: false, message: '' };
  try {
    await cloud.sendFeedback({ message: String(body.message || ''), contact: body.contact && body.contact !== '(không để lại)' ? body.contact : undefined, version: body.version, language: body.language, platform: body.platform, source: 'app' });
    log('info', 'feedback', 'sent'); return { ok: true, activation: false, message: '' };
  } catch (e) { log('warn', 'feedback', 'not sent', String(e).slice(0, 120)); return { ok: false, activation: false, message: String(e) }; }
}
async function flushFeedback() {
  const box = getSetting<any[]>('feedbackOutbox', []); if (!box.length) return;
  const left: any[] = [];
  for (const b of box) { const r = await postFeedback(b); if (!r.ok) left.push(b); if (!r.ok && !r.activation) { left.push(...box.slice(box.indexOf(b) + 1)); break; } }
  setSetting('feedbackOutbox', left);
}


const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.setName('NEXORA');
// Cap Chromium's HTTP cache (video thumbnails, avatars, feed images) at 64 MB instead of the default ~10% of free disk
app.commandLine.appendSwitch('disk-cache-size', String(64 * 1024 * 1024));
app.setAboutPanelOptions({ applicationName: 'NEXORA', copyright: '© Hoang Duc Anh (Danny)', credits: 'AI Workspace & Monitor — author: Hoang Duc Anh (Danny) · anhhd72@gmail.com' });
protocol.registerSchemesAsPrivileged([{ scheme: 'nexora-file', privileges: { standard: false, secure: true, supportFetchAPI: true, stream: true, bypassCSP: false } }]);

let win: BrowserWindow | null = null;
// Launch splash: a small centered window plays the logo intro while the app loads; the full window
// appears only once it is ready and the intro has finished (or the user clicked to skip).
let splash: BrowserWindow | null = null; let mainReady = false; let splashDone = false;
function showMain() {
  if (win && !win.isDestroyed()) { if (!win.isVisible()) win.show(); win.focus(); }
  if (splash && !splash.isDestroyed()) splash.close();
  splash = null;
}
function createSplash() {
  splash = new BrowserWindow({
    width: 760, height: 480, frame: false, transparent: false, roundedCorners: false, resizable: false, maximizable: false, fullscreenable: false, show: false, center: true, hasShadow: false,
    backgroundColor: '#090a14', title: 'NEXORA',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, spellcheck: false },
  });
  splash.loadFile(path.join(__dirname, 'renderer', 'index.html'), { hash: 'splash' });
  splash.once('ready-to-show', () => splash?.show());
  splash.on('closed', () => { splash = null; if (!splashDone) { splashDone = true; showMain(); } });
  setTimeout(() => { if (!splashDone) { splashDone = true; showMain(); } }, 30000); // never get stuck behind the splash
}
const modelCache = new Map<string, { at: number; list: any[] }>(); // refreshed after 30 min: the CLIs update themselves and add models

function createWindow() {
  const b = getSetting<{ x?: number; y?: number; width: number; height: number }>('windowBounds', { width: 1440, height: 900 });
  win = new BrowserWindow({
    ...b, minWidth: 900, minHeight: 600, show: false, title: 'NEXORA',
    ...(IS_WIN
      ? { titleBarStyle: 'hidden' as const, titleBarOverlay: { color: nativeTheme.shouldUseDarkColors ? '#1a1b1e' : '#fafafa', symbolColor: nativeTheme.shouldUseDarkColors ? '#c9ccd4' : '#333', height: 47 } }
      : { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 14, y: 16 } }),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#151618' : '#f6f6f7',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, spellcheck: false, plugins: true },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  const useSplash = !process.env.NEXORA_CAPTURE && !getSetting<any>('ui', {})?.introOff;
  if (useSplash) createSplash(); else splashDone = true;
  win.once('ready-to-show', () => { if (!useSplash) win?.show(); });
  // Test hook: NEXORA_CAPTURE=/path.png saves a screenshot of the window after startup (used by scripts/selftest).
  if (process.env.NEXORA_CAPTURE) {
    win.webContents.on('console-message', (e: any) => { if (e.level === 'error' || e.level === 3) log('error', 'renderer console', e.message); });
    const shots = process.env.NEXORA_CAPTURE.split(',');
    win.webContents.once('did-finish-load', async () => {
      for (const [i, f] of shots.entries()) {
        await new Promise(r => setTimeout(r, Number(process.env.NEXORA_CAPTURE_DELAY || 9000) * (i ? 0.5 : 1)));
        if (process.env.NEXORA_CAPTURE_JS) await win!.webContents.executeJavaScript(process.env.NEXORA_CAPTURE_JS.split('#NEXT#')[i] || '0').then(r => log('info', 'capture js result', r), e => log('error', 'capture js failed', String(e)));
        await new Promise(r => setTimeout(r, 1500));
        const img = await win!.webContents.capturePage(); fs.writeFileSync(f, img.toPNG());
      }
      if (process.env.NEXORA_CAPTURE_QUIT) { quitting = true; app.exit(0); }
    });
  }
  const saveBounds = () => { if (win && !win.isMinimized() && !win.isFullScreen()) setSetting('windowBounds', win.getBounds()); };
  win.on('resize', debounce(saveBounds, 500)); win.on('move', debounce(saveBounds, 500));
  // Renderer can never navigate away or open windows; http(s) links go to the default browser.
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://')) { e.preventDefault(); openExternal(url); } });
  win.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  win.on('closed', () => { win = null; if (IS_WIN) app.quit(); }); // Windows has no Dock to reopen from: closing the window quits (running chats are guarded in before-quit)
}
function debounce<T extends (...a: any[]) => void>(fn: T, ms: number) { let t: NodeJS.Timeout | null = null; return (...a: any[]) => { if (t) clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function openExternal(url: string) { if (/^https?:\/\//i.test(url)) shell.openExternal(url); }

// ---- file access policy for previews: only artifacts, conversation workspaces, project folders and attachments ----
function allowedPath(p: string): boolean {
  const r = path.resolve(p);
  if (q.get('SELECT 1 FROM artifacts WHERE path=?', r)) return true;
  const roots = [...q.all<{ p: string }>('SELECT DISTINCT cwd p FROM conversations WHERE cwd IS NOT NULL'), ...q.all<{ p: string }>('SELECT path p FROM projects WHERE path IS NOT NULL')].map(x => x.p);
  if (roots.some(root => r === root || r.startsWith(root + path.sep))) return true;
  if (r.startsWith(path.resolve(notes.notesDir()) + path.sep)) return true;
  if (r.startsWith(sub('pastes') + path.sep)) return true; // images the user pasted into the composer
  return attachmentAllow.has(r);
}
const attachmentAllow = new Set<string>();
function boardAssets(paths: string[]) {
  const home = os.homedir(); const out: any[] = [];
  for (const raw of (paths || []).slice(0, 60)) {
    const abs = path.resolve(String(raw || ''));
    // only the user's own files: under home or an external volume, never hidden folders / keychains / NEXORA's own data
    if (!(abs.startsWith(home + path.sep) || abs.startsWith('/Volumes/'))) continue;
    if (/[\\/]\.[^\\/]/.test(abs.slice(home.length)) || abs.includes('/Library/Keychains') || abs.startsWith(dataDir())) continue;
    let st: fs.Stats; try { st = fs.statSync(abs); } catch { continue; }
    const ext = path.extname(abs).slice(1).toLowerCase();
    const kind = st.isDirectory() ? 'dir' : /^(png|jpe?g|gif|webp|heic|bmp|svg)$/.test(ext) ? 'image' : /^(mp4|mov|m4v|webm)$/.test(ext) ? 'video' : /^(mp3|wav|m4a|aac|ogg)$/.test(ext) ? 'audio' : 'file';
    attachmentAllow.add(abs); out.push({ path: abs, name: path.basename(abs), kind, size: st.isDirectory() ? 0 : st.size });
  }
  return out;
}

function findBelow(base: string, rel: string): string | null {
  const hits: { p: string; t: number }[] = [];
  const subdirs = (d: string) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(x => x.isDirectory() && !x.name.startsWith('.') && x.name !== 'node_modules').slice(0, 200).map(x => path.join(d, x.name)); } catch { return []; } };
  for (const d1 of subdirs(base)) {
    for (const d of [d1, ...subdirs(d1)]) { const p = path.join(d, rel); try { hits.push({ p, t: fs.statSync(p).mtimeMs }); } catch {} }
  }
  return hits.sort((a, b) => b.t - a.t)[0]?.p || null;
}
function convSession(c: Conversation) { return c.provider === 'claude' ? getClaudeSession(c.id) : getCodexSession(c.id); }

function listConvs(f: { accountIds?: string[]; provider?: string; projectId?: string; archived?: boolean; limit?: number } = {}) {
  const where = ['archived=?']; const p: any[] = [f.archived ? 1 : 0];
  if (f.accountIds?.length) { where.push(`account_id IN (${f.accountIds.map(() => '?').join(',')})`); p.push(...f.accountIds); }
  if (f.provider) { where.push('provider=?'); p.push(f.provider); }
  if (f.projectId) { where.push('project_id=?'); p.push(f.projectId); }
  return q.all(`SELECT id,provider,account_id,source,session_id,title,preview,cwd,project_id,model,effort,permission_mode,pinned,archived,saved,state,created_at,updated_at
                FROM conversations WHERE ${where.join(' AND ')} ORDER BY pinned DESC, updated_at DESC LIMIT ?`, ...p, f.limit || 5000);
}

function accountsView() {
  return acc.listAccounts().map(a => ({ ...a, config_dir_effective: a.provider === 'claude' || a.provider === 'codex' ? acc.effectiveConfigDir(a) : null, usage: usage.usageFor(a), hasApiKey: acc.hasSecret(`${a.id}:apiKey`), hasOauth: acc.hasSecret(`${a.id}:oauth`), cliProfile: acc.providerDef(a.provider)?.connector?.type === 'cli' ? cliProfile(a) : null }));
}

async function models(accountId: string) {
  const hit = modelCache.get(accountId); if (hit && Date.now() - hit.at < 30 * 60e3) return hit.list;
  const a = acc.getAccount(accountId)!;
  let list: any[] = [];
  if (a.provider === 'claude') {
    const r = await claudeControlProbe(a, { usage: true });
    usage.ingestClaudeUsage(a.id, r.usage);
    list = (r.models || []).map((m: any) => ({ id: m.value, name: m.displayName || m.value, description: m.description, efforts: m.supportedEffortLevels || [] }));
  } else if (a.provider === 'codex') {
    const s = await codexServer(accountId);
    const r = await s.request('model/list', {});
    list = (r.data || []).filter((m: any) => !m.hidden).map((m: any) => ({ id: m.model || m.id, name: m.displayName, description: m.description, efforts: (m.supportedReasoningEfforts || []).map((e: any) => e.reasoningEffort ?? e), defaultEffort: m.defaultReasoningEffort, isDefault: m.isDefault }));
  }
  if (list.length) modelCache.set(accountId, { at: Date.now(), list });
  return list;
}

const devProcs = new Map<string, ReturnType<typeof spawn>>();

// Whitelisted IPC surface. The renderer only gets these methods.
// ── Live follow of the open local (claude-local / codex-local) conversation ──
// Reads only; the CLI's own files are never written. Polls the file's mtime and re-imports at most every ~3 s.
let watched: { id: string; file: string } | null = null;
let reloading = false, reloadPending = false;
async function reloadWatched() {
  const w = watched; if (!w) return;
  if (reloading) { reloadPending = true; return; }
  reloading = true;
  try {
    if (!live.get(w.id)?.busy()) {
      const t0 = Date.now();
      await hydrate(w.id, true);
      if (watched?.id === w.id) emit('conv:reloaded', { convId: w.id, ...store.loadItems(w.id) });
      log('info', 'live reload', w.id, `${Date.now() - t0}ms`);
    }
  } catch (e) { log('warn', 'live reload failed', w.id, String(e)); }
  finally {
    reloading = false;
    if (reloadPending) { reloadPending = false; setTimeout(() => reloadWatched().catch(() => {}), 3000); }
  }
}
function watchConv(id: string | null) {
  if (watched && watched.id === id) return true;
  if (watched) { fs.unwatchFile(watched.file); watched = null; }
  const c = id ? store.getConv(id) : null;
  if (!c || c.source === 'nexora' || !c.native_path || !fs.existsSync(c.native_path)) return false;
  watched = { id: c.id, file: c.native_path };
  fs.watchFile(c.native_path, { interval: 3000 }, (cur, prev) => { if (cur.mtimeMs !== prev.mtimeMs || cur.size !== prev.size) reloadWatched().catch(() => {}); });
  return true;
}

// ---- today's activity counters (counts only; shared with the admin only if the member opts in) ----
let counters: { day: string; ai_msgs: number; convs: number; providers: Record<string, number> } | null = null;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function daily() { counters ||= getSetting('stats.today', { day: '', ai_msgs: 0, convs: 0, providers: {} }); const d = today(); if (counters!.day !== d) counters = { day: d, ai_msgs: 0, convs: 0, providers: {} }; return counters!; }
function bump(k: 'ai_msgs' | 'convs', prov?: string) { const c = daily(); c[k]++; if (prov && k === 'ai_msgs') c.providers[prov] = (c.providers[prov] || 0) + 1; try { setSetting('stats.today', c); } catch { /* */ } }
const api: Record<string, (...a: any[]) => any> = {
  'app.info': async () => ({ version: app.getVersion(), electron: process.versions.electron, node: process.versions.node, dataDir: dataDir(), dbFile: DB_FILE(), platform: `${process.platform} ${process.arch}`, claude: await detectCli('claude'), codex: await detectCli('codex'), running: runningCount() }),
  'cli.detect': async (force = true) => ({ claude: await detectCli('claude', force), codex: await detectCli('codex', force) }),
  'cli.setPath': async (name: 'claude' | 'codex', p: string | null) => { setSetting(`cli.${name}.path`, p); return detectCli(name, true); },
  'settings.get': (k: string, d: any) => getSetting(k, d),
  'settings.set': (k: string, v: any) => { setSetting(k, v); if (k === 'theme') nativeTheme.themeSource = v; return true; },

  'providers.list': () => acc.allProviders().map(({ connector, web, ...p }) => ({ ...p, connectorType: connector?.type ?? null, web: !!web, logo: p.custom ? providerLogo(p.id) : null })),
  'providers.custom': () => acc.customProviders(),
  /** Add / edit a platform the user defines (name, links, and optionally its official MCP server for credits). */
  'providers.saveCustom': (c: acc.CustomProvider) => {
    const name = String(c.name || '').trim(); if (!name) throw new Error('Cần tên nền tảng.');
    const http = (u?: string) => !u || /^https?:\/\//i.test(u);
    if (!http(c.website) || !http(c.manage)) throw new Error('Link website phải bắt đầu bằng https://');
    if (c.type === 'mcp' && !/^https:\/\//i.test(c.url || '')) throw new Error('Địa chỉ MCP phải là https://…');
    const list = acc.customProviders();
    const id = c.id && list.some(x => x.id === c.id) ? c.id : `x_${name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '').slice(0, 16) || 'tool'}_${Math.random().toString(36).slice(2, 6)}`;
    const clean: acc.CustomProvider = { id, name, kind: c.kind || 'media', color: c.color, website: c.website || '', manage: c.manage || undefined, type: c.type === 'mcp' ? 'mcp' : 'manual',
      ...(c.type === 'mcp' ? { url: c.url, scope: c.scope?.trim() || undefined, tool: c.tool?.trim() || undefined, leftPath: c.leftPath?.trim() || undefined, totalPath: c.totalPath?.trim() || undefined, planPath: c.planPath?.trim() || undefined, unit: c.unit?.trim() || undefined } : {}) };
    const prev = list.find(x => x.id === id);
    setSetting('customProviders', [...list.filter(x => x.id !== id), clean]);
    acc.ensureSystemAccounts(); emit('accounts:changed', null);
    ensureProviderLogo(id, clean.website, prev?.website !== clean.website).then(ok => { if (ok) emit('accounts:changed', null); });
    return clean;
  },
  'providers.removeCustom': (id: string) => {
    if (q.get('SELECT 1 FROM accounts WHERE provider=?', id)) throw new Error('Còn tài khoản dùng nền tảng này — xoá các tài khoản đó trước.');
    setSetting('customProviders', acc.customProviders().filter(x => x.id !== id)); setSetting(`providerLogo.${id}`, null); emit('accounts:changed', null); return true;
  },
  /** Check an MCP address before saving: does it support the OAuth sign-in NEXORA uses? */
  'providers.testMcp': async (url: string) => {
    if (!/^https:\/\//i.test(url || '')) throw new Error('Địa chỉ MCP phải là https://…');
    const { meta } = await discover(url);
    return { ok: true, issuer: meta.issuer || new URL(meta.authorization_endpoint).origin, dcr: !!meta.registration_endpoint };
  },
  'accounts.list': () => accountsView(),
  'accounts.create': (input: any) => acc.createAccount(input),
  'accounts.update': (id: string, patch: any) => acc.updateAccount(id, patch),
  'accounts.remove': (id: string, purge: boolean) => { for (const [cid, s] of live) if (store.getConv(cid)?.account_id === id) { s.close(); live.delete(cid); } acc.removeAccount(id, purge); },
  'accounts.setDefault': (id: string) => acc.setDefaultAccount(id),
  'accounts.checkAuth': (id: string) => acc.checkAuth(acc.getAccount(id)!),
  'accounts.openLogin': (id: string) => acc.openLogin(acc.getAccount(id)!),
  'accounts.isolation': () => acc.isolationReport(),
  /** Web platforms: open this account's own window (sign in, or just use the site with this account). */
  'accounts.web': (id: string, target: 'login' | 'home' = 'home') => { const a = acc.getAccount(id)!; const d = acc.providerDef(a.provider)!; if (!d.web) { openExternal(d.website); return false; } weblogin.openWeb(a, d, d.web, target); return true; },
  'accounts.webLogout': (id: string) => weblogin.webLogout(acc.getAccount(id)!),
  /** Connect a credit source: browser OAuth for MCP platforms, Terminal login for CLI platforms. */
  'accounts.connect': async (id: string, opts: { external?: boolean } = {}) => {
    const a = acc.getAccount(id)!; const c = acc.providerDef(a.provider)?.connector; if (!c) throw new Error('Nền tảng này chưa có nguồn chính thức.');
    if (c.type === 'mcp') {
      await mcpConnect(c, a, opts);
      let warn: string | null = null;
      const who = await mcpIdentity(c, a);
      if (who && (who.email || who.name || who.id)) {
        const key = who.id || who.email || who.name!;
        setSetting(`connector.identity.${id}`, key);
        q.run('UPDATE accounts SET email=? WHERE id=?', who.email || who.name || null, id);
        const dup = acc.listAccounts().find(x => x.id !== id && x.provider === a.provider && getSetting<string | null>(`connector.identity.${x.id}`, null) === key);
        if (dup) warn = `Tài khoản này đăng nhập cùng một tài khoản ${acc.providerDef(a.provider)?.name} với "${dup.label}". Bấm Ngắt kết nối rồi Kết nối lại và đăng nhập tài khoản khác.`;
      }
      const r: any = await usage.refreshAccount(id);
      return { ...r, warn };
    }
    await cliOpenLogin(c, a); return { ok: true, terminal: true };
  },
  'accounts.disconnect': (id: string) => { mcpDisconnect(id); setSetting(`connector.identity.${id}`, null); q.run("UPDATE accounts SET auth_state='logged_out' WHERE id=?", id); emit('accounts:changed', null); return true; },
  'accounts.setApiKey': (id: string, key: string | null) => { if (key) acc.setSecret(`${id}:apiKey`, key); else acc.deleteSecret(`${id}:apiKey`); emit('accounts:changed', null); return true; },
  'accounts.models': (id: string, force = false) => { if (force) modelCache.delete(id); return models(id); },

  // Home overview: plain counts from NEXORA's own index (no network, nothing estimated).
  'home.stats': () => {
    const day = 86400_000; const t0 = new Date(); t0.setHours(0, 0, 0, 0); const today = t0.getTime();
    const since = today - 13 * day;
    const rows = q.all<{ provider: string; created_at: number }>('SELECT provider, created_at FROM conversations WHERE archived=0 AND created_at>=?', since);
    const days = Array.from({ length: 14 }, (_, i) => ({ day: since + i * day, claude: 0, codex: 0 }));
    for (const r of rows) { const i = Math.floor((r.created_at - since) / day); if (days[i] && (r.provider === 'claude' || r.provider === 'codex')) days[i][r.provider as 'claude' | 'codex']++; }
    const perAcc = q.all<{ account_id: string; total: number; week: number; last: number }>('SELECT account_id, COUNT(*) total, SUM(updated_at>=?) week, MAX(updated_at) last FROM conversations WHERE archived=0 GROUP BY account_id', today - 6 * day);
    const folders = q.all<{ cwd: string; n: number; last: number }>("SELECT cwd, COUNT(*) n, MAX(updated_at) last FROM conversations WHERE archived=0 AND cwd IS NOT NULL AND updated_at>=? AND cwd NOT LIKE '%/scratch-workspaces/%' AND cwd NOT LIKE '/tmp/%' AND cwd NOT LIKE '/private/tmp/%' GROUP BY cwd ORDER BY n DESC, last DESC LIMIT 6", today - 29 * day);
    const one = (sql: string, ...a: any[]) => (q.get<{ n: number }>(sql, ...a)?.n ?? 0);
    return {
      days, perAcc, folders,
      totals: {
        convs: one('SELECT COUNT(*) n FROM conversations WHERE archived=0'),
        today: one('SELECT COUNT(*) n FROM conversations WHERE archived=0 AND updated_at>=?', today),
        week: one('SELECT COUNT(*) n FROM conversations WHERE archived=0 AND updated_at>=?', today - 6 * day),
        artifacts: one('SELECT COUNT(*) n FROM artifacts'),
        artifactsWeek: one('SELECT COUNT(*) n FROM artifacts WHERE created_at>=?', today - 6 * day),
        unread: one('SELECT COUNT(*) n FROM notifications WHERE read=0'),
        approvals: pendingApprovals().length,
      },
    };
  },
  'tokens.stats': () => tokenStats(),
  'tokens.rescan': async () => { await scanTokens(); return tokenStats(); },
  // Money: only what the user records (NEXORA cannot see invoices). A monthly entry repeats on the same day each month.
  'payments.list': () => q.all('SELECT * FROM payments ORDER BY date DESC'),
  'payments.save': (p: { id?: string; account_id?: string | null; label: string; amount: number; date: number; monthly?: boolean; end_date?: number | null; note?: string }) => {
    const amount = Number(p.amount); if (!p.label?.trim() || !(amount > 0) || !p.date) throw new Error('Cần tên, số tiền > 0 và ngày.');
    const id = p.id || uid('pay_');
    q.run(`INSERT INTO payments(id,account_id,label,amount,currency,date,monthly,end_date,note,created_at) VALUES(?,?,?,?, 'USD',?,?,?,?,?)
           ON CONFLICT(id) DO UPDATE SET account_id=excluded.account_id,label=excluded.label,amount=excluded.amount,date=excluded.date,monthly=excluded.monthly,end_date=excluded.end_date,note=excluded.note`,
      id, p.account_id || null, p.label.trim(), amount, p.date, p.monthly ? 1 : 0, p.end_date || null, p.note || null, now());
    emit('usage:changed', {}); return id;
  },
  'payments.remove': (id: string) => { q.run('DELETE FROM payments WHERE id=?', id); emit('usage:changed', {}); return true; },
  'payments.stats': () => {
    const rows = q.all<any>('SELECT * FROM payments');
    const t = new Date(); const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const byMonth = new Map<string, number>(); const byAcc = new Map<string, number>();
    for (const p of rows) {
      const start = new Date(p.date); const end = p.end_date ? new Date(Math.min(p.end_date, +t)) : t;
      for (let i = 0; ; i++) {
        const d = new Date(start.getFullYear(), start.getMonth() + i, Math.min(start.getDate(), 28));
        if (i > 0 && (!p.monthly || d > end)) break;
        if (d > t) break;
        byMonth.set(ym(d), (byMonth.get(ym(d)) || 0) + p.amount);
        const k = p.account_id || p.label; byAcc.set(k, (byAcc.get(k) || 0) + p.amount);
        if (i > 600) break;
      }
    }
    const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(t.getFullYear(), t.getMonth() - 11 + i, 1); return { month: ym(d), amount: byMonth.get(ym(d)) || 0 }; });
    const y = String(t.getFullYear());
    return {
      months, thisMonth: byMonth.get(ym(t)) || 0,
      thisYear: [...byMonth].filter(([k]) => k.startsWith(y)).reduce((a, [, v]) => a + v, 0),
      lastYear: [...byMonth].filter(([k]) => k.startsWith(String(t.getFullYear() - 1))).reduce((a, [, v]) => a + v, 0),
      total: [...byMonth.values()].reduce((a, v) => a + v, 0),
      monthlyNow: rows.filter(p => p.monthly && (!p.end_date || p.end_date > +t)).reduce((a, p) => a + p.amount, 0),
      byAccount: [...byAcc].map(([k, v]) => ({ key: k, amount: v })).sort((a, b) => b.amount - a.amount),
      count: rows.length,
    };
  },
  'notes.dir': () => notes.notesDir(),
  'notes.pickDir': async () => { const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'createDirectory'], title: 'Chọn thư mục Sổ tay (vd. trong vault Obsidian)' }); if (r.canceled) return null; notes.setNotesDir(r.filePaths[0]); return r.filePaths[0]; },
  'notes.list': () => notes.listNotes(),
  'notes.save': (n: any) => notes.saveNote(n),
  'notes.trash': (p: string) => notes.trashNote(p),
  'notes.reveal': () => { fs.mkdirSync(notes.notesDir(), { recursive: true }); shell.openPath(notes.notesDir()); },
  'media.folders': () => {
    const rows = q.all<{ p: string; last: number; n: number }>("SELECT cwd p, MAX(updated_at) last, COUNT(*) n FROM conversations WHERE cwd IS NOT NULL AND cwd NOT LIKE '%/scratch-workspaces/%' AND cwd NOT LIKE '/tmp/%' AND cwd NOT LIKE '/private/tmp/%' GROUP BY cwd ORDER BY last DESC");
    const proj = q.all<{ p: string; last: number }>('SELECT path p, updated_at last FROM projects WHERE path IS NOT NULL');
    const home = app.getPath('home'); const seen = new Set<string>(); const out: { path: string; last: number; convs: number }[] = [];
    for (const r of [...proj.map(x => ({ ...x, n: 0 })), ...rows]) if (r.p !== home && !seen.has(r.p) && fs.existsSync(r.p)) { seen.add(r.p); out.push({ path: r.p, last: r.last, convs: r.n }); }
    return out.sort((a, b) => b.last - a.last);
  },
  'media.scan': (dir: string) => {
    if (!allowedPath(dir)) throw new Error('Thư mục này chưa gắn với dự án hay cuộc trò chuyện nào.');
    const files = notes.scanMedia(dir);
    const made = new Map(q.all<{ path: string; conversation_id: string | null }>('SELECT path, conversation_id FROM artifacts WHERE path LIKE ?', dir + '%').map(a => [a.path, a.conversation_id]));
    return files.map(f => ({ ...f, convId: made.get(f.path) || null }));
  },
  'convs.list': (f: any) => listConvs(f),
  'convs.get': (id: string) => store.getConv(id),
  /** Out of quota: write HANDOFF.md + transcript + used skills into the project's handoff/ folder for the next account. */
  'convs.handoff': (id: string, targetAccountId: string, opt: any = {}) => makeHandoff(id, targetAccountId, opt),
  /** Test hook (capture runs only): show the corner pop-up. */
  'nexo.desk': (on?: boolean) => { if (typeof on === 'boolean') setBuddy(on); return buddyOn(); },
  'app.testPopup': () => { if (process.env.NEXORA_CAPTURE) showPopup({ title: 'Claude Code đã hoàn thành', body: 'Task - Script - Edit · 07/12', kind: 'done' }); return !!process.env.NEXORA_CAPTURE; },
  'shell.reveal': (p: string) => shell.showItemInFolder(p),
  'convs.create': (o: { provider: 'claude' | 'codex'; accountId: string; cwd?: string; model?: string; effort?: string; permissionMode?: string; projectId?: string }) => { bump('convs');
    const cwd = o.cwd || (o.projectId ? q.get<{ path: string }>('SELECT path FROM projects WHERE id=?', o.projectId)?.path : null) || getSetting<string | null>('defaultCwd', null) || app.getPath('home');
    return store.createConv({ provider: o.provider, account_id: o.accountId, source: 'nexora', cwd, model: o.model || null, effort: o.effort || null, permission_mode: o.permissionMode || (o.provider === 'claude' ? 'default' : 'config'), project_id: o.projectId || store.projectForPath(cwd) });
  },
  'convs.open': async (id: string) => {
    const c = store.getConv(id); if (!c) throw new Error('Không tìm thấy cuộc trò chuyện');
    let hydrateError: string | null = null;
    if (c.source !== 'nexora' || !q.get('SELECT 1 FROM messages WHERE conversation_id=? LIMIT 1', id)) {
      try { await hydrate(id); } catch (e: any) { hydrateError = e?.message || String(e); }
    }
    const s = live.get(id);
    return { conv: store.getConv(id), ...store.loadItems(id), approvals: pendingApprovals(id), busy: s?.busy() ?? false, bg: (s as any)?.bgTasks?.() || [], hydrateError };
  },
  'convs.reload': async (id: string) => { await hydrate(id, true); return store.loadItems(id); },
  /** Live view of a Claude/Codex session that runs outside NEXORA (terminal, Claude app): follow its history file. */
  'convs.watch': (id: string | null) => watchConv(id),
  'convs.more': (id: string, beforeSeq: number) => store.loadItems(id, 300, beforeSeq),
  /** Cmd+V of an image (screenshot) into the composer: keep it as a file NEXORA owns so the CLI can read it. */
  /** Image on the system clipboard that the web paste event did not expose as a file (copied from Preview, Slack, a browser…). */
  'clipboard.pasteImage': async () => {
    for (const it of await clipboard.read()) {
      const mime = it.types.find(t => /^image\/(png|jpeg|gif|webp)$/.test(t)); if (!mime) continue;
      const blob = await it.getType(mime) as Blob;
      return api['file.savePaste'](new Uint8Array(await blob.arrayBuffer()), mime);
    }
    return null;
  },
  'file.savePaste': (bytes: Uint8Array, mime: string) => {
    if (!bytes || bytes.byteLength > 40 * 1024 * 1024) throw new Error('Ảnh quá lớn (tối đa 40 MB).');
    const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' } as Record<string, string>)[mime] || 'png';
    const d = new Date(); const pad = (n: number) => String(n).padStart(2, '0');
    const name = `Ảnh dán ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}${uid('_').slice(-4)}.${ext}`;
    const p = path.join(sub('pastes'), name);
    fs.writeFileSync(p, Buffer.from(bytes)); attachmentAllow.add(p);
    return { path: p, name };
  },
  'convs.send': async (id: string, text: string, attachments: { path: string; name: string }[] = [], opts: any = {}) => {
    const c = store.getConv(id)!; bump('ai_msgs', c?.provider);
    const a = acc.getAccount(c.account_id);
    if (!a) throw new Error('Tài khoản của cuộc trò chuyện này đã bị xoá khỏi NEXORA.');
    if (a.auth_state === 'logged_out') throw new Error(`${a.label} chưa đăng nhập. Mở Tài khoản → Đăng nhập.`);
    for (const at of attachments) attachmentAllow.add(path.resolve(at.path));
    await convSession(c).send(text, attachments, opts);
    return true;
  },
  'convs.stop': async (id: string) => { const s = live.get(id); if (s) await s.interrupt(); else cancelApprovalsFor(id); return true; },
  'convs.setOpts': async (id: string, o: { model?: string | null; effort?: string | null; permissionMode?: string }) => {
    const s = live.get(id);
    if (o.model !== undefined) { store.patchConv(id, { model: o.model }); await s?.setModel?.(o.model); }
    if (o.effort !== undefined) { store.patchConv(id, { effort: o.effort }); await s?.setEffort?.(o.effort); }
    if (o.permissionMode) { store.patchConv(id, { permission_mode: o.permissionMode }); await s?.setPermissionMode?.(o.permissionMode); }
    return store.getConv(id);
  },
  'convs.setCwd': (id: string, cwd: string) => { const s = live.get(id); if (s?.busy()) throw new Error('Đang chạy, không đổi workspace.'); s?.close(); live.delete(id); store.patchConv(id, { cwd, project_id: store.projectForPath(cwd) }); return store.getConv(id); },
  'convs.rename': (id: string, title: string) => store.patchConv(id, { title, title_auto: 0 }),
  'convs.pin': (id: string, v: boolean) => store.patchConv(id, { pinned: v ? 1 : 0 }),
  'convs.save': (id: string, v: boolean) => store.patchConv(id, { saved: v ? 1 : 0 }),
  'convs.archive': (id: string, v: boolean) => store.patchConv(id, { archived: v ? 1 : 0 }),
  'convs.setProject': (id: string, pid: string | null) => store.patchConv(id, { project_id: pid }),
  /** Deletes NEXORA's copy/index only. Native CLI transcripts are never deleted from here. */
  'convs.delete': async (id: string, o: { trashNative?: boolean } = {}) => {
    const s = live.get(id); s?.close(); live.delete(id);
    const c = store.getConv(id);
    if (c?.session_id) store.markDeleted(c.session_id); // never re-imported by the next history scan
    // optional: move the CLI's own transcript file to the macOS Trash (recoverable), never a hard delete
    if (o.trashNative && c?.native_path && fs.existsSync(c.native_path) && /\.jsonl$/.test(c.native_path)) { try { await shell.trashItem(c.native_path); } catch (e) { log('warn', 'trash native failed', String(e).slice(0, 120)); } }
    q.tx(() => { q.run('DELETE FROM messages WHERE conversation_id=?', id); q.run('DELETE FROM search WHERE conversation_id=?', id); q.run('UPDATE artifacts SET conversation_id=NULL WHERE conversation_id=?', id); q.run('DELETE FROM conversations WHERE id=?', id); });
    emit('convs:changed', { id }); return true;
  },
  'convs.search': (term: string, f: any) => store.search(term, f),
  'convs.openInTerminal': async (id: string) => {
    const c = store.getConv(id)!; const a = acc.getAccount(c.account_id)!;
    const cli = await detectCli(c.provider);
    if (!cli.path) throw new Error('Chưa cài CLI này.');
    const env: Record<string, string> = a.config_dir ? (c.provider === 'claude' ? { CLAUDE_CONFIG_DIR: a.config_dir } : { CODEX_HOME: a.config_dir }) : {};
    const cmd = c.session_id ? (c.provider === 'claude' ? [cli.path, '--resume', c.session_id] : [cli.path, 'resume', c.session_id]) : [cli.path];
    await openTerminal({ name: `open-${id}`, env, cwd: c.cwd || app.getPath('home'), cmd, keepShell: IS_WIN }); return true;
  },
  // Antigravity has no interface other apps may drive (its agentapi only answers agents running inside it), and since
  // 2.x it ignores a folder passed on open, so NEXORA brings it up and copies a brief (with the folder) to paste there.
  'antigravity.open': async (dir: string | null, convId?: string) => {
    const appPath = IS_WIN ? path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Antigravity', 'Antigravity.exe') : '/Applications/Antigravity.app';
    if (!fs.existsSync(appPath)) throw new Error('Chưa cài Antigravity (antigravity.google).');
    const c = convId ? store.getConv(convId) : null; const cwd = dir || c?.cwd || app.getPath('home');
    if (!c) clipboard.writeText(cwd);
    else {
      const items = store.loadItems(c.id, 200).items as any[];
      const asks = items.filter(i => i.role === 'user' && i.text).slice(-3).map(i => `- ${String(i.text).replace(/\s+/g, ' ').slice(0, 400)}`);
      clipboard.writeText([`Tiếp tục việc này (chuyển từ NEXORA): ${c.title || ''}`.trim(), `Thư mục: ${cwd}`, asks.length ? `Các yêu cầu gần nhất:\n${asks.join('\n')}` : ''].filter(Boolean).join('\n'));
    }
    await new Promise<void>((res, rej) => { const p = IS_WIN ? spawn(appPath, [], { detached: true, stdio: 'ignore' }) : spawn('open', ['-a', appPath]); if (IS_WIN) { p.unref(); return res(); } p.on('error', rej); p.on('exit', code => (code ? rej(new Error('Không mở được Antigravity.')) : res())); });
    return { copied: !!c };
  },
  'approvals.decide': (d: any) => decideApproval(d),
  'approvals.pending': () => pendingApprovals(),
  'history.reindex': async () => { await indexAll(); return true; },

  'usage.refresh': (id: string) => usage.refreshAccount(id),
  'usage.refreshAll': () => usage.refreshAll(),
  'usage.saveManual': (id: string, m: any) => usage.saveManual(id, m),
  'usage.history': (id: string, metric: string, since?: number) => usage.usageHistory(id, metric, since),

  'ext.get': (id: string, force = false) => ext.getExtensions(id, force),
  'ext.addMcp': (id: string, spec: any) => ext.addMcp(id, spec),
  'ext.removeMcp': (id: string, name: string, scope?: string) => ext.removeMcp(id, name, scope),
  'ext.pluginEnable': (id: string, pid: string, v: boolean) => ext.setPluginEnabled(id, pid, v),
  'ext.pluginInstall': (id: string, spec: string) => ext.installPlugin(id, spec),
  /** Vietnamese one-liners for skills (one haiku call on a Claude account, only when the user asks). */
  'ext.skillExplain': async (id: string, skills: { name: string; description?: string }[]) => { const r = await ext.explainSkills(id, skills); return skills.map(sk => ext.skillVi(sk)); },
  'ext.skillCreate': (id: string, name: string, d: string, body: string) => ext.createSkill(id, name, d, body),
  'ext.skillSave': (id: string, file: string, content: string) => ext.saveSkill(id, file, content),
  'ext.skillRead': (file: string) => { if (!/SKILL\.md$/i.test(file)) throw new Error('Chỉ đọc SKILL.md'); return fs.readFileSync(file, 'utf8'); },
  'ext.skillExport': async (dir: string) => { const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'createDirectory'], title: 'Chọn nơi xuất skill' }); if (r.canceled) return false; ext.exportSkill(dir, r.filePaths[0]); return r.filePaths[0]; },
  'ext.skillImport': async (id: string) => { const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory'], title: 'Chọn thư mục skill (chứa SKILL.md)' }); if (r.canceled) return false; ext.importSkill(id, r.filePaths[0]); return true; },

  'projects.list': () => q.all(`SELECT p.*, (SELECT COUNT(*) FROM conversations c WHERE c.project_id=p.id AND c.archived=0) convs, (SELECT COUNT(*) FROM artifacts a WHERE a.project_id=p.id) artifacts FROM projects p ORDER BY pinned DESC, updated_at DESC`),
  'projects.create': (name: string, p: string | null, color?: string) => store.createProject(name, p, color),
  'projects.update': (id: string, patch: any) => { for (const k of ['name', 'color', 'pinned']) if (k in patch) q.run(`UPDATE projects SET ${k}=?, updated_at=? WHERE id=?`, patch[k], now(), id); emit('projects:changed', null); },
  'projects.delete': (id: string) => { q.run('UPDATE conversations SET project_id=NULL WHERE project_id=?', id); q.run('UPDATE artifacts SET project_id=NULL WHERE project_id=?', id); q.run('DELETE FROM projects WHERE id=?', id); emit('projects:changed', null); emit('convs:changed', {}); },

  'artifacts.list': (f: { projectId?: string; convId?: string; kind?: string; term?: string } = {}) => {
    const w: string[] = []; const p: any[] = [];
    if (f.projectId) { w.push('project_id=?'); p.push(f.projectId); }
    if (f.convId) { w.push('conversation_id=?'); p.push(f.convId); }
    if (f.kind) { w.push('kind=?'); p.push(f.kind); }
    if (f.term) { w.push('(name LIKE ? OR path LIKE ?)'); p.push(`%${f.term}%`, `%${f.term}%`); }
    return q.all(`SELECT * FROM artifacts ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY updated_at DESC LIMIT 2000`, ...p).map((a: any) => ({ ...a, exists: fs.existsSync(a.path) }));
  },
  'artifacts.add': async (convId?: string) => { const r = await dialog.showOpenDialog(win!, { properties: ['openFile', 'multiSelections'] }); if (r.canceled) return 0; for (const f of r.filePaths) store.registerArtifact(f, convId || null, 'manual'); return r.filePaths.length; },
  'artifacts.remove': (id: string) => { q.run('DELETE FROM artifacts WHERE id=?', id); emit('artifacts:changed', null); },
  'file.open': (p: string) => { if (!allowedPath(p)) throw new Error('Không có quyền với file này'); return shell.openPath(p); },
  /** Files/folders an agent mentioned in this conversation's replies: resolve, check they exist, and allow previewing them.
   *  Only paths that literally appear in this conversation's stored messages are accepted. */
  'file.probe': (convId: string, cands: string[]) => {
    const conv = store.getConv(convId); if (!conv) return [];
    const home = app.getPath('home'); const out: any[] = [];
    for (const c of [...new Set(cands)].slice(0, 12)) {
      if (!q.get('SELECT 1 FROM messages WHERE conversation_id=? AND instr(text, ?)>0', convId, c)) continue;
      let abs = c.startsWith('~/') ? path.join(home, c.slice(2)) : path.isAbsolute(c) ? path.resolve(c) : path.resolve(conv.cwd || home, c);
      // a relative path is often relative to a sub-folder the agent cd'ed into: look one or two levels down, newest wins
      if (!path.isAbsolute(c) && !c.startsWith('~/') && !fs.existsSync(abs)) abs = findBelow(conv.cwd || home, c) || abs;
      if (!abs.startsWith(home + path.sep) && !abs.startsWith('/Volumes/') && !abs.startsWith('/tmp/') && !abs.startsWith('/private/')) continue;
      let st: fs.Stats; try { st = fs.statSync(abs); } catch { continue; }
      const ext = path.extname(abs).slice(1).toLowerCase();
      const kind = st.isDirectory() ? 'dir' : /^(mp4|mov|m4v|webm)$/.test(ext) ? 'video' : /^(png|jpe?g|gif|webp)$/.test(ext) ? 'image' : /^(mp3|wav|m4a|aac|ogg)$/.test(ext) ? 'audio' : 'file';
      attachmentAllow.add(abs);
      out.push({ ref: c, path: abs, name: path.basename(abs), kind, size: st.size, mtime: st.mtimeMs });
    }
    return out;
  },
  'file.reveal': (p: string) => { if (!allowedPath(p)) throw new Error('Không có quyền với file này'); shell.showItemInFolder(p); },
  'file.readText': (p: string) => {
    if (!allowedPath(p)) throw new Error('Không có quyền đọc file này');
    const st = fs.statSync(p); if (st.size > 3 * 1024 * 1024) return { tooLarge: true, size: st.size };
    return { text: fs.readFileSync(p, 'utf8'), size: st.size };
  },
  'file.list': (dir: string) => { if (!allowedPath(dir)) throw new Error('Không có quyền'); return fs.readdirSync(dir, { withFileTypes: true }).filter(d => !d.name.startsWith('.') && d.name !== 'node_modules').map(d => ({ name: d.name, path: path.join(dir, d.name), dir: d.isDirectory() })).sort((a, b) => +b.dir - +a.dir || a.name.localeCompare(b.name)); },
  'clipboard.write': (t: string) => clipboard.writeText(t),
  /** mtime/size of a file the user may already read (drives the live file pane) */
  'file.stat': (p: string) => { if (!allowedPath(p)) throw new Error('Không có quyền'); try { const st = fs.statSync(p); return { mtime: st.mtimeMs, size: st.size, dir: st.isDirectory() }; } catch { return null; } },
  'file.listAll': (dir: string) => { if (!allowedPath(dir)) throw new Error('Không có quyền'); return fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.name !== 'node_modules' && d.name !== '.git' && d.name !== '.DS_Store').map(d => ({ name: d.name, path: path.join(dir, d.name), dir: d.isDirectory() })).sort((a, b) => +b.dir - +a.dir || a.name.localeCompare(b.name)); },

  'notifications.list': () => q.all('SELECT * FROM notifications ORDER BY ts DESC LIMIT 100'),
  'notifications.read': (id?: string) => { if (id) q.run('UPDATE notifications SET read=1 WHERE id=?', id); else q.run('UPDATE notifications SET read=1'); emit('notifications:changed', null); },
  'notifications.clear': () => { q.run('DELETE FROM notifications'); emit('notifications:changed', null); },
  'notifications.prefs': () => getSetting('notifications', store.NOTIF_DEFAULTS),

  'data.backup': () => backupNow('manual'),
  'data.backups': () => listBackups(),
  'data.restore': async (file: string) => {
    const r = await dialog.showMessageBox(win!, { type: 'warning', buttons: ['Khôi phục', 'Huỷ'], defaultId: 1, cancelId: 1, message: 'Khôi phục dữ liệu NEXORA từ bản backup?', detail: `${path.basename(file)}\nDữ liệu hiện tại sẽ được backup trước khi thay thế. Không ảnh hưởng tới dữ liệu gốc của Claude Code/Codex.` });
    if (r.response !== 0) return false;
    for (const s of live.values()) s.close(); live.clear();
    restoreBackup(file); emit('reload', null); return true;
  },
  'data.export': async () => {
    const r = await dialog.showSaveDialog(win!, { defaultPath: `nexora-export-${new Date().toISOString().slice(0, 10)}.json` });
    if (r.canceled || !r.filePath) return false;
    const data = { exportedAt: new Date().toISOString(), version: app.getVersion(), accounts: acc.listAccounts().map(({ config_dir, ...a }) => a), projects: q.all('SELECT * FROM projects'), conversations: q.all('SELECT * FROM conversations'), messages: q.all('SELECT * FROM messages ORDER BY conversation_id, seq'), artifacts: q.all('SELECT * FROM artifacts'), manualUsage: q.all('SELECT * FROM manual_usage') };
    fs.writeFileSync(r.filePath, JSON.stringify(data, null, 1), { mode: 0o600 }); return r.filePath;
  },
  'data.integrity': () => integrityCheck(),
  'data.openDir': () => shell.openPath(dataDir()),

  'dialog.pickFolder': async (title?: string) => { const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'createDirectory'], title }); return r.canceled ? null : r.filePaths[0]; },
  'dialog.pickFiles': async () => { const r = await dialog.showOpenDialog(win!, { properties: ['openFile', 'multiSelections'] }); if (r.canceled) return []; for (const f of r.filePaths) attachmentAllow.add(f); return r.filePaths.map(f => ({ path: f, name: path.basename(f) })); },
  // idea board reference material (images / files / folders the user drops or picks): stat them and allow previews
  'board.assets': (paths: string[]) => boardAssets(paths),
  'dialog.pickAssets': async () => { const r = await dialog.showOpenDialog(win!, { title: 'Chọn ảnh / tệp / thư mục làm tư liệu', properties: ['openFile', 'openDirectory', 'multiSelections'] }); return r.canceled ? [] : boardAssets(r.filePaths); },
  'win.fullscreen': (on: boolean) => { if (!win) return false; const was = win.isFullScreen(); win.setFullScreen(!!on); return was; },
  'dialog.confirm': async (message: string, detail = '', ok = 'OK') => (await dialog.showMessageBox(win!, { type: 'warning', buttons: [ok, 'Huỷ'], defaultId: 1, cancelId: 1, message, detail })).response === 0,
  'shell.openExternal': (url: string) => openExternal(url),
  'repos.fetch': (cat: string, mode: 'rising' | 'top', force = false) => repos.fetchRepos(cat, mode, force),
  'repos.readme': (full: string) => repos.readme(full),
  'sys.stats': () => sysStats(),
  'cloud.status': () => cloud.status(),
  'cloud.signIn': () => cloud.signIn(),
  'cloud.cancel': () => cloud.cancelSignIn(),
  'cloud.signOut': () => cloud.signOut(),
  'cloud.rooms': () => cloud.ROOMS,
  'cloud.messages': (room: string, before?: string) => cloud.messages(room, before),
  'cloud.send': (room: string, body: string, files?: any[]) => cloud.send(room, body, files),
  'cloud.remove': (id: string) => cloud.remove(id),
  'cloud.upload': (name: string, type: string, bytes: Uint8Array, w?: number, h?: number) => cloud.upload(name, type, bytes, w, h),
  'cloud.signed': (paths: string[]) => cloud.signed(paths),
  'cloud.download': (p: string, name: string) => cloud.download(p, name),
  'cloud.posts': (kind: string, opts?: any) => cloud.posts(kind, opts),
  'cloud.post': (id: string) => cloud.post(id),
  'cloud.createPost': async (kind: string, title: string, body: string, files?: any[], link?: string) => {
    const p = await cloud.createPost(kind, title, body, files, link);
    return p;
  },
  'cloud.previewLink': (url: string) => cloud.previewLink(url),
  'news.list': (cat: string, opts?: any) => news.list(cat, opts),
  /** Claude Code / Codex release notes for the versions installed on this Mac. */
  'upstream.list': () => upstream.list(),
  'upstream.read': (id?: string) => upstream.markRead(id),
  'upstream.dismiss': (id: string) => upstream.dismiss(id),
  'upstream.check': () => upstream.check(),
  /** New Claude chat (default Claude account, home folder) with the notes typed into its box, not sent. */
  'upstream.explain': (id: string) => {
    const text = upstream.explainPrompt(id); if (!text) return null;
    const accs = acc.listAccounts().filter(a => a.provider === 'claude'); const ac = accs.find(a => (a as any).is_default) || accs[0]; if (!ac) return null;
    const cwd = getSetting<string | null>('defaultCwd', null) || app.getPath('home');
    const c = store.createConv({ provider: 'claude', account_id: ac.id, source: 'nexora', cwd, model: null, effort: null, permission_mode: 'default', project_id: store.projectForPath(cwd) });
    store.patchConv(c.id, { title: id.startsWith('claude') ? 'Claude Code có gì mới' : 'Codex có gì mới', title_auto: 0 } as any);
    emit('convs:changed', {}); emit('nexora:newChat', { id: c.id, title: 'Có gì mới', from: null, send: false, prompt: text });
    return c.id;
  },
  'news.read': (i: any) => cloud.newsRead(i),
  'videos.list': async (force?: boolean) => { const [f, sh] = await Promise.all([videos.listFeeds(!!force), cloud.sharedVideos().catch(() => [])]); return { ...f, shared: sh }; },
  'videos.preview': (url: string) => cloud.videoPreview(url),
  'videos.share': (v: any) => cloud.shareVideo(v),
  'videos.unshare': (id: string) => cloud.unshareVideo(id),
  'videos.translate': (texts: string[]) => videos.translateVi(texts),
  'videos.addChannel': (input: string) => videos.addChannel(input),
  'videos.removeChannel': (ch: string) => videos.removeChannel(ch),
  /** Nexo: save a copy of one account's Nexo chat as Markdown on this Mac (before switching accounts). */
  'nexo.backup': (p: { label: string; md: string }) => {
    const dir = sub('backups', 'nexo'); const d = new Date(); const pad = (n: number) => String(n).padStart(2, '0');
    const f = path.join(dir, `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}_${String(p.label || 'nexo').replace(/[^\p{L}\d._-]+/gu, '-').slice(0, 60)}.md`);
    fs.writeFileSync(f, String(p.md || ''), { mode: 0o600 }); return f;
  },
  'nexo.showBackup': (f: string) => { if (String(f).startsWith(sub('backups', 'nexo'))) shell.showItemInFolder(f); },
  'news.top': (days?: number, lim?: number) => cloud.newsTop(days, lim),
  'cloud.updatePost': (id: string, patch: any) => cloud.updatePost(id, patch),
  'cloud.deletePost': (id: string) => cloud.deletePost(id),
  'cloud.reply': (postId: string, body: string, files?: any[]) => cloud.reply(postId, body, files),
  'cloud.deleteReply': (id: string) => cloud.deleteReply(id),
  'cloud.vote': (postId: string, on: boolean) => cloud.vote(postId, on),
  'cloud.accept': (replyId: string, on: boolean) => cloud.accept(replyId, on),
  'cloud.people': (ids: string[]) => cloud.peopleByIds(ids),
  'cloud.findPeople': (term: string) => cloud.findPeople(term),
  'cloud.friends': () => cloud.friends(),
  'cloud.befriend': (id: string) => cloud.befriend(id),
  'cloud.acceptFriend': (id: string) => cloud.acceptFriend(id),
  'cloud.unfriend': (id: string) => cloud.unfriend(id),
  'cloud.dmInbox': () => cloud.dmInbox(),
  'cloud.dmThread': (other: string, before?: string) => cloud.dmThread(other, before),
  'cloud.dmSend': (other: string, body: string, files?: any[]) => cloud.dmSend(other, body, files),
  'cloud.dmRead': (other: string) => cloud.dmRead(other),
  'cloud.dmDelete': (id: string) => cloud.dmDelete(id),
  'cloud.users': () => cloud.users(),
  'cloud.stats': () => cloud.stats(),
  'cloud.announcements': () => cloud.announcements(),
  'cloud.announce': (a: any) => cloud.announce(a),
  'cloud.unannounce': (id: string) => cloud.unannounce(id),
  'cloud.members': () => cloud.members(),
  'cloud.usagePush': (r: any) => cloud.usagePush(r),
  'cloud.usageAdmin': (d?: number) => cloud.usageAdmin(d || 7),
  'cloud.usageForget': () => cloud.usageForget(),
  'cloud.feedbackList': (n?: number) => cloud.feedbackList(n || 200),
  /** Today's local counters (AI messages sent, new chats, per provider) — only counts, for the opt-in usage share. */
  'stats.today': () => ({ ...daily(), }),
  'cloud.setBan': (id: string, b: boolean) => cloud.setBan(id, b),
  'cloud.adminCleanFiles': (days: number | null) => cloud.adminCleanFiles(days),
  'cloud.adminClearChat': () => cloud.adminClearChat(),
  'cloud.startChat': () => cloud.startChat(),
  // Feedback to the author: stored in the private Supabase feedback table (admins only). Only what the user typed
  // plus app version / language / platform is sent.
  'feedback.send': async (p: { message: string; contact?: string; lang?: string }) => {
    const message = String(p?.message || '').trim().slice(0, 5000); if (message.length < 3) throw new Error('Nội dung góp ý trống');
    if (Date.now() - lastFeedback < 20000) throw new Error('Vừa gửi xong — đợi vài giây rồi gửi tiếp nhé');
    lastFeedback = Date.now();
    const body = { _subject: `NEXORA góp ý · v${app.getVersion()}`, _template: 'table', _captcha: 'false', message, contact: String(p?.contact || '').trim().slice(0, 200) || '(không để lại)', version: app.getVersion(), language: p?.lang || 'vi', platform: `${process.platform} ${process.arch} ${os.release()}`, sentAt: new Date().toISOString() };
    const r = await postFeedback(body);
    if (!r.ok && !r.activation) { const box = getSetting<any[]>('feedbackOutbox', []); box.push(body); setSetting('feedbackOutbox', box.slice(-50)); }
    return { ...r, queued: !r.ok && !r.activation };
  },
  'app.lastExit': () => lastExit,
  'app.setReady': () => { mainReady = true; if (splashDone) showMain(); },
  'app.isReady': () => mainReady,
  'splash.done': () => { splashDone = true; if (mainReady) showMain(); },
  'voice.status': () => voice.voiceStatus(),
  'tts.hasKey': () => tts.hasKey(),
  'tts.voices': () => tts.voices(),
  'tts.shared': (o: any) => tts.shared(o || {}),
  'tts.add': (owner: string, id: string, name: string) => tts.add(owner, id, name),
  'tts.clone': (name: string, file: string) => tts.clone(String(name || ''), String(file || '')),
  'tts.pickSample': async () => { const r = await dialog.showOpenDialog({ title: 'Chọn file giọng mẫu', defaultPath: path.join(app.getPath('home'), 'Documents', 'Skill'), filters: [{ name: 'Âm thanh', extensions: ['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac'] }], properties: ['openFile'] }); return r.canceled ? null : r.filePaths[0]; },
  'tts.speak': (text: string, voiceId: string) => tts.speak(String(text || ''), String(voiceId || '')),
  'voice.askMic': () => voice.askMic(),
  'voice.transcribe': (bytes: Uint8Array, lang?: string) => voice.transcribe(bytes, lang || 'vi'),

  'dev.raw': (id: string) => getRawLog(id),
  'dev.exec': (id: string, cwd: string, cmd: string) => {
    // A plain shell runner for Developer Mode. It runs exactly what the user typed, in their login env.
    const key = id || uid('dx_');
    const [sh0, shArgs] = userShell(cmd); const p = spawn(sh0, shArgs, { cwd: fs.existsSync(cwd) ? cwd : app.getPath('home'), env: cleanEnv() });
    devProcs.set(key, p);
    const out = (s: string, err = false) => emit('dev:out', { key, text: s, err });
    p.stdout.on('data', d => out(String(d))); p.stderr.on('data', d => out(String(d), true));
    p.on('close', code => { devProcs.delete(key); emit('dev:out', { key, text: `\n[exit ${code}]\n`, done: true }); });
    return key;
  },
  'dev.kill': (key: string) => { devProcs.get(key)?.kill('SIGINT'); },
  'dev.openTerminal': async (cwd: string) => { await openTerminal({ name: `term-${Date.now()}`, cwd, keepShell: true }); },
  'dev.logPath': () => path.join(sub('logs'), 'nexora.log'),
};

function registerIpc() {
  bridge.send = (id, text) => api['convs.send'](id, text, [], {});
  ipcMain.handle('nexora:invoke', async (e, method: string, ...args: any[]) => {
    if (e.senderFrame?.url && !e.senderFrame.url.startsWith('file://')) throw new Error('forbidden');
    const fn = api[method];
    if (!fn) throw new Error(`Unknown method ${method}`);
    const t0 = Date.now(); const slow = method.startsWith('cloud.') ? setTimeout(() => log('warn', `ipc ${method} still running after 8s`), 8000) : null;
    try { return await fn(...args); }
    catch (err: any) { log('warn', `ipc ${method} failed`, err?.message); throw new Error(err?.message || String(err)); }
    finally { if (slow) { clearTimeout(slow); if (Date.now() - t0 > 8000) log('info', `ipc ${method} took ${Date.now() - t0}ms`); } }
  });
}

// YouTube's embedded player refuses to play (error 153) when the page sends no Referer — which is always the case for an
// app page loaded from file://. YouTube asks native apps to identify themselves with their own app id, so only the
// player frames of youtube(-nocookie).com get `Referer: https://app.nexora.workspace/`; nothing else is touched.
function embedReferer() {
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube-nocookie.com/*', 'https://www.youtube.com/embed/*'] }, (d, cb) => {
    const h = { ...d.requestHeaders };
    if (!h.Referer && !h.referer) h.Referer = 'https://app.nexora.workspace/';
    cb({ requestHeaders: h });
  });
}
function registerProtocol() {
  protocol.handle('nexora-file', req => {
    const p = decodeURIComponent(new URL(req.url).pathname);
    if (!allowedPath(p) || !fs.existsSync(p)) return new Response('forbidden', { status: 403 });
    return net.fetch(pathToFileURL(p).toString(), { headers: req.headers });
  });
}

function buildMenu() {
  const t: Electron.MenuItemConstructorOptions[] = [
    { label: 'NEXORA', submenu: [{ role: 'about' }, { type: 'separator' }, { label: 'Cài đặt…', accelerator: 'CmdOrCtrl+,', click: () => emit('navigate', { page: 'settings' }) }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { type: 'separator' }, { role: 'quit' }] },
    { label: 'Tệp', submenu: [{ label: 'Cuộc trò chuyện mới', accelerator: 'CmdOrCtrl+N', click: () => emit('shortcut', 'new') }, { label: 'Tìm kiếm', accelerator: 'CmdOrCtrl+K', click: () => emit('shortcut', 'search') }, { type: 'separator' }, { role: 'close' }] },
    { role: 'editMenu' },
    { label: 'Hiển thị', submenu: [
      { label: 'Standard Mode', accelerator: 'CmdOrCtrl+1', click: () => emit('shortcut', 'mode:standard') },
      { label: 'Focus Mode', accelerator: 'CmdOrCtrl+2', click: () => emit('shortcut', 'mode:focus') },
      { label: 'Developer Mode', accelerator: 'CmdOrCtrl+3', click: () => emit('shortcut', 'mode:developer') },
      { type: 'separator' }, { label: 'Ẩn/hiện sidebar trái', accelerator: 'CmdOrCtrl+B', click: () => emit('shortcut', 'toggle:left') },
      { label: 'Ẩn/hiện sidebar phải', accelerator: 'CmdOrCtrl+Alt+B', click: () => emit('shortcut', 'toggle:right') },
      { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' },
      ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' } as Electron.MenuItemConstructorOptions]),
    ] },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(t));
}

async function backgroundStartup() {
  await loadLoginEnv();
  await Promise.all([detectCli('claude'), detectCli('codex')]);
  for (const a of acc.listAccounts()) if (a.provider === 'claude' || a.provider === 'codex') await acc.checkAuth(a).catch(() => {});
  emit('ready', null);
  await indexAll().catch(e => log('warn', 'index', String(e)));
  scanTokens().catch(e => log('warn', 'tokens', String(e)));
  await usage.refreshAll(true).catch(() => {});
}

app.whenReady().then(() => {
  nativeTheme.themeSource = 'dark';
  const { ok } = openDb();
  nativeTheme.themeSource = getSetting('theme', 'dark') as any;
  acc.ensureSystemAccounts();
  // Did NEXORA close normally last time? (flag set while running, cleared on a normal quit)
  lastExit = { unclean: getSetting<boolean>('runFlag', false) === true, interrupted: q.all<{ id: string }>("SELECT id FROM conversations WHERE state IN ('running','starting','waiting_approval')").map(r => r.id) };
  if (!process.env.NEXORA_CAPTURE) setSetting('runFlag', true); // test runs are killed on purpose
  // Sessions that were running when NEXORA last quit are NOT re-run; they are marked resumable.
  q.run("UPDATE conversations SET state='interrupted' WHERE state IN ('running','starting','waiting_approval')");
  registerIpc(); startGate(api); registerProtocol(); embedReferer(); buildMenu(); createWindow(); initBuddy(() => win);
  // platforms added before logos existed: fetch their site icon once in the background
  setTimeout(() => { for (const c of acc.customProviders()) ensureProviderLogo(c.id, c.website).then(ok => { if (ok) emit('accounts:changed', null); }); }, 8000);
  app.dock?.show().catch(() => {}); // always keep the Dock icon (floating windows must never turn NEXORA into a menu-bar-only app)
  if (!ok) setTimeout(() => emit('integrity', { ok: false }), 1500);
  try { autoBackupIfDue(); } catch (e) { log('warn', 'auto backup', String(e)); }
  backgroundStartup().catch(e => log('error', 'startup', String(e)));
  const minutes = (m: number) => m * 60_000;
  setInterval(() => { reapIdle(); reapCodexServers(); app.dock?.setBadge(runningCount() ? String(runningCount()) : ''); }, minutes(2));
  setInterval(() => { usage.refreshAll(true).catch(() => {}); }, minutes(getSetting('usageIntervalMin', 15)));
  setTimeout(() => { upstream.check().catch(() => {}); }, 90000); setInterval(() => { upstream.check().catch(() => {}); }, minutes(180));
  setInterval(() => { try { autoBackupIfDue(); } catch { /* */ } usage.checkRenewals(); }, minutes(60));
  // New sessions started in a terminal / the Claude app show up in the sidebar within a few minutes.
  setInterval(() => { indexAll().then(() => scanTokens()).catch(() => {}); }, minutes(3));
});
// Dock icon / Cmd+Tab: always bring the main window back, even when it's minimized or hidden behind other apps.
app.on('activate', () => { if (!win || win.isDestroyed()) { createWindow(); return; } if (win.isMinimized()) win.restore(); if (!win.isVisible()) win.show(); win.focus(); });
// Windows: a second launch (Start menu, taskbar) focuses the running app instead of opening a second copy on the same data.
if (IS_WIN && !app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (!win || win.isDestroyed()) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); });
app.on('window-all-closed', () => { /* keep running on macOS so agent sessions continue */ });
let quitting = false;
let lastExit: { unclean: boolean; interrupted: string[] } = { unclean: false, interrupted: [] };
app.on('before-quit', async e => {
  if (quitting) return;
  const busy = runningCount();
  if (busy && win) {
    const r = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Thoát', 'Huỷ'], defaultId: 1, message: `${busy} phiên đang chạy`, detail: 'Thoát sẽ dừng các phiên này. Bạn có thể resume sau từ lịch sử.' });
    if (r !== 0) { e.preventDefault(); return; }
  }
  quitting = true; stopGate();
  try { setSetting('runFlag', false); } catch { /* */ }
  for (const s of live.values()) s.close();
  stopAllCodex();
  closeDb();
});
process.on('uncaughtException', e => log('error', 'uncaught', e.stack || String(e)));
process.on('unhandledRejection', e => log('error', 'unhandled', String(e)));
