import { useEffect, useMemo, useState } from 'react';
import { call } from '../api';
import { HelpBtn } from '../components/Help';
import { useStore, activeAccountId, openConv, set } from '../state';
import { Icon, ProvBadge } from '../components/Icon';
import { Modal, Toggle, toast, toastErr, shortPath, askText } from '../components/ui';
import { Markdown } from '../components/Markdown';
import { loadExt } from '../components/Chat';

export function ExtensionsPage() {
  const accounts = useStore(s => s.accounts).filter(a => a.provider === 'claude' || a.provider === 'codex');
  const [accId, setAccId] = useState<string>(() => activeAccountId('claude') || accounts[0]?.id);
  const acc = accounts.find(a => a.id === accId);
  const [ext, setExt] = useState<any>(null); const [err, setErr] = useState<string | null>(null); const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<'mcp' | 'plugins' | 'skills'>('mcp');
  const [q, setQ] = useState(''); const [doc, setDoc] = useState<any>(null); const [addMcp, setAddMcp] = useState(false); const [newSkill, setNewSkill] = useState(false); const [openMcp, setOpenMcp] = useState<string | null>(null);
  const load = async (force = false) => { if (!accId) return; setLoading(true); setErr(null); try { setExt(await loadExt(accId, force)); } catch (e: any) { setErr(e.message); } finally { setLoading(false); } };
  useEffect(() => { setExt(null); load(); }, [accId]);
  useEffect(() => { const h = (e: any) => { if (e.detail.ch === 'extensions:changed' && e.detail.p?.accountId === accId) load(true); }; window.addEventListener('nexora', h); return () => window.removeEventListener('nexora', h); }, [accId]);
  const [vis, setVis] = useState<string>('all');
  const skills = useMemo(() => (ext?.skills || []).filter((s: any) => vis === 'all' || s.vis === vis || (vis === 'plugin' && s.vis === 'system')).filter((s: any) => !q || `${s.name} ${s.description} ${s.vi || ''} ${s.origin?.title || ''}`.toLowerCase().includes(q.toLowerCase())), [ext, q, vis]);
  const skillGroups = useMemo(() => {
    const g: Record<string, any[]> = {}; for (const s of skills) (g[s.group] ||= []).push(s);
    for (const k in g) g[k].sort((a: any, b: any) => (b.created || 0) - (a.created || 0));
    const rank = (k: string) => { const v = g[k][0]?.vis; return v === 'private' ? 0 : v === 'folder' ? 1 : v === 'shared' ? 2 : 3; };
    return Object.fromEntries(Object.keys(g).sort((a, b) => rank(a) - rank(b)).map(k => [k, g[k]]));
  }, [skills]);
  const visCount = (v: string) => (ext?.skills || []).filter((s: any) => s.vis === v || (v === 'plugin' && s.vis === 'system')).length;
  const [explaining, setExplaining] = useState(false);
  const noVi = (ext?.skills || []).filter((s: any) => !s.vi);
  const explain = async () => {
    setExplaining(true);
    try {
      const list = ext.skills.map((s: any) => ({ name: s.name, description: s.description }));
      const vi: (string | null)[] = await call('ext.skillExplain', accId, list);
      setExt((x: any) => ({ ...x, skills: x.skills.map((s: any, i: number) => ({ ...s, vi: vi[i] || s.vi })) }));
      toast('Đã có giải thích tiếng Việt');
    } catch (e) { toastErr(e); } finally { setExplaining(false); }
  };
  const realDate = (t?: number) => !!t && t > Date.UTC(2015, 0, 1); // archives unpack with 1980 dates
  const skillRow = (s: any) => <tr key={s.path}>
    <td style={{ width: 250 }}><VisBadge s={s} /><b className="notr">{s.name}</b>{realDate(s.created) && Date.now() - s.created < 3 * 864e5 && <span className="sk-new">mới</span>}
      <div className="muted small">{realDate(s.created) ? `Tạo ${new Date(s.created).toLocaleDateString('vi-VN')}` : ''}{s.link ? ' · liên kết' : ''}</div></td>
    <td>{s.vi ? <div className="sk-vi">{s.vi}</div> : null}<div className={`muted small notr ${s.vi ? 'sk-en' : ''}`}>{s.description?.slice(0, s.vi ? 160 : 240)}</div>
      {s.origin && <button className="sk-origin" onClick={() => openConv(s.origin.convId).then(() => set({ page: 'chat' })).catch(toastErr)} title="Mở chat đã tạo / sửa skill này"><Icon n="chat" s={11} />Tạo trong chat: <span className="notr">{s.origin.title || 'không tên'}</span></button>}</td>
    <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
      <button className="ghost sm" title="Chép lệnh gọi skill để dán vào chat" onClick={() => call('clipboard.write', `/${s.name}`).then(() => toast(`Đã chép /${s.name} — dán vào chat để dùng`))}>Chép lệnh</button>{' '}
      <button className="ghost sm" onClick={() => call('ext.skillRead', s.path).then(text => setDoc({ s, text }))}>Mở</button>{' '}
      {s.dir && <button className="ghost sm" onClick={() => call('ext.skillExport', s.dir).then(r => r && toast('Đã xuất tới ' + r)).catch(toastErr)}>Export</button>}
    </td></tr>;
  return (
    <div className="page">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: 1 }}><h2>Plugins, MCP & Skills <HelpBtn id="extensions" /></h2><div className="sub">Đọc trực tiếp từ CLI của từng tài khoản. Thay đổi dùng lệnh chính thức và chỉ áp dụng cho hồ sơ đang chọn.</div></div>
        <select className="input" value={accId} onChange={e => setAccId(e.target.value)}>{accounts.map(a => <option key={a.id} value={a.id}>{a.provider === 'claude' ? 'Claude Code' : 'Codex'} — {a.label}</option>)}</select>
        <button className="ghost" onClick={() => load(true)} disabled={loading}><Icon n="refresh" s={14} />{loading ? 'Đang kiểm tra…' : 'Kiểm tra lại'}</button>
      </div>
      {acc && <div className="muted small" style={{ marginBottom: 12 }}><ProvBadge p={acc.provider} s={12} /> Hồ sơ: <span className="mono">{shortPath(acc.config_dir_effective)}</span></div>}
      <div className="seg" style={{ marginBottom: 14 }}>
        {(['mcp', 'plugins', 'skills'] as const).map(k => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{{ mcp: `MCP (${ext?.mcp.length ?? '…'})`, plugins: `Plugins (${ext?.plugins.length ?? '…'})`, skills: `Skills (${ext?.skills.length ?? '…'})` }[k]}</button>)}
      </div>
      <div className="muted small ext-explain">{{ mcp: 'MCP = cổng nối AI với app bên ngoài (Kling, Higgsfield, Slack…). AI gọi app qua đây.', plugins: 'Plugins = gói cài thêm cho Claude Code. Một gói có thể mang theo skill, lệnh /, MCP.', skills: 'Skills = bản hướng dẫn cách làm một việc (viết kịch bản, edit hook…). AI đọc skill rồi làm theo. Gõ /tên-skill trong chat để gọi.' }[tab]}</div>
      {err && <div className="notice err" style={{ marginLeft: 0 }}>{err}</div>}
      {!ext && !err && <div className="muted">Đang kết nối CLI để kiểm tra trạng thái thực tế…</div>}
      {ext && tab === 'mcp' && <>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}><button className="ghost" onClick={() => setAddMcp(true)}><Icon n="plus" s={14} />Thêm MCP server</button></div>
        <table className="table"><thead><tr><th>Tên</th><th>Trạng thái</th><th>Tools</th><th>Phạm vi</th><th></th></tr></thead><tbody>
          {ext.mcp.map((m: any) => <>
            <tr key={m.name} onClick={() => setOpenMcp(openMcp === m.name ? null : m.name)} style={{ cursor: 'pointer' }}>
              <td><b>{m.name}</b>{m.serverInfo?.version ? <span className="muted small"> v{m.serverInfo.version}</span> : null}</td>
              <td><span className={`chip ${m.status === 'connected' || m.status === 'ready' ? 'ok' : m.status === 'failed' ? 'err' : 'warn'}`}>{m.status}</span>{m.error && <div className="small" style={{ color: 'var(--err)' }}>{m.error}</div>}</td>
              <td>{m.tools?.length ?? 0}</td><td className="muted">{m.scope || '—'}</td>
              <td style={{ textAlign: 'right' }}><button className="ghost sm danger" onClick={async e => { e.stopPropagation(); if (await call('dialog.confirm', `Gỡ MCP "${m.name}" khỏi ${acc?.label}?`, 'Dùng lệnh mcp remove chính thức của CLI.', 'Gỡ')) call('ext.removeMcp', accId, m.name, m.scope || undefined).then(() => toast('Đã gỡ')).catch(toastErr); }}>Gỡ</button></td>
            </tr>
            {openMcp === m.name && <tr key={m.name + ':t'}><td colSpan={5} className="mono small">{m.tools?.length ? m.tools.join(' · ') : 'Không có danh sách tool (chưa kết nối hoặc server không công bố).'}</td></tr>}
          </>)}
          {!ext.mcp.length && <tr><td colSpan={5} className="muted">Chưa có MCP server cho tài khoản này.</td></tr>}
        </tbody></table>
        <div className="muted small" style={{ marginTop: 8 }}>Trạng thái lấy từ phiên kiểm tra thực tế của CLI (không gửi prompt, không tốn hạn mức). "pending" = đang kết nối / cần OAuth trong CLI.</div>
      </>}
      {ext && tab === 'plugins' && <>
        {acc?.provider === 'claude' && <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}><button className="ghost" onClick={async () => { const spec = await askText('Plugin cần cài (vd. name@marketplace)'); if (spec) { toast('Đang cài…'); call('ext.pluginInstall', accId, spec).then(() => toast('Đã cài')).catch(toastErr); } }}><Icon n="plus" s={14} />Cài plugin (claude plugin install)</button></div>}
        <table className="table"><thead><tr><th>Plugin</th><th>Phiên bản</th><th>Nguồn</th><th>Phạm vi</th><th>Bật</th></tr></thead><tbody>
          {ext.plugins.map((p: any) => <tr key={p.id + p.scope}><td><b>{p.id.split('@')[0]}</b></td><td className="mono">{p.version || '—'}</td><td className="muted">{p.source || '—'}</td><td className="muted">{p.scope || '—'}</td>
            <td><Toggle on={!!p.enabled} disabled={acc?.provider !== 'claude'} onChange={v => call('ext.pluginEnable', accId, p.id, v).then(() => toast(v ? 'Đã bật' : 'Đã tắt')).catch(toastErr)} /></td></tr>)}
          {!ext.plugins.length && <tr><td colSpan={5} className="muted">Chưa có plugin.</td></tr>}
        </tbody></table>
      </>}
      {ext && tab === 'skills' && <>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <div className="searchbox" style={{ width: 280 }}><Icon n="search" s={14} /><input placeholder="Tìm skill…" value={q} onChange={e => setQ(e.target.value)} /></div>
          <button className="ghost" onClick={() => setNewSkill(true)}><Icon n="plus" s={14} />Tạo skill</button>
          <button className="ghost" onClick={() => call('ext.skillImport', accId).then(r => r && toast('Đã import')).catch(toastErr)}>Import</button>
          <span className="spacer" />
          {noVi.length > 0 && <button className="btn-primary" style={{ padding: '0 14px' }} disabled={explaining} onClick={explain} title="Nhờ Claude (model nhẹ Haiku, không chạy công cụ nào) viết 1–2 câu tiếng Việt cho mỗi skill. Chỉ chạy khi bạn bấm, lưu lại để lần sau khỏi hỏi."><Icon n="sparkle" s={13} />{explaining ? 'Đang giải thích…' : `Giải thích tiếng Việt (${noVi.length})`}</button>}
        </div>
        <div className="sk-vis-bar">
          <div className="seg">{([['all', 'Tất cả'], ['private', '🔒 Riêng của tôi'], ['folder', '📁 Theo thư mục'], ['shared', '👥 Chung (claude.ai)'], ['plugin', '🧩 Đi kèm plugin']] as const).map(([k, l]) => <button key={k} className={vis === k ? 'on' : ''} onClick={() => setVis(k)}>{l}{k !== 'all' ? ` (${visCount(k)})` : ''}</button>)}</div>
          <span className="muted small">🔒 chỉ máy này · 📁 tuỳ thư mục có chia sẻ không · 👥 ai đăng nhập tài khoản / tổ chức này cũng thấy · 🧩 skill nằm trong gói plugin đã cài (xem tab Plugins)</span>
        </div>
        {Object.entries(skillGroups).map(([g, list]) => <div key={g}>
          <div className="section-h" style={{ marginTop: 12 }}>{g} <span className="muted small">({list.length})</span></div>
          <table className="table"><tbody>{list.map(skillRow)}</tbody></table>
        </div>)}
      </>}
      {doc && <SkillDoc doc={doc} accId={accId} onClose={() => setDoc(null)} />}
      {addMcp && <AddMcp accId={accId} provider={acc?.provider} onClose={() => setAddMcp(false)} />}
      {newSkill && <NewSkill accId={accId} onClose={() => setNewSkill(false)} />}
    </div>
  );
}

const VIS: Record<string, [string, string]> = { private: ['🔒', 'Riêng'], folder: ['📁', 'Thư mục'], shared: ['👥', 'Chung'], plugin: ['🧩', 'Từ plugin'], system: ['🧩', 'Có sẵn'] };
export function VisBadge({ s }: { s: any }) { const v = VIS[s.vis] || VIS.private; return <span className={`sk-vis ${s.vis}`} title={s.visNote}>{v[0]} {v[1]}</span>; }
function SkillDoc({ doc, accId, onClose }: { doc: any; accId: string; onClose: () => void }) {
  const [edit, setEdit] = useState(false); const [text, setText] = useState(doc.text);
  const personal = doc.s.source === 'user';
  return (
    <Modal title={`Skill: ${doc.s.name}`} onClose={onClose} width={820}>
      <div className="muted small mono" style={{ marginBottom: 8 }}>{doc.s.path}</div>
      {edit ? <textarea className="input" style={{ width: '100%', height: '55vh' }} value={text} onChange={e => setText(e.target.value)} /> : <div style={{ maxHeight: '60vh', overflow: 'auto' }}><Markdown text={doc.text.replace(/^---[\s\S]*?---/, '')} /></div>}
      <div className="acts">
        {personal && !edit && <button className="ghost" onClick={() => setEdit(true)}><Icon n="edit" s={13} />Chỉnh sửa</button>}
        {!personal && <span className="muted small" style={{ marginRight: 'auto' }}>Skill thuộc plugin — chỉnh sửa trong plugin gốc.</span>}
        {edit && <button className="btn-primary" style={{ padding: '0 14px' }} onClick={() => call('ext.skillSave', accId, doc.s.path, text).then(() => { toast('Đã lưu (bản cũ được backup)'); onClose(); }).catch(toastErr)}>Lưu</button>}
        <button className="ghost" onClick={onClose}>Đóng</button>
      </div>
    </Modal>
  );
}

function AddMcp({ accId, provider, onClose }: { accId: string; provider?: string; onClose: () => void }) {
  const [f, setF] = useState({ name: '', type: 'stdio', command: '', args: '', url: '', env: '', scope: 'user' });
  const submit = async () => {
    const env: Record<string, string> = {}; for (const l of f.env.split('\n')) { const i = l.indexOf('='); if (i > 0) env[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
    try { await call('ext.addMcp', accId, { name: f.name, type: f.type, command: f.command, args: f.args.trim() ? f.args.trim().split(/\s+/) : [], url: f.url, env, scope: f.scope }); toast('Đã thêm MCP'); onClose(); } catch (e) { toastErr(e); }
  };
  return (
    <Modal title="Thêm MCP server" onClose={onClose}>
      <div className="field"><label>Tên</label><input className="input" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="filesystem" /></div>
      <div className="field"><label>Loại</label><div className="seg">{['stdio', 'http', 'sse'].map(t => <button key={t} className={f.type === t ? 'on' : ''} onClick={() => setF({ ...f, type: t })}>{t}</button>)}</div></div>
      {f.type === 'stdio' ? <>
        <div className="field"><label>Lệnh</label><input className="input mono" value={f.command} onChange={e => setF({ ...f, command: e.target.value })} placeholder="npx" /></div>
        <div className="field"><label>Tham số</label><input className="input mono" value={f.args} onChange={e => setF({ ...f, args: e.target.value })} placeholder="-y @modelcontextprotocol/server-filesystem /Users/…" /></div>
      </> : <div className="field"><label>URL</label><input className="input mono" value={f.url} onChange={e => setF({ ...f, url: e.target.value })} placeholder="https://…/mcp" /></div>}
      <div className="field"><label>Biến môi trường (KEY=value mỗi dòng) — lưu vào cấu hình của CLI</label><textarea className="input" rows={3} value={f.env} onChange={e => setF({ ...f, env: e.target.value })} /></div>
      {provider === 'claude' && <div className="field"><label>Phạm vi</label><div className="seg">{['user', 'local', 'project'].map(s => <button key={s} className={f.scope === s ? 'on' : ''} onClick={() => setF({ ...f, scope: s })}>{s}</button>)}</div></div>}
      <div className="acts"><button className="ghost" onClick={onClose}>Huỷ</button><button className="btn-primary" style={{ padding: '0 16px' }} onClick={submit}>Thêm</button></div>
    </Modal>
  );
}

function NewSkill({ accId, onClose }: { accId: string; onClose: () => void }) {
  const [f, setF] = useState({ name: '', description: '', body: '# Hướng dẫn\n\n1. …\n' });
  return (
    <Modal title="Tạo skill mới" onClose={onClose} width={680}>
      <div className="sk-private-note">🔒 Skill tạo ở đây là <b>riêng</b>: lưu trong hồ sơ của tài khoản đang chọn trên máy này, không tải lên claude.ai, người dùng chung tài khoản ở máy khác không thấy.</div>
      <div className="field"><label>Tên (chữ thường, gạch nối)</label><input className="input mono" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="viet-kich-ban-tiktok" /></div>
      <div className="field"><label>Mô tả — khi nào dùng skill này</label><input className="input" value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></div>
      <div className="field"><label>Nội dung SKILL.md</label><textarea className="input" rows={12} value={f.body} onChange={e => setF({ ...f, body: e.target.value })} /></div>
      <div className="acts"><button className="ghost" onClick={onClose}>Huỷ</button><button className="btn-primary" style={{ padding: '0 16px' }} onClick={() => call('ext.skillCreate', accId, f.name, f.description, f.body).then(p => { toast('Đã tạo skill riêng tại ' + p); onClose(); }).catch(toastErr)}>Tạo</button></div>
    </Modal>
  );
}
