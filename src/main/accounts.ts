// Accounts & profiles. Claude Code profiles are isolated via CLAUDE_CONFIG_DIR, Codex via CODEX_HOME.
// The "system" accounts use the CLIs' own default dirs (~/.claude, ~/.codex) untouched.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { safeStorage, shell } from 'electron';
import { q, getSetting } from './db';
import { makeParser } from './creditparse';
import { sub, uid, now, log, emit } from './core';
import { cleanEnv, detectCli, run } from './shellenv';
import type { Connector } from './connectors';

export type Provider = string;
export type ProviderDef = { id: string; name: string; kind: 'agent' | 'chat' | 'media' | 'voice'; color: string; website: string; manage?: string; adapter: 'claude-cli' | 'codex-cli' | 'elevenlabs-api' | 'connector' | 'manual'; connector?: Connector; howto?: string; custom?: boolean; web?: import('./weblogin').WebAuth; dev?: string };
/** A platform the user added in NEXORA (Cài đặt → Tài khoản → Thêm nền tảng). Stored in settings, never hard-coded. */
export type CustomProvider = { id: string; name: string; kind: 'chat' | 'media' | 'voice'; color?: string; website: string; manage?: string; type: 'manual' | 'mcp'; url?: string; scope?: string; tool?: string; leftPath?: string; totalPath?: string; planPath?: string; unit?: string };

// Provider adapter registry — add a platform here (and optionally an adapter in usage.ts) without touching the rest.
export const PROVIDERS: ProviderDef[] = [
  { id: 'claude', name: 'Claude Code', kind: 'agent', color: '#D97757', website: 'https://claude.ai', manage: 'https://claude.ai/settings/usage', adapter: 'claude-cli' },
  { id: 'codex', name: 'Codex', kind: 'agent', color: '#10A37F', website: 'https://chatgpt.com/codex', manage: 'https://chatgpt.com/codex/settings/usage', adapter: 'codex-cli' },
  // Platforms with an official remote MCP (Kling, Higgsfield, Runway, Pika, HeyGen, Ideogram, Canva) connect by OAuth in the
  // user's default browser (Chrome), where they are usually signed in already. Checked 2026-12-09: each serves OAuth metadata
  // and dynamic client registration.
  // Web platforms: sign in inside this account's own NEXORA window (own cookie jar). Credits are still typed by hand.
  { id: 'claude-web', name: 'Claude (web)', kind: 'chat', color: '#D97757', website: 'https://claude.ai', manage: 'https://claude.ai/settings/billing', adapter: 'manual', web: { login: 'https://claude.ai/login', host: 'claude.ai', cookie: /^sessionKey$/, me: 'https://claude.ai/api/account' } },
  { id: 'chatgpt', name: 'ChatGPT', kind: 'chat', color: '#10A37F', website: 'https://chatgpt.com', manage: 'https://chatgpt.com/#settings/Subscription', adapter: 'manual', web: { login: 'https://chatgpt.com/auth/login', host: 'chatgpt.com', cookie: /^__Secure-next-auth\.session-token/, me: 'https://chatgpt.com/api/auth/session' } },
  { id: 'gemini', name: 'Gemini', kind: 'chat', color: '#4C8DF6', website: 'https://gemini.google.com', manage: 'https://one.google.com/settings', adapter: 'manual', dev: 'Google chặn đăng nhập tài khoản Google trong cửa sổ ứng dụng (chỉ cho trình duyệt thật) và chưa có API/MCP chính thức — tạm mở trên trình duyệt.' },
  { id: 'grok', name: 'Grok', kind: 'chat', color: '#E5E7EB', website: 'https://grok.com', manage: 'https://grok.com/?_s=subscription', adapter: 'manual', web: { login: 'https://accounts.x.ai/sign-in?redirect=grok-com', host: 'x.ai', cookie: /^sso(-rw)?$/ } },
  { id: 'perplexity', name: 'Perplexity', kind: 'chat', color: '#20B8CD', website: 'https://www.perplexity.ai', manage: 'https://www.perplexity.ai/settings/account', adapter: 'manual', web: { login: 'https://www.perplexity.ai/', host: 'perplexity.ai', cookie: /next-auth\.session-token/, me: 'https://www.perplexity.ai/api/auth/session' } },
  { id: 'deepseek', name: 'DeepSeek', kind: 'chat', color: '#4D6BFE', website: 'https://chat.deepseek.com', adapter: 'manual', web: { login: 'https://chat.deepseek.com/sign_in', host: 'deepseek.com' } },
  { id: 'copilot', name: 'Microsoft Copilot', kind: 'chat', color: '#7B61FF', website: 'https://copilot.microsoft.com', adapter: 'manual', web: { login: 'https://copilot.microsoft.com/', host: 'microsoft.com' } },
  { id: 'mistral', name: 'Mistral Le Chat', kind: 'chat', color: '#FF7000', website: 'https://chat.mistral.ai', adapter: 'manual', web: { login: 'https://chat.mistral.ai/chat', host: 'mistral.ai' } },
  { id: 'qwen', name: 'Qwen Chat', kind: 'chat', color: '#615CED', website: 'https://chat.qwen.ai', adapter: 'manual', web: { login: 'https://chat.qwen.ai/auth', host: 'qwen.ai', cookie: /^token$/ } },
  { id: 'manus', name: 'Manus', kind: 'chat', color: '#9CA3AF', website: 'https://manus.im', adapter: 'manual', web: { login: 'https://manus.im/login', host: 'manus.im' } },
  { id: 'genspark', name: 'Genspark', kind: 'chat', color: '#14B8A6', website: 'https://www.genspark.ai', adapter: 'manual', web: { login: 'https://www.genspark.ai/', host: 'genspark.ai' } },
  { id: 'lovable', name: 'Lovable', kind: 'chat', color: '#F43F5E', website: 'https://lovable.dev', adapter: 'manual', web: { login: 'https://lovable.dev/login', host: 'lovable.dev' } },
  { id: 'notebooklm', name: 'NotebookLM', kind: 'chat', color: '#4C8DF6', website: 'https://notebooklm.google.com', adapter: 'manual', dev: 'Google chặn đăng nhập tài khoản Google trong cửa sổ ứng dụng (chỉ cho trình duyệt thật) và chưa có API/MCP chính thức — tạm mở trên trình duyệt.' },
  { id: 'flow', name: 'Google Flow', kind: 'media', color: '#4C8DF6', website: 'https://labs.google/fx/tools/flow', adapter: 'manual', dev: 'Google chặn đăng nhập tài khoản Google trong cửa sổ ứng dụng (chỉ cho trình duyệt thật) và chưa có API/MCP chính thức — tạm mở trên trình duyệt.' },
  { id: 'kling', name: 'Kling AI', kind: 'media', color: '#22C55E', website: 'https://kling.ai', manage: 'https://kling.ai/app?command=buy-points', adapter: 'connector',
    howto: 'Kết nối qua MCP chính thức: mở Chrome/trình duyệt mặc định, đăng nhập Kling và bấm Cho phép (chỉ xin quyền đọc credit: account.credit.read).',
    connector: { type: 'mcp', url: 'https://kling.ai/mcp', scope: 'account.credit.read', tool: 'query_membership_and_credits',
      parse: (j: any) => ({ left: j.availableRemainCredits ?? null, unit: 'credit', plan: j.membershipTypeDescription || j.membershipType || null }) } },
  { id: 'dreamina', name: 'Dreamina / Seedance', kind: 'media', color: '#8B5CF6', website: 'https://dreamina.capcut.com', adapter: 'connector',
    howto: 'Dùng Dreamina CLI chính thức (dreamina-canvas). Tài khoản đầu dùng đăng nhập sẵn có; tài khoản thêm có profile riêng.',
    connector: { type: 'cli', bin: 'dreamina-canvas', known: ['~/.local/bin/dreamina-canvas', '/opt/homebrew/bin/dreamina-canvas', '/usr/local/bin/dreamina-canvas'] } },
  { id: 'midjourney', name: 'Midjourney', kind: 'media', color: '#E5E7EB', website: 'https://www.midjourney.com', manage: 'https://www.midjourney.com/account', adapter: 'manual', web: { login: 'https://www.midjourney.com/explore', host: 'midjourney.com' } },
  { id: 'higgsfield', name: 'Higgsfield', kind: 'media', color: '#C6F432', website: 'https://higgsfield.ai', adapter: 'connector', howto: 'Kết nối qua MCP chính thức: mở Chrome/trình duyệt mặc định, bạn đăng nhập (nếu chưa) và bấm Cho phép. Mật khẩu chỉ nhập trên trang của nền tảng.',
    connector: { type: 'mcp', url: 'https://mcp.higgsfield.ai/mcp', scope: 'openid email offline_access', tool: '', parse: makeParser({}) } },
  { id: 'runway', name: 'Runway', kind: 'media', color: '#E5E7EB', website: 'https://app.runwayml.com', adapter: 'connector', howto: 'Kết nối qua MCP chính thức: mở Chrome/trình duyệt mặc định, bạn đăng nhập (nếu chưa) và bấm Cho phép. Mật khẩu chỉ nhập trên trang của nền tảng.',
    connector: { type: 'mcp', url: 'https://mcp.runwayml.com/mcp', scope: 'openid api:read_write', tool: '', parse: makeParser({}) } },
  { id: 'luma', name: 'Luma Dream Machine', kind: 'media', color: '#A78BFA', website: 'https://dream-machine.lumalabs.ai', adapter: 'manual', web: { login: 'https://dream-machine.lumalabs.ai/', host: 'lumalabs.ai' } },
  { id: 'hailuo', name: 'Hailuo (MiniMax)', kind: 'media', color: '#FF4D6D', website: 'https://hailuoai.video', adapter: 'manual', web: { login: 'https://hailuoai.video/', host: 'hailuoai.video' } },
  { id: 'pika', name: 'Pika', kind: 'media', color: '#F59E0B', website: 'https://pika.art', adapter: 'connector', howto: 'Kết nối qua MCP chính thức: mở Chrome/trình duyệt mặc định, bạn đăng nhập (nếu chưa) và bấm Cho phép. Mật khẩu chỉ nhập trên trang của nền tảng.',
    connector: { type: 'mcp', url: 'https://mcp.pika.art/mcp', scope: 'openid email profile offline_access', tool: '', parse: makeParser({}) } },
  { id: 'heygen', name: 'HeyGen', kind: 'media', color: '#7C3AED', website: 'https://app.heygen.com', adapter: 'connector', howto: 'Kết nối qua MCP chính thức: mở Chrome/trình duyệt mặc định, bạn đăng nhập (nếu chưa) và bấm Cho phép. Mật khẩu chỉ nhập trên trang của nền tảng.',
    connector: { type: 'mcp', url: 'https://mcp.heygen.com/mcp/v1/', scope: 'openid email profile', tool: '', parse: makeParser({}) } },
  { id: 'ideogram', name: 'Ideogram', kind: 'media', color: '#E5E7EB', website: 'https://ideogram.ai', adapter: 'connector', howto: 'Kết nối qua MCP chính thức: mở Chrome/trình duyệt mặc định, bạn đăng nhập (nếu chưa) và bấm Cho phép. Mật khẩu chỉ nhập trên trang của nền tảng.',
    connector: { type: 'mcp', url: 'https://mcp.ideogram.ai/mcp', scope: 'openid email profile', tool: '', parse: makeParser({}) } },
  { id: 'leonardo', name: 'Leonardo AI', kind: 'media', color: '#8B5CF6', website: 'https://app.leonardo.ai', adapter: 'manual', web: { login: 'https://app.leonardo.ai/auth/login', host: 'leonardo.ai' } },
  { id: 'krea', name: 'Krea', kind: 'media', color: '#E5E7EB', website: 'https://www.krea.ai', adapter: 'manual', web: { login: 'https://www.krea.ai/', host: 'krea.ai' } },
  { id: 'firefly', name: 'Adobe Firefly', kind: 'media', color: '#EF4444', website: 'https://firefly.adobe.com', manage: 'https://account.adobe.com/plans', adapter: 'manual', web: { login: 'https://firefly.adobe.com/', host: 'adobe.com' } },
  { id: 'capcut', name: 'CapCut (web)', kind: 'media', color: '#E5E7EB', website: 'https://www.capcut.com', adapter: 'manual', web: { login: 'https://www.capcut.com/login', host: 'capcut.com' } },
  { id: 'canva', name: 'Canva AI', kind: 'media', color: '#00C4CC', website: 'https://www.canva.com', adapter: 'connector', howto: 'Kết nối qua MCP chính thức: mở Chrome/trình duyệt mặc định, bạn đăng nhập (nếu chưa) và bấm Cho phép. Mật khẩu chỉ nhập trên trang của nền tảng.',
    connector: { type: 'mcp', url: 'https://mcp.canva.com/mcp', scope: 'profile:read', tool: '', parse: makeParser({}) } },
  { id: 'elevenlabs', name: 'ElevenLabs', kind: 'voice', color: '#F5F5F5', website: 'https://elevenlabs.io/app', manage: 'https://elevenlabs.io/app/subscription', adapter: 'elevenlabs-api', howto: 'Dán API key (elevenlabs.io → Developers → API Keys, chỉ cần quyền User: Read).' },
  { id: 'suno', name: 'Suno', kind: 'voice', color: '#F59E0B', website: 'https://suno.com', manage: 'https://suno.com/account', adapter: 'manual', web: { login: 'https://suno.com/', host: 'suno.com', cookie: /^__session$/ } },
  { id: 'udio', name: 'Udio', kind: 'voice', color: '#EC4899', website: 'https://www.udio.com', adapter: 'manual', web: { login: 'https://www.udio.com/', host: 'udio.com' } },
];
export const customProviders = () => getSetting<CustomProvider[]>('customProviders', []);
function customDef(c: CustomProvider): ProviderDef {
  return { id: c.id, name: c.name, kind: c.kind, color: c.color || '#9CA3AF', website: c.website, manage: c.manage || undefined, custom: true,
    adapter: c.type === 'mcp' && c.url ? 'connector' : 'manual',
    howto: c.type === 'mcp' ? 'Kết nối qua MCP chính thức: mở Chrome/trình duyệt mặc định, đăng nhập và bấm Cho phép.' : undefined,
    connector: c.type === 'mcp' && c.url ? { type: 'mcp', url: c.url, scope: c.scope || '', tool: c.tool || '', parse: makeParser(c) } : undefined };
}
export const allProviders = (): ProviderDef[] => [...PROVIDERS, ...customProviders().map(customDef)];
export const providerDef = (id: string) => allProviders().find(p => p.id === id);

export type Account = {
  id: string; provider: string; label: string; grp: 'personal' | 'work'; color: string | null; avatar: string | null;
  config_dir: string | null; is_default: number; is_system: number; email: string | null; plan: string | null;
  auth_state: 'ok' | 'logged_out' | 'expired' | 'unknown' | 'error' | 'not_installed'; auth_checked_at: number | null;
  adapter: string | null; website: string | null; manage_url: string | null; notes: string | null; sort: number;
};

export const listAccounts = () => q.all<Account>('SELECT * FROM accounts ORDER BY provider, sort, created_at');
export const getAccount = (id: string) => q.get<Account>('SELECT * FROM accounts WHERE id=?', id);

/** The config dir actually used by the CLI for this account. */
export function effectiveConfigDir(a: Account): string {
  if (a.config_dir) return a.config_dir;
  return a.provider === 'claude' ? path.join(os.homedir(), '.claude') : path.join(os.homedir(), '.codex');
}
/** Environment for spawning the CLI as this account. */
export function accountEnv(a: Account): Record<string, string> {
  if (a.provider === 'claude') return cleanEnv(a.config_dir ? { CLAUDE_CONFIG_DIR: a.config_dir } : {});
  if (a.provider === 'codex') return cleanEnv(a.config_dir ? { CODEX_HOME: a.config_dir } : {});
  return cleanEnv();
}

export function ensureSystemAccounts() {
  // keep each account's adapter in step with the registry (e.g. a platform that gained an official source)
  for (const p of allProviders()) q.run('UPDATE accounts SET adapter=? WHERE provider=? AND (adapter IS NULL OR adapter<>?)', p.adapter, p.id, p.adapter);
  for (const p of ['claude', 'codex']) {
    if (!q.get('SELECT 1 FROM accounts WHERE provider=? AND is_system=1', p)) {
      const t = now();
      q.run(`INSERT INTO accounts(id,provider,label,grp,color,config_dir,is_default,is_system,auth_state,adapter,created_at,updated_at)
             VALUES(?,?,?,?,?,NULL,1,1,'unknown',?,?,?)`, `acc_${p}_system`, p, p === 'claude' ? 'Claude Code — Mặc định' : 'Codex — Mặc định', 'personal', providerDef(p)!.color, providerDef(p)!.adapter, t, t);
    }
  }
}

export function createAccount(input: { provider: string; label: string; grp?: string; color?: string; notes?: string }): Account {
  const def = providerDef(input.provider);
  if (!def) throw new Error('Nền tảng không hợp lệ');
  const id = uid('acc_');
  let configDir: string | null = null;
  if (def.adapter === 'claude-cli' || def.adapter === 'codex-cli') {
    // New isolated profile directory owned by NEXORA. Login happens via the official CLI command.
    configDir = sub('profiles', id, def.id === 'claude' ? 'claude' : 'codex');
  }
  const t = now();
  const isFirst = !q.get('SELECT 1 FROM accounts WHERE provider=?', def.id);
  q.run(`INSERT INTO accounts(id,provider,label,grp,color,config_dir,is_default,is_system,auth_state,adapter,website,manage_url,notes,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,0,?,?,?,?,?,?,?)`, id, def.id, input.label, input.grp || 'personal', input.color || def.color, configDir, isFirst ? 1 : 0,
    def.adapter === 'manual' ? 'manual' : 'unknown', def.adapter, def.website, def.manage || null, input.notes || null, t, t);
  emit('accounts:changed', null);
  return getAccount(id)!;
}

export function updateAccount(id: string, patch: Partial<Pick<Account, 'label' | 'grp' | 'color' | 'avatar' | 'notes' | 'website' | 'manage_url'>>) {
  const allowed = ['label', 'grp', 'color', 'avatar', 'notes', 'website', 'manage_url'];
  for (const [k, v] of Object.entries(patch)) if (allowed.includes(k)) q.run(`UPDATE accounts SET ${k}=?, updated_at=? WHERE id=?`, v as any, now(), id);
  emit('accounts:changed', null);
}
export function setDefaultAccount(id: string) {
  const a = getAccount(id); if (!a) return;
  q.tx(() => { q.run('UPDATE accounts SET is_default=0 WHERE provider=?', a.provider); q.run('UPDATE accounts SET is_default=1 WHERE id=?', id); });
  emit('accounts:changed', null);
}
/** Removes the account from NEXORA only. CLI credentials stay; a NEXORA-owned profile dir is kept unless purge=true. */
export function removeAccount(id: string, purgeProfileDir = false) {
  const a = getAccount(id); if (!a) return;
  if (a.is_system) throw new Error('Không thể xoá tài khoản mặc định của CLI khỏi NEXORA (chỉ có thể đổi tên).');
  q.tx(() => {
    const convs = q.all<{ id: string }>('SELECT id FROM conversations WHERE account_id=?', id);
    for (const c of convs) { q.run('DELETE FROM messages WHERE conversation_id=?', c.id); q.run('DELETE FROM search WHERE conversation_id=?', c.id); }
    q.run('DELETE FROM conversations WHERE account_id=?', id);
    q.run('DELETE FROM usage_snapshots WHERE account_id=?', id);
    q.run('DELETE FROM manual_usage WHERE account_id=?', id);
    q.run('DELETE FROM secrets WHERE key LIKE ?', `${id}:%`);
    q.run('DELETE FROM accounts WHERE id=?', id);
  });
  if (purgeProfileDir && a.config_dir && a.config_dir.startsWith(sub('profiles'))) fs.rmSync(path.dirname(a.config_dir), { recursive: true, force: true });
  emit('accounts:changed', null);
}

/** Real auth status from the official CLI. Never logs in or out. */
export async function checkAuth(a: Account): Promise<Account> {
  let state: Account['auth_state'] = 'unknown'; let email: string | null = a.email; let plan: string | null = a.plan;
  try {
    if (a.provider === 'claude') {
      const cli = await detectCli('claude');
      if (!cli.path) state = 'not_installed';
      else {
        const r = await run(cli.path, ['auth', 'status'], { env: accountEnv(a), timeout: 20000 });
        const j = JSON.parse(r.stdout.slice(r.stdout.indexOf('{')));
        state = j.loggedIn ? (j.loginExpiresAt && Date.parse(j.loginExpiresAt) < now() ? 'expired' : 'ok') : 'logged_out';
        email = j.email ?? email; plan = j.subscriptionType ?? plan;
      }
    } else if (a.provider === 'codex') {
      const cli = await detectCli('codex');
      if (!cli.path) state = 'not_installed';
      else {
        const r = await run(cli.path, ['login', 'status'], { env: accountEnv(a), timeout: 20000 });
        const out = (r.stdout + r.stderr).trim();
        state = /logged in/i.test(out) && !/not logged in/i.test(out) ? 'ok' : 'logged_out';
      }
    } else if (providerDef(a.provider)?.connector) {
      const c = providerDef(a.provider)!.connector!;
      const C = await import('./connectors');
      state = c.type === 'cli' ? await C.cliStatus(c, a) : C.mcpConnected(a.id) ? 'ok' : 'logged_out';
    } else if (providerDef(a.provider)?.web) {
      const W = await import('./weblogin'); const r = await W.webCheck(a, providerDef(a.provider)!.web!);
      state = r.ok ? 'ok' : 'logged_out'; email = r.email ?? email;
    } else if (a.adapter === 'manual') state = 'unknown';
  } catch (e) { state = 'error'; log('warn', 'auth check failed', a.id, String(e)); }
  q.run('UPDATE accounts SET auth_state=?, email=?, plan=?, auth_checked_at=?, updated_at=? WHERE id=?', state, email, plan, now(), now(), a.id);
  emit('accounts:changed', null);
  warnDuplicate(a.id);
  return getAccount(a.id)!;
}

/** Fill identity details discovered from a live CLI session (email/plan). */
export function recordIdentity(accountId: string, email?: string | null, plan?: string | null) {
  if (email || plan) q.run('UPDATE accounts SET email=COALESCE(?,email), plan=COALESCE(?,plan), auth_state=\'ok\', auth_checked_at=?, updated_at=? WHERE id=?', email ?? null, plan ?? null, now(), now(), accountId);
  emit('accounts:changed', null);
  if (email) warnDuplicate(accountId);
}

/** Two Claude/Codex profiles signed in to the same login (same email + plan) share quota and history: tell the user once per pair. */
const dupWarned = new Set<string>();
function warnDuplicate(id: string) {
  const a = getAccount(id);
  if (!a || (a.provider !== 'claude' && a.provider !== 'codex') || a.auth_state !== 'ok' || !a.email) return;
  const key = (x: Account) => `${String(x.email).toLowerCase()}|${String(x.plan || '').toLowerCase()}`;
  const b = listAccounts().find(x => x.id !== a.id && x.provider === a.provider && x.auth_state === 'ok' && x.email && key(x) === key(a));
  if (!b) return;
  const pair = [a.id, b.id].sort().join('+') + '|' + key(a);
  if (dupWarned.has(pair)) return;
  dupWarned.add(pair);
  import('./store').then(m => m.notify('disconnected', 'Hai hồ sơ đăng nhập trùng một tài khoản', `${b.label} và ${a.label} cùng là ${a.email}${a.plan ? ` (${a.plan})` : ''} — hạn mức và lịch sử là một, không độc lập. Vào Cài đặt → Tài khoản, bấm "Đổi tài khoản" ở hồ sơ bị nhầm.`)).catch(() => {});
}

/** Opens Terminal.app running the official login command for this profile (user completes it there). */
export async function openLogin(a: Account) {
  const cli = await detectCli(a.provider as 'claude' | 'codex');
  if (!cli.path) throw new Error('Chưa cài CLI này.');
  const envLine = a.config_dir ? (a.provider === 'claude' ? `export CLAUDE_CONFIG_DIR='${a.config_dir}'` : `export CODEX_HOME='${a.config_dir}'`) : '';
  const cmd = a.provider === 'claude' ? `'${cli.path}' auth login` : `'${cli.path}' login`;
  const file = path.join(sub('tmp'), `login-${a.id}.command`);
  fs.writeFileSync(file, `#!/bin/zsh -l\n${envLine}\necho "NEXORA — đăng nhập: ${a.label.replace(/"/g, '')}"\n${cmd}\necho; echo "Xong. Quay lại NEXORA và bấm 'Kiểm tra'."\n`, { mode: 0o700 });
  await shell.openPath(file);
}

/** Isolation test: each CLI profile must report a distinct identity and a distinct config dir. */
export async function isolationReport() {
  const accs = listAccounts().filter(a => a.provider === 'claude' || a.provider === 'codex');
  const results = [] as any[];
  for (const a of accs) {
    const checked = await checkAuth(a);
    const dir = effectiveConfigDir(checked);
    results.push({ id: a.id, label: a.label, provider: a.provider, configDir: dir, dirExists: fs.existsSync(dir), auth: checked.auth_state, email: checked.email });
  }
  const warnings: string[] = [];
  for (const p of ['claude', 'codex']) {
    const rs = results.filter(r => r.provider === p && r.auth === 'ok');
    const seenDir = new Map<string, string>(); const seenEmail = new Map<string, string>();
    for (const r of rs) {
      if (seenDir.has(r.configDir)) warnings.push(`${r.label} và ${seenDir.get(r.configDir)} dùng chung thư mục cấu hình.`);
      seenDir.set(r.configDir, r.label);
      if (r.email && seenEmail.has(r.email)) warnings.push(`${r.label} và ${seenEmail.get(r.email)} đăng nhập cùng một tài khoản (${r.email}) — không độc lập.`);
      if (r.email) seenEmail.set(r.email, r.label);
    }
  }
  warnings.push('Lưu ý: file dự án dùng chung (CLAUDE.md, AGENTS.md, .mcp.json trong workspace) luôn được mọi tài khoản mở workspace đó đọc — hãy dùng workspace riêng cho dữ liệu công ty.');
  return { results, warnings };
}

// ---- secrets (Keychain-backed via Electron safeStorage; never plaintext in DB) ----
export function setSecret(key: string, value: string) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('macOS Keychain không khả dụng.');
  q.run('INSERT INTO secrets(key,blob,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET blob=excluded.blob, updated_at=excluded.updated_at', key, safeStorage.encryptString(value), now());
}
export function getSecret(key: string): string | null {
  const r = q.get<{ blob: Uint8Array }>('SELECT blob FROM secrets WHERE key=?', key);
  if (!r) return null;
  try { return safeStorage.decryptString(Buffer.from(r.blob)); } catch { return null; }
}
export const hasSecret = (key: string) => !!q.get('SELECT 1 FROM secrets WHERE key=?', key);
export const deleteSecret = (key: string) => q.run('DELETE FROM secrets WHERE key=?', key);
