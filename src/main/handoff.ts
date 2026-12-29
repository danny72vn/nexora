// One-click hand-off: when an account runs out of quota, NEXORA (not the AI — the old account may have nothing left)
// writes a hand-off pack for the conversation and the next account picks it up.
//   <project>/handoff/<stamp>-<slug>/HANDOFF.md      what the job is, where it stands, files, skills, todo, last words
//                                   transcript.md    every user/AI message, oldest first
//                                   skills/<name>/   copies of the skills this chat used (from the old account)
//                                   files/           copies of files the chat made outside the project folder
// The project folder is the chat's folder, or a new ~/Documents/NEXORA Projects/<slug> when the chat ran in home/tmp.
// Built locally from the stored conversation: no AI call, nothing leaves the machine.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from './store';
import * as acc from './accounts';
import type { ChatItem } from '../shared/types';

const slugify = (s: string) => (s || 'du-an').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'du-an';
const stamp = () => { const d = new Date(); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`; };
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + '\n…(cắt bớt)' : s);
const isTempDir = (d: string | null) => !d || d === os.homedir() || /^\/(private\/)?tmp\//.test(d + '/') || d.includes('/scratch-workspaces/') || d.includes('/scratchpad');

function inputOf(it: ChatItem): any { const i = it.tool?.input; if (typeof i === 'string') { try { return JSON.parse(i); } catch { return {}; } } return i || {}; }

/** Skill folder (with SKILL.md) of this name somewhere under the account's config dir. */
function findSkill(root: string, name: string, depth = 5): string | null {
  const direct = path.join(root, 'skills', name);
  if (fs.existsSync(path.join(direct, 'SKILL.md'))) return direct;
  const walk = (d: string, n: number): string | null => {
    if (n < 0) return null; let ents: fs.Dirent[] = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return null; }
    for (const e of ents) if (e.isDirectory() && e.name === name && fs.existsSync(path.join(d, e.name, 'SKILL.md'))) return path.join(d, e.name);
    for (const e of ents) if (e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules' && e.name !== 'projects') { const r = walk(path.join(d, e.name), n - 1); if (r) return r; }
    return null;
  };
  for (const sub of ['skills', 'plugins']) { const r = walk(path.join(root, sub), depth); if (r) return r; }
  return null;
}

function dirSize(d: string): number { let n = 0; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) n += dirSize(p); else if (e.isFile()) n += fs.statSync(p).size; } return n; }

export type HandoffResult = { dir: string; rel: string; cwd: string; newProject: boolean; skills: { name: string; installed: boolean }[]; missingSkills: string[]; files: number; copied: number };

export function makeHandoff(convId: string, targetAccountId: string, opt: { installSkills?: boolean } = {}): HandoffResult {
  const c = store.getConv(convId); if (!c) throw new Error('Không tìm thấy cuộc trò chuyện');
  const src = acc.getAccount(c.account_id); const tgt = acc.getAccount(targetAccountId); if (!tgt) throw new Error('Không tìm thấy tài khoản đích');
  const { items } = store.loadItems(convId, 100000);
  const title = c.title || 'Dự án';

  // project folder
  let cwd = c.cwd && fs.existsSync(c.cwd) ? c.cwd : null; let newProject = false;
  if (isTempDir(cwd)) { cwd = path.join(os.homedir(), 'Documents', 'NEXORA Projects', slugify(title)); newProject = true; }
  const rel = path.join('handoff', `${stamp()}_${slugify(title)}`);
  const dir = path.join(cwd!, rel); fs.mkdirSync(dir, { recursive: true });

  // what happened
  const texts = items.filter(i => (i.role === 'user' || i.role === 'assistant') && i.kind === 'text' && i.text?.trim());
  const users = texts.filter(i => i.role === 'user'); const lastAi = [...texts].reverse().find(i => i.role === 'assistant');
  const tools = items.filter(i => i.kind === 'tool' && i.tool);
  const files = new Map<string, string>(); const cmds: string[] = []; const skillNames = new Set<string>(); let todos: any[] | null = null;
  for (const t of tools) {
    const n = t.tool!.name; const inp = inputOf(t);
    if (inp.file_path && /^(Write|Edit|MultiEdit|NotebookEdit)$/.test(n)) files.set(inp.file_path, n === 'Write' ? 'tạo/ghi' : 'sửa');
    for (const f of t.tool!.files || []) if (f.path) files.set(f.path, f.kind || 'sửa');
    if ((n === 'Bash' || n === 'Shell' || n === 'commandExecution') && (inp.command || inp.cmd)) cmds.push(String(inp.command || inp.cmd).split('\n')[0].slice(0, 200));
    if (n === 'Skill' && inp.skill) skillNames.add(String(inp.skill));
    if (n === 'TodoWrite' && Array.isArray(inp.todos)) todos = inp.todos;
    if (n.endsWith('update_plan') && Array.isArray(inp.items)) todos = inp.items.map((x: any) => ({ content: x.content, status: x.status }));
  }
  for (const u of users) { const m = /^\/([a-z0-9][\w:-]*)/i.exec(u.text!.trim()); if (m) skillNames.add(m[1]); }

  // skills: copy what the old account used; optionally install into <project>/.claude/skills so a Claude account loads them
  const skills: HandoffResult['skills'] = []; const missingSkills: string[] = [];
  const roots = [src ? acc.effectiveConfigDir(src) : null, path.join(os.homedir(), '.claude')].filter(Boolean) as string[];
  for (const full of skillNames) {
    const name = full.includes(':') ? full.split(':').pop()! : full;
    if (cwd && fs.existsSync(path.join(cwd, '.claude', 'skills', name, 'SKILL.md'))) { skills.push({ name, installed: true }); continue; }
    const from = roots.map(r => findSkill(r, name)).find(Boolean);
    if (!from) { missingSkills.push(name); continue; }
    if (dirSize(from) > 200 * 1024 * 1024) { missingSkills.push(name); continue; }
    fs.cpSync(from, path.join(dir, 'skills', name), { recursive: true });
    let installed = false;
    if (opt.installSkills && tgt.provider === 'claude') { const to = path.join(cwd!, '.claude', 'skills', name); if (!fs.existsSync(to)) { fs.cpSync(from, to, { recursive: true }); installed = true; } }
    skills.push({ name, installed });
  }

  // files made outside the project folder would be lost to the next chat: copy them in (≤50 MB each, ≤500 MB total)
  let copied = 0, total = 0;
  for (const [p] of files) {
    if (!fs.existsSync(p) || p.startsWith(cwd! + path.sep) || p.includes('/NEXORA/profiles/')) continue;
    try { const st = fs.statSync(p); if (!st.isFile() || st.size > 50e6 || total + st.size > 500e6) continue; const to = path.join(dir, 'files', path.basename(p)); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(p, to); total += st.size; copied++; } catch { /* skip unreadable */ }
  }

  // files that changed in the project folder while the chat ran (images, renders… made by commands, not by Write/Edit)
  const since = c.created_at || 0; const changed: { p: string; t: number }[] = []; let seen = 0;
  const scan = (d: string, n: number) => {
    if (n < 0 || seen > 20000) return; let ents: fs.Dirent[] = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) { seen++; if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === 'handoff' || e.name === '__pycache__') continue; const p = path.join(d, e.name);
      if (e.isDirectory()) scan(p, n - 1); else if (e.isFile()) { try { const t = fs.statSync(p).mtimeMs; if (t >= since) changed.push({ p, t }); } catch { /* gone */ } } }
  };
  if (!newProject) scan(cwd!, 5);
  const recent = changed.filter(x => !files.has(x.p)).sort((a, b) => b.t - a.t).slice(0, 40);
  const fileList = [...files].filter(([p]) => !p.includes('/NEXORA/profiles/')).slice(-80);
  const md = [
    `# HANDOFF — ${title}`,
    '',
    `- Ngày bàn giao: ${new Date().toLocaleString('vi-VN')}`,
    `- Từ: ${src?.provider === 'codex' ? 'Codex' : 'Claude Code'} · ${src?.label || '—'} → Sang: ${tgt.provider === 'codex' ? 'Codex' : 'Claude Code'} · ${tgt.label}`,
    `- Thư mục dự án: \`${cwd}\`${newProject ? ' (mới tạo — chat cũ chạy trong thư mục tạm)' : ''}${c.cwd && c.cwd !== cwd ? `\n- Thư mục chat cũ: \`${c.cwd}\`` : ''}`,
    `- Số tin nhắn: ${texts.length} · Thao tác tool: ${tools.length}`,
    '',
    '## Mục tiêu (yêu cầu đầu tiên)',
    clip(users[0]?.text || '—', 4000),
    '',
    '## Các yêu cầu gần nhất của người dùng',
    ...users.slice(-6).map((u, i, a) => `${i + 1}. ${clip(u.text!.trim(), 1500).replace(/\n/g, '\n   ')}${i === a.length - 1 ? '  ← mới nhất' : ''}`),
    '',
    '## AI nói gì ở lượt cuối',
    clip(lastAi?.text || '—', 6000),
    '',
    ...(todos ? ['## Danh sách việc (lần cập nhật cuối)', ...todos.map((t: any) => `- [${t.status === 'completed' ? 'x' : ' '}] ${t.content || t.activeForm || ''}${t.status === 'in_progress' ? ' ← đang làm' : ''}`), ''] : []),
    '## File đã tạo / sửa',
    ...(fileList.length ? fileList.map(([p, k]) => `- ${k}: \`${p}\`${fs.existsSync(p) ? '' : ' (không còn)'}${!p.startsWith(cwd! + path.sep) && fs.existsSync(p) ? ` → bản sao: \`${rel}/files/${path.basename(p)}\`` : ''}`) : ['- (không có)']),
    '',
    ...(recent.length ? ['## File khác thay đổi trong dự án lúc chat (mới nhất trước)', ...recent.map(x => `- \`${x.p}\` · ${new Date(x.t).toLocaleString('vi-VN')}`), ''] : []),
    '## Lệnh chạy gần đây',
    ...(cmds.length ? cmds.slice(-15).map(x => `- \`${x.replace(/`/g, "'")}\``) : ['- (không có)']),
    '',
    '## Skill đã dùng',
    ...(skills.length || missingSkills.length ? [
      ...skills.map(s => `- **${s.name}**: bản sao ở \`${rel}/skills/${s.name}/SKILL.md\`${s.installed ? ' · đã cài vào `.claude/skills/` của dự án' : ''}`),
      ...missingSkills.map(s => `- **${s}**: không tìm thấy trong tài khoản cũ (skill có sẵn/plugin) — dùng nếu tài khoản mới có`),
    ] : ['- (không dùng skill nào)']),
    '',
    '## Cách làm tiếp',
    `1. Đọc file này, rồi xem \`${rel}/transcript.md\` nếu cần chi tiết.`,
    '2. Mở lại các file ở trên để nắm trạng thái thật (file mới hơn lời kể).',
    `3. Khi cần skill ở trên mà không gọi được, đọc \`SKILL.md\` trong \`${rel}/skills/\` và làm theo.`,
    '4. Tóm tắt ngắn việc đang tới đâu, rồi làm tiếp bước còn dở.',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(dir, 'HANDOFF.md'), md);

  let tr = `# Transcript — ${title}\n\n`;
  for (const t of texts) tr += `### ${t.role === 'user' ? 'Người dùng' : 'AI'} · ${new Date(t.ts).toLocaleString('vi-VN')}\n${clip(t.text!, 12000)}\n\n`;
  fs.writeFileSync(path.join(dir, 'transcript.md'), tr.length > 2e6 ? tr.slice(-2e6) : tr);

  return { dir, rel, cwd: cwd!, newProject, skills, missingSkills, files: fileList.length, copied };
}
