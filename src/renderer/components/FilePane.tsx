// Claude-style file pane beside the chat: rendered preview / source view of the file the agent is working on,
// with the workspace tree on the right. Opens by itself when the agent writes or edits a file.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { call, fileUrl } from '../api';
import { getState } from '../state';
import { Icon } from './Icon';
import { Markdown } from './Markdown';
import { closeFlow } from './FlowPane';
import { menuAt, toast, toastErr, shortPath, fmtSize } from './ui';

type Pane = { path: string; mode: 'preview' | 'code'; tree: boolean };
const panes: Record<string, Pane | null> = {};
const subs = new Set<() => void>();
let ver = 0;
const bump = () => { ver++; subs.forEach(f => f()); };
const usePane = (cid: string | null) => { useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => ver); return cid ? panes[cid] || null : null; };

const ext = (p: string) => (p.split('.').pop() || '').toLowerCase();
const IMG = /^(png|jpe?g|gif|webp|svg|bmp|avif)$/, VID = /^(mp4|mov|m4v|webm)$/, AUD = /^(mp3|wav|m4a|aac|ogg|flac)$/;
const BIN = /^(zip|gz|tar|7z|rar|dmg|pkg|app|exe|bin|so|dylib|o|a|psd|ai|aep|prproj|key|pages|numbers|docx?|xlsx?|pptx?|ttf|otf|woff2?|ico|icns|db|sqlite|wasm|mp3|wav)$/;
const kindOf = (p: string) => { const e = ext(p); return IMG.test(e) ? 'image' : VID.test(e) ? 'video' : AUD.test(e) ? 'audio' : e === 'md' || e === 'markdown' ? 'md' : e === 'html' || e === 'htm' ? 'html' : e === 'pdf' ? 'pdf' : BIN.test(e) ? 'bin' : 'text'; };
export const paneAuto = () => localStorage.getItem('filePaneAuto') !== '0';

/** Show `path` in the file pane of conversation `cid` (keeps the current view mode). */
export function openFile(cid: string, path: string) {
  closeFlow(cid);
  const k = kindOf(path); const prev = panes[cid];
  panes[cid] = { path, mode: k === 'text' ? 'code' : prev?.path === path ? prev.mode : 'preview', tree: prev?.tree ?? localStorage.getItem('filePaneTree') !== '0' };
  bump();
}
export const closeFile = (cid: string) => { panes[cid] = null; bump(); };
export const hasPane = (cid: string) => !!panes[cid];
export function togglePane(cid: string) {
  if (panes[cid]) return closeFile(cid);
  const c = getState().data[cid]?.conv;
  // reopen on the last file the agent touched in this chat, else just the tree
  const items = getState().data[cid]?.items || [];
  for (let i = items.length - 1; i >= 0; i--) { const f = items[i].tool?.files?.[0]; if (f?.path && f.kind !== 'delete') return openFile(cid, f.path); }
  closeFlow(cid); panes[cid] = { path: '', mode: 'preview', tree: true }; if (!c?.cwd) toast('Chat này chưa có thư mục làm việc.'); bump();
}

export function FilePane({ cid }: { cid: string }) {
  const pane = usePane(cid);
  const conv = getState().data[cid]?.conv;
  const [w, setW] = useState(() => +(localStorage.getItem('filePaneW') || 0) || Math.round(window.innerWidth * 0.42));
  if (!pane) return null;
  const root = conv?.cwd || (pane.path ? pane.path.replace(/\/[^/]+$/, '') : '');
  const set = (p: Partial<Pane>) => { panes[cid] = { ...pane, ...p }; if (p.tree !== undefined) localStorage.setItem('filePaneTree', p.tree ? '1' : '0'); bump(); };
  const drag = (e: React.MouseEvent) => {
    e.preventDefault(); const x0 = e.clientX, w0 = w; let last = w0;
    const mv = (ev: MouseEvent) => { last = Math.max(360, Math.min(window.innerWidth - 420, w0 + x0 - ev.clientX)); setW(last); };
    const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); localStorage.setItem('filePaneW', String(last)); };
    window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
  };
  return (
    <div className="fpane" style={{ width: w }}>
      <div className="fp-grip" onMouseDown={drag} />
      <div className="fp-main">
        <Viewer key={pane.path} cid={cid} pane={pane} root={root} set={set} />
      </div>
      {pane.tree && root && <Tree root={root} cur={pane.path} onPick={p => openFile(cid, p)} />}
    </div>
  );
}

function Viewer({ cid, pane, root, set }: { cid: string; pane: Pane; root: string; set: (p: Partial<Pane>) => void }) {
  const p = pane.path; const k = p ? kindOf(p) : 'none';
  const [doc, setDoc] = useState<{ text?: string; error?: string; tooLarge?: boolean; size?: number } | null>(null);
  const [mtime, setMtime] = useState(0); const [fresh, setFresh] = useState(false);
  const load = () => { if (!p || k === 'image' || k === 'video' || k === 'audio' || k === 'bin' || k === 'pdf') return; call('file.readText', p).then(setDoc).catch(e => setDoc({ error: String(e?.message || e).replace(/^Error invoking[^:]+: (Error: )?/, '') })); };
  useEffect(load, [p]);
  // live: follow the file while the agent keeps writing to it
  useEffect(() => {
    if (!p) return; let live = true; let last = 0;
    const tick = () => call('file.stat', p).then(st => { if (!live || !st) return; if (last && st.mtime !== last) { load(); setMtime(st.mtime); setFresh(true); setTimeout(() => live && setFresh(false), 1600); } last = st.mtime; }).catch(() => {});
    tick(); const t = setInterval(tick, 1500); return () => { live = false; clearInterval(t); };
  }, [p]);
  const rel = p && root && p.startsWith(root + '/') ? p.slice(root.length + 1) : shortPath(p);
  const parts = rel.split('/'); const name = parts.pop() || '';
  const canToggle = k === 'md' || k === 'html';
  const lines = useMemo(() => (doc?.text ?? '').split('\n'), [doc?.text]);
  return (
    <>
      <div className="fp-head">
        <div className="fp-crumb" title={p}>{p ? <><span className="muted">{parts.length ? parts.join(' / ') + ' / ' : ''}</span><b>{name}</b></> : <span className="muted">Chọn một file bên phải</span>}{fresh && <span className="fp-fresh">vừa cập nhật</span>}</div>
        {canToggle && <div className="fp-seg">
          <button className={pane.mode === 'preview' ? 'on' : ''} title="Xem trước" onClick={() => set({ mode: 'preview' })}><Icon n="eye" s={15} /></button>
          <button className={pane.mode === 'code' ? 'on' : ''} title="Mã nguồn" onClick={() => set({ mode: 'code' })}><Icon n="code" s={15} /></button>
        </div>}
        {p && doc?.text != null && <button className="iconbtn" title="Chép nội dung" onClick={() => call('clipboard.write', doc.text).then(() => toast('Đã chép nội dung file'))}><Icon n="copy" s={15} /></button>}
        <button className={`iconbtn ${pane.tree ? 'on' : ''}`} title="Cây thư mục" onClick={() => set({ tree: !pane.tree })}><Icon n="list" s={15} /></button>
        <button className="iconbtn" title="Thêm" onClick={e => menuAt(e.currentTarget, [
          ...(p ? [{ label: 'Mở bằng ứng dụng mặc định', icon: 'ext', onClick: () => call('file.open', p).catch(toastErr) }, { label: 'Hiện trong Finder', icon: 'folder', onClick: () => call('file.reveal', p).catch(toastErr) }, { label: 'Chép đường dẫn', icon: 'copy', onClick: () => call('clipboard.write', p) }, { label: 'Tải lại', icon: 'refresh', onClick: load }, { sep: true, label: '' }] : []),
          { label: paneAuto() ? 'Tắt tự mở khi AI ghi file' : 'Bật tự mở khi AI ghi file', icon: 'eye', onClick: () => { localStorage.setItem('filePaneAuto', paneAuto() ? '0' : '1'); toast(paneAuto() ? 'Khung file sẽ tự mở khi AI ghi file' : 'Đã tắt tự mở khung file'); } },
        ])}><Icon n="dots" s={15} /></button>
        <button className="iconbtn" title="Đóng" onClick={() => closeFile(cid)}><Icon n="x" s={15} /></button>
      </div>
      <div className={`fp-body ${k === 'md' && pane.mode === 'preview' ? 'doc' : ''}`} data-m={mtime}>
        {!p ? <div className="fp-empty"><Icon n="file" s={28} /><div>Khung xem file</div><div className="muted small">Khi Claude/Codex ghi hoặc sửa file, nội dung hiện ở đây. Bấm file trong cây để xem.</div></div>
          : k === 'image' ? <div className="fp-media"><img src={fileUrl(p) + `?v=${mtime}`} alt={name} /></div>
          : k === 'video' ? <div className="fp-media"><video src={fileUrl(p)} controls playsInline /></div>
          : k === 'audio' ? <div className="fp-media"><audio src={fileUrl(p)} controls /></div>
          : k === 'pdf' ? <iframe className="fp-frame pdf" src={fileUrl(p) + `#v=${mtime}`} title={name} />
          : k === 'bin' ? <div className="fp-empty"><Icon n="file" s={28} /><div>{name}</div><div className="muted small">Không xem trước được loại file này.</div><button className="ghost sm" onClick={() => call('file.open', p).catch(toastErr)}><Icon n="ext" s={13} />Mở bằng ứng dụng</button></div>
          : !doc ? <div className="fp-empty muted">Đang đọc…</div>
          : doc.error ? <div className="fp-empty"><div>{doc.error}</div></div>
          : doc.tooLarge ? <div className="fp-empty"><div>File lớn ({fmtSize(doc.size)}) — không xem trực tiếp.</div><button className="ghost sm" onClick={() => call('file.open', p).catch(toastErr)}>Mở bằng ứng dụng</button></div>
          : k === 'md' && pane.mode === 'preview' ? <div className="fp-doc selectable"><Markdown text={doc.text || ''} /></div>
          : k === 'html' && pane.mode === 'preview' ? <iframe className="fp-frame" sandbox="allow-scripts" src={fileUrl(p) + `?v=${mtime}`} title={name} />
          : <pre className="fp-code selectable">{lines.slice(0, 20000).map((l, i) => <div key={i}><span className="ln">{i + 1}</span>{l || ' '}</div>)}</pre>}
      </div>
    </>
  );
}

type Ent = { name: string; path: string; dir: boolean };
function Tree({ root, cur, onPick }: { root: string; cur: string; onPick: (p: string) => void }) {
  const [kids, setKids] = useState<Record<string, Ent[]>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const load = (d: string) => call('file.listAll', d).then((r: Ent[]) => setKids(k => ({ ...k, [d]: r }))).catch(() => setKids(k => ({ ...k, [d]: [] })));
  useEffect(() => { setKids({}); load(root); }, [root]);
  // expand down to the open file
  useEffect(() => {
    if (!cur.startsWith(root + '/')) return;
    const segs = cur.slice(root.length + 1).split('/').slice(0, -1); let d = root; const o: Record<string, boolean> = {};
    for (const s of segs) { d += '/' + s; o[d] = true; load(d); }
    setOpen(x => ({ ...x, ...o }));
    setTimeout(() => ref.current?.querySelector('.ft-row.on')?.scrollIntoView({ block: 'nearest' }), 120);
  }, [cur, root]);
  // pick up new files the agent creates
  useEffect(() => { const t = setInterval(() => { load(root); Object.keys(open).filter(d => open[d]).forEach(load); }, 4000); return () => clearInterval(t); }, [root, open]);
  const toggle = (e: Ent) => { if (!e.dir) return onPick(e.path); const v = !open[e.path]; setOpen(o => ({ ...o, [e.path]: v })); if (v && !kids[e.path]) load(e.path); };
  const rows: { e: Ent; depth: number }[] = [];
  const walk = (d: string, depth: number) => { for (const e of kids[d] || []) { rows.push({ e, depth }); if (e.dir && open[e.path]) walk(e.path, depth + 1); } };
  walk(root, 0);
  const term = q.trim().toLowerCase();
  const all = term ? Object.values(kids).flat().filter(e => e.name.toLowerCase().includes(term)).slice(0, 300) : null;
  return (
    <div className="ftree">
      <div className="ft-search"><Icon n="search" s={13} /><input placeholder="Lọc file…" value={q} onChange={e => setQ(e.target.value)} /></div>
      <div className="ft-root" title={root}><Icon n="folder" s={13} />{root.split('/').pop()}</div>
      <div className="ft-list" ref={ref}>
        {all ? all.map(e => <div key={e.path} className={`ft-row ${e.path === cur ? 'on' : ''}`} title={e.path} onClick={() => e.dir ? (setQ(''), setOpen(o => ({ ...o, [e.path]: true })), load(e.path)) : onPick(e.path)}><Icon n={e.dir ? 'folder' : 'file'} s={13} /><span>{e.name}</span><span className="muted small ft-dir">{shortPath(e.path.slice(0, -e.name.length - 1)).split('/').pop()}</span></div>)
          : rows.map(({ e, depth }) => <div key={e.path} className={`ft-row ${e.path === cur ? 'on' : ''}`} style={{ paddingLeft: 8 + depth * 14 }} title={e.path} onClick={() => toggle(e)}>
            {e.dir ? <Icon n={open[e.path] ? 'chevD' : 'chevR'} s={12} /> : <span className="ft-ic"><Icon n={/\.(png|jpe?g|gif|webp|svg)$/i.test(e.name) ? 'image' : /\.(mp4|mov|webm)$/i.test(e.name) ? 'play' : /\.(mp3|wav|m4a|aac|ogg)$/i.test(e.name) ? 'speaker' : /\.(js|jsx|ts|tsx|py|json|html?|css|sh|swift|go|rs|java|rb|php|ya?ml|toml|c|cpp|h)$/i.test(e.name) ? 'code' : 'file'} s={12} /></span>}
            <span>{e.name}</span>
          </div>)}
        {!all && !kids[root]?.length && <div className="muted small" style={{ padding: 10 }}>Thư mục trống</div>}
      </div>
    </div>
  );
}
