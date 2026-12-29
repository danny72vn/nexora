// MCP servers, plugins and skills — read and changed only through each CLI's official commands/protocol.
// Every change is scoped to one account profile; nothing is copied between profiles.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { getAccount, accountEnv, effectiveConfigDir, type Account } from './accounts';
import { detectCli, run } from './shellenv';
import { claudeControlProbe } from './claude';
import { codexServer } from './codex';
import { emit, log, now, sub } from './core';
import { notify } from './store';
import crypto from 'node:crypto';
import { q, getSetting, setSetting } from './db';
import { listAccounts } from './accounts';

// ---- Vietnamese explanations of skills ----
// Made only when the user presses the button: one short Claude Code call (model haiku, no tools, no MCP, not saved as a
// session) on a Claude account, for the skills not explained yet. Cached in settings by name + description.
const viKey = (s: { name: string; description?: string }) => `${s.name}|${crypto.createHash('sha1').update(s.description || '').digest('hex').slice(0, 10)}`;
export const skillViCache = () => getSetting<Record<string, string>>('skillVi', {});
export async function explainSkills(accountId: string | null, skills: { name: string; description?: string }[]) {
  const cache = skillViCache();
  const todo = skills.filter(s => s.name && !cache[viKey(s)]).slice(0, 60);
  if (!todo.length) return cache;
  const pick = (accountId && getAccount(accountId)?.provider === 'claude' ? getAccount(accountId) : null) || listAccounts().find(a => a.provider === 'claude' && a.is_default) || listAccounts().find(a => a.provider === 'claude');
  if (!pick) throw new Error('Cần một tài khoản Claude Code để giải thích.');
  const cli = await detectCli('claude'); if (!cli.path) throw new Error('Chưa cài Claude Code.');
  const prompt = `Dưới đây là danh sách skill (tên + mô tả tiếng Anh). Với MỖI skill, viết 1–2 câu tiếng Việt dễ hiểu cho người không rành kỹ thuật: skill này làm được gì, khi nào nên dùng (nêu câu gõ ví dụ nếu mô tả có). Không bịa thêm khả năng ngoài mô tả. Chỉ trả về JSON object {"tên_skill": "giải thích"}, không có chữ nào khác.\n\n${JSON.stringify(todo.map(s => ({ name: s.name, description: (s.description || '').slice(0, 900) })))}`;
  const r = await run(cli.path, ['-p', '--model', 'haiku', '--tools', '', '--strict-mcp-config', '--no-session-persistence', '--output-format', 'text'], { env: accountEnv(pick), input: prompt, timeout: 180000 });
  const out = r.stdout; const j = (() => { try { return JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)); } catch { return null; } })();
  if (!j) { log('warn', 'skill explain failed', r.code, (r.stderr || out).slice(0, 200)); throw new Error('Claude chưa trả lời được — thử lại sau.'); }
  const next = { ...cache };
  for (const s of todo) if (typeof j[s.name] === 'string' && j[s.name].trim()) next[viKey(s)] = j[s.name].trim().slice(0, 600);
  setSetting('skillVi', next);
  return next;
}
const safeOrigin = (dir: string) => { try { return skillOrigin(dir); } catch { return null; } };
export const skillVi = (s: { name: string; description?: string }) => skillViCache()[viKey(s)] || null;

/** The NEXORA chat in which this skill's SKILL.md was written (only chats NEXORA has indexed). */
export function skillOrigin(dir: string) {
  const base = path.basename(dir).replace(/[%_]/g, '');
  const row = q.get<{ conversation_id: string; ts: number }>(`SELECT conversation_id, ts FROM messages WHERE kind='tool' AND data LIKE ? AND (data LIKE '%"Write"%' OR data LIKE '%"Edit"%' OR data LIKE '%apply_patch%' OR data LIKE '%cat >%') ORDER BY ts LIMIT 1`, `%skills/${base}/SKILL.md%`);
  if (!row) return null;
  const c = q.get<{ id: string; title: string | null; account_id: string }>('SELECT id, title, account_id FROM conversations WHERE id=?', row.conversation_id);
  return c ? { convId: c.id, title: c.title, ts: row.ts } : null;
}

const cache = new Map<string, { ts: number; data: any }>();

export async function getExtensions(accountId: string, force = false) {
  const c = cache.get(accountId);
  if (c && !force && now() - c.ts < 5 * 60_000) return c.data;
  const a = getAccount(accountId)!;
  const data = a.provider === 'claude' ? await claudeExtensions(a) : a.provider === 'codex' ? await codexExtensions(a) : { mcp: [], plugins: [], skills: [] };
  cache.set(accountId, { ts: now(), data });
  for (const m of data.mcp) if (m.status === 'failed') notify('mcp_error', `MCP lỗi: ${m.name}`, `${a.label}: ${m.error || 'không kết nối được'}`, null);
  return data;
}

async function claudeExtensions(a: Account) {
  const cli = await detectCli('claude');
  const env = accountEnv(a);
  const [probe, plug] = await Promise.all([
    claudeControlProbe(a, { mcp: true, usage: false }).catch(e => ({ error: String(e) } as any)),
    cli.path ? run(cli.path, ['plugin', 'list', '--json'], { env, timeout: 30000 }) : Promise.resolve({ code: 1, stdout: '[]', stderr: '' }),
  ]);
  const mcp: any[] = probe.mcp || [];
  let plugins: any[] = []; try { plugins = JSON.parse(plug.stdout.slice(plug.stdout.indexOf('['))); } catch { /* */ }
  const skills = claudeSkills(a, plugins).map(sk => ({ ...sk, ...skillVis(sk.source, sk.path), vi: skillVi(sk), origin: sk.source === 'user' || sk.source === 'project' ? safeOrigin(sk.dir) : null }));
  return {
    mcp: mcp.map((m: any) => ({ name: m.name, status: m.status, scope: m.scope ?? m.config?.scope ?? null, error: m.error ?? null, tools: (m.tools || []).map((t: any) => t.name ?? t), serverInfo: m.serverInfo ?? null, type: m.config?.type ?? null })),
    plugins: plugins.map(p => ({ id: p.id, version: p.version, enabled: p.enabled, scope: p.scope, source: p.id.split('@')[1] || '', path: p.installPath })),
    skills, commands: (probe.commands || []).map((c: any) => ({ name: c.name, description: c.description })),
    error: probe.error,
  };
}

function readSkillMeta(dir: string, source: string) {
  const f = path.join(dir, 'SKILL.md');
  if (!fs.existsSync(f)) return null;
  const txt = fs.readFileSync(f, 'utf8').slice(0, 4000);
  const fm = /^---\n([\s\S]*?)\n---/.exec(txt)?.[1] || '';
  const get = (k: string) => {
    const m = new RegExp(`^${k}:[ \\t]*(.*)$`, 'm').exec(fm); if (!m) return '';
    let v = m[1].trim();
    if (/^[>|][-+]?$/.test(v)) { // YAML block scalar: the indented lines below
      const rest = fm.slice(m.index + m[0].length + 1).split('\n'); const lines: string[] = [];
      for (const l of rest) { if (/^\s+\S/.test(l) || l.trim() === '') lines.push(l.trim()); else break; }
      v = lines.join(v.startsWith('|') ? '\n' : ' ').trim();
    }
    return v.replace(/^["']|["']$/g, '').trim();
  };
  const st = fs.statSync(f); const link = (() => { try { return fs.lstatSync(dir).isSymbolicLink(); } catch { return false; } })();
  return { name: get('name') || path.basename(dir), description: get('description'), path: f, dir, source, group: source === 'user' ? 'Cá nhân — riêng máy này' : source, created: Math.round(st.birthtimeMs || st.mtimeMs), modified: Math.round(st.mtimeMs), link };
}
// Who can see a skill. private = files only on this Mac; shared = lives on the claude.ai account / organisation (every
// machine signed in to it gets it); folder = in a project folder, shared only if that folder is (cloud drive / git remote);
// plugin = installed from a marketplace (public, not the user's own content).
export type SkillVis = { vis: 'private' | 'shared' | 'folder' | 'plugin' | 'system'; visNote: string };
function sharedFolder(p: string): string | null {
  let real = p; try { real = fs.realpathSync(p); } catch {}
  const h = os.homedir();
  const cloud: [RegExp, string][] = [[/\/Library\/CloudStorage\/GoogleDrive/i, 'Google Drive'], [/\/Library\/CloudStorage\/OneDrive|\/OneDrive/i, 'OneDrive'], [/\/Library\/CloudStorage\/Dropbox|\/Dropbox\//i, 'Dropbox'], [/\/Library\/Mobile Documents\//, 'iCloud Drive'], [/\/Library\/CloudStorage\//, 'ổ đám mây']];
  for (const [re, name] of cloud) if (re.test(real)) return `nằm trên ${name} — ai được chia sẻ thư mục đó cũng thấy`;
  for (let d = real, i = 0; i < 12 && d.startsWith(h) && d !== h; i++, d = path.dirname(d)) {
    const g = path.join(d, '.git', 'config');
    if (fs.existsSync(g)) { const remote = /\[remote "[^"]+"\][^[]*url\s*=\s*(\S+)/.exec(fs.readFileSync(g, 'utf8'))?.[1]; return remote ? `thư mục git có remote (${remote.replace(/\/\/[^@/]+@/, '//')}) — đẩy lên là người có quyền repo thấy` : null; }
  }
  return null;
}
export function skillVis(source: string, file: string): SkillVis {
  if (source === 'synced') return { vis: 'shared', visNote: 'Đồng bộ từ claude.ai: máy nào đăng nhập tài khoản / tổ chức này cũng thấy.' };
  if (source.startsWith('plugin:')) return { vis: 'plugin', visNote: 'Cài từ plugin (chợ công khai) — không phải nội dung của bạn.' };
  if (source === 'system') return { vis: 'system', visNote: 'Có sẵn trong Codex.' };
  const sh = file ? sharedFolder(file) : null;
  if (source === 'project' || source === 'repo') return sh ? { vis: 'folder', visNote: `Skill theo thư mục, ${sh}.` } : { vis: 'private', visNote: 'Skill theo thư mục dự án; thư mục chỉ có trên máy này (không thấy Drive / iCloud / git remote).' };
  return sh ? { vis: 'folder', visNote: `Skill cá nhân nhưng file ${sh}.` } : { vis: 'private', visNote: 'Chỉ có trên máy này, trong hồ sơ của tài khoản đang chọn. Người khác không thấy.' };
}
function claudeSkills(a: Account, plugins: any[]) {
  const out: any[] = []; const seen = new Set<string>();
  const add = (m: any) => { if (!m) return; const k = (() => { try { return fs.realpathSync(m.path); } catch { return m.path; } })(); if (seen.has(k)) return; seen.add(k); out.push(m); };
  const dirs = (d: string) => { try { return fs.readdirSync(d).filter(x => !x.startsWith('.')); } catch { return []; } };
  const userDir = path.join(effectiveConfigDir(a), 'skills');
  for (const d of dirs(userDir)) if (d !== 'synced') add(readSkillMeta(path.join(userDir, d), 'user'));
  // skills synced from claude.ai (organisation / account skills): skills/synced/<org>/<skill>
  for (const org of dirs(path.join(userDir, 'synced'))) for (const d of dirs(path.join(userDir, 'synced', org))) { const m = readSkillMeta(path.join(userDir, 'synced', org, d), 'synced'); if (m) add({ ...m, group: 'Đồng bộ từ claude.ai' }); }
  for (const p of plugins) {
    const sd = p.installPath && path.join(p.installPath, 'skills');
    if (sd && fs.existsSync(sd) && !sd.startsWith(userDir)) for (const d of dirs(sd)) add(readSkillMeta(path.join(sd, d), `plugin:${p.id.split('@')[0]}`));
  }
  // project skills: <folder>/.claude/skills in the folders this account's chats work in (and their parents up to home)
  const home = os.homedir(); const roots = new Set<string>();
  for (const r of q.all<{ cwd: string }>("SELECT cwd FROM conversations WHERE account_id=? AND cwd IS NOT NULL GROUP BY cwd ORDER BY MAX(updated_at) DESC LIMIT 60", a.id)) {
    let c = r.cwd; for (let i = 0; i < 6 && c && c.startsWith(home) && c !== home; i++) { roots.add(c); c = path.dirname(c); }
  }
  for (const r of roots) { const sd = path.join(r, '.claude', 'skills'); if (sd === userDir) continue; for (const d of dirs(sd)) { const m = readSkillMeta(path.join(sd, d), 'project'); if (m) add({ ...m, group: `Dự án: ${path.basename(r)}` }); } }
  return out;
}

async function codexExtensions(a: Account) {
  const s = await codexServer(a.id);
  const [mcp, skills, plugins] = await Promise.all([
    s.request('mcpServerStatus/list', {}).catch(e => ({ error: String(e), data: [] })),
    s.request('skills/list', {}).catch(() => ({ data: [] })),
    s.request('plugin/installed', {}).catch(() => s.request('plugin/list', {}).catch(() => null)),
  ]);
  const skillList: any[] = [];
  for (const e of skills.data || []) for (const sk of e.skills || [e]) if (sk?.name) { let created: number | undefined, modified: number | undefined; try { const st = fs.statSync(sk.path); created = Math.round(st.birthtimeMs || st.mtimeMs); modified = Math.round(st.mtimeMs); } catch {}
    skillList.push({ name: sk.name, description: sk.description, path: sk.path, dir: sk.path ? path.dirname(sk.path) : null, source: sk.scope || 'user', group: sk.pluginId ? `plugin:${sk.pluginId}` : (sk.scope || 'user'), enabled: sk.enabled, created, modified }); }
  const pluginList: any[] = [];
  const pl = plugins?.plugins || plugins?.data || [];
  for (const p of pl) pluginList.push({ id: p.id || p.name, version: p.version, enabled: p.enabled ?? p.installed, scope: p.scope, source: p.marketplace || p.source || '' });
  for (const mk of plugins?.marketplaces || []) for (const p of mk.plugins || []) if (p.installed) pluginList.push({ id: p.id || p.name, version: p.version, enabled: p.enabled, scope: 'user', source: mk.name });
  return {
    mcp: (mcp.data || []).map((m: any) => ({ name: m.name, status: m.runtimeStatus?.type ?? m.runtimeStatus ?? (m.toolsError ? 'failed' : 'notStarted'), error: m.toolsError, tools: Object.keys(m.tools || {}), auth: m.authStatus, serverInfo: m.serverInfo })),
    plugins: pluginList, skills: skillList.map(sk => ({ ...sk, ...skillVis(/plugin/.test(sk.group) ? sk.group : sk.source, sk.path || ''), vi: skillVi(sk), origin: sk.dir && /user|repo/.test(sk.source) ? safeOrigin(sk.dir) : null })), commands: [], error: (mcp as any).error,
  };
}

// ---- mutations (official CLI commands) ----
export async function addMcp(accountId: string, spec: { name: string; type: 'stdio' | 'http' | 'sse'; command?: string; args?: string[]; url?: string; env?: Record<string, string>; scope?: string }) {
  const a = getAccount(accountId)!;
  if (!/^[A-Za-z0-9_.-]+$/.test(spec.name)) throw new Error('Tên MCP chỉ gồm chữ, số, - _ .');
  const env = accountEnv(a);
  let r;
  if (a.provider === 'claude') {
    const cli = (await detectCli('claude')).path!;
    const json = spec.type === 'stdio' ? { type: 'stdio', command: spec.command, args: spec.args || [], env: spec.env || {} } : { type: spec.type, url: spec.url };
    r = await run(cli, ['mcp', 'add-json', '-s', spec.scope || 'user', spec.name, JSON.stringify(json)], { env });
  } else {
    const cli = (await detectCli('codex')).path!;
    const args = ['mcp', 'add', spec.name];
    for (const [k, v] of Object.entries(spec.env || {})) args.push('--env', `${k}=${v}`);
    if (spec.type === 'stdio') args.push('--', spec.command!, ...(spec.args || [])); else args.push('--url', spec.url!);
    r = await run(cli, args, { env });
  }
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().slice(0, 500));
  cache.delete(accountId); emit('extensions:changed', { accountId });
  if (a.provider === 'codex') (await codexServer(accountId)).request('config/mcpServer/reload', {}).catch(() => {});
  return r.stdout.trim();
}
export async function removeMcp(accountId: string, name: string, scope?: string) {
  const a = getAccount(accountId)!; const env = accountEnv(a);
  const cli = (await detectCli(a.provider as any)).path!;
  const r = a.provider === 'claude' ? await run(cli, ['mcp', 'remove', ...(scope ? ['-s', scope] : []), name], { env }) : await run(cli, ['mcp', 'remove', name], { env });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().slice(0, 500));
  cache.delete(accountId); emit('extensions:changed', { accountId });
}
export async function setPluginEnabled(accountId: string, id: string, enabled: boolean) {
  const a = getAccount(accountId)!;
  if (a.provider !== 'claude') throw new Error('Codex: bật/tắt plugin trong Codex app hoặc config.toml.');
  const r = await run((await detectCli('claude')).path!, ['plugin', enabled ? 'enable' : 'disable', id], { env: accountEnv(a) });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().slice(0, 500));
  cache.delete(accountId); emit('extensions:changed', { accountId });
}
export async function installPlugin(accountId: string, spec: string) {
  const a = getAccount(accountId)!;
  if (a.provider !== 'claude') throw new Error('Codex: cài plugin qua marketplace của Codex.');
  const r = await run((await detectCli('claude')).path!, ['plugin', 'install', spec], { env: accountEnv(a), timeout: 180000 });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().slice(0, 800));
  cache.delete(accountId); emit('extensions:changed', { accountId });
  return r.stdout;
}

// ---- skills files ----
function skillsRoot(a: Account) { return a.provider === 'claude' ? path.join(effectiveConfigDir(a), 'skills') : path.join(effectiveConfigDir(a), 'skills'); }
export function createSkill(accountId: string, name: string, description: string, body: string) {
  const a = getAccount(accountId)!;
  if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(name)) throw new Error('Tên skill: chữ thường, số và dấu gạch (vd. viet-kich-ban).');
  const dir = path.join(skillsRoot(a), name);
  if (fs.existsSync(dir)) throw new Error('Skill đã tồn tại.');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), `---\nname: ${name}\ndescription: ${description.replace(/\n/g, ' ')}\n---\n\n${body}\n`);
  cache.delete(accountId); emit('extensions:changed', { accountId });
  return path.join(dir, 'SKILL.md');
}
/** Save edits to a SKILL.md; previous version is backed up under NEXORA's data dir first. */
export function saveSkill(accountId: string, file: string, content: string) {
  const a = getAccount(accountId)!;
  const root = skillsRoot(a);
  if (!path.resolve(file).startsWith(root + path.sep)) throw new Error('Chỉ sửa được skill cá nhân của tài khoản này (plugin skill do plugin quản lý).');
  const bdir = sub('skill-backups', accountId);
  fs.copyFileSync(file, path.join(bdir, `${path.basename(path.dirname(file))}-${Date.now()}.md`));
  fs.writeFileSync(file, content);
  cache.delete(accountId); emit('extensions:changed', { accountId });
}
export function exportSkill(dir: string, dest: string) { fs.cpSync(dir, path.join(dest, path.basename(dir)), { recursive: true, errorOnExist: true, force: false }); }
export function importSkill(accountId: string, srcDir: string) {
  const a = getAccount(accountId)!;
  if (!fs.existsSync(path.join(srcDir, 'SKILL.md'))) throw new Error('Thư mục không chứa SKILL.md');
  const dest = path.join(skillsRoot(a), path.basename(srcDir));
  if (fs.existsSync(dest)) throw new Error('Đã có skill cùng tên.');
  fs.cpSync(srcDir, dest, { recursive: true });
  cache.delete(accountId); emit('extensions:changed', { accountId });
  log('info', 'skill imported', dest);
}
