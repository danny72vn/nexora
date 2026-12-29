// Thành phẩm: videos / images / audio in each working folder, newest first, with the chat that made them,
// a large preview and a side-by-side compare (videos play in sync).
import { useEffect, useMemo, useRef, useState } from 'react';
import { HelpBtn } from '../components/Help';
import { call, fileUrl } from '../api';
import { openConv, set, getState } from '../state';
import { Icon } from '../components/Icon';
import { fmtDate, fmtSize, shortPath, showMenu, toast, toastErr } from '../components/ui';
import { openGuide } from './Guide';

type M = { path: string; rel: string; name: string; kind: 'video' | 'image' | 'audio'; size: number; mtime: number; convId: string | null };
const fname = (p: string) => p.split('/').filter(Boolean).pop() || p;

export function MediaPage() {
  const [folders, setFolders] = useState<{ path: string; last: number; convs: number }[]>([]);
  const [dir, setDir] = useState<string | null>(() => localStorage.getItem('media:dir'));
  const [items, setItems] = useState<M[] | null>(null); const [err, setErr] = useState('');
  const [kind, setKind] = useState<'all' | 'video' | 'image' | 'audio'>('all'); const [q, setQ] = useState(''); const [limit, setLimit] = useState(60);
  const [cur, setCur] = useState<M | null>(null); const [cmp, setCmp] = useState<M[]>([]);
  useEffect(() => { call('media.folders').then((f: any[]) => { setFolders(f); if (!dir && f[0]) setDir(f[0].path); }); }, []);
  const load = () => { if (!dir) return; setItems(null); setErr(''); localStorage.setItem('media:dir', dir); call('media.scan', dir).then(setItems).catch(e => { setErr(e.message); setItems([]); }); };
  useEffect(() => { load(); setCur(null); setCmp([]); setLimit(60); }, [dir]);
  const shown = useMemo(() => (items || []).filter(m => (kind === 'all' || m.kind === kind) && (!q || m.rel.toLowerCase().includes(q.toLowerCase()))), [items, kind, q]);
  const counts = useMemo(() => { const c: any = { video: 0, image: 0, audio: 0 }; for (const m of items || []) c[m.kind]++; return c; }, [items]);
  const toggleCmp = (m: M) => setCmp(c => (c.some(x => x.path === m.path) ? c.filter(x => x.path !== m.path) : [...c, m].slice(-2)));
  const menu = (e: React.MouseEvent, m: M) => showMenu(e, [
    { label: 'Xem lớn', onClick: () => setCur(m) },
    { label: cmp.some(x => x.path === m.path) ? 'Bỏ khỏi so sánh' : 'Chọn để so sánh', onClick: () => toggleCmp(m) },
    { label: 'Mở bằng ứng dụng mặc định', onClick: () => call('file.open', m.path).catch(toastErr) },
    { label: 'Hiện trong Finder', onClick: () => call('file.reveal', m.path).catch(toastErr) },
    { label: 'Chép đường dẫn', onClick: () => { call('clipboard.write', m.path); toast('Đã chép đường dẫn'); } },
    ...(m.convId ? [{ label: 'Mở cuộc trò chuyện đã tạo file này', onClick: () => { set({ page: 'chat' }); openConv(m.convId!); } }] : []),
  ]);
  return (
    <div className="page media-page">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, marginRight: 8 }}>Thành phẩm <HelpBtn id="media" /></h2>
        <button className="folder-pick" style={{ maxWidth: 360 }} onClick={e => showMenu(e, [
          ...folders.slice(0, 40).map(f => ({ label: fname(f.path), hint: shortPath(f.path), checked: f.path === dir, onClick: () => setDir(f.path) })),
          { sep: true, label: '' },
          { label: 'Chọn thư mục khác…', icon: 'folder', onClick: async () => { const p = await call('dialog.pickFolder', 'Chọn thư mục thành phẩm'); if (p) { await call('projects.create', fname(p), p).catch(() => {}); setFolders(await call('media.folders')); setDir(p); } } },
        ])}><Icon n="folder" s={14} /><span className="t">{dir ? fname(dir) : 'Chọn thư mục'}</span><Icon n="chevD" s={12} /></button>
        {dir && <span className="muted small mono">{shortPath(dir)}</span>}
        <span className="spacer" />
        <div className="seg">
          {(['all', 'video', 'image', 'audio'] as const).map(k => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{{ all: `Tất cả ${items?.length ?? ''}`, video: `Video ${counts.video}`, image: `Ảnh ${counts.image}`, audio: `Âm thanh ${counts.audio}` }[k]}</button>)}
        </div>
        <div className="searchbox" style={{ width: 200, height: 30 }}><Icon n="search" s={13} /><input placeholder="Lọc theo tên…" value={q} onChange={e => setQ(e.target.value)} /></div>
        <button className="iconbtn" title="Quét lại" onClick={load}><Icon n="refresh" s={15} /></button>
        <button className="iconbtn" title="Hướng dẫn" onClick={() => openGuide('media')}><Icon n="info" s={15} /></button>
      </div>
      {cmp.length > 0 && <div className="cmpbar">
        <span>So sánh: {cmp.map(m => <b key={m.path}>{m.name} </b>)}</span><span className="spacer" />
        {cmp.length === 2 && <button className="btn-primary" style={{ padding: '0 14px', height: 28 }} onClick={() => setCur(null)}><Icon n="layers" s={13} />Xem cạnh nhau bên dưới</button>}
        <button className="ghost sm" onClick={() => setCmp([])}>Bỏ chọn</button>
      </div>}
      {cmp.length === 2 && <Compare a={cmp[0]} b={cmp[1]} />}
      {err && <div className="muted">{err}</div>}
      {items === null ? <div className="muted">Đang quét thư mục…</div> : !shown.length ? <div className="muted small">Không có video/ảnh/âm thanh trong thư mục này (quét 5 cấp thư mục con, bỏ qua node_modules, .git…).</div> : <>
        <div className="mgrid">
          {shown.slice(0, limit).map(m => {
            const on = cmp.some(x => x.path === m.path);
            return (
              <div key={m.path} className={`mcard ${on ? 'on' : ''}`} onClick={() => setCur(m)} onContextMenu={e => menu(e, m)} title={m.rel}>
                <div className="mthumb">
                  {m.kind === 'image' ? <img loading="lazy" src={fileUrl(m.path)} /> : m.kind === 'video' ? <video src={fileUrl(m.path) + '#t=0.5'} preload="metadata" muted onMouseEnter={e => e.currentTarget.play().catch(() => {})} onMouseLeave={e => { e.currentTarget.pause(); }} /> : <div className="maudio"><Icon n="play" s={22} /></div>}
                  {m.kind === 'video' && <span className="mbadge">video</span>}
                  <span className={`mcheck ${on ? 'on' : ''}`} title="Chọn để so sánh" onClick={e => { e.stopPropagation(); toggleCmp(m); }}>{on ? <Icon n="check" s={12} /> : null}</span>
                </div>
                <div className="mname">{m.name}</div>
                <div className="muted small">{fmtDate(m.mtime)} · {fmtSize(m.size)}{m.convId ? ' · từ chat' : ''}</div>
              </div>
            );
          })}
        </div>
        {shown.length > limit && <div style={{ textAlign: 'center', margin: 14 }}><button className="ghost" onClick={() => setLimit(limit + 60)}>Xem thêm {shown.length - limit}</button></div>}
      </>}
      {cur && <Viewer m={cur} list={shown} onNav={setCur} onClose={() => setCur(null)} onMenu={menu} />}
    </div>
  );
}

function Player({ m, refV }: { m: M; refV?: React.Ref<HTMLVideoElement> }) {
  if (m.kind === 'image') return <img src={fileUrl(m.path)} />;
  if (m.kind === 'audio') return <audio src={fileUrl(m.path)} controls style={{ width: '100%' }} />;
  return <video ref={refV} src={fileUrl(m.path)} controls />;
}

function Viewer({ m, list, onNav, onClose, onMenu }: { m: M; list: M[]; onNav: (m: M) => void; onClose: () => void; onMenu: (e: React.MouseEvent, m: M) => void }) {
  const i = list.findIndex(x => x.path === m.path);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight' && list[i + 1]) onNav(list[i + 1]); if (e.key === 'ArrowLeft' && list[i - 1]) onNav(list[i - 1]); };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [i, list]);
  const active = getState().activeId;
  return (
    <div className="viewer" onClick={onClose}>
      <div className="viewer-box" onClick={e => e.stopPropagation()}>
        <div className="viewer-h">
          <b style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.rel}</b>
          <span className="muted small">{fmtDate(m.mtime)} · {fmtSize(m.size)} · {i + 1}/{list.length}</span>
          {m.convId && <button className="ghost sm" onClick={() => { onClose(); set({ page: 'chat' }); openConv(m.convId!); }}>Mở chat tạo file</button>}
          {active && <button className="ghost sm" title="Đính kèm đường dẫn file vào cuộc trò chuyện đang mở" onClick={() => { call('clipboard.write', m.path); toast('Đã chép đường dẫn — dán vào khung chat để agent xem file'); }}>Chép đường dẫn</button>}
          <button className="ghost sm" onClick={() => call('file.reveal', m.path)}>Finder</button>
          <button className="iconbtn" onClick={e => onMenu(e, m)}><Icon n="dots" /></button>
          <button className="iconbtn" onClick={onClose}><Icon n="x" /></button>
        </div>
        <div className="viewer-body">
          {list[i - 1] && <button className="vnav l" onClick={() => onNav(list[i - 1])}>‹</button>}
          <Player m={m} />
          {list[i + 1] && <button className="vnav r" onClick={() => onNav(list[i + 1])}>›</button>}
        </div>
      </div>
    </div>
  );
}

function Compare({ a, b }: { a: M; b: M }) {
  const va = useRef<HTMLVideoElement>(null); const vb = useRef<HTMLVideoElement>(null);
  const both = a.kind === 'video' && b.kind === 'video';
  const all = (f: (v: HTMLVideoElement) => void) => [va.current, vb.current].forEach(v => v && f(v));
  return (
    <div className="compare">
      {both && <div className="cmp-ctl">
        <button className="ghost sm" onClick={() => all(v => { v.currentTime = 0; v.play(); })}><Icon n="play" s={12} />Phát cùng lúc từ đầu</button>
        <button className="ghost sm" onClick={() => all(v => v.pause())}>Tạm dừng</button>
        <button className="ghost sm" onClick={() => { const t = va.current?.currentTime || 0; all(v => { v.currentTime = t; }); }}>Khớp thời điểm</button>
        <button className="ghost sm" onClick={() => all(v => { v.muted = !v.muted; })}>Bật/tắt tiếng</button>
      </div>}
      <div className="cmp-row">
        {[a, b].map((m, i) => <div key={m.path} className="cmp-cell"><div className="muted small" title={m.rel}>{m.name} · {fmtDate(m.mtime)} · {fmtSize(m.size)}</div><Player m={m} refV={i === 0 ? va : vb} /></div>)}
      </div>
    </div>
  );
}
