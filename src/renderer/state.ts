// Tiny global store (no framework) — UI state is persisted to SQLite via settings.*, never only in memory.
import { useSyncExternalStore } from 'react';
import { call, onEvent } from './api';
import { setProviderLogos } from './components/Icon';
import type { ApprovalRequest, BgTask, ChatItem, ConvEvent, ConvState, Conversation } from '../shared/types';

export type Page = 'chat' | 'home' | 'monitor' | 'projects' | 'extensions' | 'settings' | 'notes' | 'media' | 'guide' | 'flows' | 'repos' | 'community' | 'learn';
export type UI = {
  mode: 'standard' | 'focus' | 'developer'; theme: 'dark' | 'light' | 'system'; lang: 'vi' | 'en' | 'zh' | 'ko' | 'ja';
  leftW: number; rightW: number; devH: number; leftOpen: boolean; rightOpen: boolean; railOpen: boolean;
  collapsed: Record<string, boolean>; providerFilter: 'all' | 'claude' | 'codex';
  activeAccounts: { claude?: string; codex?: string }; showAllAccounts: boolean; folder?: string | null;
  navHidden?: string[]; introOff?: boolean; mascotOff?: boolean; mascotPos?: { x: number; y: number } | null; nexoQuiet?: boolean; nexoMute?: boolean; nexoAccount?: string; nexoBig?: boolean; accPerms?: Record<string, string[]>; voiceEngine?: 'cute' | 'mac' | 'eleven'; elevenVoice?: { id: string; name: string } | null; macVoice?: string; greetOff?: boolean; lineOff?: string[]; lineOn?: string[]; nexoTalk?: 'all' | 'important' | 'never'; shareUsage?: boolean; sfxOff?: boolean; tourDone?: boolean; savedNews?: any[]; tipMin?: number; nexoBreakMin?: number; userName?: string; userCall?: string; onboarded?: boolean; seenVer?: string; guest?: boolean;
};
export type ConvData = { conv: Conversation; items: ChatItem[]; hasMore: boolean; approvals: ApprovalRequest[]; state: ConvState; loading: boolean; error?: string; lastResult?: any; hydrateError?: string | null; queue?: Queued[]; sentAt?: number; hold?: boolean; bg?: BgTask[]; runSince?: number };
export type Queued = { id: string; text: string; atts: { path: string; name: string }[]; skill?: any; /** only after the current turn ends (slash commands, "run again") */ wait?: boolean };
export type State = {
  ready: boolean; page: Page; ui: UI; accounts: any[]; providers: any[]; convs: Conversation[];
  tabs: string[]; tabConvs: Record<string, Conversation>; activeId: string | null; data: Record<string, ConvData>; running: number; notifications: any[]; projects: any[]; info: any;
  /** Background jobs per conversation (also for chats whose messages are not loaded). */ bg: Record<string, BgTask[]>;
  /** Chats whose AI finished while you were looking elsewhere: they glow in the tab strip and the list until opened. */ fresh: Record<string, number>;
};

const DEFAULT_UI: UI = { mode: 'standard', theme: 'dark', lang: 'vi', leftW: 248, rightW: 232, devH: 260, leftOpen: true, rightOpen: true, railOpen: true, collapsed: {}, providerFilter: 'all', activeAccounts: {}, showAllAccounts: false };
let state: State = { ready: false, page: 'chat', ui: DEFAULT_UI, accounts: [], providers: [], convs: [], tabs: [], tabConvs: {}, activeId: null, data: {}, running: 0, notifications: [], projects: [], info: null, bg: {}, fresh: {} };
const subs = new Set<() => void>();
export const getState = () => state;
export function set(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const prev = state;
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  if (state.ready && (prev.activeId !== state.activeId || prev.page !== state.page)) rememberWork();
  subs.forEach(f => f());
}
/** Where the user is working (open chat + page), so after an unexpected quit NEXORA can take them back there. */
function rememberWork() {
  const id = state.activeId; const c = id ? state.data[id]?.conv || state.tabConvs[id] || state.convs.find(x => x.id === id) : null;
  try { localStorage.setItem('lastWork', JSON.stringify({ convId: id, title: c?.title || null, provider: c?.provider || null, page: state.page, ts: Date.now() })); } catch { /* */ }
}
/** Read once at startup, before anything in this run overwrites it. */
export let bootWork: ReturnType<typeof lastWork> = null;
export const lastWork = (): { convId: string | null; title: string | null; provider: string | null; page: string; ts: number } | null => { try { return JSON.parse(localStorage.getItem('lastWork') || 'null'); } catch { return null; } };
/** A tab is shown only under its own tool tab (Claude Code / Codex) and its selected account; running tabs always stay. */
export function tabVisible(id: string, s: State = state): boolean {
  const c = s.data[id]?.conv || s.tabConvs[id] || s.convs.find(x => x.id === id); if (!c) return false;
  if (s.data[id] && ['running', 'starting', 'waiting_approval'].includes(s.data[id].state)) return true;
  if (s.ui.providerFilter !== 'all' && c.provider !== s.ui.providerFilter) return false;
  if (!s.ui.showAllAccounts && (c.provider === 'claude' || c.provider === 'codex') && c.account_id && c.account_id !== activeAccountId(c.provider as 'claude' | 'codex')) return false;
  return true;
}
/** Pick an account in the sidebar / top bar: history, usage panel and session info all follow it. */
export function selectAccount(provider: 'claude' | 'codex', id: string) {
  setUI({ activeAccounts: { ...state.ui.activeAccounts, [provider]: id } });
  setTimeout(loadConvs, 50);
}
// Keep the open conversation in step with the chosen tool tab and account (otherwise the right panel shows another account).
subs.add(() => {
  if (!state.ready || state.page !== 'chat' || !state.activeId || tabVisible(state.activeId)) return;
  const next = [...state.tabs].reverse().find(t => tabVisible(t)) ?? null;
  set({ activeId: next }); saveTabs();
  if (next && !state.data[next]) openConv(next, false).catch(() => {});
});
// Follow the open tab's history file when it is a session running outside NEXORA (terminal, Claude app).
let watchedId: string | null | undefined;
subs.add(() => { const id = state.page === 'chat' ? state.activeId : null; if (id !== watchedId) { watchedId = id; call('convs.watch', id).catch(() => {}); } });
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(cb => { subs.add(cb); return () => subs.delete(cb); }, () => sel(state));
}

let saveTimer: any = null;
export function setUI(patch: Partial<UI>) {
  set(s => ({ ui: { ...s.ui, ...patch } }));
  clearTimeout(saveTimer); saveTimer = setTimeout(() => call('settings.set', 'ui', state.ui), 300);
  if (patch.theme) { call('settings.set', 'theme', patch.theme); applyTheme(); }
}
export function applyTheme() {
  const t = state.ui.theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : state.ui.theme;
  document.documentElement.dataset.theme = t;
}
const saveTabs = () => call('settings.set', 'tabs', { tabs: state.tabs, activeId: state.activeId });

// ---- accounts helpers ----
export function activeAccountId(provider: 'claude' | 'codex'): string | undefined {
  const s = state; const chosen = s.ui.activeAccounts[provider];
  if (chosen && s.accounts.some(a => a.id === chosen)) return chosen;
  return (s.accounts.find(a => a.provider === provider && a.is_default) || s.accounts.find(a => a.provider === provider))?.id;
}
export const accountById = (id: string) => state.accounts.find(a => a.id === id);

// ---- loaders ----
export async function loadAccounts() { const [accounts, providers] = await Promise.all([call('accounts.list'), call('providers.list')]); setProviderLogos(providers); set({ accounts, providers }); }
// Nexo's own chats (one per Claude/Codex account) live only in the Nexo panel, never in the chat list or tabs.
export const nexoIds = new Set<string>();
export async function loadNexoIds() {
  const [map, legacy] = await Promise.all([call('settings.get', 'nexoConvs', {}), call('settings.get', 'nexoConv', null)]);
  const m: Record<string, string> = { ...(map || {}) };
  if (legacy?.id && legacy.accountId && !m[legacy.accountId]) { m[legacy.accountId] = legacy.id; await call('settings.set', 'nexoConvs', m); }
  nexoIds.clear(); Object.values(m).forEach(v => v && nexoIds.add(v));
  return m;
}
export async function loadConvs() {
  const s = state;
  const ids = s.ui.showAllAccounts ? undefined : (['claude', 'codex'] as const).map(p => activeAccountId(p)).filter(Boolean);
  const list: Conversation[] = await call('convs.list', { accountIds: ids });
  set({ convs: list.filter(c => !nexoIds.has(c.id)) });
}
/** Load a conversation's messages without opening a tab (used by the Nexo panel). */
export async function loadConvData(id: string) {
  if (state.data[id] && !state.data[id].error) return;
  set(s => ({ data: { ...s.data, [id]: { conv: (s.convs.find(c => c.id === id) || s.tabConvs[id] || s.data[id]?.conv)!, items: [], hasMore: false, approvals: [], state: 'idle', loading: true } } }));
  try {
    const r = await call('convs.open', id);
    set(s => ({ data: { ...s.data, [id]: { conv: r.conv, items: r.items, hasMore: r.hasMore, approvals: r.approvals, state: r.busy ? 'running' : r.conv.state, loading: false, hydrateError: r.hydrateError, bg: r.bg || [] } } }));
  } catch (e: any) { set(s => ({ data: { ...s.data, [id]: { ...s.data[id], loading: false, error: e.message } } })); }
}
export async function loadProjects() { set({ projects: await call('projects.list') }); }
let notifSeen = Date.now();
/** Is the user looking at this chat right now (app in front, chat page, that tab open)? */
export const watching = (id: string | null | undefined) => !!id && document.hasFocus() && state.page === 'chat' && state.activeId === id;
export async function loadNotifications() {
  const notifications = await call('notifications.list'); set({ notifications });
  // A chat finished while you were elsewhere: make its tab / list row glow until you open it.
  const fresh = { ...state.fresh }; let ch = false;
  for (const n of notifications as any[]) if (n.type === 'task_done' && n.ref && n.ts > notifSeen && !watching(n.ref) && !nexoIds.has(n.ref)) { fresh[n.ref] = n.ts; ch = true; }
  notifSeen = Math.max(notifSeen, ...(notifications as any[]).map(n => n.ts || 0));
  if (ch) set({ fresh });
}
export function clearFresh(id: string | null | undefined) { if (id && state.fresh[id]) { const fresh = { ...state.fresh }; delete fresh[id]; set({ fresh }); } }
// Seen = opened while the app is in front.
subs.add(() => { if (state.page === 'chat' && state.activeId && state.fresh[state.activeId] && document.hasFocus()) setTimeout(() => clearFresh(state.activeId), 1200); });
window.addEventListener('focus', () => { if (state.page === 'chat' && state.activeId && state.fresh[state.activeId]) setTimeout(() => clearFresh(state.activeId), 1200); });

export async function openConv(id: string, focus = true) {
  // Opening a conversation of another account / tool (search, notification) switches the view to that account.
  const known = state.convs.find(c => c.id === id) || state.tabConvs[id] || state.data[id]?.conv;
  if (focus && known && (known.provider === 'claude' || known.provider === 'codex')) {
    const p = known.provider as 'claude' | 'codex';
    const patch: Partial<UI> = {};
    if (state.ui.providerFilter !== 'all' && state.ui.providerFilter !== p) patch.providerFilter = p;
    if (!state.ui.showAllAccounts && known.account_id && known.account_id !== activeAccountId(p)) patch.activeAccounts = { ...state.ui.activeAccounts, [p]: known.account_id };
    if (Object.keys(patch).length) { setUI(patch); if (patch.activeAccounts) setTimeout(loadConvs, 50); }
  }
  const tabs = state.tabs.includes(id) ? state.tabs : [...state.tabs, id];
  set({ tabs, activeId: focus ? id : state.activeId, page: focus ? 'chat' : state.page });
  saveTabs();
  if (!state.data[id]) {
    set(s => ({ data: { ...s.data, [id]: { conv: (s.convs.find(c => c.id === id) || s.tabConvs[id])!, items: [], hasMore: false, approvals: [], state: 'idle', loading: true } } }));
    try {
      const r = await call('convs.open', id);
      set(s => ({ data: { ...s.data, [id]: { conv: r.conv, items: r.items, hasMore: r.hasMore, approvals: r.approvals, state: r.busy ? 'running' : r.conv.state, loading: false, hydrateError: r.hydrateError, bg: r.bg || [] } } }));
    } catch (e: any) {
      set(s => ({ data: { ...s.data, [id]: { ...s.data[id], loading: false, error: e.message } } }));
    }
  }
}
export function closeTab(id: string) {
  const tabs = state.tabs.filter(t => t !== id);
  const activeId = state.activeId === id ? tabs[tabs.length - 1] ?? null : state.activeId;
  const data = { ...state.data };
  if (data[id] && !['running', 'waiting_approval', 'starting'].includes(data[id].state)) delete data[id];
  set({ tabs, activeId, data }); saveTabs();
}
export async function newConv(provider: 'claude' | 'codex', opts: { cwd?: string; projectId?: string } = {}) {
  const accountId = activeAccountId(provider);
  if (!accountId) throw new Error('Chưa có tài khoản ' + provider);
  const lastModel = await call('settings.get', `lastModel.${accountId}`, null); const lastPerm = await call('settings.get', `lastPerm.${provider}`, null);
  const c = await call('convs.create', { provider, accountId, cwd: opts.cwd, projectId: opts.projectId, model: lastModel?.model, effort: lastModel?.effort, permissionMode: lastPerm || undefined });
  await loadConvs();
  set(s => ({ convs: s.convs.some(x => x.id === c.id) ? s.convs : [c, ...s.convs] }));
  await openConv(c.id);
  return c;
}
export function setActive(id: string) { set({ activeId: id, page: 'chat' }); saveTabs(); if (!state.data[id]) openConv(id, false).catch(() => {}); }

// ---- live events ----
function patchData(id: string, f: (d: ConvData) => Partial<ConvData>) {
  const d = state.data[id]; if (!d) return;
  set(s => ({ data: { ...s.data, [id]: { ...d, ...f(d) } } }));
}
function applyConvEvent(convId: string, ev: ConvEvent) {
  switch (ev.type) {
    case 'item': patchData(convId, d => {
      const i = d.items.findIndex(x => x.id === ev.item.id);
      const items = d.items.slice();
      if (i >= 0) items[i] = { ...items[i], ...ev.item, streaming: !!ev.item.streaming, text: ev.item.streaming && !ev.item.text ? items[i].text : ev.item.text }; else items.push(ev.item);
      return { items };
    }); break;
    case 'delta': patchData(convId, d => {
      const i = d.items.findIndex(x => x.id === ev.itemId);
      const items = d.items.slice();
      if (i < 0) items.push({ id: ev.itemId, role: ev.kind === 'tool' ? 'tool' : 'assistant', kind: ev.kind === 'thinking' ? 'thinking' : 'text', text: ev.text, ts: Date.now(), streaming: true });
      else if (items[i].kind === 'tool') items[i] = { ...items[i], tool: { ...items[i].tool!, output: (items[i].tool!.output || '') + ev.text } };
      else items[i] = { ...items[i], text: (items[i].text || '') + ev.text, streaming: true };
      return { items };
    }); break;
    case 'state': patchData(convId, d => ({ state: ev.state, error: ev.error, ...(ev.state === 'running' || ev.state === 'starting' ? (BUSY.includes(d.state) ? {} : { runSince: d.sentAt || Date.now() }) : { sentAt: 0 }) })); if (ev.state === 'idle' || ev.state === 'running') setTimeout(() => drainQueue(convId), 350); set(s => ({ convs: s.convs.map(c => (c.id === convId ? { ...c, state: ev.state } : c)) })); break;
    case 'bg': patchData(convId, () => ({ bg: ev.tasks })); set(s => ({ bg: { ...s.bg, [convId]: ev.tasks } })); break;
    case 'approval': patchData(convId, d => ({ approvals: [...d.approvals, ev.approval] })); break;
    case 'approval_done': patchData(convId, d => ({ approvals: d.approvals.filter(a => a.id !== ev.id) })); break;
    case 'meta': patchData(convId, d => ({ conv: { ...d.conv, session_id: ev.sessionId ?? d.conv.session_id, model: d.conv.model }, liveModel: ev.model } as any)); break;
    case 'result': patchData(convId, d => ({ lastResult: ev, items: d.items.map(x => (x.streaming ? { ...x, streaming: false } : x)) })); break;
  }
}

let convReload: any = null;
export async function init() {
  const [ui, accounts, providers, tabs, info] = await Promise.all([call('settings.get', 'ui', DEFAULT_UI), call('accounts.list'), call('providers.list'), call('settings.get', 'tabs', { tabs: [], activeId: null }), call('app.info').catch(() => null)]);
  setProviderLogos(providers); set({ ui: { ...DEFAULT_UI, ...ui }, accounts, providers, info });
  applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  await loadNexoIds().catch(() => {});
  await Promise.all([loadConvs(), loadProjects(), loadNotifications()]);
  set({ ready: true });
  // Restore tabs from cheap metadata only; a conversation's messages load when its tab is shown.
  const metas = (await Promise.all((tabs.tabs || []).map((id: string) => call('convs.get', id).catch(() => null)))).filter(Boolean) as Conversation[];
  const validTabs = metas.map(c => c.id).filter(id => !nexoIds.has(id));
  const activeId = validTabs.includes(tabs.activeId) ? tabs.activeId : validTabs[0] ?? null;
  set({ tabs: validTabs, tabConvs: Object.fromEntries(metas.map(c => [c.id, c])), activeId });
  if (activeId) openConv(activeId, false).catch(() => {});
  onEvent(async (ch, p) => {
    if (ch === 'conv') applyConvEvent(p.convId, p.ev);
    else if (ch === 'conv:reloaded') set(s => s.data[p.convId] ? { data: { ...s.data, [p.convId]: { ...s.data[p.convId], items: p.items, hasMore: p.hasMore } } } : {});
    else if (ch === 'convs:changed') { clearTimeout(convReload); convReload = setTimeout(async () => { await loadConvs(); set(s => { const data = { ...s.data }; for (const c of s.convs) if (data[c.id]) data[c.id] = { ...data[c.id], conv: { ...data[c.id].conv, ...c } }; return { data }; }); }, 250); }
    else if (ch === 'accounts:changed' || ch === 'usage:changed') { clearTimeout((init as any).t); (init as any).t = setTimeout(loadAccounts, 200); }
    else if (ch === 'toast') import('./components/ui').then(m => m.toast(p.text, !!p.err));
    else if (ch === 'projects:changed') loadProjects();
    else if (ch === 'notifications:changed') loadNotifications();
    else if (ch === 'running') set({ running: p });
    else if (ch === 'navigate') { if (p.convId) openConv(p.convId); if (p.page) set({ page: p.page }); }
    else if (ch === 'nexora:newChat') { await loadConvs(); await openConv(p.id, false); if (!p.send && p.prompt) { localStorage.setItem(`draft:${p.id}`, p.prompt); } if (!p.send && p.prompt) setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-insert', { detail: { id: p.id, text: p.prompt } })), 400); import('./components/ui').then(m => m.toast(`Claude đã mở chat mới: ${p.title}${p.send ? ' — đang chạy tin nhắn đầu' : ''}`)); }
    else if (ch === 'reload') location.reload();
    else if (ch === 'ready') { set({ info: await call('app.info') }); loadAccounts(); }
    window.dispatchEvent(new CustomEvent('nexora', { detail: { ch, p } }));
  });
}

bootWork = lastWork();

// ---- send + queue: like Claude Code, a message sent while a run is going joins that run right away. Only what can't
// join (CLI still starting, slash commands, "run again", stopped runs) waits in the queue. ----
const BUSY = ['running', 'starting', 'waiting_approval'];
export function sendMsg(id: string, text: string, atts: { path: string; name: string }[] = [], skill: any = null) {
  // show "working" immediately, before the CLI process has even spun up
  patchData(id, d => ({ hold: false, ...(BUSY.includes(d.state) ? {} : { sentAt: Date.now(), state: 'starting' as ConvState }) }));
  return call('convs.send', id, text, atts, { skill }).catch(e => { patchData(id, d => ({ sentAt: 0, state: d.state === 'starting' ? 'idle' : d.state })); throw e; });
}
export function queueMsg(id: string, q: Omit<Queued, 'id'>) { patchData(id, d => ({ queue: [...(d.queue || []), { ...q, id: Math.random().toString(36).slice(2) }] })); }
export function holdQueue(id: string, v: boolean) { patchData(id, () => ({ hold: v })); if (!v) drainQueue(id); }
export function unqueue(id: string, qid: string) { patchData(id, d => ({ queue: (d.queue || []).filter(x => x.id !== qid) })); }
export function drainQueue(id: string) {
  const d = state.data[id]; if (!d || d.hold || !d.queue?.length || d.state === 'starting') return;
  const busy = BUSY.includes(d.state);
  const [first, ...rest] = d.queue; if (busy && first.wait) return;
  patchData(id, () => ({ queue: rest }));
  sendMsg(id, first.text, first.atts, first.skill).then(() => { if (rest.length) drainQueue(id); }).catch(e => { patchData(id, dd => ({ queue: [busy ? { ...first, wait: true } : first, ...(dd.queue || [])] })); if (!busy) import('./components/ui').then(m => m.toastErr(e)); });
}

// ---------- per-account permissions ----------
/** What NEXORA may use each Claude/Codex account for. The default account may do everything; others only what the user ticked. */
export const PERMS = [
  { id: 'nexo', label: 'Trò chuyện với Nexo', hint: 'Có trong danh sách khi đổi tài khoản cho Nexo.' },
  { id: 'news', label: 'Hỏi AI về tin tức & bài học', hint: 'Dùng cho nút “Hỏi AI” trong mỗi bài báo.' },
  { id: 'switch', label: 'Dự phòng khi tài khoản khác sắp hết hạn mức', hint: 'Nexo gợi ý chuyển sang tài khoản này.' },
] as const;
export type Perm = typeof PERMS[number]['id'];
export const isAI = (a: any) => a && (a.provider === 'claude' || a.provider === 'codex');
export function can(a: any, perm: Perm): boolean {
  if (!isAI(a)) return false; if (a.is_default) return true;
  return (state.ui.accPerms?.[a.id] || []).includes(perm);
}
export function setPerms(id: string, perms: string[]) { setUI({ accPerms: { ...(state.ui.accPerms || {}), [id]: perms } }); }
/** Accounts allowed for a job, default account(s) first, then most quota left. */
export function accountsFor(perm: Perm, provider?: string) {
  const left = (a: any) => { const ws = (a.usage?.windows || []).filter((w: any) => w.usedPercent != null && !w.stale); return ws.length ? 100 - Math.max(...ws.map((w: any) => w.usedPercent)) : 50; };
  return state.accounts.filter(a => can(a, perm) && (!provider || a.provider === provider)).sort((x, y) => (y.is_default - x.is_default) || (left(y) - left(x)));
}
