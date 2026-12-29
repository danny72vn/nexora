// Bảng ý tưởng (idea board): sketch a process as boxes joined by arrows, n8n-style. Each box is one step with the app it
// uses and a note of what that step needs (script rules, hook style, wording…). "Hỏi AI" (side panel) suggests and applies
// board changes; "Chạy" runs it for real in a chat; "Giao task"
// starts a new chat that follows the board for a new job. Boards live in settings ('ideaBoards'). Nothing runs by itself.
import { useEffect, useMemo, useRef, useState } from 'react';
import { HelpBtn } from '../components/Help';
import { call, fileUrl } from '../api';
import { useStore, set, loadConvs, openConv, sendMsg, loadConvData } from '../state';
import { Markdown } from '../components/Markdown';
import { Icon, ProvBadge } from '../components/Icon';
import { toast, toastErr, Toggle, shortPath } from '../components/ui';
import { openFlow } from '../components/FlowPane';
import { loadExt } from '../components/Chat';

export type BNode = { id: string; title: string; app: string; x: number; y: number; note: string; skill?: string; prompt?: string; w?: number; h?: number; color?: string; refs?: string[] };
export type Asset = { id: string; x: number; y: number; w: number; h: number; path: string; name: string; kind: string };
export type Sticky = { id: string; x: number; y: number; w: number; h: number; text: string; color: string };
type Pick = { node?: string; edge?: number; sticky?: string; asset?: string };
export type Board = {
  id: string; name: string; goal: string; nodes: BNode[]; edges: [string, string][]; stickies?: Sticky[]; assets?: Asset[]; helpConv?: string;
  provider: 'claude' | 'codex'; accountId: string; cwd: string; ask: boolean;
  reviewConv?: string; runs: number; lastRun?: number; createdAt: number; updatedAt: number;
};
const W = 210, H = 96;
const nw = (n: BNode) => n.w || W, nh = (n: BNode) => n.h || H;
const rid = () => Math.random().toString(36).slice(2, 9);

// ---------- storage ----------
let cache: Board[] | null = null; const subs = new Set<() => void>();
async function load(): Promise<Board[]> {
  if (cache) return cache;
  let list: Board[] = (await call('settings.get', 'ideaBoards', null)) || null as any;
  if (!list) { // first open: carry over saved "Quy trình" that actually had something in them
    const old: any[] = (await call('settings.get', 'workflows', [])) || [];
    list = old.filter(w => (w.prompt || '').trim() || (w.steps || []).length).map(w => fromSteps(w.name, w.prompt, w.steps || [], w));
    await call('settings.set', 'ideaBoards', list);
  }
  return (cache = list);
}
async function store(list: Board[]) { cache = list; await call('settings.set', 'ideaBoards', list); subs.forEach(f => f()); }
function useBoards() {
  const [list, setList] = useState<Board[]>(cache || []);
  useEffect(() => { const f = () => setList([...(cache || [])]); subs.add(f); load().then(f); return () => { subs.delete(f); }; }, []);
  return list;
}
function fromSteps(name: string, prompt: string, steps: any[][], base: any = {}): Board {
  const nodes: BNode[] = []; const edges: [string, string][] = [];
  let prev: string[] = [];
  steps.forEach((layer, i) => {
    const ids = layer.map((s: any, j: number) => { const id = rid(); nodes.push({ id, title: `${s.name}${s.action ? ` — ${s.action}` : ''}`, app: s.app || 'ai', x: 40 + i * 250, y: 40 + j * 130, note: '' }); return id; });
    prev.forEach(p => ids.forEach((c: string) => edges.push([p, c]))); prev = ids;
  });
  const now = Date.now();
  return { id: base.id || rid(), name: name || 'Bảng mới', goal: prompt || '', nodes, edges, provider: base.provider === 'codex' ? 'codex' : 'claude', accountId: base.accountId || '', cwd: base.cwd || '', ask: true, runs: base.runs || 0, createdAt: base.createdAt || now, updatedAt: now };
}
/** Kept for the chat's "Lưu thành quy trình" button: the turn becomes a board (its apps as steps, its command as the goal). */
export async function saveWorkflow(w: { name: string; prompt: string; provider: 'claude' | 'codex'; accountId: string; cwd: string; steps: any[][] }) {
  const list = await load(); const b = fromSteps(w.name, w.prompt, w.steps, w);
  await store([b, ...list]); return b;
}

// ---------- templates ----------
type T = { name: string; goal: string; steps: [string, string, string][]; links?: [number, number][] };
const TEMPLATES: Record<string, T> = {
  video: { name: 'Làm video quảng cáo', goal: 'Video ngắn 9:16 quảng cáo sản phẩm. Ghi rõ sản phẩm, khách hàng, giọng văn ở đây.', steps: [
    ['Kịch bản', 'ai', 'Kịch bản cần: nỗi đau khách → giải pháp → lợi ích → CTA.\nThời lượng: 20–30s.\nTừ ngữ: đời thường, câu ngắn, không sáo rỗng.'],
    ['Hook 3 giây đầu', 'ai', 'Viết 3 hook khác nhau, mỗi hook ≤ 15 từ, cụ thể (con số / tình huống thật).\nChọn hook mạnh nhất cho video chính.'],
    ['Ảnh nhân vật', 'higgsfield', 'Nhân vật giữ nguyên gương mặt qua mọi cảnh.\nGhi tuổi, phong cách, trang phục.'],
    ['Background / bối cảnh', 'kling', 'Bối cảnh khớp kịch bản (nhà, văn phòng, ngoài trời…). Ánh sáng tự nhiên.'],
    ['Làm video', 'dreamina', 'Ghép nhân vật + bối cảnh theo từng cảnh của kịch bản. 5–8s mỗi cảnh.'],
    ['Video motion CTA', 'ai', 'Cảnh cuối: giá / ưu đãi, nút mua, 3–5s, nằm trong vùng an toàn TikTok.'],
    ['Hook video', 'kling', 'Dựng 1–2 cảnh mở đầu theo hook đã chọn, chuyển động mạnh ở giây đầu.'],
    ['Giọng đọc', 'elevenlabs', 'Giọng hợp khách hàng mục tiêu. Đọc theo kịch bản đã duyệt.'],
  ], links: [[0, 1], [1, 2], [1, 3], [2, 4], [3, 4], [4, 5], [4, 6], [0, 7]] },
  lesson: { name: 'Lên giáo án', goal: 'Giáo án 1 tiết (45 phút). Ghi môn, lớp, bài học, trình độ học sinh ở đây.', steps: [
    ['Mục tiêu bài học', 'ai', 'Kiến thức / kỹ năng / thái độ học sinh đạt được sau tiết học. Viết đo được.'],
    ['Khởi động (5 phút)', 'ai', 'Câu hỏi hoặc trò chơi gợi tò mò, gắn với đời sống học sinh.'],
    ['Kiến thức mới (15 phút)', 'ai', 'Chia nhỏ ý chính, mỗi ý có ví dụ. Ghi câu hỏi gợi mở cho từng ý.'],
    ['Luyện tập (15 phút)', 'ai', 'Bài tập từ dễ đến khó, có hoạt động nhóm.'],
    ['Đánh giá (5 phút)', 'ai', '3–5 câu hỏi nhanh kiểm tra mục tiêu. Kèm đáp án.'],
    ['Slide / hình minh hoạ', 'canva', 'Mỗi phần 1–2 slide, chữ lớn, hình rõ.'],
    ['Bài tập về nhà', 'ai', 'Vừa sức, 15–20 phút làm.'],
  ], links: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 6], [2, 5]] },
  language: { name: 'Học ngôn ngữ', goal: 'Học một chủ đề tiếng (Anh/Trung/Nhật…). Ghi ngôn ngữ, trình độ, chủ đề, thời gian mỗi ngày.', steps: [
    ['Từ vựng chủ đề', 'ai', '15–20 từ, có phiên âm, nghĩa, ví dụ đặt câu. Đánh dấu từ hay nhầm.'],
    ['Ngữ pháp', 'ai', '1 điểm ngữ pháp chính, công thức + 5 ví dụ + lỗi hay gặp.'],
    ['Hội thoại mẫu', 'ai', 'Hội thoại 8–12 câu dùng từ vựng và ngữ pháp vừa học.'],
    ['Luyện nghe / nói', 'elevenlabs', 'Đọc hội thoại mẫu chậm và tốc độ thường để nghe theo.'],
    ['Flashcard ôn tập', 'ai', 'Mặt trước từ / câu, mặt sau nghĩa + ví dụ. Ôn lại sau 1, 3, 7 ngày.'],
    ['Bài kiểm tra', 'ai', '10 câu trộn từ vựng + ngữ pháp, chấm điểm và giải thích câu sai.'],
  ], links: [[0, 2], [1, 2], [2, 3], [0, 4], [2, 5], [4, 5]] },
  study: { name: 'Học bài / ôn thi', goal: 'Ôn một môn / chương. Ghi môn, chương, ngày thi, phần còn yếu.', steps: [
    ['Tóm tắt bài', 'ai', 'Tóm ý chính từng mục, giữ định nghĩa và công thức nguyên văn.'],
    ['Sơ đồ tư duy', 'ai', 'Nối các khái niệm với nhau, ghi quan hệ giữa chúng.'],
    ['Câu hỏi ôn tập', 'ai', 'Câu hỏi tự luận + trắc nghiệm theo từng mục, có đáp án.'],
    ['Đề luyện', 'ai', 'Đề giống format thi thật, giới hạn thời gian.'],
    ['Chữa lỗi sai', 'ai', 'Ghi lại câu sai, lý do sai, cách nhớ.'],
  ], links: [[0, 1], [0, 2], [2, 3], [3, 4]] },
};
function fromTemplate(k: string, base: Partial<Board>): Board {
  const t = TEMPLATES[k]; const ids = t.steps.map(() => rid());
  const edges = (t.links || t.steps.slice(1).map((_, i) => [i, i + 1] as [number, number])).map(([a, b]) => [ids[a], ids[b]] as [string, string]);
  const nodes = t.steps.map(([title, app, note], i) => ({ id: ids[i], title, app, note, x: 0, y: 0 }));
  const now = Date.now();
  return layout({ id: rid(), name: t.name, goal: t.goal, nodes, edges, provider: base.provider || 'claude', accountId: base.accountId || '', cwd: '', ask: true, runs: 0, createdAt: now, updatedAt: now });
}

// ---------- graph helpers ----------
/** Steps in run order: arrows first, then left-to-right / top-to-bottom. */
function ordered(b: Board): BNode[] {
  const indeg = new Map(b.nodes.map(n => [n.id, 0]));
  for (const [, t] of b.edges) indeg.set(t, (indeg.get(t) || 0) + 1);
  const pos = (n: BNode) => n.x * 10 + n.y;
  const out: BNode[] = []; const ready = b.nodes.filter(n => !indeg.get(n.id));
  while (ready.length) {
    ready.sort((a, c) => pos(a) - pos(c)); const n = ready.shift()!; out.push(n);
    for (const [f, t] of b.edges) if (f === n.id) { indeg.set(t, indeg.get(t)! - 1); if (!indeg.get(t)) ready.push(b.nodes.find(x => x.id === t)!); }
  }
  for (const n of b.nodes) if (!out.includes(n)) out.push(n); // a loop: keep the rest in place order
  return out;
}
/** Columns by longest path from a start step. */
function layout(b: Board, only?: Set<string>): Board {
  const ord = ordered(b); const col = new Map<string, number>();
  for (const n of ord) { const ins = b.edges.filter(e => e[1] === n.id).map(e => (col.get(e[0]) ?? 0) + 1); col.set(n.id, Math.max(0, ...ins)); }
  const colW = new Map<number, number>(); for (const n of ord) { const c = col.get(n.id) || 0; colW.set(c, Math.max(colW.get(c) || 0, nw(n))); }
  const xs: number[] = []; let acc = 40; for (let c = 0; c <= Math.max(0, ...colW.keys()); c++) { xs[c] = acc; acc += (colW.get(c) || W) + 60; }
  const rowY = new Map<number, number>(); const pos = new Map<string, [number, number]>();
  for (const n of ord) { if (only && !only.has(n.id)) continue; const c = col.get(n.id) || 0; const y = rowY.get(c) ?? 40; rowY.set(c, y + nh(n) + 40); pos.set(n.id, [xs[c], y]); }
  return { ...b, nodes: b.nodes.map(n => { const p = pos.get(n.id); return p ? { ...n, x: p[0], y: p[1] } : n; }) };
}

// ---------- AI ----------
const appName = (id: string, providers: any[]) => id === 'ai' ? 'AI (viết / phân tích)' : id === 'self' ? 'Tự làm' : providers.find(p => p.id === id)?.name || id;
function boardText(b: Board, providers: any[]) {
  const ord = ordered(b); const num = new Map(ord.map((n, i) => [n.id, i + 1]));
  const lines = [`# Bảng ý tưởng: ${b.name}`, b.goal.trim() ? `Mục tiêu / bối cảnh chung:\n${b.goal.trim()}` : '', '', '## Các bước'];
  ord.forEach((n, i) => {
    const next = b.edges.filter(e => e[0] === n.id).map(e => num.get(e[1])).filter(Boolean);
    const prev = b.edges.filter(e => e[1] === n.id).map(e => num.get(e[0])).filter(Boolean);
    lines.push(`${i + 1}. ${n.title} [id: ${n.id}] — dùng: ${appName(n.app, providers)}`);
    if (prev.length) lines.push(`   Cần kết quả của bước: ${prev.join(', ')}`);
    if (next.length) lines.push(`   Chuyển sang bước: ${next.join(', ')}`);
    if (n.skill) lines.push(`   Dùng skill: /${n.skill} (đọc và làm theo skill này cho bước này)`);
    if (n.note.trim()) lines.push(n.note.trim().split('\n').map(l => `   ${l}`).join('\n'));
    const refs = (n.refs || []).map(r => (b.assets || []).find(a => a.id === r)).filter(Boolean) as Asset[];
    if (refs.length) lines.push(`   Tư liệu cho bước này (xem trước khi làm): ${refs.map(a => `${a.path}${a.kind === 'dir' ? ' (thư mục)' : ''}`).join(' ; ')}`);
    if (n.prompt?.trim()) lines.push(`   Prompt cho bước này:\n${n.prompt.trim().split('\n').map(l => `   > ${l}`).join('\n')}`);
  });
  const st = (b.stickies || []).map(x => x.text.trim()).filter(Boolean);
  const used = new Set(b.nodes.flatMap(n => n.refs || [])); const free = (b.assets || []).filter(a => !used.has(a.id));
  if (free.length) lines.push('', '## Tư liệu chung trên bảng (ảnh / tệp / thư mục tham khảo)', ...free.map(a => `- ${a.name}${a.kind === 'dir' ? ' (thư mục)' : ''}: ${a.path}`));
  if (st.length) lines.push('', '## Ghi chú dán trên bảng (ý tưởng thêm, đọc để hiểu bối cảnh)', ...st.map(t => `- ${t.replace(/\n/g, '\n  ')}`));
  return lines.filter((l, i) => l || i > 2).join('\n');
}
const appIds = (providers: any[]) => ['ai', 'self', ...providers.map(p => p.id)];
function boardSchema(providers: any[]) {
  return `{"name": "...", "goal": "...", "nodes": [{"id": "giữ id cũ nếu là bước cũ, bước mới thì để trống", "title": "...", "app": "một trong: ${appIds(providers).join(', ')}", "skill": "tên skill hoặc bỏ trống", "note": "...", "prompt": "prompt riêng cho bước, giữ nguyên nếu đã có"}], "edges": [["id_or_title_từ", "id_or_title_tới"]]}`;
}
function reviewPrompt(b: Board, providers: any[]) {
  return `${boardText(b, providers)}

---
Đây là bảng ý tưởng tôi phác thảo (mỗi bước dùng app gì, cần làm gì). Hãy đọc và hiểu toàn bộ, rồi:
1. Nói ngắn gọn bạn hiểu quy trình này làm gì.
2. Góp ý: bước nào thiếu, thừa, sai thứ tự, ghi chú nào còn mơ hồ (cần thêm tiêu chí cụ thể gì), app nào nên đổi.
3. Trả bảng đã sửa trong MỘT khối \`\`\`nexora-board (JSON) đúng dạng:
${boardSchema(providers)}
Chỉ đọc và góp ý — KHÔNG chạy lệnh, KHÔNG gọi app nào trong lượt này.`;
}
function parseBoard(text: string): any | null {
  const m = /```nexora-board\s*([\s\S]*?)```/.exec(text); if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}
function applyReview(b: Board, j: any, providers: any[]): Board {
  const ok = new Set(appIds(providers));
  const old = new Map(b.nodes.map(n => [n.id, n]));
  const nodes: BNode[] = (j.nodes || []).filter((n: any) => n && n.title).map((n: any) => {
    const prev = n.id && old.get(n.id);
    const known = ok.has(n.app); const note = String(n.note || '');
    return { ...(prev ? { w: prev.w, h: prev.h, color: prev.color, refs: prev.refs } : {}), id: prev ? prev.id : rid(), title: String(n.title).slice(0, 80), app: known ? n.app : 'ai', note: known || !n.app ? note : `(AI đề xuất dùng: ${n.app} — chưa có trong NEXORA)\n${note}`.trim(), x: prev ? prev.x : 0, y: prev ? prev.y : 0, skill: typeof n.skill === 'string' && n.skill.trim() ? n.skill.trim().replace(/^\//, '') : prev?.skill, prompt: typeof n.prompt === 'string' && n.prompt.trim() ? n.prompt : prev?.prompt, _key: n.id || n.title } as any;
  });
  const find = (k: string) => nodes.find((n: any) => n.id === k || n._key === k || n.title === k)?.id;
  const edges = (j.edges || []).map((e: any) => [find(String(e[0])), find(String(e[1]))]).filter((e: any) => e[0] && e[1] && e[0] !== e[1]) as [string, string][];
  nodes.forEach((n: any) => delete n._key);
  // the structure changed, so old positions no longer match: lay the whole board out again
  return layout({ ...b, name: j.name || b.name, goal: typeof j.goal === 'string' ? j.goal : b.goal, nodes, edges });
}

// ---------- page ----------
export function WorkflowsPage() {
  const list = useBoards();
  const accounts = useStore(s => s.accounts); const providers = useStore(s => s.providers) as any[];
  const [selId, setSel] = useState<string | null>(null);
  const saved = list.find(w => w.id === selId) || list[0] || null;
  const [b, setB] = useState<Board | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [dOpen, setDOpen] = useState(() => localStorage.getItem('ib.detail') !== '0');
  const [dh, setDh] = useState(() => Number(localStorage.getItem('ib.dh')) || 260);
  useEffect(() => { localStorage.setItem('ib.detail', dOpen ? '1' : '0'); }, [dOpen]);
  useEffect(() => { if (pick?.node) setDOpen(true); }, [pick?.node]);
  const [full, setFull] = useState(false); const wasFs = useRef(false);
  const [ai, setAi] = useState(() => localStorage.getItem('ib.ai') === '1');
  useEffect(() => { localStorage.setItem('ib.ai', ai ? '1' : '0'); }, [ai]);
  const toggleFull = async (on = !full) => {
    setFull(on);
    try { if (on) wasFs.current = await call('win.fullscreen', true); else if (!wasFs.current) await call('win.fullscreen', false); } catch {}
    setTimeout(fitBoard, 450);
  };
  useEffect(() => {
    if (!full) return;
    const k = (e: KeyboardEvent) => { const t = e.target as HTMLElement; if (e.key === 'Escape' && !/input|textarea|select/i.test(t.tagName) && !document.querySelector('.ib-menu')) toggleFull(false); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [full]);
  useEffect(() => () => { if (full && !wasFs.current) call('win.fullscreen', false).catch(() => {}); }, [full]);
  const [busy, setBusy] = useState(false); const [task, setTask] = useState(''); const [tpl, setTpl] = useState(false);
  useEffect(() => { setB(saved ? { ...saved } : null); setPick(null); }, [saved?.id]);
  const dirty = !!(b && saved && JSON.stringify(b) !== JSON.stringify(saved));
  const patch = (p: Partial<Board>) => setB(x => (x ? { ...x, ...p } : x));
  const setNode = (id: string, p: Partial<BNode>) => setB(x => (x ? { ...x, nodes: x.nodes.map(n => (n.id === id ? { ...n, ...p } : n)) } : x));
  const save = async (x = b) => { if (!x) return; const v = { ...x, updatedAt: Date.now() }; await store((cache || []).map(w => (w.id === v.id ? v : w)));
    setB(cur => (cur && cur.id === v.id ? { ...cur, updatedAt: v.updatedAt } : cur)); return v; };
  // autosave shortly after edits
  useEffect(() => { if (!dirty) return; const t = setTimeout(() => save(), 900); return () => clearTimeout(t); }, [b]);
  const defAcc = () => accounts.find((a: any) => a.provider === 'claude') || accounts.find((a: any) => a.provider === 'codex');
  const add = async (nb: Board) => { await store([nb, ...(cache || [])]); setSel(nb.id); setTpl(false); };
  const blank = () => { const a: any = defAcc(); const now = Date.now(); const s = rid(); add({ id: rid(), name: 'Bảng ý tưởng mới', goal: '', nodes: [{ id: s, title: 'Bước 1', app: 'ai', note: '', x: 40, y: 40 }], edges: [], provider: a?.provider === 'codex' ? 'codex' : 'claude', accountId: a?.id || '', cwd: '', ask: true, runs: 0, createdAt: now, updatedAt: now }); };
  const remove = async () => { if (!b || !(await call('dialog.confirm', `Xoá bảng "${b.name}"?`, 'Các chat đã chạy từ bảng này vẫn giữ nguyên.', 'Xoá'))) return; await store((cache || []).filter(w => w.id !== b.id)); setSel(null); };

  const openChat = async (title: string, text: string, review = false) => {
    if (!b) return;
    if (!accounts.some((a: any) => a.id === b.accountId)) { toast('Chọn tài khoản AI ở cột phải trước.', true); return; }
    setBusy(true);
    try {
      const c = await call('convs.create', { provider: b.provider, accountId: b.accountId, cwd: b.cwd || undefined, permissionMode: b.ask && b.provider === 'claude' ? 'default' : undefined });
      await call('convs.rename', c.id, title).catch(() => {});
      await loadConvs(); await openConv(c.id); set({ page: 'chat' });
      if (!review) openFlow(c.id);
      await sendMsg(c.id, text);
      const v = { ...b, ...(review ? { reviewConv: c.id } : { runs: b.runs + 1, lastRun: Date.now() }) };
      setB(v); await save(v);
    } catch (e) { toastErr(e); } finally { setBusy(false); }
  };
  const runBoard = () => b && (b.nodes.length ? openChat(`▶ ${b.name}`, `${boardText(b, providers)}

---
Chạy bảng ý tưởng trên cho thật, lần lượt từng bước theo thứ tự và theo đúng ghi chú của từng bước. Dùng đúng app ghi ở mỗi bước (qua MCP/CLI đã kết nối). Trước bước nào gọi app tốn credit, nói rõ sẽ làm gì và đợi tôi đồng ý. Xong mỗi bước, báo kết quả ngắn và hỏi tôi có tiếp không.${b.goal.trim() ? '' : '\nNếu thiếu thông tin (sản phẩm, đối tượng…) thì hỏi tôi trước khi bắt đầu.'}`) : toast('Bảng chưa có bước nào.', true));
  const giveTask = () => { if (!b) return; const t = task.trim(); if (!t) return toast('Nhập task trước.', true); openChat(`▶ ${b.name}: ${t.slice(0, 40)}`, `Task mới: ${t}

Làm task này theo đúng quy trình trong bảng ý tưởng dưới đây (thứ tự bước, app của từng bước, tiêu chí trong ghi chú). Trước bước gọi app tốn credit, hỏi tôi.

${boardText(b, providers)}`).then(() => setTask('')); };

  const accs = accounts.filter((a: any) => a.provider === b?.provider);
  const [skills, setSkills] = useState<any[]>([]);
  useEffect(() => { if (!b?.accountId) return; loadExt(b.accountId).then((x: any) => setSkills(x?.skills || [])).catch(() => setSkills([])); }, [b?.accountId]);
  const sel = b?.nodes.find(n => n.id === pick?.node) || null;
  return (
    <div className="wf-page">
      <aside className="wf-list">
        <div className="wf-lh"><b>Bảng ý tưởng</b><HelpBtn id="flows" /><span className="spacer" /><button className="iconbtn sm" title="Bảng trống" onClick={blank}><Icon n="plus" s={14} /></button></div>
        <button className="ghost sm ib-tplbtn" onClick={() => setTpl(v => !v)}><Icon n="sparkle" s={12} />Tạo từ mẫu</button>
        {tpl && <div className="ib-tpls">{Object.entries(TEMPLATES).map(([k, t]) => <button key={k} className="wf-item" onClick={() => { const a: any = defAcc(); add(fromTemplate(k, { provider: a?.provider === 'codex' ? 'codex' : 'claude', accountId: a?.id })); }}><Icon n={k === 'video' ? 'image' : k === 'lesson' ? 'users' : k === 'language' ? 'chat' : 'file'} s={14} /><span className="wf-in"><span>{t.name}</span><small>{t.steps.length} bước</small></span></button>)}</div>}
        {list.length === 0 && !tpl && <div className="muted small wf-empty">Phác quy trình của bạn thành các ô nối nhau: mỗi ô là một bước, chọn app và ghi chú bước đó cần gì.<br /><br />Bấm <b>Tạo từ mẫu</b> (làm video, giáo án, học ngôn ngữ, ôn thi) hoặc <b>+</b> cho bảng trống.</div>}
        {list.map(w => <button key={w.id} className={`wf-item ${b?.id === w.id ? 'on' : ''}`} onClick={() => setSel(w.id)}>
          <Icon n="branch" s={15} /><span className="wf-in"><span className="notr">{w.name}</span><small>{w.nodes.length} bước{w.runs ? ` · chạy ${w.runs} lần` : ''}</small></span>
        </button>)}
      </aside>
      {!b ? <div className="wf-main wf-none"><Icon n="branch" s={28} /><p className="muted">Vẽ quy trình làm việc của bạn, để AI góp ý rồi chạy thật trong chat.</p></div> : <>
        <section className={`ib-main ${full ? 'ib-full' : ''}`}>
          <div className="wf-head ib-head">
            <input className="ib-name notr" value={b.name} onChange={e => patch({ name: e.target.value })} />
            <span className="muted small">{b.nodes.length} bước{dirty ? ' · đang lưu…' : ''}</span>
            <span className="spacer" />
            <button className="ghost sm" onClick={() => { const x = 60 + (b.nodes.length % 4) * 60, y = 60 + (b.nodes.length % 5) * 40; const id = rid(); const last = sel || b.nodes[b.nodes.length - 1]; setB({ ...b, nodes: [...b.nodes, { id, title: `Bước ${b.nodes.length + 1}`, app: 'ai', note: '', x: last ? last.x + nw(last) + 60 : x, y: last ? last.y : y }], edges: last ? [...b.edges, [last.id, id]] : b.edges }); setPick({ node: id }); }}><Icon n="plus" s={12} />Thêm bước</button>
            <button className="ghost sm" onClick={() => { setB(layout(b)); fitBoard(); }} title="Xếp các ô theo thứ tự mũi tên"><Icon n="grid" s={12} />Sắp xếp</button>
            <button className={`ghost sm ${ai ? 'on' : ''}`} onClick={() => setAi(v => !v)} title="Mở trợ lý AI bên cạnh bảng"><Icon n="chat" s={12} />Hỏi AI</button>
            <button className="ghost sm" onClick={() => toggleFull()} title={full ? 'Thoát toàn màn hình (Esc)' : 'Toàn màn hình để vẽ cho thoải mái'}><Icon n={full ? 'x' : 'layers'} s={12} />{full ? 'Thoát (Esc)' : 'Toàn màn hình'}</button>
            <button className="btn-primary" disabled={busy} onClick={runBoard}><Icon n="play" s={14} /> {busy ? 'Đang mở…' : 'Chạy'}</button>
          </div>
          <div className="ib-row">
            <Canvas b={b} setB={setB} pick={pick} setPick={setPick} providers={providers} />
            {ai && <AiPanel b={b} setB={setB} save={save} providers={providers} accounts={accounts} onClose={() => setAi(false)} />}
          </div>
          {!dOpen ? <button className="ib-dbar" onClick={() => setDOpen(true)}><Icon n="chevU" s={13} />{sel ? `Ghi chú bước: ${sel.title}` : 'Mục tiêu / bối cảnh chung'}<span className="muted small">— bấm để mở</span></button> :
          <div className="ib-detail" style={{ height: dh }}>
            <div className="ib-dgrip" title="Kéo để đổi chiều cao" onPointerDown={e => { const y0 = e.clientY, h0 = dh; const mv = (ev: PointerEvent) => setDh(Math.min(Math.round(window.innerHeight * 0.7), Math.max(150, h0 + y0 - ev.clientY))); const end = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', end); setDh(h => { localStorage.setItem('ib.dh', String(h)); return h; }); }; window.addEventListener('pointermove', mv); window.addEventListener('pointerup', end); }} />
            <button className="iconbtn sm ib-dclose" title="Thu gọn để bảng rộng hơn" onClick={() => setDOpen(false)}><Icon n="chevD" s={14} /></button>
            {sel ? <>
              <div className="ib-drow">
                <input className="input ib-title" value={sel.title} onChange={e => setNode(sel.id, { title: e.target.value })} placeholder="Tên bước" />
                <AppPicker value={sel.app} providers={providers} onChange={app => setNode(sel.id, { app })} />
                <span className="ib-colors" title="Màu ô">{NCOL.map(c => <button key={c || 'none'} className={`ib-dot ${(sel.color || '') === c ? 'on' : ''} ${c ? '' : 'none'}`} style={c ? { background: c } : undefined} onClick={() => setNode(sel.id, { color: c || undefined })} />)}</span>
                <button className="ghost sm danger" onClick={() => { setB({ ...b, nodes: b.nodes.filter(n => n.id !== sel.id), edges: b.edges.filter(e => e[0] !== sel.id && e[1] !== sel.id) }); setPick(null); }}><Icon n="trash" s={12} />Xoá bước</button>
              </div>
              <div className="ib-cols">
                <div className="ib-col"><div className="ib-refs"><span className="muted small">Tư liệu:</span>
                  {(sel.refs || []).map(r => { const a = (b.assets || []).find(x => x.id === r); if (!a) return null; return <span key={r} className="ib-refchip notr" title={a.path}><span onClick={() => call('file.open', a.path).catch(toastErr)}>{a.kind === 'dir' ? '📁' : a.kind === 'image' ? '🖼' : '📄'} {a.name}</span><button onClick={() => setNode(sel.id, { refs: (sel.refs || []).filter(x => x !== r) })}>✕</button></span>; })}
                  <button className="ghost sm" onClick={() => pickBoardAssets(sel.id)}><Icon n="plus" s={11} />Thêm ảnh / tệp / thư mục</button></div>
                  <label>Ghi chú — bước này cần gì</label><textarea className="input ib-note" value={sel.note} onChange={e => setNode(sel.id, { note: e.target.value })} placeholder={'Ghi tiêu chí cụ thể, ví dụ:\n• Kịch bản cần: nỗi đau → giải pháp → CTA\n• Hook: ≤ 15 từ, có con số\n• Từ ngữ: đời thường, tránh…'} /></div>
                <div className="ib-col"><label>Skill + prompt cho bước này <span className="muted">(không bắt buộc)</span></label>
                  <select className="select" value={sel.skill || ''} onChange={e => setNode(sel.id, { skill: e.target.value || undefined })}>
                    <option value="">— Không dùng skill —</option>
                    {sel.skill && !skills.some(k => k.name === sel.skill) && <option value={sel.skill}>/{sel.skill} (không thấy ở tài khoản này)</option>}
                    {skills.map(k => <option key={k.path || k.name} value={k.name}>{({ private: '🔒', folder: '📁', shared: '👥', plugin: '🧩', system: '🧩' } as any)[k.vis] || '🔒'} /{k.name}{k.vi ? ` — ${k.vi.slice(0, 60)}` : ''}</option>)}
                  </select>
                  <textarea className="input ib-note" value={sel.prompt || ''} onChange={e => setNode(sel.id, { prompt: e.target.value })} placeholder="Prompt gửi AI ở bước này (dán prompt bạn hay dùng). Vd: Viết 3 hook theo công thức Tốc độ + Cụ thể, mỗi hook ≤ 15 từ…" /></div>
              </div>
            </> : <>
              <div className="ib-drow"><b>Mục tiêu / bối cảnh chung</b><span className="muted small">— AI đọc phần này trước mọi bước. Bấm một ô trên bảng để ghi chú cho bước đó.</span></div>
              <textarea className="input ib-note" value={b.goal} onChange={e => patch({ goal: e.target.value })} placeholder="Ví dụ: Video TikTok 9:16 cho balo chống trộm, khách là dân văn phòng 25–35 tuổi, giọng văn vui, gần gũi." />
            </>}
          </div>}
        </section>
        <aside className="wf-insp">
          <div className="field"><label>Giao task mới theo bảng này</label><textarea className="input" rows={3} value={task} onChange={e => setTask(e.target.value)} placeholder="Vd: Làm video cho sản phẩm balo Siena màu đen" /><button className="btn-primary" style={{ marginTop: 6 }} disabled={busy} onClick={giveTask}><Icon n="send" s={13} /> Giao task</button></div>
          <div className="field"><label>AI chạy bảng</label><div className="seg">{(['claude', 'codex'] as const).map(p => <button key={p} className={b.provider === p ? 'on' : ''} onClick={() => patch({ provider: p, accountId: (accounts.find((a: any) => a.provider === p) as any)?.id || '' })}>{p === 'claude' ? 'Claude Code' : 'Codex'}</button>)}</div></div>
          <div className="field"><label>Tài khoản</label><select className="select notr" value={b.accountId} onChange={e => patch({ accountId: e.target.value })}>{!accs.some((a: any) => a.id === b.accountId) && <option value={b.accountId}>—</option>}{accs.map((a: any) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></div>
          <div className="field"><label>Thư mục làm việc</label><button className="ghost wf-dir" onClick={async () => { const p = await call('dialog.pickFolder', 'Thư mục làm việc'); if (p) patch({ cwd: p }); }}><Icon n="folder" s={13} /><span className="notr">{b.cwd ? shortPath(b.cwd) : '~'}</span></button></div>
          <div className="wf-tog"><Toggle on={b.ask} onChange={v => patch({ ask: v })} /><span>Hỏi trước khi AI chạy lệnh / gọi app tốn tiền</span></div>
          <div className="muted small">Cách dùng: vẽ các bước → bí ý tưởng thì bấm <b>Hỏi AI</b> (AI đề xuất, bấm Áp dụng lên bảng) → <b>Chạy</b> hoặc <b>Giao task</b>. <b>Chuột phải</b> lên nền / ô / dây để thêm, sửa, xoá. Bấm một dây nối rồi bấm ✕ để xoá, hoặc kéo đầu mũi tên sang bước khác để nối lại. Kéo thả ảnh, tệp, thư mục từ Finder vào bảng làm tư liệu (thả lên một bước để gắn cho bước đó). Kéo nền để di chuyển bảng, ⌘ + cuộn (hoặc chụm 2 ngón) để phóng to / thu nhỏ. Kéo ô để di chuyển, kéo góc dưới phải để đổi cỡ, kéo chấm tròn bên phải sang ô khác để nối, nhấp đúp chỗ trống để thêm bước. <b>Giấy ghi chú</b> để dán ý tưởng tự do. Chọn mũi tên / giấy rồi bấm Delete để xoá.</div>
          <span className="spacer" />
          <button className="ghost danger" onClick={remove}><Icon n="trash" s={13} /> Xoá bảng</button>
        </aside>
      </>}
    </div>
  );
}

function AppPicker({ value, providers, onChange }: { value: string; providers: any[]; onChange: (v: string) => void }) {
  const groups: [string, any[]][] = [['Video / ảnh', providers.filter(p => p.kind === 'media')], ['Giọng / nhạc', providers.filter(p => p.kind === 'voice')], ['AI chat / code', providers.filter(p => p.kind === 'agent' || p.kind === 'chat')]];
  return <span className="ib-app"><AppIcon app={value} s={18} /><select className="select" value={value} onChange={e => onChange(e.target.value)}>
    <option value="ai">AI (viết / phân tích)</option><option value="self">Tự làm</option>
    {groups.map(([g, ps]) => ps.length > 0 && <optgroup key={g} label={g}>{ps.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>)}
  </select></span>;
}
const AppIcon = ({ app, s }: { app: string; s: number }) => app === 'ai' ? <span className="ib-ico" style={{ width: s, height: s }}><Icon n="sparkle" s={s * 0.65} /></span> : app === 'self' ? <span className="ib-ico" style={{ width: s, height: s }}><Icon n="user" s={s * 0.65} /></span> : <ProvBadge p={app} s={s} />;

type View = { x: number; y: number; z: number };
const views = new Map<string, View>();
const STICKY = ['#fff1a6', '#ffd0dc', '#c8f0c6', '#cde4ff', '#e2d3ff'];
const NCOL = ['', '#7c86ff', '#4fc3f7', '#5fd38d', '#ffc46b', '#ff8a8a', '#d38cff'];
export const fitBoard = () => window.dispatchEvent(new Event('ib-fit'));
/** Ask the canvas to open the file picker and place what was chosen (optionally attached to a step). */
export const pickBoardAssets = (nodeId?: string) => window.dispatchEvent(new CustomEvent('ib-pick', { detail: { nodeId } }));
const KIND_ICON: Record<string, string> = { dir: 'folder', image: 'image', video: 'play', audio: 'mic', file: 'file' };
type Act = { k: 'node' | 'sticky' | 'asset'; id: string; dx: number; dy: number } | { k: 'size' | 'ssize' | 'asize'; id: string; x0: number; y0: number; w0: number; h0: number } | { k: 'pan'; cx: number; cy: number; vx: number; vy: number; moved: boolean };
type Menu = { cx: number; cy: number; wx: number; wy: number; t: { k: 'bg' } | { k: 'node'; id: string } | { k: 'edge'; i: number } | { k: 'sticky'; id: string } | { k: 'asset'; id: string } | { k: 'ref'; node: string; asset: string } };

function Canvas({ b, setB, pick, setPick, providers }: { b: Board; setB: (f: any) => void; pick: Pick | null; setPick: (p: Pick | null) => void; providers: any[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const bid = useRef(b.id); bid.current = b.id;
  const [view, setViewS] = useState<View>(() => views.get(b.id) || { x: 0, y: 0, z: 1 });
  const vr = useRef(view);
  const setView = (v: View) => { vr.current = v; views.set(bid.current, v); setViewS(v); };
  const [act, setAct] = useState<Act | null>(null);
  const [link, setLink] = useState<{ from: string; x: number; y: number; asset?: boolean; edge?: number } | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [dropOn, setDropOn] = useState(false);
  const bref = useRef(b); bref.current = b;
  const pt = (e: { clientX: number; clientY: number }) => { const r = ref.current!.getBoundingClientRect(); const v = vr.current; return { x: (e.clientX - r.left - v.x) / v.z, y: (e.clientY - r.top - v.y) / v.z }; };
  const center = () => { const el = ref.current!; const v = vr.current; return { x: (el.clientWidth / 2 - v.x) / v.z, y: (el.clientHeight / 2 - v.y) / v.z }; };
  const zoomAt = (cx: number, cy: number, f: number) => { const v = vr.current; const z = Math.min(2.5, Math.max(0.2, v.z * f)); setView({ z, x: cx - (cx - v.x) * z / v.z, y: cy - (cy - v.y) * z / v.z }); };
  const zoomBy = (f: number) => { const r = ref.current!.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, f); };
  const fit = () => {
    const el = ref.current; if (!el) return; const x = bref.current;
    const boxes = [...x.nodes.map(n => [n.x, n.y, nw(n), nh(n)]), ...(x.stickies || []).map(s => [s.x, s.y, s.w, s.h]), ...(x.assets || []).map(s => [s.x, s.y, s.w, s.h])];
    if (!boxes.length) return setView({ x: 40, y: 40, z: 1 });
    const x0 = Math.min(...boxes.map(q => q[0])), y0 = Math.min(...boxes.map(q => q[1]));
    const x1 = Math.max(...boxes.map(q => q[0] + q[2])), y1 = Math.max(...boxes.map(q => q[1] + q[3]));
    const cw = el.clientWidth, ch = el.clientHeight, pad = 50;
    const z = Math.min(1.2, Math.max(0.2, Math.min((cw - pad * 2) / (x1 - x0), (ch - pad * 2) / (y1 - y0))));
    setView({ z, x: (cw - (x1 - x0) * z) / 2 - x0 * z, y: (ch - (y1 - y0) * z) / 2 - y0 * z });
  };
  /** Put reference files on the board at (x, y); attach them to a step when one is given. */
  const placeAssets = (list: any[], at?: { x: number; y: number }, nodeId?: string) => {
    if (!list.length) return;
    const p = at || center(); const ids: string[] = [];
    const add: Asset[] = list.map((f, i) => { const id = rid(); ids.push(id); const img = f.kind === 'image' || f.kind === 'video';
      return { id, path: f.path, name: f.name, kind: f.kind, w: img ? 180 : 190, h: img ? 150 : 54, x: Math.round(p.x + (i % 4) * 200 - 90), y: Math.round(p.y + Math.floor(i / 4) * 170 - 40) }; });
    setB((x: Board) => ({ ...x, assets: [...(x.assets || []), ...add], nodes: nodeId ? x.nodes.map(n => (n.id === nodeId ? { ...n, refs: [...(n.refs || []), ...ids] } : n)) : x.nodes }));
    toast(nodeId ? `Đã thêm ${add.length} tư liệu cho bước này` : `Đã thêm ${add.length} tư liệu lên bảng`);
  };
  const pickAssets = async (at?: { x: number; y: number }, nodeId?: string) => { try { placeAssets(await call('dialog.pickAssets'), at, nodeId); } catch (e) { toastErr(e); } };
  useEffect(() => { const v = views.get(b.id); if (v) { vr.current = v; setViewS(v); } else requestAnimationFrame(fit); setMenu(null); }, [b.id]);
  // previews of saved reference files need the main process to allow them again after a restart
  useEffect(() => { const ps = (b.assets || []).map(a => a.path); if (ps.length) call('board.assets', ps).catch(() => {}); }, [b.id]);
  useEffect(() => {
    const el = ref.current!;
    const wheel = (e: WheelEvent) => {
      const ta = (e.target as HTMLElement).closest('textarea, .ib-menu'); if (ta && !e.ctrlKey && !e.metaKey && ta.scrollHeight > ta.clientHeight) return;
      e.preventDefault(); setMenu(null); const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * (e.ctrlKey && !e.metaKey ? 0.012 : 0.004)));
      else { const v = vr.current; setView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }); }
    };
    const onFit = () => requestAnimationFrame(fit);
    const onPick = (e: Event) => pickAssets(undefined, (e as CustomEvent).detail?.nodeId);
    const onPaste = async (e: ClipboardEvent) => {
      const t = e.target as HTMLElement; if (/input|textarea|select/i.test(t.tagName) || t.isContentEditable) return;
      const files = [...(e.clipboardData?.files || [])]; if (!files.length) return; e.preventDefault();
      const paths: string[] = [];
      for (const f of files) { const p = window.nexora.pathForFile(f); if (p) paths.push(p); else if (f.type.startsWith('image/')) { try { paths.push((await call('file.savePaste', new Uint8Array(await f.arrayBuffer()), f.type)).path); } catch (err) { toastErr(err); } } }
      if (paths.length) placeAssets(await call('board.assets', paths));
    };
    el.addEventListener('wheel', wheel, { passive: false }); window.addEventListener('ib-fit', onFit); window.addEventListener('ib-pick', onPick); window.addEventListener('paste', onPaste);
    return () => { el.removeEventListener('wheel', wheel); window.removeEventListener('ib-fit', onFit); window.removeEventListener('ib-pick', onPick); window.removeEventListener('paste', onPaste); };
  }, []);
  const delAsset = (id: string) => setB((x: Board) => ({ ...x, assets: (x.assets || []).filter(a => a.id !== id), nodes: x.nodes.map(n => (n.refs?.includes(id) ? { ...n, refs: n.refs.filter(r => r !== id) } : n)) }));
  const delNode = (id: string) => setB((x: Board) => ({ ...x, nodes: x.nodes.filter(n => n.id !== id), edges: x.edges.filter(e => e[0] !== id && e[1] !== id) }));
  const delEdge = (i: number) => setB((x: Board) => ({ ...x, edges: x.edges.filter((_, j) => j !== i) }));
  const delSticky = (id: string) => setB((x: Board) => ({ ...x, stickies: (x.stickies || []).filter(s => s.id !== id) }));
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && menu) { setMenu(null); return; }
      const t = e.target as HTMLElement; if (/input|textarea|select/i.test(t.tagName) || t.isContentEditable) return;
      if ((e.metaKey || e.ctrlKey) && (e.key === '=' || e.key === '+')) { e.preventDefault(); return zoomBy(1.2); }
      if ((e.metaKey || e.ctrlKey) && e.key === '-') { e.preventDefault(); return zoomBy(1 / 1.2); }
      if ((e.metaKey || e.ctrlKey) && e.key === '0') { e.preventDefault(); return fit(); }
      if (!pick || (e.key !== 'Delete' && e.key !== 'Backspace')) return;
      if (pick.edge != null) delEdge(pick.edge);
      else if (pick.sticky) delSticky(pick.sticky);
      else if (pick.asset) delAsset(pick.asset);
      else return;
      setPick(null);
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [pick, menu]);
  const setSticky = (id: string, p: Partial<Sticky>) => setB((x: Board) => ({ ...x, stickies: (x.stickies || []).map(s => (s.id === id ? { ...s, ...p } : s)) }));
  const setAsset = (id: string, p: Partial<Asset>) => setB((x: Board) => ({ ...x, assets: (x.assets || []).map(s => (s.id === id ? { ...s, ...p } : s)) }));
  const addSticky = (at?: { x: number; y: number }) => {
    const c = at || center(); const id = rid();
    const s: Sticky = { id, text: '', color: STICKY[0], w: 200, h: 150, x: Math.round(c.x - 100 + (at ? 0 : Math.random() * 40)), y: Math.round(c.y - 75 + (at ? 0 : Math.random() * 40)) };
    setB((x: Board) => ({ ...x, stickies: [...(x.stickies || []), s] })); setPick({ sticky: id });
  };
  const addNode = (p: { x: number; y: number }) => { const id = rid(); setB((x: Board) => ({ ...x, nodes: [...x.nodes, { id, title: `Bước ${x.nodes.length + 1}`, app: 'ai', note: '', x: Math.round(p.x - W / 2), y: Math.round(p.y - H / 2) }] })); setPick({ node: id }); };
  const move = (e: React.PointerEvent) => {
    if (link) { setLink({ ...link, ...pt(e) }); return; }
    if (!act) return;
    if (act.k === 'pan') { const dx = e.clientX - act.cx, dy = e.clientY - act.cy; if (!act.moved && Math.abs(dx) + Math.abs(dy) > 3) setAct({ ...act, moved: true }); setView({ ...vr.current, x: act.vx + dx, y: act.vy + dy }); return; }
    const p = pt(e);
    if (act.k === 'node') setB((x: Board) => ({ ...x, nodes: x.nodes.map(n => (n.id === act.id ? { ...n, x: Math.round(p.x - act.dx), y: Math.round(p.y - act.dy) } : n)) }));
    else if (act.k === 'sticky') setSticky(act.id, { x: Math.round(p.x - act.dx), y: Math.round(p.y - act.dy) });
    else if (act.k === 'asset') setAsset(act.id, { x: Math.round(p.x - act.dx), y: Math.round(p.y - act.dy) });
    else if (act.k === 'size') { const a = act; setB((x: Board) => ({ ...x, nodes: x.nodes.map(n => (n.id === a.id ? { ...n, w: Math.round(Math.max(170, a.w0 + p.x - a.x0)), h: Math.round(Math.max(80, a.h0 + p.y - a.y0)) } : n)) })); }
    else if (act.k === 'ssize') setSticky(act.id, { w: Math.round(Math.max(120, act.w0 + p.x - act.x0)), h: Math.round(Math.max(80, act.h0 + p.y - act.y0)) });
    else if (act.k === 'asize') setAsset(act.id, { w: Math.round(Math.max(110, act.w0 + p.x - act.x0)), h: Math.round(Math.max(44, act.h0 + p.y - act.y0)) });
  };
  const up = (e: React.PointerEvent) => {
    if (link) {
      const el = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('[data-nid]') as HTMLElement | null;
      const to = el?.dataset.nid; const L = link;
      if (L.asset) { if (to) setB((x: Board) => ({ ...x, nodes: x.nodes.map(n => (n.id === to && !n.refs?.includes(L.from) ? { ...n, refs: [...(n.refs || []), L.from] } : n)) })); }
      else if (L.edge != null) { // moving the arrow head of an existing link: onto a step = reconnect, onto nothing = remove
        if (to && to !== L.from) setB((x: Board) => ({ ...x, edges: x.edges.some(([f, t], j) => j !== L.edge && f === L.from && t === to) ? x.edges.filter((_, j) => j !== L.edge) : x.edges.map((ed, j) => (j === L.edge ? [L.from, to] as [string, string] : ed)) }));
        else if (!to) { delEdge(L.edge); toast('Đã xoá dây nối'); }
        setPick(null);
      } else if (to && to !== L.from) setB((x: Board) => x.edges.some(([f, t]) => f === L.from && t === to) ? x : { ...x, edges: [...x.edges, [L.from, to]] });
    }
    if (act?.k === 'pan' && !act.moved) { setPick(null); setMenu(null); }
    setAct(null); setLink(null);
  };
  const isBg = (t: EventTarget) => t === ref.current || (t as HTMLElement).classList?.contains('ib-inner');
  const openMenu = (e: React.MouseEvent, t: Menu['t']) => { e.preventDefault(); e.stopPropagation(); const r = ref.current!.getBoundingClientRect(); const p = pt(e); setMenu({ cx: e.clientX - r.left, cy: e.clientY - r.top, wx: p.x, wy: p.y, t }); };
  const byId = new Map(b.nodes.map(n => [n.id, n]));
  const assetById = new Map((b.assets || []).map(a => [a.id, a]));
  const order = ordered(b);
  const curve = (x1: number, y1: number, x2: number, y2: number) => { const c = Math.max(40, Math.abs(x2 - x1) / 2); return `M${x1},${y1} C${x1 + c},${y1} ${x2 - c},${y2} ${x2},${y2}`; };
  const startResize = (e: React.PointerEvent, k: 'size' | 'ssize' | 'asize', id: string, w0: number, h0: number) => { e.stopPropagation(); const p = pt(e); setAct({ k, id, x0: p.x, y0: p.y, w0, h0 }); };
  const g = 20 * view.z;
  const selEdge = pick?.edge != null ? b.edges[pick.edge] : null;
  const edgeEnds = (f: string, t: string) => { const a = byId.get(f), c = byId.get(t); return a && c ? { x1: a.x + nw(a), y1: a.y + nh(a) / 2, x2: c.x, y2: c.y + nh(c) / 2 } : null; };
  const M = menu && (() => {
    const t = menu.t; const at = { x: menu.wx, y: menu.wy }; const close = () => setMenu(null);
    const it = (label: string, icon: string, fn: () => void, danger = false) => <button key={label} className={danger ? 'danger' : ''} onClick={() => { close(); fn(); }}><Icon n={icon} s={13} />{label}</button>;
    if (t.k === 'bg') return [it('Thêm bước ở đây', 'plus', () => addNode(at)), it('Dán giấy ghi chú ở đây', 'edit', () => addSticky({ x: at.x - 100, y: at.y - 75 })), it('Thêm ảnh / tệp / thư mục…', 'image', () => pickAssets(at)), <hr key="h" />, it('Sắp xếp các bước', 'grid', () => { setB((x: Board) => layout(x)); fitBoard(); }), it('Vừa màn hình', 'layers', fit)];
    if (t.k === 'node') { const n = byId.get(t.id); if (!n) return null; return [
      <div key="c" className="ib-mcolors">{NCOL.map(c => <button key={c || 'none'} className={`ib-dot ${(n.color || '') === c ? 'on' : ''} ${c ? '' : 'none'}`} style={c ? { background: c } : undefined} onClick={() => { setB((x: Board) => ({ ...x, nodes: x.nodes.map(q => (q.id === n.id ? { ...q, color: c || undefined } : q)) })); close(); }} />)}</div>,
      it('Sửa ghi chú bước này', 'edit', () => setPick({ node: n.id })),
      it('Thêm tư liệu cho bước này…', 'image', () => pickAssets({ x: n.x, y: n.y + nh(n) + 40 }, n.id)),
      it('Nhân đôi', 'layers', () => { const id = rid(); setB((x: Board) => ({ ...x, nodes: [...x.nodes, { ...n, id, title: `${n.title} (bản sao)`, x: n.x + 30, y: n.y + nh(n) + 30 }] })); setPick({ node: id }); }),
      it('Bỏ hết dây nối của bước', 'link', () => setB((x: Board) => ({ ...x, edges: x.edges.filter(e => e[0] !== n.id && e[1] !== n.id) }))),
      <hr key="h" />, it('Xoá bước', 'trash', () => { delNode(n.id); setPick(null); }, true)]; }
    if (t.k === 'edge') return [it('Đảo chiều mũi tên', 'refresh', () => setB((x: Board) => ({ ...x, edges: x.edges.map((e, j) => (j === t.i ? [e[1], e[0]] as [string, string] : e)) }))), it('Xoá dây nối', 'trash', () => { delEdge(t.i); setPick(null); }, true)];
    if (t.k === 'ref') return [it('Bỏ gắn tư liệu khỏi bước', 'trash', () => setB((x: Board) => ({ ...x, nodes: x.nodes.map(n => (n.id === t.node ? { ...n, refs: (n.refs || []).filter(r => r !== t.asset) } : n)) })), true)];
    if (t.k === 'sticky') { const s = (b.stickies || []).find(q => q.id === t.id); if (!s) return null; return [
      <div key="c" className="ib-mcolors">{STICKY.map(c => <button key={c} className={`ib-dot ${s.color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => { setSticky(s.id, { color: c }); close(); }} />)}</div>,
      it('Nhân đôi', 'layers', () => setB((x: Board) => ({ ...x, stickies: [...(x.stickies || []), { ...s, id: rid(), x: s.x + 24, y: s.y + 24 }] }))),
      it('Chuyển thành bước', 'branch', () => { const id = rid(); setB((x: Board) => ({ ...x, stickies: (x.stickies || []).filter(q => q.id !== s.id), nodes: [...x.nodes, { id, title: (s.text.split('\n')[0] || 'Bước mới').slice(0, 60), note: s.text.split('\n').slice(1).join('\n').trim(), app: 'ai', x: s.x, y: s.y }] })); setPick({ node: id }); }),
      <hr key="h" />, it('Xoá giấy ghi chú', 'trash', () => { delSticky(s.id); setPick(null); }, true)]; }
    if (t.k === 'asset') { const a = assetById.get(t.id); if (!a) return null; return [
      it('Mở', 'file', () => call('file.open', a.path).catch(toastErr)), it('Hiện trong Finder', 'folder', () => call('file.reveal', a.path).catch(toastErr)),
      <hr key="h" />, it('Bỏ khỏi bảng (file vẫn còn)', 'trash', () => { delAsset(a.id); setPick(null); }, true)]; }
    return null;
  })();
  return (
    <div className={`ib-canvas ${act?.k === 'pan' ? 'panning' : ''} ${dropOn ? 'dropping' : ''}`} ref={ref} onPointerMove={move} onPointerUp={up} onPointerLeave={up}
      style={{ backgroundSize: `${g}px ${g}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
      onPointerDown={e => { if (e.button === 0 && isBg(e.target)) setAct({ k: 'pan', cx: e.clientX, cy: e.clientY, vx: view.x, vy: view.y, moved: false }); }}
      onContextMenu={e => { if (isBg(e.target)) openMenu(e, { k: 'bg' }); else e.preventDefault(); }}
      onDoubleClick={e => { if (isBg(e.target)) addNode(pt(e)); }}
      onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDropOn(true); } }} onDragLeave={e => { if (e.target === ref.current) setDropOn(false); }}
      onDrop={async e => { e.preventDefault(); setDropOn(false); const paths = [...e.dataTransfer.files].map(f => window.nexora.pathForFile(f)).filter(Boolean);
        if (!paths.length) return; const node = ((e.target as HTMLElement).closest('[data-nid]') as HTMLElement | null)?.dataset.nid; const at = pt(e); const n = node ? byId.get(node) : null;
        try { placeAssets(await call('board.assets', paths), n ? { x: n.x + 90, y: n.y + nh(n) + 80 } : at, node); } catch (err) { toastErr(err); } }}>
      <div className="ib-inner" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
        <svg className="ib-edges" width="1" height="1">
          <defs><marker id="ib-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="currentColor" /></marker></defs>
          {b.nodes.flatMap(n => (n.refs || []).map(r => { const a = assetById.get(r); if (!a) return null; const d = curve(a.x + a.w, a.y + a.h / 2, n.x + nw(n) / 2, n.y);
            return <g key={`${n.id}-${r}`} className="ib-ref" onContextMenu={e => openMenu(e, { k: 'ref', node: n.id, asset: r })}><path d={d} className="hit" /><path d={d} className="ln" /></g>; }))}
          {b.edges.map(([f, t], i) => { const p = edgeEnds(f, t); if (!p) return null; const d = curve(p.x1, p.y1, p.x2, p.y2);
            return <g key={i} className={`ib-edge ${pick?.edge === i ? 'on' : ''}`} onPointerDown={e => { if (e.button !== 0) return; e.stopPropagation(); setPick({ edge: i }); setMenu(null); }} onContextMenu={e => { setPick({ edge: i }); openMenu(e, { k: 'edge', i }); }}><path d={d} className="hit" /><path d={d} className="ln" markerEnd="url(#ib-arr)" /></g>; })}
          {link && (() => { const a = link.asset ? assetById.get(link.from) : byId.get(link.from); if (!a) return null; const w = link.asset ? (a as Asset).w : nw(a as BNode), h = link.asset ? (a as Asset).h : nh(a as BNode);
            return <path className={`ib-temp ${link.asset ? 'ref' : ''}`} d={curve(a.x + w, a.y + h / 2, link.x, link.y)} />; })()}
        </svg>
        {selEdge && !link && (() => { const p = edgeEnds(selEdge[0], selEdge[1]); if (!p) return null; const i = pick!.edge!;
          return <>
            <button className="ib-edel" style={{ left: (p.x1 + p.x2) / 2, top: (p.y1 + p.y2) / 2 }} title="Xoá dây nối (Delete)" onPointerDown={e => e.stopPropagation()} onClick={() => { delEdge(i); setPick(null); }}>✕</button>
            <span className="ib-ehandle" style={{ left: p.x2, top: p.y2 }} title="Kéo đầu mũi tên sang bước khác để nối lại, thả ra chỗ trống để xoá"
              onPointerDown={e => { e.stopPropagation(); setLink({ from: selEdge[0], edge: i, ...pt(e) }); }} />
          </>; })()}
        {(b.assets || []).map(a => { const img = a.kind === 'image', vid = a.kind === 'video'; const on = pick?.asset === a.id;
          return <div key={a.id} className={`ib-asset ${img || vid ? 'media' : 'doc'} ${on ? 'on' : ''}`} style={{ left: a.x, top: a.y, width: a.w, height: a.h }} title={a.path}
            onPointerDown={e => { if (e.button !== 0) return; e.stopPropagation(); setPick({ asset: a.id }); setMenu(null); const p = pt(e); setAct({ k: 'asset', id: a.id, dx: p.x - a.x, dy: p.y - a.y }); }}
            onDoubleClick={e => { e.stopPropagation(); call('file.open', a.path).catch(toastErr); }} onContextMenu={e => { setPick({ asset: a.id }); openMenu(e, { k: 'asset', id: a.id }); }}>
            {img ? <img src={fileUrl(a.path)} draggable={false} alt="" /> : vid ? <video src={fileUrl(a.path)} muted preload="metadata" /> : <span className="ib-aico"><Icon n={KIND_ICON[a.kind] || 'file'} s={18} /></span>}
            <span className="ib-aname notr">{a.kind === 'dir' ? '📁 ' : ''}{a.name}</span>
            <span className="ib-port" title="Kéo vào một bước để gắn tư liệu cho bước đó" onPointerDown={e => { e.stopPropagation(); setLink({ from: a.id, asset: true, ...pt(e) }); }} />
            <span className="ib-rs" onPointerDown={e => startResize(e, 'asize', a.id, a.w, a.h)} />
          </div>; })}
        {b.nodes.map((n, i) => { const w = nw(n), h = nh(n); const target = link && !link.asset && link.from !== n.id;
          return <div key={n.id} data-nid={n.id} className={`ib-node ${pick?.node === n.id ? 'on' : ''} ${target ? 'target' : ''} ${link?.asset ? 'target' : ''}`}
            style={{ left: n.x, top: n.y, width: w, height: h, ...(n.color ? { borderColor: n.color, background: `color-mix(in srgb, ${n.color} 13%, var(--bg2))`, ['--nc' as any]: n.color } : {}) }}
            onClick={e => { e.stopPropagation(); setPick({ node: n.id }); }}
            onContextMenu={e => { setPick({ node: n.id }); openMenu(e, { k: 'node', id: n.id }); }}
            onPointerDown={e => { if (e.button !== 0) return; if ((e.target as HTMLElement).classList.contains('ib-port') || (e.target as HTMLElement).classList.contains('ib-rs')) return; e.stopPropagation(); setMenu(null); const p = pt(e); setAct({ k: 'node', id: n.id, dx: p.x - n.x, dy: p.y - n.y }); setPick({ node: n.id }); }}>
            <div className="ib-nh"><AppIcon app={n.app} s={20} /><b className="notr">{n.title}</b><span className="ib-num">{order.indexOf(n) + 1 || i + 1}</span></div>
            <div className="ib-napp">{appName(n.app, providers)}{n.skill && <span className="ib-sk notr">/{n.skill}</span>}{n.prompt?.trim() && <span className="ib-sk">prompt</span>}{n.refs?.length ? <span className="ib-sk">📎 {n.refs.length}</span> : null}</div>
            <div className="ib-nnote notr" style={{ WebkitLineClamp: Math.max(1, Math.floor((h - 56) / 15.5)) }}>{n.note.trim() || <i>Chưa có ghi chú</i>}</div>
            <span className="ib-port in" />
            <span className="ib-port" title="Kéo sang ô khác để nối" onPointerDown={e => { e.stopPropagation(); setLink({ from: n.id, ...pt(e) }); }} />
            <span className="ib-rs" title="Kéo để đổi cỡ" onPointerDown={e => startResize(e, 'size', n.id, w, h)} />
          </div>; })}
        {(b.stickies || []).map(s => <div key={s.id} className={`ib-sticky ${pick?.sticky === s.id ? 'on' : ''}`} style={{ left: s.x, top: s.y, width: s.w, height: s.h, background: s.color }}
          onContextMenu={e => { setPick({ sticky: s.id }); openMenu(e, { k: 'sticky', id: s.id }); }}
          onPointerDown={e => { if (e.button !== 0) return; e.stopPropagation(); setMenu(null); setPick({ sticky: s.id }); if ((e.target as HTMLElement).tagName === 'TEXTAREA') return; const p = pt(e); setAct({ k: 'sticky', id: s.id, dx: p.x - s.x, dy: p.y - s.y }); }}>
          {pick?.sticky === s.id && <div className="ib-stools" onPointerDown={e => e.stopPropagation()}>
            {STICKY.map(c => <button key={c} className={`ib-dot ${s.color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setSticky(s.id, { color: c })} />)}
            <button className="ib-sdel" title="Xoá giấy ghi chú" onClick={() => { delSticky(s.id); setPick(null); }}><Icon n="trash" s={12} /></button>
          </div>}
          <div className="ib-sgrip" />
          <textarea className="notr" value={s.text} placeholder="Ghi ý tưởng…" onChange={e => setSticky(s.id, { text: e.target.value })} />
          <span className="ib-rs" onPointerDown={e => startResize(e, 'ssize', s.id, s.w, s.h)} />
        </div>)}
      </div>
      {M && <div className="ib-menu" style={{ left: Math.min(menu!.cx, (ref.current?.clientWidth || 9999) - 240), top: Math.min(menu!.cy, (ref.current?.clientHeight || 9999) - 260) }} onPointerDown={e => e.stopPropagation()} onContextMenu={e => e.preventDefault()}>{M}</div>}
      {dropOn && <div className="ib-dropmsg">Thả để thêm làm tư liệu (thả lên một bước để gắn vào bước đó)</div>}
      <div className="ib-tools" onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
        <button title="Thu nhỏ (⌘ −)" onClick={() => zoomBy(1 / 1.2)}>−</button>
        <button className="ib-zv" title="Về 100%" onClick={() => zoomBy(1 / view.z)}>{Math.round(view.z * 100)}%</button>
        <button title="Phóng to (⌘ +)" onClick={() => zoomBy(1.2)}>+</button>
        <button title="Vừa màn hình (⌘ 0)" onClick={fit}><Icon n="grid" s={12} /> Vừa màn hình</button>
        <span className="ib-tsep" />
        <button title="Dán một tờ giấy ghi chú lên bảng" onClick={() => addSticky()}><span className="ib-stk" /> Giấy ghi chú</button>
        <button title="Thêm ảnh, video, tệp hoặc cả thư mục làm tư liệu (hoặc kéo thả từ Finder, ⌘V để dán ảnh)" onClick={() => pickAssets()}><Icon n="image" s={13} /> Tư liệu</button>
      </div>
      <div className="ib-hint muted">Chuột phải để thêm / sửa · kéo nền để di chuyển · ⌘ + cuộn để phóng to · kéo thả ảnh, thư mục vào bảng</div>
    </div>
  );
}

// ---------- AI helper beside the board ----------
const ASK_MARK = '\n\n=== Câu hỏi ===\n';
const SUGGEST = ['Góp ý bảng này giúp tôi', 'Bảng còn thiếu bước nào?', 'Viết ghi chú chi tiết cho từng bước', 'Gợi ý app phù hợp cho từng bước'];
function helperIntro(b: Board, providers: any[]) {
  return `Bạn là trợ lý giúp tôi phác thảo "bảng ý tưởng" (quy trình làm việc) trong NEXORA. Trả lời ngắn gọn, cụ thể, bằng tiếng Việt.
Chỉ đọc và tư vấn: KHÔNG chạy lệnh, KHÔNG gọi app tạo nội dung, KHÔNG sửa file. Được phép mở xem các tệp tư liệu liệt kê trong bảng nếu cần.
Khi bạn đề xuất thay đổi bảng (thêm / bớt / sửa bước, ghi chú, thứ tự nối), kèm MỘT khối \`\`\`nexora-board chứa TOÀN BỘ bảng sau khi sửa, đúng dạng:
${boardSchema(providers)}
để tôi bấm "Áp dụng lên bảng". Nếu chỉ trả lời câu hỏi thì không cần khối đó.

${boardText(b, providers)}`;
}
function AiPanel({ b, setB, save, providers, accounts, onClose }: { b: Board; setB: (f: any) => void; save: (x: Board) => Promise<any>; providers: any[]; accounts: any[]; onClose: () => void }) {
  const data = useStore(s => (b.helpConv ? s.data[b.helpConv] : undefined));
  const [q, setQ] = useState(''); const [busy, setBusy] = useState(false);
  const sentSnap = useRef<Record<string, string>>({});
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (b.helpConv) loadConvData(b.helpConv).catch(() => {}); }, [b.helpConv]);
  const items = (data?.items || []).filter((i: any) => (i.role === 'user' || i.role === 'assistant') && i.kind !== 'thinking' && (i.text || '').trim());
  useEffect(() => { listRef.current?.scrollTo({ top: 1e9 }); }, [items.length, items[items.length - 1]?.text?.length]);
  const running = !!data && ['running', 'starting'].includes(data.state);
  const send = async (text?: string) => {
    const t = (text ?? q).trim(); if (!t || busy || running) return;
    if (!accounts.some((a: any) => a.id === b.accountId)) { toast('Chọn tài khoản AI ở cột phải trước.', true); return; }
    setBusy(true);
    try {
      const snap = boardText(b, providers); let id = b.helpConv; let msg: string;
      if (!id || data?.error) {
        const c = await call('convs.create', { provider: b.provider, accountId: b.accountId, cwd: b.cwd || undefined, permissionMode: b.provider === 'claude' ? 'default' : undefined });
        await call('convs.rename', c.id, `◇ Trợ lý bảng: ${b.name}`).catch(() => {});
        id = c.id; const v = { ...b, helpConv: id }; setB(v); await save(v); await loadConvs(); await loadConvData(id!);
        msg = helperIntro(b, providers) + ASK_MARK + t;
      } else msg = (sentSnap.current[id] === snap ? '' : `[Bảng hiện tại — tôi vừa sửa]\n${snap}`) + ASK_MARK + t;
      sentSnap.current[id!] = snap;
      await sendMsg(id!, msg); setQ('');
    } catch (e) { toastErr(e); } finally { setBusy(false); }
  };
  const apply = async (text: string) => {
    const j = parseBoard(text); if (!j) return toast('Không đọc được bảng AI đề xuất.', true);
    if (!(await call('dialog.confirm', 'Áp dụng bảng AI đề xuất?', `${(j.nodes || []).length} bước. Ghi chú dán, tư liệu và màu ô của bước cũ được giữ lại.`, 'Áp dụng'))) return;
    const v = applyReview(b, j, providers); setB(v); await save(v); fitBoard(); toast('Đã áp dụng lên bảng');
  };
  return (
    <aside className="ib-ai">
      <div className="ib-aih"><Icon n="sparkle" s={14} /><b>Hỏi AI về bảng này</b><span className="spacer" />
        {b.helpConv && <button className="iconbtn sm" title="Mở chat đầy đủ" onClick={async () => { await openConv(b.helpConv!); set({ page: 'chat' }); }}><Icon n="chat" s={13} /></button>}
        <button className="iconbtn sm" title="Đóng" onClick={onClose}><Icon n="x" s={13} /></button></div>
      <div className="ib-ail" ref={listRef}>
        {!items.length && <div className="ib-aiempty muted small">Bí ý tưởng thì hỏi ở đây. AI đọc cả bảng (các bước, ghi chú, giấy dán, tư liệu) rồi trả lời; nếu nó đề xuất sửa bảng, bấm <b>Áp dụng lên bảng</b>.<br /><br />Mỗi câu hỏi dùng lượt AI của tài khoản đang chọn.</div>}
        {items.map((i: any) => { const mine = i.role === 'user'; const txt = mine ? i.text.split(ASK_MARK).pop() : i.text; const hasB = !mine && /```nexora-board/.test(txt);
          return <div key={i.id} className={`ib-aim ${mine ? 'me' : ''}`}>
            {mine ? <div className="notr">{txt}</div> : <Markdown text={txt.replace(/```nexora-board[\s\S]*?(```|$)/, '\n\n*(Bảng đề xuất — bấm nút bên dưới để áp dụng)*\n')} streaming={i.streaming} />}
            {hasB && !i.streaming && <button className="btn-primary ib-apply" onClick={() => apply(txt)}><Icon n="check" s={13} /> Áp dụng lên bảng</button>}
          </div>; })}
        {running && <div className="muted small ib-aiwait">AI đang trả lời…</div>}
        {!!data?.approvals?.length && <div className="ib-aiwarn small">AI đang xin quyền làm một việc. <button className="ghost sm" onClick={async () => { await openConv(b.helpConv!); set({ page: 'chat' }); }}>Mở chat để xem</button></div>}
      </div>
      {!items.length && <div className="ib-aisug">{SUGGEST.map(s => <button key={s} className="ghost sm" disabled={busy || running} onClick={() => send(s)}>{s}</button>)}</div>}
      <div className="ib-aiin">
        <textarea className="input" rows={2} value={q} placeholder="Hỏi AI… (Enter để gửi)" onChange={e => setQ(e.target.value)}
          onKeyDown={e => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <button className="btn-primary" disabled={busy || running || !q.trim()} onClick={() => send()}><Icon n="send" s={13} /></button>
      </div>
    </aside>
  );
}
