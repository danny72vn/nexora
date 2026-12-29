// Session hub: live agent sessions, batched streaming to the renderer, approvals, raw event log.
import { emit, now, uid, log } from './core';
import { upsertItem, setState, getConv, notify, patchConv } from './store';
import type { ApprovalDecision, ApprovalRequest, ChatItem, ConvEvent, ConvState } from '../shared/types';
import { getSetting } from './db';

export interface LiveSession {
  convId: string;
  send(text: string, attachments: { path: string; name: string; mime?: string }[], opts: SendOpts): Promise<void>;
  interrupt(): Promise<void>;
  close(): void;
  setModel?(model: string | null): Promise<void>;
  setEffort?(effort: string | null): Promise<void>;
  setPermissionMode?(mode: string): Promise<void>;
  busy(): boolean;
  lastActive: number;
}
export type SendOpts = { model?: string | null; effort?: string | null; permissionMode?: string | null; skill?: { name: string; path: string } | null };

export const live = new Map<string, LiveSession>();
const approvals = new Map<string, { req: ApprovalRequest; resolve: (d: ApprovalDecision) => void }>();
const rawLog = new Map<string, { ts: number; dir: string; data: unknown }[]>();

// ---- emitter with delta batching (keeps the UI smooth during fast streaming) ----
const pendingDeltas = new Map<string, Map<string, { text: string; kind?: any }>>();
let flushTimer: NodeJS.Timeout | null = null;
function flushDeltas() {
  flushTimer = null;
  for (const [convId, m] of pendingDeltas) for (const [itemId, d] of m) emit('conv', { convId, ev: { type: 'delta', itemId, text: d.text, kind: d.kind } satisfies ConvEvent });
  pendingDeltas.clear();
}
export function convEmit(convId: string, ev: ConvEvent) {
  if (ev.type === 'delta') {
    let m = pendingDeltas.get(convId); if (!m) pendingDeltas.set(convId, (m = new Map()));
    const cur = m.get(ev.itemId); m.set(ev.itemId, { text: (cur?.text || '') + ev.text, kind: ev.kind });
    if (!flushTimer) flushTimer = setTimeout(flushDeltas, 40);
    return;
  }
  if (ev.type === 'raw') {
    let arr = rawLog.get(convId); if (!arr) rawLog.set(convId, (arr = []));
    arr.push({ ts: now(), dir: ev.dir, data: ev.data }); if (arr.length > 600) arr.splice(0, arr.length - 600);
    if (!getSetting('devMode', false)) return;
  }
  if (ev.type === 'item' || ev.type === 'state') flushDeltas();
  emit('conv', { convId, ev });
}
export const getRawLog = (convId: string) => rawLog.get(convId) || [];

export function pushItem(convId: string, item: ChatItem, persist = true) {
  if (persist && !item.streaming) upsertItem(convId, item);
  convEmit(convId, { type: 'item', item });
  if (!item.streaming) patchConv(convId, { updated_at: now() });
}
export function changeState(convId: string, state: ConvState, error?: string) {
  setState(convId, state);
  convEmit(convId, { type: 'state', state, error });
  emit('running', runningCount());
}
export const runningCount = () => [...live.values()].filter(s => s.busy()).length;

// ---- approvals ----
export function requestApproval(req: Omit<ApprovalRequest, 'id' | 'ts'>, signal?: AbortSignal): Promise<ApprovalDecision> {
  const full: ApprovalRequest = { ...req, id: uid('ap_'), ts: now() };
  return new Promise(resolve => {
    approvals.set(full.id, { req: full, resolve });
    changeState(req.convId, 'waiting_approval');
    convEmit(req.convId, { type: 'approval', approval: full });
    const conv = getConv(req.convId);
    notify('approval', `${req.provider === 'claude' ? 'Claude Code' : 'Codex'} cần phê duyệt`, `${conv?.title || ''}: ${req.title}`.slice(0, 180), req.convId);
    signal?.addEventListener('abort', () => { if (approvals.has(full.id)) decideApproval({ id: full.id, decision: 'deny', message: 'aborted' }); });
  });
}
export function decideApproval(d: ApprovalDecision) {
  const a = approvals.get(d.id); if (!a) return false;
  approvals.delete(d.id);
  convEmit(a.req.convId, { type: 'approval_done', id: d.id });
  if (![...approvals.values()].some(x => x.req.convId === a.req.convId)) changeState(a.req.convId, 'running');
  a.resolve(d);
  return true;
}
export const pendingApprovals = (convId?: string) => [...approvals.values()].map(a => a.req).filter(r => !convId || r.convId === convId);
export function cancelApprovalsFor(convId: string) {
  for (const [id, a] of approvals) if (a.req.convId === convId) { approvals.delete(id); convEmit(convId, { type: 'approval_done', id }); a.resolve({ id, decision: 'deny', message: 'Session stopped' }); }
}

/** Close sessions idle for a while to release CLI processes (they can be resumed later by session id). */
export function reapIdle(maxIdleMs = 20 * 60_000) {
  for (const [id, s] of live) if (!s.busy() && now() - s.lastActive > maxIdleMs && !pendingApprovals(id).length) {
    log('info', 'closing idle session', id); s.close(); live.delete(id);
  }
}
