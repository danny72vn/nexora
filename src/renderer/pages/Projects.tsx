import { useEffect, useState } from 'react';
import { call, fileUrl } from '../api';
import { HelpBtn } from '../components/Help';
import { useStore, openConv, newConv } from '../state';
import { Icon, ProvBadge } from '../components/Icon';
import { Markdown } from '../components/Markdown';
import { askText, fmtDate, fmtSize, shortPath, showMenu, toast, toastErr } from '../components/ui';

const KINDS = ['markdown', 'text', 'script', 'prompt', 'storyboard', 'json', 'html', 'code', 'pdf', 'docx', 'image', 'audio', 'video'];

export function ProjectsPage() {
  const projects = useStore(s => s.projects); const convs = useStore(s => s.convs);
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => { const h = (e: any) => setSel(e.detail === '__artifacts' ? null : e.detail); window.addEventListener('nexora-project', h); return () => window.removeEventListener('nexora-project', h); }, []);
  const p = projects.find((x: any) => x.id === sel);
  const create = async () => {
    const dir = await call('dialog.pickFolder', 'Chọn thư mục dự án'); if (!dir) return;
    const name = await askText('Tên dự án', dir.split('/').pop()); if (!name) return;
    setSel(await call('projects.create', name, dir));
  };
  return (
    <div className="page">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ flex: 1 }}><h2>{p ? p.name : 'Dự án & Artifacts'} <HelpBtn id="projects" /></h2><div className="sub">{p ? <span className="mono">{shortPath(p.path)}</span> : 'Dự án gắn với thư mục làm việc; artifacts là file do agent tạo/sửa (chỉ lưu đường dẫn + metadata, không chép file vào database).'}</div></div>
        {p && <><button className="ghost" onClick={() => newConv('claude', { projectId: p.id }).catch(toastErr)}><ProvBadge p="claude" s={14} />Claude Code</button><button className="ghost" onClick={() => newConv('codex', { projectId: p.id }).catch(toastErr)}><ProvBadge p="codex" s={14} />Codex</button>
          <button className="iconbtn" onClick={e => showMenu(e, [
            { label: p.pinned ? 'Bỏ ghim' : 'Ghim dự án', icon: 'pin', onClick: () => call('projects.update', p.id, { pinned: p.pinned ? 0 : 1 }) },
            { label: 'Đổi tên', icon: 'edit', onClick: async () => { const n = await askText('Tên dự án', p.name); if (n) call('projects.update', p.id, { name: n }); } },
            { label: 'Mở thư mục', icon: 'folder', onClick: () => call('dev.openTerminal', p.path) },
            ...(p.path ? [{ label: 'Mở trong Antigravity', icon: 'link', onClick: () => call('antigravity.open', p.path).then(() => toast('Đã mở Antigravity và chép đường dẫn thư mục. Bên đó bấm ô "No Project" để chọn thư mục này.')).catch(toastErr) }] : []),
            { sep: true, label: '' }, { label: 'Xoá dự án (giữ file và hội thoại)', icon: 'trash', danger: true, onClick: async () => { if (await call('dialog.confirm', `Xoá dự án "${p.name}" khỏi NEXORA?`, 'File trên máy và các cuộc trò chuyện vẫn giữ nguyên.', 'Xoá')) { call('projects.delete', p.id); setSel(null); } } },
          ])}><Icon n="dots" /></button></>}
        <button className="ghost" onClick={create}><Icon n="plus" s={14} />Dự án mới</button>
      </div>
      <div className="seg" style={{ margin: '4px 0 14px', flexWrap: 'wrap' }}>
        <button className={!sel ? 'on' : ''} onClick={() => setSel(null)}>Tất cả artifacts</button>
        {projects.map((x: any) => <button key={x.id} className={sel === x.id ? 'on' : ''} onClick={() => setSel(x.id)}>{x.pinned ? '★ ' : ''}{x.name} <span className="muted">{x.convs}</span></button>)}
      </div>
      {p && <>
        <div className="section-h">Cuộc trò chuyện</div>
        <table className="table"><tbody>
          {convs.filter(c => c.project_id === p.id).slice(0, 50).map(c => <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => openConv(c.id)}><td style={{ width: 24 }}><ProvBadge p={c.provider} s={14} /></td><td>{c.title}</td><td className="muted">{fmtDate(c.updated_at)}</td></tr>)}
          {!convs.some(c => c.project_id === p.id) && <tr><td className="muted">Chưa có cuộc trò chuyện của tài khoản đang chọn trong dự án này.</td></tr>}
        </tbody></table>
      </>}
      <Artifacts projectId={sel || undefined} />
    </div>
  );
}

export function Artifacts({ projectId, convId }: { projectId?: string; convId?: string }) {
  const [list, setList] = useState<any[]>([]); const [term, setTerm] = useState(''); const [kind, setKind] = useState(''); const [cur, setCur] = useState<any>(null);
  const load = () => call('artifacts.list', { projectId, convId, kind: kind || undefined, term: term || undefined }).then(setList);
  useEffect(() => { load(); }, [projectId, convId, kind, term]);
  useEffect(() => { const h = (e: any) => e.detail.ch === 'artifacts:changed' && load(); window.addEventListener('nexora', h); return () => window.removeEventListener('nexora', h); }, [projectId, convId, kind, term]);
  return (
    <>
      <div className="section-h">Artifacts <span className="muted small">({list.length})</span><span className="spacer" />
        <div className="searchbox" style={{ width: 220, height: 28 }}><Icon n="search" s={13} /><input placeholder="Tìm file…" value={term} onChange={e => setTerm(e.target.value)} /></div>
        <select className="select" value={kind} onChange={e => setKind(e.target.value)}><option value="">Mọi loại</option>{KINDS.map(k => <option key={k}>{k}</option>)}</select>
        <button className="ghost sm" onClick={() => call('artifacts.add', convId).then(n => n && toast(`Đã thêm ${n} file`))}><Icon n="plus" s={12} />Thêm file</button>
      </div>
      <div className="split-pane">
        <div className="l">
          <table className="table"><thead><tr><th>Tên</th><th>Loại</th><th>Kích thước</th><th>Cập nhật</th></tr></thead><tbody>
            {list.map(a => <tr key={a.id} style={{ cursor: 'pointer', opacity: a.exists ? 1 : 0.5, background: cur?.id === a.id ? 'var(--active)' : undefined }} onClick={() => setCur(a)}
              onContextMenu={e => showMenu(e, [
                { label: 'Mở bằng ứng dụng mặc định', onClick: () => call('file.open', a.path).catch(toastErr) },
                { label: 'Hiện trong Finder', onClick: () => call('file.reveal', a.path).catch(toastErr) },
                { label: 'Chép đường dẫn', onClick: () => call('clipboard.write', a.path) },
                ...(a.conversation_id ? [{ label: 'Mở cuộc trò chuyện', onClick: () => openConv(a.conversation_id) }] : []),
                { sep: true, label: '' }, { label: 'Bỏ khỏi danh sách (giữ file)', danger: true, onClick: () => call('artifacts.remove', a.id) },
              ])}>
              <td><div>{a.name}</div><div className="muted small mono">{shortPath(a.path)}</div></td><td><span className="chip">{a.kind}</span></td><td className="muted">{a.exists ? fmtSize(a.size) : 'đã xoá'}</td><td className="muted">{fmtDate(a.updated_at)}</td></tr>)}
            {!list.length && <tr><td colSpan={4} className="muted">Chưa có artifact. File mà Claude Code/Codex tạo hoặc sửa sẽ tự xuất hiện ở đây.</td></tr>}
          </tbody></table>
        </div>
        {cur && <div className="r"><Preview a={cur} /></div>}
      </div>
    </>
  );
}

function Preview({ a }: { a: any }) {
  const [txt, setTxt] = useState<any>(null);
  const textual = ['markdown', 'text', 'script', 'prompt', 'storyboard', 'json', 'code'].includes(a.kind);
  useEffect(() => { setTxt(null); if (textual && a.exists) call('file.readText', a.path).then(setTxt).catch(e => setTxt({ error: e.message })); }, [a.path]);
  const versions = a.versions ? JSON.parse(a.versions) : [];
  return (
    <div className="preview">
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 10 }}>
        <b style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.name}</b>
        {txt?.text && <button className="ghost sm" onClick={() => { call('clipboard.write', txt.text); toast('Đã chép nội dung'); }}><Icon n="copy" s={12} />Chép</button>}
        <button className="ghost sm" onClick={() => call('file.open', a.path).catch(toastErr)}>Mở</button>
        <button className="ghost sm" onClick={() => call('file.reveal', a.path).catch(toastErr)}>Finder</button>
      </div>
      {!a.exists ? <div className="muted">File không còn tồn tại.</div>
        : a.kind === 'image' ? <img src={fileUrl(a.path)} />
        : a.kind === 'video' ? <video src={fileUrl(a.path)} controls />
        : a.kind === 'audio' ? <audio src={fileUrl(a.path)} controls style={{ width: '100%' }} />
        : a.kind === 'pdf' ? <iframe src={fileUrl(a.path)} />
        : a.kind === 'html' ? <iframe sandbox="" src={fileUrl(a.path)} />
        : a.kind === 'docx' ? <div className="muted">Xem trước DOCX không hỗ trợ — bấm "Mở" để dùng Pages/Word.</div>
        : txt?.tooLarge ? <div className="muted">File lớn ({fmtSize(txt.size)}) — mở bằng ứng dụng mặc định.</div>
        : txt?.error ? <div className="muted">{txt.error}</div>
        : txt ? (a.kind === 'markdown' || a.kind === 'script' || a.kind === 'storyboard' || a.kind === 'prompt' ? <Markdown text={txt.text} /> : <pre className="mono" style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{txt.text}</pre>)
        : <div className="muted">Đang tải…</div>}
      {versions.length > 1 && <><div className="section-h" style={{ fontSize: 12.5 }}>Lịch sử thay đổi ({versions.length})</div>
        {versions.slice().reverse().slice(0, 20).map((v: any, i: number) => <div key={i} className="small muted" style={{ cursor: v.convId ? 'pointer' : undefined }} onClick={() => v.convId && openConv(v.convId)}>{fmtDate(v.ts)} · {v.origin}{v.size != null ? ` · ${fmtSize(v.size)}` : ''}</div>)}</>}
    </div>
  );
}
