// Types shared by main and renderer.
export type ProviderId = 'claude' | 'codex';
export type ConvState = 'idle' | 'starting' | 'running' | 'waiting_approval' | 'error' | 'stopped' | 'interrupted';

export type ToolInfo = {
  name: string;            // Bash, Edit, Write, mcp__x__y, commandExecution, fileChange…
  input?: unknown;
  output?: string;
  status: 'running' | 'done' | 'error' | 'denied';
  files?: { path: string; diff?: string; kind?: string }[];
  server?: string;
};
export type ChatItem = {
  id: string;
  role: 'user' | 'assistant' | 'tool' | 'system' | 'error';
  kind: 'text' | 'thinking' | 'tool' | 'diff' | 'notice' | 'plan';
  text?: string;
  tool?: ToolInfo;
  attachments?: { path: string; name: string; mime?: string }[];
  ts: number;
  streaming?: boolean;
};
export type ApprovalRequest = {
  id: string;
  convId: string;
  provider: ProviderId;
  kind: 'tool' | 'command' | 'file' | 'permissions' | 'question';
  title: string;
  detail?: string;
  input?: unknown;
  questions?: { id: string; question: string; header?: string; options: { label: string; description?: string }[]; multi?: boolean }[];
  canAlwaysAllow: boolean;
  ts: number;
};
export type ApprovalDecision = { id: string; decision: 'allow' | 'allow_session' | 'deny'; message?: string; answers?: Record<string, string> };

export type ConvEvent =
  | { type: 'state'; state: ConvState; error?: string }
  | { type: 'item'; item: ChatItem }
  | { type: 'delta'; itemId: string; text: string; kind?: 'text' | 'thinking' | 'tool' }
  | { type: 'meta'; sessionId?: string; model?: string; title?: string; cwd?: string }
  | { type: 'approval'; approval: ApprovalRequest }
  | { type: 'approval_done'; id: string }
  | { type: 'raw'; dir: 'in' | 'out'; data: unknown }
  | { type: 'result'; costUsd?: number; durationMs?: number; turns?: number; isError?: boolean }
  | { type: 'bg'; tasks: BgTask[] };
/** Work the agent left running in the background (a shell command, a subagent, a monitor): the turn has ended but the job has not. */
export type BgTask = { id: string; desc: string; kind: string; start: number; summary?: string };

export type Conversation = {
  id: string; provider: ProviderId; account_id: string; source: 'nexora' | 'claude-local' | 'codex-local';
  session_id: string | null; title: string | null; preview: string | null; cwd: string | null; project_id: string | null;
  model: string | null; effort: string | null; permission_mode: string | null; pinned: number; archived: number; saved: number;
  state: ConvState; native_path: string | null; created_at: number; updated_at: number;
};

export type UsageWindow = { metric: string; label: string; usedPercent: number | null; resetsAt: number | null; source: string; fetchedAt: number; stale: boolean };
