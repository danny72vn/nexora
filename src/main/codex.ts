// Codex integration through the official `codex app-server` JSON-RPC protocol (the same one
// Codex Desktop / IDE extensions use). One app-server process per account (CODEX_HOME isolation).
import { spawn, type ChildProcess } from 'node:child_process';
import { accountEnv, getAccount, recordIdentity, type Account } from './accounts';
import { cliCmd, detectCli } from './shellenv';
import { log, now, uid, emit } from './core';
import { patchConv, getConv, registerArtifact, notify, autoTitle } from './store';
import { changeState, convEmit, pushItem, requestApproval, live, cancelApprovalsFor, type LiveSession, type SendOpts } from './sessions';
import { ingestCodexRateLimits } from './usage';
import type { ChatItem } from '../shared/types';

type Pending = { resolve: (v: any) => void; reject: (e: any) => void; method: string };

export class CodexServer {
  private proc: ChildProcess | null = null;
  private buf = '';
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private ready: Promise<void> | null = null;
  threadOwners = new Map<string, CodexSession>(); // threadId -> session
  lastUsed = now();
  constructor(public account: Account) {}

  start(): Promise<void> {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const cli = await detectCli('codex');
      if (!cli.path) throw new Error('Không tìm thấy Codex CLI trên máy.');
      const [cc, ca] = cliCmd(cli.path, ['app-server']); const p = spawn(cc, ca, { env: accountEnv(this.account), stdio: ['pipe', 'pipe', 'pipe'] });
      this.proc = p;
      p.stdout!.setEncoding('utf8');
      p.stdout!.on('data', (d: string) => this.onData(d));
      p.stderr!.on('data', d => log('warn', `[codex ${this.account.id}]`, String(d).slice(0, 400)));
      p.on('exit', code => {
        log('warn', 'codex app-server exited', this.account.id, code);
        for (const [, pr] of this.pending) pr.reject(new Error('Codex app-server đã dừng'));
        this.pending.clear(); this.proc = null; this.ready = null;
        for (const s of this.threadOwners.values()) s.onServerExit();
      });
      await this.request('initialize', { clientInfo: { name: 'nexora', title: 'NEXORA', version: '1.0.0' }, capabilities: { experimentalApi: true, requestAttestation: false } });
      this.notify('initialized');
      const acc = await this.request('account/read', { refreshToken: false }).catch(() => null);
      if (acc?.account?.type === 'chatgpt') recordIdentity(this.account.id, acc.account.email, acc.account.planType);
    })();
    this.ready.catch(() => { this.ready = null; });
    return this.ready;
  }
  alive() { return !!this.proc; }
  stop() { this.proc?.kill(); this.proc = null; this.ready = null; }

  private onData(d: string) {
    this.buf += d;
    let i: number;
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1);
      if (!line.trim()) continue;
      let m: any; try { m = JSON.parse(line); } catch { log('warn', 'codex bad json', line.slice(0, 200)); continue; }
      if (m.id !== undefined && m.method === undefined) {
        const p = this.pending.get(m.id); if (!p) continue; this.pending.delete(m.id);
        if (m.error) p.reject(Object.assign(new Error(m.error.message || 'Codex error'), { data: m.error })); else p.resolve(m.result);
      } else if (m.id !== undefined && m.method) this.onServerRequest(m);
      else if (m.method) this.onNotification(m.method, m.params);
    }
  }
  request(method: string, params?: any): Promise<any> {
    this.lastUsed = now();
    return new Promise((resolve, reject) => {
      if (!this.proc) return reject(new Error('Codex app-server chưa chạy'));
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject, method });
      this.proc.stdin!.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }
  notify(method: string, params?: any) { this.proc?.stdin!.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n'); }
  respond(id: any, result: any) { this.proc?.stdin!.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n'); }

  private onNotification(method: string, params: any) {
    if (method === 'account/rateLimits/updated') { ingestCodexRateLimits(this.account.id, params?.rateLimits ? { rateLimits: params.rateLimits } : params); return; }
    if (method === 'account/updated') { emit('accounts:changed', null); return; }
    if (method === 'mcpServer/startupStatus/updated') { emit('extensions:changed', { accountId: this.account.id }); return; }
    const tid = params?.threadId ?? params?.thread?.id;
    const s = tid ? this.threadOwners.get(tid) : undefined;
    if (s) s.onNotification(method, params);
  }
  private async onServerRequest(m: any) {
    const tid = m.params?.threadId ?? m.params?.conversationId;
    const s = tid ? this.threadOwners.get(tid) : undefined;
    if (!s) {
      // No owner (e.g. a thread opened by another client) — decline safely rather than auto-approve.
      const decline = m.method.startsWith('item/') ? { decision: 'decline' } : { decision: 'denied' };
      this.respond(m.id, m.method === 'item/tool/requestUserInput' ? { answers: {} } : decline);
      return;
    }
    try { this.respond(m.id, await s.onServerRequest(m.method, m.params)); }
    catch (e) { log('error', 'codex server request', String(e)); this.respond(m.id, { decision: 'decline' }); }
  }
}

const servers = new Map<string, CodexServer>();
export async function codexServer(accountId: string): Promise<CodexServer> {
  let s = servers.get(accountId);
  if (!s) { s = new CodexServer(getAccount(accountId)!); servers.set(accountId, s); }
  await s.start();
  return s;
}
export function stopAllCodex() { for (const s of servers.values()) s.stop(); servers.clear(); }
export function reapCodexServers(maxIdle = 30 * 60_000) {
  for (const [id, s] of servers) if (!s.threadOwners.size && now() - s.lastUsed > maxIdle) { s.stop(); servers.delete(id); }
}

export class CodexSession implements LiveSession {
  lastActive = now();
  private server: CodexServer | null = null;
  private threadId: string | null = null;
  private turnId: string | null = null;
  private running = false;
  private items = new Map<string, ChatItem>();
  constructor(public convId: string) {}
  busy() { return this.running; }

  private async ensure(opts: SendOpts) {
    const conv = getConv(this.convId)!;
    this.server = await codexServer(conv.account_id);
    if (this.threadId && this.server.threadOwners.get(this.threadId) === this) return;
    const common: any = { cwd: conv.cwd || undefined, model: (opts.model ?? conv.model) || undefined };
    const policy = (opts.permissionMode ?? conv.permission_mode) || 'config';
    if (policy !== 'config') { // otherwise respect the user's ~/.codex/config.toml
      const [approval, sandbox] = policy.split('|');
      common.approvalPolicy = approval; common.sandbox = sandbox;
    }
    let res: any;
    if (conv.session_id) res = await this.server.request('thread/resume', { threadId: conv.session_id, ...common, excludeTurns: true });
    else res = await this.server.request('thread/start', common);
    this.threadId = res.thread.id;
    this.server.threadOwners.set(this.threadId!, this);
    patchConv(this.convId, { session_id: this.threadId, model: conv.model || null });
    convEmit(this.convId, { type: 'meta', sessionId: this.threadId!, model: res.model, cwd: res.cwd });
  }

  async send(text: string, attachments: { path: string; name: string; mime?: string }[], opts: SendOpts) {
    this.lastActive = now();
    const input: any[] = [{ type: 'text', text, text_elements: [] }];
    for (const a of attachments) {
      if (/\.(png|jpe?g|gif|webp)$/i.test(a.path)) input.push({ type: 'localImage', path: a.path });
      else input.push({ type: 'mention', name: a.name, path: a.path });
    }
    if (opts.skill) input.push({ type: 'skill', name: opts.skill.name, path: opts.skill.path });
    const userItem: ChatItem = { id: uid('u_'), role: 'user', kind: 'text', text, attachments, ts: now() };
    if (this.running) {
      // Mid-turn: official `turn/steer` adds the message to the turn that is already going.
      for (let i = 0; i < 40 && this.running && !this.turnId; i++) await new Promise(r => setTimeout(r, 100)); // turn/start still answering
      if (this.running) {
        try {
          await this.server!.request('turn/steer', { threadId: this.threadId, input, expectedTurnId: this.turnId });
          pushItem(this.convId, { ...userItem, ts: now() }); return;
        } catch (e) { log('info', 'turn/steer refused', this.convId, String(e)); if (this.running) throw e; } // turn just ended → send normally below
      }
    }
    pushItem(this.convId, userItem);
    autoTitle(this.convId, text);
    changeState(this.convId, 'starting');
    try { await this.ensure(opts); } catch (e: any) { return this.fail(e); }
    const conv = getConv(this.convId)!;
    const params: any = { threadId: this.threadId, input, model: (opts.model ?? conv.model) || undefined, effort: (opts.effort ?? conv.effort) || undefined };
    if (opts.model !== undefined) patchConv(this.convId, { model: opts.model });
    if (opts.effort !== undefined) patchConv(this.convId, { effort: opts.effort });
    this.running = true; changeState(this.convId, 'running');
    try {
      const r = await this.server!.request('turn/start', params);
      this.turnId = r.turn?.id ?? null;
    } catch (e: any) { this.fail(e); }
  }
  private fail(e: any) {
    const msg = e?.message || String(e);
    log('error', 'codex session', this.convId, msg);
    pushItem(this.convId, { id: uid('err_'), role: 'error', kind: 'notice', text: msg, ts: now() });
    this.running = false; cancelApprovalsFor(this.convId); changeState(this.convId, 'error', msg);
  }
  onServerExit() { if (this.running) { this.running = false; cancelApprovalsFor(this.convId); changeState(this.convId, 'stopped'); } this.threadId = null; }
  async interrupt() {
    if (this.server && this.threadId && this.turnId && this.running) await this.server.request('turn/interrupt', { threadId: this.threadId, turnId: this.turnId }).catch(e => log('warn', 'interrupt', String(e)));
    cancelApprovalsFor(this.convId);
  }
  close() {
    if (this.server && this.threadId) { this.server.request('thread/unsubscribe', { threadId: this.threadId }).catch(() => {}); this.server.threadOwners.delete(this.threadId); }
    this.threadId = null; this.running = false;
  }
  async setModel(m: string | null) { patchConv(this.convId, { model: m }); }
  async setEffort(e: string | null) { patchConv(this.convId, { effort: e }); }
  async setPermissionMode(m: string) { patchConv(this.convId, { permission_mode: m }); if (this.server && this.threadId) { this.close(); } }

  onNotification(method: string, p: any) {
    this.lastActive = now();
    convEmit(this.convId, { type: 'raw', dir: 'in', data: { method, params: p } });
    switch (method) {
      case 'turn/started': this.turnId = p.turn?.id ?? this.turnId; this.running = true; changeState(this.convId, 'running'); break;
      case 'item/started': case 'item/completed': {
        const it = mapItem(p.item, method === 'item/completed');
        if (!it) break;
        this.items.set(it.id, it);
        if (p.item.type === 'userMessage') break; // we already show the user's message
        pushItem(this.convId, it, method === 'item/completed');
        if (method === 'item/completed' && p.item.type === 'fileChange' && p.item.status === 'completed') for (const c of p.item.changes || []) registerArtifact(c.path, this.convId, 'codex');
        break;
      }
      case 'item/agentMessage/delta': convEmit(this.convId, { type: 'delta', itemId: p.itemId, text: p.delta, kind: 'text' }); break;
      case 'item/reasoning/summaryTextDelta': case 'item/reasoning/textDelta': convEmit(this.convId, { type: 'delta', itemId: p.itemId, text: p.delta, kind: 'thinking' }); break;
      case 'item/commandExecution/outputDelta': convEmit(this.convId, { type: 'delta', itemId: p.itemId, text: p.delta, kind: 'tool' }); break;
      case 'turn/completed': {
        this.running = false; this.turnId = null;
        const t = p.turn;
        if (t?.status === 'failed' && t.error) pushItem(this.convId, { id: uid('err_'), role: 'error', kind: 'notice', text: t.error.message || 'Turn thất bại', ts: now() });
        if (t?.status === 'interrupted') pushItem(this.convId, { id: uid('sys_'), role: 'system', kind: 'notice', text: 'Đã dừng tác vụ.', ts: now() });
        convEmit(this.convId, { type: 'result', durationMs: t?.durationMs ?? undefined, isError: t?.status === 'failed' });
        changeState(this.convId, 'idle');
        notify('task_done', 'Codex đã hoàn thành', getConv(this.convId)?.title || '', this.convId);
        break;
      }
      case 'thread/name/updated': if (p.threadName || p.name) patchConv(this.convId, { title: p.threadName || p.name }); break;
      case 'error': if (p?.willRetry) break; pushItem(this.convId, { id: uid('err_'), role: 'error', kind: 'notice', text: p?.error?.message || 'Codex error', ts: now() }); break;
      case 'turn/plan/updated': {
        const steps = (p.plan || []).map((s: any) => `${s.status === 'completed' ? '✓' : s.status === 'inProgress' ? '▸' : '○'} ${s.step}`).join('\n');
        pushItem(this.convId, { id: `plan:${p.turnId}`, role: 'assistant', kind: 'plan', text: steps, ts: now() });
        break;
      }
    }
  }

  async onServerRequest(method: string, p: any): Promise<any> {
    const ok = (d: string) => d === 'allow' || d === 'allow_session';
    if (method === 'item/commandExecution/requestApproval' || method === 'execCommandApproval') {
      const cmd = p.command ?? (Array.isArray(p.command) ? p.command.join(' ') : '');
      const d = await requestApproval({ convId: this.convId, provider: 'codex', kind: 'command', title: `Chạy lệnh: ${String(cmd).slice(0, 200)}`, detail: [p.reason, p.cwd ? `Thư mục: ${p.cwd}` : ''].filter(Boolean).join('\n'), input: p, canAlwaysAllow: true });
      if (method === 'execCommandApproval') return { decision: d.decision === 'allow' ? 'approved' : d.decision === 'allow_session' ? 'approved_for_session' : 'denied' };
      return { decision: d.decision === 'allow' ? 'accept' : d.decision === 'allow_session' ? 'acceptForSession' : 'decline' };
    }
    if (method === 'item/fileChange/requestApproval' || method === 'applyPatchApproval') {
      const it = this.items.get(p.itemId);
      const files = it?.tool?.files?.map(f => f.path).join(', ') || p.grantRoot || '';
      const d = await requestApproval({ convId: this.convId, provider: 'codex', kind: 'file', title: `Sửa file: ${files}`.slice(0, 300), detail: p.reason || undefined, input: it?.tool?.files || p, canAlwaysAllow: true });
      if (method === 'applyPatchApproval') return { decision: d.decision === 'allow' ? 'approved' : d.decision === 'allow_session' ? 'approved_for_session' : 'denied' };
      return { decision: d.decision === 'allow' ? 'accept' : d.decision === 'allow_session' ? 'acceptForSession' : 'decline' };
    }
    if (method === 'item/permissions/requestApproval') {
      const d = await requestApproval({ convId: this.convId, provider: 'codex', kind: 'permissions', title: 'Codex xin thêm quyền', detail: [p.reason, JSON.stringify(p.permissions)].filter(Boolean).join('\n'), input: p, canAlwaysAllow: true });
      return ok(d.decision) ? { permissions: p.permissions, scope: d.decision === 'allow_session' ? 'session' : 'turn' } : { permissions: {}, scope: 'turn' };
    }
    if (method === 'item/tool/requestUserInput') {
      const qs = (p.questions || []).map((qq: any, i: number) => ({ id: qq.id ?? String(i), question: qq.question ?? qq.prompt ?? '', header: qq.header, options: (qq.options || []).map((o: any) => ({ label: o.label ?? String(o), description: o.description })) }));
      const d = await requestApproval({ convId: this.convId, provider: 'codex', kind: 'question', title: 'Codex đang hỏi bạn', questions: qs, canAlwaysAllow: false });
      const answers: Record<string, any> = {};
      for (const qq of qs) answers[qq.id] = { answers: d.answers?.[qq.id] ? [d.answers[qq.id]] : [] };
      return { answers };
    }
    if (method === 'mcpServer/elicitation/request') return { action: 'decline', content: null, _meta: null };
    return { decision: 'decline' };
  }
}

export function mapItem(it: any, done: boolean): ChatItem | null {
  const ts = it.startedAtMs || now();
  switch (it.type) {
    case 'userMessage': return { id: it.id, role: 'user', kind: 'text', text: (it.content || []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n'), ts };
    case 'agentMessage': return { id: it.id, role: 'assistant', kind: 'text', text: it.text, ts, streaming: !done };
    case 'reasoning': return { id: it.id, role: 'assistant', kind: 'thinking', text: [...(it.summary || []), ...(it.content || [])].join('\n') || '', ts, streaming: !done };
    case 'plan': return { id: it.id, role: 'assistant', kind: 'plan', text: it.text, ts };
    case 'commandExecution': return { id: it.id, role: 'tool', kind: 'tool', ts, tool: { name: 'Shell', input: { command: it.command, cwd: it.cwd }, output: it.aggregatedOutput ?? undefined, status: statusOf(it.status, done) } };
    case 'fileChange': return { id: it.id, role: 'tool', kind: 'tool', ts, tool: { name: 'Sửa file', input: null, status: statusOf(it.status, done), files: (it.changes || []).map((c: any) => ({ path: c.path, diff: c.diff, kind: c.kind?.type || c.kind })) } };
    case 'mcpToolCall': return { id: it.id, role: 'tool', kind: 'tool', ts, tool: { name: `${it.server}/${it.tool}`, server: it.server, input: it.arguments, output: it.error?.message || (it.result ? JSON.stringify(it.result.content ?? it.result).slice(0, 20000) : undefined), status: statusOf(it.status, done) } };
    case 'webSearch': return { id: it.id, role: 'tool', kind: 'tool', ts, tool: { name: 'Web search', input: { query: it.query }, status: done ? 'done' : 'running' } };
    case 'dynamicToolCall': return { id: it.id, role: 'tool', kind: 'tool', ts, tool: { name: it.tool, input: it.arguments, status: statusOf(it.status, done) } };
    case 'imageView': return { id: it.id, role: 'tool', kind: 'tool', ts, tool: { name: 'Xem ảnh', input: { path: it.path }, status: 'done' } };
    case 'contextCompaction': return { id: it.id, role: 'system', kind: 'notice', text: 'Đã nén ngữ cảnh hội thoại.', ts };
    default: return null;
  }
}
function statusOf(s: string, done: boolean): 'running' | 'done' | 'error' | 'denied' {
  if (s === 'failed') return 'error';
  if (s === 'declined') return 'denied';
  if (s === 'completed') return 'done';
  return done ? 'done' : 'running';
}

export function getCodexSession(convId: string): CodexSession {
  let s = live.get(convId) as CodexSession | undefined;
  if (!s) { s = new CodexSession(convId); live.set(convId, s); }
  return s;
}
