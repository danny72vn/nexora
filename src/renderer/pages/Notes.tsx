// Sổ tay (markdown notes in a folder the user owns) + Thư viện prompt (reusable prompts with {{variables}}).
import { useEffect, useMemo, useRef, useState } from 'react';
import { HelpBtn } from '../components/Help';
import { call, onEvent } from '../api';
import { useStore, openConv, set } from '../state';
import { Icon } from '../components/Icon';
import { Markdown } from '../components/Markdown';
import { Modal, toast, toastErr, fmtDate, shortPath } from '../components/ui';
import { openGuide } from './Guide';

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const parseTags = (s: string) => s.split(/[,\s]+/).map(t => t.replace(/^#/, '').trim()).filter(Boolean);

// ---------- shared: save something to the notebook ----------
export type NoteDraft = { path?: string; title: string; tags: string[]; body: string; source?: string | null; convId?: string | null; created?: string | null };
let openNoteModal: ((d: NoteDraft) => void) | null = null;
/** Opens the "save to notebook" dialog from anywhere (chat messages, selections…). */
export function saveToNotes(d: NoteDraft) { openNoteModal?.(d); }

export function NoteHost() {
  const [d, setD] = useState<NoteDraft | null>(null);
  useEffect(() => { openNoteModal = setD; return () => { openNoteModal = null; }; }, []);
  return d ? <NoteModal d={d} onClose={() => setD(null)} /> : null;
}

function NoteModal({ d, onClose }: { d: NoteDraft; onClose: () => void }) {
  const [title, setTitle] = useState(d.title); const [tags, setTags] = useState(d.tags.join(', ')); const [body, setBody] = useState(d.body);
  const [known, setKnown] = useState<string[]>([]);
  useEffect(() => { call('notes.list').then((l: any[]) => setKnown([...new Set(l.flatMap(n => n.tags))].slice(0, 40))).catch(() => {}); }, []);
  const save = async () => { try { await call('notes.save', { ...d, title, tags: parseTags(tags), body }); toast('Đã lưu vào Sổ tay'); onClose(); } catch (e) { toastErr(e); } };
  const cur = parseTags(tags);
  return (
    <Modal title={d.path ? 'Sửa ghi chú' : 'Lưu vào Sổ tay'} onClose={onClose} width={640}>
      <div className="field"><label>Tiêu đề</label><input className="input" autoFocus value={title} onChange={e => setTitle(e.target.value)} /></div>
      <div className="field"><label>Tag (cách nhau bằng dấu phẩy)</label><input className="input" value={tags} placeholder="hook, seedance, brand" onChange={e => setTags(e.target.value)} /></div>
      {known.length > 0 && <div className="tagrow">{known.filter(t => !cur.includes(t)).map(t => <span key={t} className="chip click" onClick={() => setTags(cur.concat(t).join(', '))}>#{t}</span>)}</div>}
      <div className="field"><label>Nội dung (markdown)</label><textarea className="input mono" style={{ minHeight: 220, resize: 'vertical' }} value={body} onChange={e => setBody(e.target.value)} /></div>
      {d.source && <div className="muted small">Nguồn: {d.source}</div>}
      <div className="acts"><button className="ghost" onClick={onClose}>Huỷ</button><button className="btn-primary" style={{ padding: '0 16px' }} onClick={save} onKeyDown={e => e.key === 'Enter' && save()}>Lưu</button></div>
    </Modal>
  );
}

// ---------- prompt library (stored in settings) ----------
export type PromptT = { id: string; name: string; body: string; tags: string[]; used?: number };
export const loadPrompts = (): Promise<PromptT[]> => call('settings.get', 'promptLib', []);
const savePrompts = (l: PromptT[]) => call('settings.set', 'promptLib', l);
export const varsOf = (body: string) => [...new Set([...body.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map(m => m[1]))];
export const fillVars = (body: string, v: Record<string, string>) => body.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, k) => v[k] ?? '');
export async function bumpPrompt(id: string) { const l = await loadPrompts(); const p = l.find(x => x.id === id); if (p) { p.used = (p.used || 0) + 1; await savePrompts(l); } }
export async function addPrompt(p: Omit<PromptT, 'id'>) { const l = await loadPrompts(); l.unshift({ ...p, id: `p_${Date.now().toString(36)}` }); await savePrompts(l); }

/** Picker shown above the chat box: search, preview, fill {{variables}}, insert. */
export function PromptPicker({ current, onPick, onClose }: { current: string; onPick: (text: string) => void; onClose: () => void }) {
  const [list, setList] = useState<PromptT[]>([]); const [q, setQ] = useState(''); const [sel, setSel] = useState<PromptT | null>(null); const [fill, setFill] = useState<PromptT | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { loadPrompts().then(setList); }, []);
  useEffect(() => { const h = (e: MouseEvent) => { if (!fill && !ref.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest('.cbar')) onClose(); }; window.addEventListener('mousedown', h); return () => window.removeEventListener('mousedown', h); }, [fill]);
  const n = norm(q.trim());
  const f = list.filter(p => !n || norm(`${p.name} ${p.tags.join(' ')} ${p.body}`).includes(n)).sort((a, b) => (b.used || 0) - (a.used || 0));
  const cur = sel && f.includes(sel) ? sel : f[0];
  const use = (p: PromptT) => { if (varsOf(p.body).length) setFill(p); else { bumpPrompt(p.id); onPick(p.body); } };
  return (
    <div className="skillpick" ref={ref} onKeyDown={e => { if (fill) return; if (e.key === 'Escape') onClose(); if (e.key === 'Enter' && cur) use(cur); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const i = f.indexOf(cur!) + (e.key === 'ArrowDown' ? 1 : -1); if (f[i]) setSel(f[i]); } }}>
      <div style={{ display: 'flex', gap: 6 }}>
        <input className="input" autoFocus placeholder={`Tìm trong ${list.length} mẫu prompt…`} value={q} onChange={e => setQ(e.target.value)} />
        {current.trim() && <button className="ghost sm" style={{ whiteSpace: 'nowrap' }} title="Lưu nội dung đang gõ thành mẫu" onClick={async () => { const name = current.trim().split('\n')[0].slice(0, 50); await addPrompt({ name, body: current.trim(), tags: [] }); setList(await loadPrompts()); toast('Đã lưu thành mẫu — đổi tên trong Sổ tay › Mẫu prompt'); }}><Icon n="save" s={12} />Lưu đang gõ</button>}
        <button className="ghost sm" style={{ whiteSpace: 'nowrap' }} onClick={() => { onClose(); set({ page: 'notes' }); window.dispatchEvent(new CustomEvent('nexora-notes-tab', { detail: 'prompts' })); }}>Quản lý</button>
      </div>
      <div className="sp-body">
        <div className="sp-list">
          {!list.length && <div className="muted small" style={{ padding: 10 }}>Chưa có mẫu. Gõ một prompt hay dùng rồi bấm "Lưu đang gõ", hoặc tạo trong Sổ tay › Mẫu prompt. Dùng {'{{tên biến}}'} cho chỗ cần điền.</div>}
          {f.map(p => <div key={p.id} className={`sp-it ${p === cur ? 'on' : ''}`} onMouseEnter={() => setSel(p)} onClick={() => use(p)}>
            <div className="sp-n">{p.name}</div><div className="sp-d">{p.tags.map(t => '#' + t).join(' ')} {p.body.slice(0, 90)}</div>
          </div>)}
        </div>
        {cur && <div className="sp-detail"><div className="sp-n">{cur.name}</div><div className="sp-full" style={{ whiteSpace: 'pre-wrap' }}>{cur.body}</div>
          {varsOf(cur.body).length > 0 && <div className="muted small">Cần điền: {varsOf(cur.body).join(', ')}</div>}
          <div className="muted small" style={{ marginTop: 'auto' }}>Enter hoặc bấm để chèn · Esc để đóng</div></div>}
      </div>
      {fill && <FillModal p={fill} onClose={() => setFill(null)} onDone={t => { bumpPrompt(fill.id); setFill(null); onPick(t); }} />}
    </div>
  );
}

function FillModal({ p, onClose, onDone }: { p: PromptT; onClose: () => void; onDone: (t: string) => void }) {
  const vars = varsOf(p.body);
  const [v, setV] = useState<Record<string, string>>(() => JSON.parse(localStorage.getItem(`pv:${p.id}`) || '{}'));
  const done = () => { localStorage.setItem(`pv:${p.id}`, JSON.stringify(v)); onDone(fillVars(p.body, v)); };
  return (
    <Modal title={`Điền mẫu — ${p.name}`} onClose={onClose}>
      {vars.map((k, i) => <div className="field" key={k}><label>{k}</label><textarea className="input" rows={k.length > 20 ? 3 : 1} autoFocus={i === 0} value={v[k] || ''} onChange={e => setV({ ...v, [k]: e.target.value })} /></div>)}
      <div className="muted small" style={{ whiteSpace: 'pre-wrap', maxHeight: 160, overflow: 'auto', border: '1px solid var(--border)', borderRadius: 8, padding: 8 }}>{fillVars(p.body, v)}</div>
      <div className="acts"><button className="ghost" onClick={onClose}>Huỷ</button><button className="btn-primary" style={{ padding: '0 16px' }} onClick={done}>Chèn vào khung chat</button></div>
    </Modal>
  );
}

// ---------- page ----------
export function NotesPage() {
  const [tab, setTab] = useState<'notes' | 'prompts'>('notes');
  useEffect(() => { const h = (e: any) => setTab(e.detail); window.addEventListener('nexora-notes-tab', h); return () => window.removeEventListener('nexora-notes-tab', h); }, []);
  return (
    <div className="page notes-page">
      <div className="seg" style={{ marginBottom: 12 }}>
        <button className={tab === 'notes' ? 'on' : ''} onClick={() => setTab('notes')}>Ghi chú</button>
        <button className={tab === 'prompts' ? 'on' : ''} onClick={() => setTab('prompts')}>Mẫu prompt</button>
      </div>
      <HelpBtn id="notes" /><button className="ghost sm helpbtn" onClick={() => openGuide(tab)}><Icon n="info" s={13} />{tab === 'notes' ? 'Sổ tay dùng thế nào?' : 'Mẫu prompt dùng thế nào?'}</button>
      {tab === 'notes' ? <NotesTab /> : <PromptsTab />}
    </div>
  );
}

function NotesTab() {
  const [list, setList] = useState<any[]>([]); const [dir, setDir] = useState(''); const [q, setQ] = useState(''); const [tag, setTag] = useState<string | null>(null);
  const [cur, setCur] = useState<string | null>(null); const [edit, setEdit] = useState(false); const [draft, setDraft] = useState<any>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set()); const [skillOpen, setSkillOpen] = useState(false);
  const load = () => { call('notes.list').then(setList); call('notes.dir').then(setDir); };
  useEffect(() => { load(); return onEvent(ch => { if (ch === 'notes:changed') load(); }); }, []);
  const tags = useMemo(() => { const m = new Map<string, number>(); for (const n of list) for (const t of n.tags) m.set(t, (m.get(t) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); }, [list]);
  const nq = norm(q.trim());
  const shown = list.filter(n => (!tag || n.tags.includes(tag)) && (!nq || norm(`${n.title} ${n.tags.join(' ')} ${n.body}`).includes(nq)));
  const note = list.find(n => n.path === cur) || shown[0];
  useEffect(() => { setEdit(false); setDraft(null); }, [note?.path]);
  const startEdit = () => { setDraft({ title: note.title, tags: note.tags.join(', '), body: note.body.trim() }); setEdit(true); };
  const saveEdit = async () => { try { await call('notes.save', { path: note.path, title: draft.title, tags: parseTags(draft.tags), body: draft.body, source: note.source, convId: note.convId, created: note.created }); setEdit(false); } catch (e) { toastErr(e); } };
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <div className="searchbox" style={{ width: 280, height: 30 }}><Icon n="search" s={13} /><input placeholder="Tìm trong ghi chú…" value={q} onChange={e => setQ(e.target.value)} /></div>
        <span className="spacer" />
        {picked.size > 0 && <button className="ghost sm" onClick={() => setSkillOpen(true)}><Icon n="sparkle" s={12} />Tạo skill từ {picked.size} ghi chú</button>}
        <button className="ghost sm" onClick={() => saveToNotes({ title: '', tags: tag ? [tag] : [], body: '' })}><Icon n="plus" s={12} />Ghi chú mới</button>
        <button className="ghost sm" title={dir} onClick={() => call('notes.reveal')}><Icon n="folder" s={12} />{shortPath(dir)}</button>
        <button className="ghost sm" title="Đổi thư mục (vd. một thư mục trong vault Obsidian)" onClick={() => call('notes.pickDir').then(() => load())}>Đổi thư mục</button>
      </div>
      {tags.length > 0 && <div className="tagrow" style={{ marginBottom: 10 }}>
        <span className={`chip click ${!tag ? 'on' : ''}`} onClick={() => setTag(null)}>Tất cả ({list.length})</span>
        {tags.map(([t, c]) => <span key={t} className={`chip click ${tag === t ? 'on' : ''}`} onClick={() => setTag(tag === t ? null : t)}>#{t} <span className="muted">{c}</span></span>)}
      </div>}
      <div className="split-pane notes-split">
        <div className="l">
          {shown.map(n => (
            <div key={n.path} className={`note-row ${note?.path === n.path ? 'on' : ''}`} onClick={() => setCur(n.path)}>
              <input type="checkbox" title="Chọn để gộp thành skill" checked={picked.has(n.path)} onClick={e => e.stopPropagation()} onChange={e => { const s = new Set(picked); e.target.checked ? s.add(n.path) : s.delete(n.path); setPicked(s); }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="nt">{n.title}</div>
                <div className="muted small nx">{n.excerpt}</div>
                <div className="muted small">{fmtDate(n.mtime)}{n.tags.length ? ' · ' + n.tags.map((t: string) => '#' + t).join(' ') : ''}</div>
              </div>
            </div>
          ))}
          {!shown.length && <div className="muted small" style={{ padding: 12 }}>{list.length ? 'Không có ghi chú khớp.' : 'Chưa có ghi chú. Trong khung chat, rê chuột vào một câu trả lời rồi bấm 🔖 "Lưu sổ tay" (hoặc bôi đen một đoạn rồi chuột phải). Ghi chú là file .md trong thư mục ở góc trên, mở được bằng Obsidian.'}</div>}
        </div>
        {note && <div className="r note-view">
          {!edit ? <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
              <h3 style={{ margin: 0, flex: 1 }}>{note.title}</h3>
              {note.convId && <button className="ghost sm" onClick={() => { set({ page: 'chat' }); openConv(note.convId); }}>Mở chat nguồn</button>}
              <button className="ghost sm" onClick={() => { call('clipboard.write', note.body.trim()); toast('Đã chép'); }}><Icon n="copy" s={12} />Chép</button>
              <button className="ghost sm" onClick={startEdit}><Icon n="edit" s={12} />Sửa</button>
              <button className="ghost sm" onClick={() => call('file.reveal', note.path)}>Finder</button>
              <button className="ghost sm danger" title="Chuyển vào Thùng rác" onClick={async () => { if (await call('dialog.confirm', `Chuyển "${note.title}" vào Thùng rác?`, 'Có thể khôi phục từ Thùng rác của macOS.', 'Chuyển vào Thùng rác')) call('notes.trash', note.path).catch(toastErr); }}><Icon n="trash" s={12} /></button>
            </div>
            <div className="muted small" style={{ marginBottom: 10 }}>{note.tags.map((t: string) => '#' + t).join(' ')}{note.source ? ` · nguồn: ${note.source}` : ''}</div>
            <Markdown text={note.body} />
          </> : <>
            <input className="input" value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} style={{ fontWeight: 650, marginBottom: 6 }} />
            <input className="input" value={draft.tags} placeholder="tag, tag" onChange={e => setDraft({ ...draft, tags: e.target.value })} style={{ marginBottom: 6 }} />
            <textarea className="input mono" style={{ flex: 1, minHeight: 320, resize: 'vertical' }} value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} />
            <div className="acts"><button className="ghost" onClick={() => setEdit(false)}>Huỷ</button><button className="btn-primary" style={{ padding: '0 16px' }} onClick={saveEdit}>Lưu</button></div>
          </>}
        </div>}
      </div>
      {skillOpen && <SkillFromNotes notes={list.filter(n => picked.has(n.path))} onClose={() => setSkillOpen(false)} onDone={() => { setSkillOpen(false); setPicked(new Set()); }} />}
    </>
  );
}

/** Turn chosen notes into a SKILL.md for one Claude Code / Codex account, so future sessions read the lessons. */
function SkillFromNotes({ notes, onClose, onDone }: { notes: any[]; onClose: () => void; onDone: () => void }) {
  const accounts = useStore(s => s.accounts).filter(a => a.provider === 'claude' || a.provider === 'codex');
  const [acc, setAcc] = useState(accounts[0]?.id || ''); const [name, setName] = useState(''); const [desc, setDesc] = useState('');
  const body = notes.map(n => `## ${n.title}\n\n${n.body.trim()}`).join('\n\n');
  const a = accounts.find(x => x.id === acc);
  const create = async () => {
    try {
      if (!desc.trim()) throw new Error('Cần mô tả khi nào dùng skill này.');
      const where = `${a?.config_dir_effective || ''}/skills/${name}/SKILL.md`;
      if (!(await call('dialog.confirm', `Tạo skill "${name}" cho ${a?.label}?`, `NEXORA sẽ ghi file mới:\n${where}\n\nKhông sửa file nào khác. Các phiên ${a?.provider === 'codex' ? 'Codex' : 'Claude Code'} mới của tài khoản này sẽ thấy skill.`, 'Tạo skill'))) return;
      await call('ext.skillCreate', acc, name, desc.trim(), `# ${name}\n\n${body}`);
      toast('Đã tạo skill'); onDone();
    } catch (e) { toastErr(e); }
  };
  return (
    <Modal title={`Tạo skill từ ${notes.length} ghi chú`} onClose={onClose} width={620}>
      <div className="field"><label>Tài khoản</label><select className="input" value={acc} onChange={e => setAcc(e.target.value)}>{accounts.map(x => <option key={x.id} value={x.id}>{x.label}{x.email ? ' · ' + x.email : ''}</option>)}</select></div>
      <div className="field"><label>Tên skill (chữ thường, số, gạch ngang)</label><input className="input" value={name} placeholder="brand-bai-hoc-hook" onChange={e => setName(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))} /></div>
      <div className="field"><label>Mô tả: khi nào agent nên dùng skill này</label><textarea className="input" rows={3} value={desc} placeholder="Đọc khi viết hook hoặc prompt Seedance cho video Brand…" onChange={e => setDesc(e.target.value)} /></div>
      <div className="muted small" style={{ maxHeight: 160, overflow: 'auto', whiteSpace: 'pre-wrap', border: '1px solid var(--border)', borderRadius: 8, padding: 8 }}>{body.slice(0, 3000)}{body.length > 3000 ? '…' : ''}</div>
      <div className="acts"><button className="ghost" onClick={onClose}>Huỷ</button><button className="btn-primary" style={{ padding: '0 16px' }} disabled={!name || !acc} onClick={create}>Tạo skill</button></div>
    </Modal>
  );
}

function PromptsTab() {
  const [list, setList] = useState<PromptT[]>([]); const [cur, setCur] = useState<PromptT | null>(null); const [q, setQ] = useState('');
  const load = () => loadPrompts().then(l => { setList(l); setCur(c => (c ? l.find(x => x.id === c.id) || null : l[0] || null)); });
  useEffect(() => { load(); }, []);
  const save = async (p: PromptT) => { const l = await loadPrompts(); const i = l.findIndex(x => x.id === p.id); if (i >= 0) l[i] = p; else l.unshift(p); await call('settings.set', 'promptLib', l); setCur(p); load(); toast('Đã lưu mẫu'); };
  const del = async (p: PromptT) => { if (!(await call('dialog.confirm', `Xoá mẫu "${p.name}"?`, '', 'Xoá'))) return; await call('settings.set', 'promptLib', (await loadPrompts()).filter(x => x.id !== p.id)); setCur(null); load(); };
  const nq = norm(q.trim()); const shown = list.filter(p => !nq || norm(`${p.name} ${p.tags.join(' ')} ${p.body}`).includes(nq));
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <div className="searchbox" style={{ width: 280, height: 30 }}><Icon n="search" s={13} /><input placeholder="Tìm mẫu…" value={q} onChange={e => setQ(e.target.value)} /></div>
        <span className="muted small">Dùng {'{{tên biến}}'} cho chỗ cần điền mỗi lần, vd. {'{{sản phẩm}}'}, {'{{USP}}'}. Chèn vào chat bằng nút <Icon n="list" s={12} /> cạnh khung soạn.</span>
        <span className="spacer" />
        <button className="ghost sm" onClick={() => setCur({ id: `p_${Date.now().toString(36)}`, name: '', body: '', tags: [] })}><Icon n="plus" s={12} />Mẫu mới</button>
      </div>
      <div className="split-pane notes-split">
        <div className="l">
          {shown.map(p => <div key={p.id} className={`note-row ${cur?.id === p.id ? 'on' : ''}`} onClick={() => setCur(p)}><div style={{ flex: 1, minWidth: 0 }}><div className="nt">{p.name || '(chưa đặt tên)'}</div><div className="muted small nx">{p.body.slice(0, 120)}</div><div className="muted small">{p.tags.map(t => '#' + t).join(' ')}{p.used ? ` · dùng ${p.used} lần` : ''}{varsOf(p.body).length ? ` · ${varsOf(p.body).length} biến` : ''}</div></div></div>)}
          {!shown.length && <div className="muted small" style={{ padding: 12 }}>Chưa có mẫu prompt.</div>}
        </div>
        {cur && <PromptEditor key={cur.id} p={cur} onSave={save} onDelete={list.some(x => x.id === cur.id) ? () => del(cur) : undefined} />}
      </div>
    </>
  );
}

function PromptEditor({ p, onSave, onDelete }: { p: PromptT; onSave: (p: PromptT) => void; onDelete?: () => void }) {
  const [name, setName] = useState(p.name); const [tags, setTags] = useState(p.tags.join(', ')); const [body, setBody] = useState(p.body);
  return (
    <div className="r note-view">
      <input className="input" placeholder="Tên mẫu, vd. Brief Seedance 9:16" value={name} onChange={e => setName(e.target.value)} style={{ fontWeight: 650, marginBottom: 6 }} />
      <input className="input" placeholder="tag, tag" value={tags} onChange={e => setTags(e.target.value)} style={{ marginBottom: 6 }} />
      <textarea className="input mono" style={{ flex: 1, minHeight: 300, resize: 'vertical' }} placeholder={'Viết 5 hook cho {{sản phẩm}}, nhấn mạnh {{USP}}, giọng {{giọng văn}}…'} value={body} onChange={e => setBody(e.target.value)} />
      {varsOf(body).length > 0 && <div className="muted small" style={{ marginTop: 6 }}>Biến: {varsOf(body).map(v => <span key={v} className="chip">{v}</span>)}</div>}
      <div className="acts">{onDelete && <button className="ghost danger" onClick={onDelete}>Xoá</button>}<button className="btn-primary" style={{ padding: '0 16px' }} disabled={!name.trim() || !body.trim()} onClick={() => onSave({ ...p, name: name.trim(), tags: parseTags(tags), body })}>Lưu mẫu</button></div>
    </div>
  );
}
