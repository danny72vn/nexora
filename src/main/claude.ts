// Claude Code integration through the official Agent SDK, driving the user's installed `claude`
// executable (pathToClaudeCodeExecutable) with the account's own config dir. Uses the existing login;
// API-key env vars are stripped so requests stay on the subscription (no surprise API charges).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { query, type Query, type SDKMessage, type SDKUserMessage, type PermissionResult } from '@anthropic-ai/claude-agent-sdk';
import { accountEnv, getAccount, recordIdentity, type Account } from './accounts';
import { detectCli } from './shellenv';
import { log, now, uid } from './core';
import { patchConv, getConv, registerArtifact, notify, autoTitle } from './store';
import { changeState, convEmit, pushItem, requestApproval, live, cancelApprovalsFor, type LiveSession, type SendOpts } from './sessions';
import { ingestClaudeRateLimit } from './usage';
import type { BgTask, ChatItem } from '../shared/types';
import { nexoraMcp } from './nexoraTools';

const FILE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const IMG = /\.(png|jpe?g|gif|webp)$/i;

class Inbox implements AsyncIterable<SDKUserMessage> {
  private q: SDKUserMessage[] = []; private wake: (() => void) | null = null; private closed = false;
  push(m: SDKUserMessage) { this.q.push(m); this.wake?.(); }
  close() { this.closed = true; this.wake?.(); }
  async *[Symbol.asyncIterator]() {
    while (!this.closed) {
      if (this.q.length) { yield this.q.shift()!; continue; }
      await new Promise<void>(r => (this.wake = r)); this.wake = null;
    }
  }
}

export class ClaudeSession implements LiveSession {
  lastActive = now();
  private q: Query | null = null;
  private inbox = new Inbox();
  private running = false;
  private curMsg = '';
  private blockCount = new Map<string, number>();
  private tools = new Map<string, ChatItem>();
  private streamText = new Map<string, string>();
  private account: Account;
  /** Background jobs still going after the turn ended; "done" is announced only once this is empty. */
  private bg = new Map<string, BgTask>();
  private doneTimer: NodeJS.Timeout | null = null;
  constructor(public convId: string) {
    const c = getConv(convId)!; this.account = getAccount(c.account_id)!;
  }
  busy() { return this.running; }
  bgTasks() { return [...this.bg.values()]; }
  private emitBg() { convEmit(this.convId, { type: 'bg', tasks: this.bgTasks() }); }
  private bgAdd(id: string, desc: string, kind: string) {
    if (!id || this.bg.has(id)) return;
    this.bg.set(id, { id, desc: (desc || 'Việc chạy ngầm').slice(0, 160), kind: kind || 'task', start: now() }); this.emitBg();
  }
  private bgDel(id: string) { if (this.bg.delete(id)) { this.emitBg(); this.maybeDone(); } }
  /** A turn that ends while jobs still run in the background is not "done": wait for them, and for the turn the agent usually starts when one finishes. */
  private maybeDone() {
    if (this.doneTimer) clearTimeout(this.doneTimer);
    this.doneTimer = setTimeout(() => {
      this.doneTimer = null;
      if (this.running || this.bg.size) return;
      const c = getConv(this.convId);
      notify('task_done', 'Claude Code đã hoàn thành', c?.title || '', this.convId);
    }, 2500);
  }
  /** The agent started a turn by itself (a background job finished and reported back): show it as running again. */
  private autoTurn() { if (this.running) return; this.running = true; if (this.doneTimer) { clearTimeout(this.doneTimer); this.doneTimer = null; } changeState(this.convId, 'running'); }

  private async ensure(opts: SendOpts) {
    if (this.q) return;
    const conv = getConv(this.convId)!;
    const cli = await detectCli('claude');
    if (!cli.path) throw new Error('Không tìm thấy Claude Code trên máy. Cài đặt rồi bấm "Phát hiện lại" trong Cài đặt.');
    const env = accountEnv(this.account);
    // A session started in Claude Desktop lives in ~/.claude even when it belongs to a profile account.
    // To continue it as that same account, the CLI must find it in the profile: copy it there once (the
    // original file is left untouched) and follow the copy from now on.
    const cfg = this.account.config_dir;
    if (cfg && conv.session_id && conv.native_path && fs.existsSync(conv.native_path) && !path.resolve(conv.native_path).startsWith(path.resolve(cfg) + path.sep)) {
      const dest = path.join(cfg, 'projects', path.basename(path.dirname(conv.native_path)), path.basename(conv.native_path));
      if (!fs.existsSync(dest)) { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.copyFileSync(conv.native_path, dest); }
      patchConv(conv.id, { native_path: dest });
    }
    changeState(this.convId, 'starting');
    this.q = query({
      prompt: this.inbox,
      options: {
        pathToClaudeCodeExecutable: cli.path,
        env,
        cwd: conv.cwd || env.HOME || os.homedir(),
        resume: conv.session_id || undefined,
        model: (opts.model ?? conv.model) || undefined,
        effort: ((opts.effort ?? conv.effort) || undefined) as any,
        permissionMode: ((opts.permissionMode ?? conv.permission_mode) || 'default') as any,
        ...(((opts.permissionMode ?? conv.permission_mode) === 'bypassPermissions') ? { allowDangerouslySkipPermissions: true } : {}),
        includePartialMessages: true,
        settingSources: ['user', 'project', 'local'],
        mcpServers: { nexora: nexoraMcp(this.convId) },
        canUseTool: (tool, input, o) => this.onPermission(tool, input, o),
        stderr: (d: string) => log('warn', `[claude ${this.convId}]`, d.slice(0, 500)),
      },
    });
    this.consume().catch(e => this.fail(e));
  }

  private fail(e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    log('error', 'claude session error', this.convId, msg);
    pushItem(this.convId, { id: uid('err_'), role: 'error', kind: 'notice', text: msg, ts: now() });
    this.running = false; this.q = null; this.inbox.close(); this.inbox = new Inbox();
    cancelApprovalsFor(this.convId);
    if (this.bg.size) { this.bg.clear(); this.emitBg(); }
    changeState(this.convId, 'error', msg);
  }

  async send(text: string, attachments: { path: string; name: string; mime?: string }[], opts: SendOpts) {
    this.lastActive = now();
    const content: any[] = [];
    const notes: string[] = [];
    for (const a of attachments) {
      if (IMG.test(a.path) && fs.statSync(a.path).size < 5 * 1024 * 1024) {
        const ext = path.extname(a.path).slice(1).toLowerCase().replace('jpg', 'jpeg');
        content.push({ type: 'image', source: { type: 'base64', media_type: `image/${ext}`, data: fs.readFileSync(a.path).toString('base64') } });
      } else notes.push(a.path);
    }
    const body = notes.length ? `${text}\n\nTệp đính kèm (đường dẫn trên máy):\n${notes.map(n => `- ${n}`).join('\n')}` : text;
    content.unshift({ type: 'text', text: body });
    const userItem: ChatItem = { id: uid('u_'), role: 'user', kind: 'text', text, attachments, ts: now() };
    pushItem(this.convId, userItem);
    autoTitle(this.convId, text);
    const wasOpen = !!this.q;
    // A turn is already going: hand the message to the CLI now. It reads it at the next step of this same turn
    // (like typing in Claude Code), and the state stays as it is — it may be waiting for an approval.
    if (wasOpen && this.running) {
      this.inbox.push({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null, priority: 'next' } as SDKUserMessage);
      return;
    }
    if (!wasOpen) changeState(this.convId, 'starting'); // spinning up the CLI takes a few seconds: say so right away
    await this.ensure(opts);
    if (wasOpen) {
      if (opts.model !== undefined) await this.setModel(opts.model);
      if (opts.effort !== undefined) await this.setEffort(opts.effort);
      if (opts.permissionMode) await this.setPermissionMode(opts.permissionMode);
    }
    this.running = true;
    changeState(this.convId, 'running');
    this.inbox.push({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null } as SDKUserMessage);
  }

  async interrupt() { if (this.q && this.running) { await this.q.interrupt().catch(() => {}); } cancelApprovalsFor(this.convId); }
  close() { try { this.inbox.close(); this.q?.close(); } catch { /* ignore */ } this.q = null; this.running = false; }
  async setModel(m: string | null) { patchConv(this.convId, { model: m }); await this.q?.setModel(m || undefined).catch(e => log('warn', 'setModel', String(e))); }
  async setEffort(e: string | null) { patchConv(this.convId, { effort: e }); await this.q?.applyFlagSettings({ effortLevel: (e || null) as any }).catch(x => log('warn', 'setEffort', String(x))); }
  async setPermissionMode(m: string) {
    // "Cho phép tất cả" needs a session started with that allowed: restart quietly (history resumes) when idle.
    if (m === 'bypassPermissions' && this.q) { if (this.running) throw new Error('Đợi lượt hiện tại xong rồi đổi sang "Cho phép tất cả".'); patchConv(this.convId, { permission_mode: m }); this.close(); return; }
    patchConv(this.convId, { permission_mode: m }); await this.q?.setPermissionMode(m as any).catch(x => log('warn', 'setPermissionMode', String(x)));
  }

  private async onPermission(tool: string, input: Record<string, unknown>, o: any): Promise<PermissionResult> {
    if (tool === 'AskUserQuestion') {
      const qs = ((input.questions as any[]) || []).map((qq, i) => ({ id: String(i), question: qq.question, header: qq.header, options: qq.options || [], multi: !!qq.multiSelect }));
      const d = await requestApproval({ convId: this.convId, provider: 'claude', kind: 'question', title: 'Claude đang hỏi bạn', questions: qs, canAlwaysAllow: false, input }, o.signal);
      if (d.decision === 'deny') return { behavior: 'deny', message: d.message || 'Người dùng bỏ qua câu hỏi.' };
      const answers: Record<string, string> = {};
      for (const qq of qs) answers[qq.question] = d.answers?.[qq.id] ?? '';
      return { behavior: 'allow', updatedInput: { ...input, answers } };
    }
    const isNew = tool === 'mcp__nexora__new_chat';
    const title = isNew ? `Claude muốn mở chat mới: “${String(input.title || '')}”` : o.title || `${o.displayName || tool}`;
    const detail = isNew
      ? `Cùng tài khoản${input.cwd ? `, thư mục ${input.cwd}` : ', cùng thư mục'}. ${input.send === false ? 'Chỉ mở chat, tin nhắn đầu để sẵn trong ô nhập (chưa gửi):' : 'Sẽ gửi ngay tin nhắn đầu:'}\n${String(input.prompt || '')}`
      : [o.description, o.decisionReason, o.blockedPath ? `Đường dẫn: ${o.blockedPath}` : ''].filter(Boolean).join('\n');
    const d = await requestApproval({ convId: this.convId, provider: 'claude', kind: 'tool', title, detail, input: { tool, ...input }, canAlwaysAllow: !!o.suggestions?.length }, o.signal);
    if (d.decision === 'deny') return { behavior: 'deny', message: d.message || 'Người dùng từ chối.' };
    if (d.decision === 'allow_session' && o.suggestions?.length) {
      // Only remember for this session — never write the user's settings files from NEXORA.
      return { behavior: 'allow', updatedInput: input, updatedPermissions: o.suggestions.map((s: any) => ({ ...s, destination: 'session' })) };
    }
    return { behavior: 'allow', updatedInput: input };
  }

  private async consume() {
    for await (const m of this.q! as AsyncIterable<SDKMessage>) {
      this.lastActive = now();
      convEmit(this.convId, { type: 'raw', dir: 'in', data: m });
      try { this.handle(m as any); } catch (e) { log('error', 'claude handle', String(e)); }
    }
    // stream ended (process exited)
    if (this.running) changeState(this.convId, 'stopped');
    this.running = false; this.q = null; this.inbox = new Inbox();
    if (this.bg.size) { this.bg.clear(); this.emitBg(); }
  }

  private handle(m: any) {
    switch (m.type) {
      case 'system':
        if (m.subtype === 'init') {
          patchConv(this.convId, { session_id: m.session_id, model: getConv(this.convId)?.model || null });
          convEmit(this.convId, { type: 'meta', sessionId: m.session_id, model: m.model, cwd: m.cwd });
          this.q?.accountInfo().then(a => recordIdentity(this.account.id, a.email, a.subscriptionType)).catch(() => {});
        } else if (m.subtype === 'compact_boundary') pushItem(this.convId, { id: uid('sys_'), role: 'system', kind: 'notice', text: 'Đã nén ngữ cảnh hội thoại (compact).', ts: now() });
        else if (m.subtype === 'background_tasks_changed') {
          // Level signal from the CLI: replace the whole set (skip housekeeping watchers).
          const keep = new Map<string, BgTask>();
          for (const t of (m.tasks || []) as any[]) if (!t.ambient) keep.set(t.task_id, this.bg.get(t.task_id) || { id: t.task_id, desc: String(t.description || 'Việc chạy ngầm').slice(0, 160), kind: t.task_type || 'task', start: now() });
          const had = this.bg.size; this.bg = keep; this.emitBg(); if (had && !keep.size) this.maybeDone();
        }
        else if (m.subtype === 'task_started') { if (m.is_backgrounded && !m.ambient && !m.skip_transcript) this.bgAdd(m.task_id, m.description, m.task_type); }
        else if (m.subtype === 'task_updated') {
          const p = m.patch || {};
          if (p.is_backgrounded) this.bgAdd(m.task_id, p.description || '', 'task');
          if (p.status && !['pending', 'running', 'paused'].includes(p.status)) this.bgDel(m.task_id);
        }
        else if (m.subtype === 'task_progress') { const t = this.bg.get(m.task_id); if (t && (m.summary || m.last_tool_name)) { t.summary = String(m.summary || m.last_tool_name).slice(0, 160); this.emitBg(); } }
        else if (m.subtype === 'task_notification') this.bgDel(m.task_id);
        else if (m.subtype === 'api_retry') pushItem(this.convId, { id: uid('sys_'), role: 'system', kind: 'notice', text: `Đang thử lại yêu cầu (lần ${m.attempt ?? ''})…`, ts: now() }, false);
        return;
      case 'stream_event': {
        if (m.parent_tool_use_id) return; // subagent internals are summarised by the parent tool
        const ev = m.event;
        if (ev.type === 'message_start') { this.curMsg = ev.message.id; this.autoTurn(); return; }
        if (ev.type === 'content_block_start') {
          const b = ev.content_block;
          if (b.type === 'text' || b.type === 'thinking') {
            const id = `${this.curMsg}:${ev.index}`; this.streamText.set(id, '');
            pushItem(this.convId, { id, role: 'assistant', kind: b.type === 'text' ? 'text' : 'thinking', text: '', ts: now(), streaming: true }, false);
          }
          return;
        }
        if (ev.type === 'content_block_delta') {
          const id = `${this.curMsg}:${ev.index}`;
          if (ev.delta.type === 'text_delta') convEmit(this.convId, { type: 'delta', itemId: id, text: ev.delta.text, kind: 'text' });
          else if (ev.delta.type === 'thinking_delta') convEmit(this.convId, { type: 'delta', itemId: id, text: ev.delta.thinking, kind: 'thinking' });
        }
        return;
      }
      case 'assistant': {
        if (m.parent_tool_use_id) return;
        this.autoTurn();
        const msgId = m.message.id;
        if (m.error) pushItem(this.convId, { id: uid('err_'), role: 'error', kind: 'notice', text: describeError(m.error), ts: now() });
        for (const b of m.message.content || []) {
          const idx = this.blockCount.get(msgId) ?? 0; this.blockCount.set(msgId, idx + 1);
          if (b.type === 'text') pushItem(this.convId, { id: `${msgId}:${idx}`, role: 'assistant', kind: 'text', text: b.text, ts: now() });
          else if (b.type === 'thinking' || b.type === 'redacted_thinking') pushItem(this.convId, { id: `${msgId}:${idx}`, role: 'assistant', kind: 'thinking', text: b.thinking || '(suy luận ẩn)', ts: now() });
          else if (b.type === 'tool_use' || b.type === 'server_tool_use' || b.type === 'mcp_tool_use') {
            const files = FILE_TOOLS.has(b.name) && b.input?.file_path ? [{ path: b.input.file_path, diff: editDiff(b.name, b.input), kind: b.name }] : undefined;
            const item: ChatItem = { id: `tool:${b.id}`, role: 'tool', kind: 'tool', ts: now(), tool: { name: b.name, input: b.input, status: 'running', files } };
            this.tools.set(b.id, item); pushItem(this.convId, item);
          }
        }
        return;
      }
      case 'user': {
        if (m.parent_tool_use_id) return;
        const content = Array.isArray(m.message?.content) ? m.message.content : [];
        for (const b of content) if (b.type === 'tool_result') {
          const item = this.tools.get(b.tool_use_id); if (!item) continue;
          const out = typeof b.content === 'string' ? b.content : (b.content || []).map((c: any) => (c.type === 'text' ? c.text : `[${c.type}]`)).join('\n');
          const denied = b.is_error && /denied|rejected|từ chối/i.test(out);
          item.tool = { ...item.tool!, output: out.slice(0, 20000), status: b.is_error ? (denied ? 'denied' : 'error') : 'done' };
          pushItem(this.convId, item);
          if (!b.is_error) for (const f of item.tool.files || []) registerArtifact(f.path, this.convId, 'claude');
          this.tools.delete(b.tool_use_id);
        }
        return;
      }
      case 'result': {
        this.running = false;
        convEmit(this.convId, { type: 'result', costUsd: m.total_cost_usd, durationMs: m.duration_ms, turns: m.num_turns, isError: m.is_error });
        if (m.is_error && m.subtype !== 'success') pushItem(this.convId, { id: uid('err_'), role: 'error', kind: 'notice', text: (m.errors || []).join('\n') || `Lỗi: ${m.subtype}`, ts: now() });
        changeState(this.convId, 'idle');
        this.maybeDone(); // announced only if nothing is left running in the background
        return;
      }
      case 'rate_limit_event':
        ingestClaudeRateLimit(this.account.id, m.rate_limit_info);
        return;
      case 'auth_status':
        if (m.error) pushItem(this.convId, { id: uid('err_'), role: 'error', kind: 'notice', text: `Xác thực: ${m.error}`, ts: now() });
        return;
    }
  }
}

function describeError(e: string) {
  const map: Record<string, string> = {
    authentication_failed: 'Phiên đăng nhập Claude Code không hợp lệ hoặc đã hết hạn. Mở Tài khoản → Đăng nhập.',
    rate_limit: 'Đã chạm hạn mức của gói. Xem Trang chủ để biết thời gian reset.',
    billing_error: 'Lỗi thanh toán từ nhà cung cấp.', overloaded: 'Máy chủ đang quá tải, thử lại sau.',
  };
  return map[e] || `Lỗi: ${e}`;
}
function editDiff(tool: string, input: any): string | undefined {
  const lines = (s: string, p: string) => String(s ?? '').split('\n').map(l => p + l).join('\n');
  if (tool === 'Edit') return `${lines(input.old_string, '-')}\n${lines(input.new_string, '+')}`;
  if (tool === 'MultiEdit') return (input.edits || []).map((e: any) => `${lines(e.old_string, '-')}\n${lines(e.new_string, '+')}`).join('\n@@\n');
  if (tool === 'Write') return lines(String(input.content ?? '').slice(0, 8000), '+');
  return undefined;
}

export function getClaudeSession(convId: string): ClaudeSession {
  let s = live.get(convId) as ClaudeSession | undefined;
  if (!s) { s = new ClaudeSession(convId); live.set(convId, s); }
  return s;
}

/** Short-lived control session (no prompt sent → no model usage) to read account info, models, usage, MCP status. */
export async function claudeControlProbe(acc: Account, what: { usage?: boolean; mcp?: boolean } = { usage: true }) {
  const cli = await detectCli('claude');
  if (!cli.path) throw new Error('Claude Code chưa được cài.');
  const inbox = new Inbox();
  const env = accountEnv(acc);
  const qy = query({ prompt: inbox, options: { pathToClaudeCodeExecutable: cli.path, env, cwd: env.HOME || os.homedir(), settingSources: ['user', 'project', 'local'], stderr: () => {} } });
  const timeout = new Promise<never>((_r, rej) => setTimeout(() => rej(new Error('Claude Code không phản hồi (timeout)')), 45000));
  try {
    const init = await Promise.race([qy.initializationResult(), timeout]);
    const usage = what.usage ? await Promise.race([qy.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET(), timeout]).catch(e => ({ error: String(e) })) : null;
    let mcp: any[] | null = null;
    if (what.mcp) {
      // Remote MCP servers connect asynchronously; wait (max ~12s) until none is still 'pending'.
      for (let i = 0; i < 12; i++) {
        mcp = await Promise.race([qy.mcpServerStatus(), timeout]).catch(() => null);
        if (!mcp || !mcp.some((m: any) => m.status === 'pending')) break;
        await new Promise(r => setTimeout(r, 1000));
      }
    }
    return { account: init.account, models: init.models, commands: init.commands, agents: init.agents, usage, mcp };
  } finally { inbox.close(); qy.close(); }
}
