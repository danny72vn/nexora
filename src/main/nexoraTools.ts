// Tools NEXORA gives to its own Claude Code sessions (an in-process MCP server named "nexora").
// new_chat: lets Claude start a fresh chat for the next task — same account and workspace by default — open it as
// a tab and send the first message. Like every tool call it goes through NEXORA's approval prompt first
// (unless the session is in a mode that already allows it), so nothing starts without the user seeing it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSdkMcpServer, tool, query } from '@anthropic-ai/claude-agent-sdk';
import { q } from './db';
import { accountEnv, getAccount } from './accounts';
import { detectCli } from './shellenv';
import { z } from 'zod';
import * as store from './store';
import { emit, log } from './core';

// ---- projects talking to each other ----
// A "project" here is a workspace folder the user works in (NEXORA projects + folders their chats ran in).
// ask_project starts a short, read-only Claude Code run IN that folder, so it loads that folder's own CLAUDE.md
// and auto memory, answers the question, and the answer comes back to the asking chat. Same account as the
// asking chat; nothing is written to disk and the run is not saved as a chat.
const isTemp = (d: string) => d === os.homedir() || /^\/(private\/)?tmp(\/|$)/.test(d) || d.includes('/scratch-workspaces/') || d.includes('/scratchpad') || d.includes('/Application Support/');
export function knownProjects(): { name: string; path: string; chats: number; last: number }[] {
  const out = new Map<string, { name: string; path: string; chats: number; last: number }>();
  for (const p of q.all<{ name: string; path: string }>('SELECT name, path FROM projects WHERE path IS NOT NULL')) out.set(p.path, { name: p.name, path: p.path, chats: 0, last: 0 });
  for (const r of q.all<{ cwd: string; n: number; last: number }>('SELECT cwd, count(*) n, max(updated_at) last FROM conversations WHERE cwd IS NOT NULL GROUP BY cwd')) {
    if (isTemp(r.cwd) || !fs.existsSync(r.cwd)) continue;
    const e = out.get(r.cwd) || { name: path.basename(r.cwd), path: r.cwd, chats: 0, last: 0 };
    e.chats += r.n; e.last = Math.max(e.last, r.last); out.set(r.cwd, e);
  }
  return [...out.values()].sort((a, b) => b.last - a.last);
}
function findProject(ref: string) {
  const all = knownProjects(); const k = ref.trim().toLowerCase();
  return all.find(p => p.path === ref.trim()) || all.find(p => p.name.toLowerCase() === k) || all.find(p => p.path.toLowerCase().endsWith('/' + k)) || all.find(p => p.name.toLowerCase().includes(k))
    || (path.isAbsolute(ref.trim()) && fs.existsSync(ref.trim()) ? { name: path.basename(ref.trim()), path: ref.trim(), chats: 0, last: 0 } : null);
}
const READ_TOOLS = new Set(['Read', 'Grep', 'Glob', 'LS', 'NotebookRead', 'TodoWrite']);
async function askProject(fromConv: string, proj: { name: string; path: string }, question: string): Promise<string> {
  const parent = store.getConv(fromConv); const acc = parent && getAccount(parent.account_id);
  if (!acc) throw new Error('Không tìm thấy tài khoản của chat này.');
  const cli = await detectCli('claude'); if (!cli.path) throw new Error('Không tìm thấy Claude Code trên máy.');
  const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), 5 * 60e3);
  const from = parent?.cwd ? path.basename(parent.cwd) : 'dự án khác';
  let answer = '';
  try {
    const run = query({
      prompt: `Tin nhắn từ project "${from}" (một chat khác của cùng người dùng trong NEXORA) gửi sang project này:\n\n${question}\n\n` +
        'Trả lời dựa trên những gì project này biết: CLAUDE.md, trí nhớ (memory) và tệp trong thư mục này. Chỉ đọc, không sửa gì. Trả lời ngắn gọn, đủ ý, nói rõ nếu không biết.',
      options: {
        pathToClaudeCodeExecutable: cli.path, env: accountEnv(acc), cwd: proj.path, model: parent?.model || undefined,
        permissionMode: 'plan' as any, maxTurns: 15, persistSession: false, abortController: ac,
        settingSources: ['user', 'project', 'local'],
        canUseTool: async (t: string, input: any) => READ_TOOLS.has(t) ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: 'Đang trả lời tin nhắn từ project khác: chỉ được đọc.' },
      } as any,
    });
    for await (const m of run as AsyncIterable<any>) {
      if (m.type === 'result') { answer = m.result || answer; if (m.subtype && m.subtype !== 'success' && !answer) throw new Error('Project kia không trả lời được (' + m.subtype + ').'); }
      else if (m.type === 'assistant') { const t = (m.message?.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join(''); if (t) answer = t; }
    }
  } finally { clearTimeout(timer); }
  return answer.trim() || '(Project kia không trả lời gì.)';
}

/** Set by main.ts: sends a message in a conversation the same way the chat box does. */
export const bridge: { send: ((id: string, text: string) => Promise<unknown>) | null } = { send: null };

export function nexoraMcp(convId: string) {
  return createSdkMcpServer({
    name: 'nexora',
    version: '1.0.0',
    tools: [
      tool(
        'list_projects',
        'List the user\'s other projects (workspace folders) in NEXORA that you can message with ask_project. Each has its own CLAUDE.md and memory.',
        {},
        async () => {
          const ps = knownProjects().slice(0, 40);
          return { content: [{ type: 'text', text: ps.length ? ps.map(p => `- ${p.name} — ${p.path} (${p.chats} chat)`).join('\n') : 'Chưa có project nào.' }] };
        },
      ),
      tool(
        'ask_project',
        'Send a message/question to ANOTHER project (workspace folder) of the user and get its answer back. The other project answers with its own CLAUDE.md, memory and files (read-only, nothing is changed there). ' +
          'Use it when the user asks for information that lives in another project ("hỏi bên project X", "bên kia làm tới đâu rồi", "lấy thông tin từ dự án Y"). Call list_projects first if unsure of the name. Takes up to a few minutes and uses the same account as this chat.',
        {
          project: z.string().describe('Project name or absolute folder path, from list_projects'),
          message: z.string().describe('The question or message for that project, self-contained'),
        },
        async args => {
          const p = findProject(args.project);
          if (!p) return { content: [{ type: 'text', text: `Không tìm thấy project "${args.project}". Gọi list_projects để xem tên.` }], isError: true };
          try {
            log('info', 'ask_project', convId, '->', p.path);
            const a = await askProject(convId, p, args.message);
            return { content: [{ type: 'text', text: `Trả lời từ project "${p.name}" (${p.path}):\n\n${a}` }] };
          } catch (e) {
            return { content: [{ type: 'text', text: `Hỏi project "${p.name}" không được: ${e instanceof Error ? e.message : String(e)}` }], isError: true };
          }
        },
      ),
      tool(
        'new_chat',
        'Start a NEW Claude Code chat in NEXORA (the app the user is talking to you in) for a new task, open it as a tab, and optionally send its first message. ' +
          'Use it when the user asks to open/create a new chat or session for a task (e.g. "tạo chat mới cho task hôm nay"). ' +
          'It runs on the same account and workspace folder as this chat unless you pass cwd. Write the first message so the new chat can work without this conversation (point it at a handoff file if there is one).',
        {
          title: z.string().describe('Short title for the new chat, e.g. "Task - Script - Edit · 07/12"'),
          prompt: z.string().describe('First message to send in the new chat'),
          cwd: z.string().optional().describe('Absolute workspace folder; defaults to this chat\'s folder'),
          send: z.boolean().optional().describe('Send the first message right away (default true). false = open the chat with the first message typed into its box but not sent'),
        },
        async args => {
          const parent = store.getConv(convId);
          if (!parent) return { content: [{ type: 'text', text: 'Không tìm thấy cuộc trò chuyện gốc.' }], isError: true };
          const cwd = args.cwd && fs.existsSync(args.cwd) ? args.cwd : parent.cwd;
          const c = store.createConv({ provider: 'claude', account_id: parent.account_id, source: 'nexora', cwd, model: parent.model, effort: parent.effort, permission_mode: parent.permission_mode || 'default', project_id: store.projectForPath(cwd || '') });
          store.patchConv(c.id, { title: args.title.slice(0, 120), title_auto: 0 } as any);
          emit('convs:changed', {});
          emit('nexora:newChat', { id: c.id, title: args.title, from: convId, send: args.send !== false, prompt: args.prompt });
          if (args.send !== false && bridge.send) {
            setTimeout(() => { bridge.send!(c.id, args.prompt).catch(e => log('warn', 'new_chat send', String(e))); }, 1200);
          }
          log('info', 'new_chat created', c.id, 'from', convId);
          return { content: [{ type: 'text', text: `Đã tạo chat mới "${args.title}" trong NEXORA (cùng tài khoản, thư mục ${cwd}) và mở thành tab${args.send !== false ? '; tin nhắn đầu đã được gửi' : '; tin nhắn đầu được điền sẵn trong ô nhập của chat mới, chưa gửi'}.` }] };
        },
      ),
    ],
  });
}
