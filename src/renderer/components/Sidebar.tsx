import { useEffect, useMemo, useRef, useState } from 'react';
import { call } from '../api';
import { useStore, set, setUI, openConv, newConv, loadConvs, activeAccountId, getState, selectAccount, closeTab, sendMsg } from '../state';
import { useT } from '../i18n';
import { Icon, ProvBadge } from './Icon';
import { showMenu, menuAt, askText, toast, toastErr, shortPath, Modal, type MenuItem } from './ui';
import type { Conversation } from '../../shared/types';

export function convMenu(c: Conversation): MenuItem[] {
  const projects = getState().projects;
  return [
    { label: 'Đổi tên', icon: 'edit', onClick: async () => { const v = await askText('Đổi tên cuộc trò chuyện', c.title || ''); if (v) call('convs.rename', c.id, v); } },
    { label: c.pinned ? 'Bỏ ghim' : 'Ghim', icon: 'pin', onClick: () => call('convs.pin', c.id, !c.pinned) },
    { label: c.saved ? 'Bỏ khỏi "Đã lưu"' : 'Lưu đoạn hội thoại', icon: 'save', onClick: () => call('convs.save', c.id, !c.saved) },
    ...((c.provider === 'claude' || c.provider === 'codex') ? [{ label: 'Bàn giao sang tài khoản khác (hết token)…', icon: 'sync', onClick: () => openMove(c.id) }] : []),
    { label: c.archived ? 'Bỏ lưu trữ' : 'Lưu trữ', icon: 'archive', onClick: () => { call('convs.archive', c.id, !c.archived); if (!c.archived) closeTab(c.id); } },
    { sep: true, label: '' }, { label: 'Gắn dự án', header: true },
    { label: 'Không thuộc dự án', checked: !c.project_id, onClick: () => call('convs.setProject', c.id, null) },
    ...projects.map((p: any) => ({ label: p.name, checked: c.project_id === p.id, onClick: () => call('convs.setProject', c.id, p.id) })),
    { sep: true, label: '' },
    { label: 'Mở bằng CLI gốc trong Terminal', icon: 'terminal', onClick: () => call('convs.openInTerminal', c.id).catch(toastErr) },
    { label: 'Mở trong Antigravity', icon: 'link', onClick: () => call('antigravity.open', null, c.id).then(() => toast('Đã mở Antigravity và chép tóm tắt việc đang làm. Bên đó bấm ô "No Project" chọn đúng thư mục, rồi dán (⌘V) vào khung chat.')).catch(toastErr) },
    { label: 'Tải lại từ lịch sử gốc', icon: 'refresh', onClick: () => call('convs.reload', c.id).then(r => set(s => s.data[c.id] ? { data: { ...s.data, [c.id]: { ...s.data[c.id], items: r.items } } } : {})).catch(toastErr) },
    { label: 'Chép Session ID', icon: 'copy', onClick: () => c.session_id && call('clipboard.write', c.session_id) },
    { sep: true, label: '' },
    { label: 'Xoá khỏi NEXORA', icon: 'trash', danger: true, onClick: async () => {
      const native = c.source !== 'nexora' || c.session_id;
      if (await call('dialog.confirm', `Xoá "${c.title || 'cuộc trò chuyện'}"?`, native ? 'Xoá hẳn khỏi NEXORA — lần quét lịch sử sau không hiện lại nữa. File lịch sử gốc của Claude Code/Codex được chuyển vào Thùng rác của Mac (còn khôi phục được trong Thùng rác).' : 'Không thể hoàn tác.', 'Xoá')) { closeTab(c.id); call('convs.delete', c.id, { trashNative: !!native }).catch(toastErr); }
    } },
  ];
}

const DAY = 86400000;
function bucket(ts: number) {
  const start = new Date(); start.setHours(0, 0, 0, 0); const t0 = start.getTime();
  if (ts >= t0) return 'today'; if (ts >= t0 - DAY) return 'yesterday'; if (ts >= t0 - 6 * DAY) return 'thisWeek';
  const d = new Date(ts); const n = new Date();
  if (d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth()) return 'thisMonth';
  return `m:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function Sidebar() {
  const t = useT();
  const ui = useStore(s => s.ui); const convs = useStore(s => s.convs); const accounts = useStore(s => s.accounts); const activeId = useStore(s => s.activeId); const projects = useStore(s => s.projects);
  const [term, setTerm] = useState(''); const [results, setResults] = useState<any[] | null>(null);
  const [range, setRange] = useState<'all' | 'today' | '7' | '30' | '90' | 'custom'>('all');
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [limit, setLimit] = useState(60);
  const span = useMemo(() => {
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    if (range === 'all') return { from: undefined as number | undefined, to: undefined as number | undefined };
    if (range === 'today') return { from: t0.getTime(), to: undefined };
    if (range === 'custom') return { from: from ? new Date(from + 'T00:00').getTime() : undefined, to: to ? new Date(to + 'T23:59:59').getTime() : undefined };
    return { from: Date.now() - Number(range) * DAY, to: undefined };
  }, [range, from, to]);
  const rangeLabel = range === 'all' ? 'Mọi lúc' : range === 'today' ? 'Hôm nay' : range === 'custom' ? (from || to ? `${from ? from.slice(5).split('-').reverse().join('/') : '…'} – ${to ? to.slice(5).split('-').reverse().join('/') : 'nay'}` : 'Chọn ngày') : `${range} ngày`;
  const [archived, setArchived] = useState<any[] | null>(null);
  const [limits, setLimits] = useState<Record<string, number>>({});
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => { const h = (e: any) => { if (e.detail.ch === 'shortcut' && e.detail.p === 'search') searchRef.current?.focus(); }; window.addEventListener('nexora', h); return () => window.removeEventListener('nexora', h); }, []);
  useEffect(() => {
    if (!term.trim()) { setResults(null); return; }
    const h = setTimeout(async () => {
      const ids = ui.showAllAccounts ? undefined : (['claude', 'codex'] as const).map(p => activeAccountId(p)).filter(Boolean);
      setResults(await call('convs.search', term, { accountIds: ids, provider: ui.providerFilter === 'all' ? undefined : ui.providerFilter, from: span.from, to: span.to }));
    }, 180);
    return () => clearTimeout(h);
  }, [term, span, ui.showAllAccounts, ui.providerFilter]);

  const filtered = useMemo(() => convs.filter(c => (ui.providerFilter === 'all' || c.provider === ui.providerFilter) && (span.from == null || c.updated_at >= span.from) && (span.to == null || c.updated_at <= span.to)), [convs, ui.providerFilter, span]);
  // Flat list like Claude: pinned first, then everything by last activity.
  const list = useMemo(() => [...filtered].sort((a, b) => (b.pinned - a.pinned) || (b.updated_at - a.updated_at)), [filtered]);
  useEffect(() => setLimit(60), [span, ui.providerFilter]);
  // Folders (working directories) like the Claude app: pick one, or see every folder as its own branch.
  const folders = useMemo(() => {
    const m = new Map<string, { cwd: string; n: number; last: number }>();
    for (const c of filtered) { const k = folderKey(c.cwd); const f = m.get(k) || { cwd: k, n: 0, last: 0 }; f.n++; f.last = Math.max(f.last, c.updated_at); m.set(k, f); }
    return [...m.values()].sort((a, b) => b.last - a.last);
  }, [filtered]);
  const folder = ui.folder != null && folders.some(f => f.cwd === ui.folder) ? ui.folder : null;
  const prov = ui.providerFilter === 'codex' ? 'codex' : 'claude';
  const [fLim, setFLim] = useState<Record<string, number>>({});
  const pinned = useMemo(() => list.filter(c => c.pinned), [list]);
  const pickFolder = (el: HTMLElement) => menuAt(el, [
    { label: 'Tất cả thư mục', hint: `${list.length} cuộc trò chuyện`, checked: folder == null, onClick: () => setUI({ folder: null }) },
    { sep: true, label: '' },
    ...folders.map(f => ({ label: folderName(f.cwd), hint: `${f.n} · ${f.cwd === SCRATCH ? 'Claude app / thư mục tạm' : tailPath(f.cwd)}`, checked: folder === f.cwd, onClick: () => setUI({ folder: f.cwd }) })),
    { sep: true, label: '' },
    { label: 'Mở thư mục khác…', icon: 'folder', onClick: async () => { const p = await call('dialog.pickFolder'); if (p) newConv(prov, { cwd: p }).catch(toastErr); } },
  ]);
  const toggle = (k: string) => setUI({ collapsed: { ...ui.collapsed, [k]: !ui.collapsed[k] } });
  const pickRange = (el: HTMLElement) => menuAt(el, [
    ...([['all', 'Mọi lúc'], ['today', 'Hôm nay'], ['7', '7 ngày qua'], ['30', '30 ngày qua'], ['90', '90 ngày qua']] as const).map(([v, l]) => ({ label: l, checked: range === v, onClick: () => setRange(v) })),
    { sep: true, label: '' }, { label: 'Chọn khoảng ngày…', checked: range === 'custom', onClick: () => setRange('custom') },
  ]);

  // Claude Code tab → only Claude accounts, Codex tab → only Codex accounts; "Trò chuyện" shows both.
  const accGroups = ui.providerFilter === 'all' ? (['claude', 'codex'] as const) : ([ui.providerFilter] as const);
  const accCount = accounts.filter(a => (accGroups as readonly string[]).includes(a.provider)).length;
  return (
    <div className="sidebar" style={{ width: ui.leftW }}>
      <div className="side-top">
        <div className="split">
          <button className="btn-primary" onClick={() => newConv(ui.providerFilter === 'codex' ? 'codex' : 'claude').catch(toastErr)}><Icon n="plus" />{t('newChat')}</button>
          <button className="btn-primary" onClick={e => menuAt(e.currentTarget, [
            { label: 'Claude Code — phiên mới', icon: 'sparkle', onClick: () => newConv('claude').catch(toastErr) },
            { label: 'Codex — thread mới', icon: 'code', onClick: () => newConv('codex').catch(toastErr) },
            { sep: true, label: '' },
            { label: 'Claude Code trong thư mục…', icon: 'folder', onClick: async () => { const p = await call('dialog.pickFolder'); if (p) newConv('claude', { cwd: p }).catch(toastErr); } },
            { label: 'Codex trong thư mục…', icon: 'folder', onClick: async () => { const p = await call('dialog.pickFolder'); if (p) newConv('codex', { cwd: p }).catch(toastErr); } },
          ])}><Icon n="chevD" /></button>
        </div>
        <div className="searchbox">
          <Icon n="search" s={14} /><input ref={searchRef} placeholder={t('search')} value={term} onChange={e => setTerm(e.target.value)} onKeyDown={e => e.key === 'Escape' && setTerm('')} />
          {term ? <span style={{ cursor: 'pointer' }} onClick={() => setTerm('')}><Icon n="x" s={13} /></span> : <span className="kbd">⌘K</span>}
        </div>
        <div className="chips">
          <button className={`chip-btn ${range !== 'all' ? 'on' : ''}`} onClick={e => pickRange(e.currentTarget)}><Icon n="cal" s={12} />{rangeLabel}{range !== 'all' ? <span title="Bỏ lọc ngày" onClick={e => { e.stopPropagation(); setRange('all'); }} style={{ display: 'inline-flex' }}><Icon n="x" s={11} /></span> : <Icon n="chevD" s={11} />}</button>
          <button className={`chip-btn ${ui.showAllAccounts ? 'on' : ''}`} title="Mặc định chỉ hiện lịch sử của tài khoản đang chọn" onClick={() => { setUI({ showAllAccounts: !ui.showAllAccounts }); setTimeout(loadConvs, 50); }}>{ui.showAllAccounts ? 'Mọi tài khoản' : 'TK đang chọn'}</button>
        </div>
        {range === 'custom' && <div className="daterow"><input type="date" className="input" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} /><span className="muted">–</span><input type="date" className="input" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} /></div>}
      </div>
      <div className="side-scroll">
        {results ? (
          <div>
            <div className="group-h">Kết quả tìm kiếm ({results.length})</div>
            {results.map(r => (
              <div key={r.id} className={`row ${r.id === activeId ? 'on' : ''}`} style={{ height: 'auto', padding: '5px 8px', alignItems: 'flex-start' }} onClick={() => openConv(r.id)}>
                <ProvBadge p={r.provider} s={14} />
                <div style={{ flex: 1, minWidth: 0 }}><div className="t">{r.title || 'Không tiêu đề'}</div><div className="sub" style={{ whiteSpace: 'normal' }}>{(r.snippet || '').replace(/\[|\]/g, '')}</div></div>
              </div>
            ))}
            {!results.length && <div className="muted small" style={{ padding: 10 }}>Không tìm thấy.</div>}
          </div>
        ) : <>
          <div className="group-h" onClick={() => toggle('accounts')}><Icon n={ui.collapsed.accounts !== false ? 'chevR' : 'chevD'} s={13} />{t('accounts')} <span className="count">({accCount})</span></div>
          {ui.collapsed.accounts === false && accGroups.map(p => {
            const list = accounts.filter(a => a.provider === p); const act = activeAccountId(p);
            return (
              <div key={p}>
                {list.map(a => (
                  <div key={a.id} className={`row acct-row ${a.id === act ? 'on' : ''}`} title={`${a.email || ''} ${a.config_dir_effective || ''}`} onClick={() => selectAccount(p, a.id)}>
                    <span className={`dot ${a.auth_state === 'ok' ? 'ok' : a.auth_state === 'logged_out' || a.auth_state === 'expired' ? 'warn' : a.auth_state === 'error' ? 'err' : ''}`} />
                    <ProvBadge p={p} s={13} /><span className="t">{a.label}</span>{a.id === act && <Icon n="check" s={14} c="var(--ok)" />}
                  </div>
                ))}
              </div>
            );
          })}
          {ui.providerFilter === 'codex' ? <>
            {/* Codex app style: one flat "Gần đây" list, no folders */}
            <div className="recent-h">
              <span className="t" onClick={() => toggle('f:#recent')}>Gần đây <Icon n={ui.collapsed['f:#recent'] ? 'chevR' : 'chevD'} s={12} /></span>
              <button className="iconbtn" style={{ width: 26, height: 26 }} title="Phiên Codex mới" onClick={() => newConv('codex').catch(toastErr)}><Icon n="edit" s={14} /></button>
            </div>
            {!ui.collapsed['f:#recent'] && <>
              {[...pinned, ...list.filter(c => !c.pinned)].slice(0, limit).map(c => <ConvRow key={c.id} c={c} on={c.id === activeId} plain />)}
              {list.length > limit && <div className="row muted small" onClick={() => setLimit(limit + 100)}>Xem thêm…</div>}
            </>}
          </> : <>
            <div className="folderbar">
              <button className="folder-pick" title={folder || 'Mọi thư mục làm việc'} onClick={e => pickFolder(e.currentTarget)}><Icon n="folder" s={14} /><span className="t">{folder != null ? folderName(folder) : 'Tất cả thư mục'}</span><Icon n="chevD" s={12} /></button>
              <button className="iconbtn" style={{ width: 28, height: 28 }} title={folder ? `Phiên mới trong ${folderName(folder)}` : 'Phiên mới'} onClick={() => newConv(prov, { cwd: folder && folder !== SCRATCH ? folder : undefined }).catch(toastErr)}><Icon n="plus" s={15} /></button>
            </div>
            {folder != null ? <>
              {list.filter(c => folderKey(c.cwd) === folder).slice(0, limit).map(c => <ConvRow key={c.id} c={c} on={c.id === activeId} />)}
              {list.filter(c => folderKey(c.cwd) === folder).length > limit && <div className="row muted small" onClick={() => setLimit(limit + 100)}>Xem thêm…</div>}
            </> : <>
              {pinned.length > 0 && <>
                <div className="folder-h" onClick={() => toggle('f:#pinned')}><Icon n={ui.collapsed['f:#pinned'] ? 'chevR' : 'chevD'} s={12} /><Icon n="pin" s={13} /><span className="t">Đã ghim</span><span className="count">{pinned.length}</span></div>
                {!ui.collapsed['f:#pinned'] && pinned.map(c => <ConvRow key={c.id} c={c} on={c.id === activeId} />)}
              </>}
              {folders.map(f => {
                const key = `f:${f.cwd}`; const open = !ui.collapsed[key]; const lim = fLim[f.cwd] || 5;
                const items = list.filter(c => folderKey(c.cwd) === f.cwd && !c.pinned);
                if (!items.length) return null;
                return (
                  <div key={f.cwd || '-'}>
                    <div className="folder-h" title={f.cwd === SCRATCH ? 'Phiên tạo trong Claude app hoặc thư mục tạm' : f.cwd} onClick={() => toggle(key)}>
                      <Icon n={open ? 'chevD' : 'chevR'} s={12} /><Icon n="folder" s={13} /><span className="t">{folderName(f.cwd)}</span><span className="count">{items.length}</span>
                      <span className="more" title={`Phiên mới trong ${folderName(f.cwd)}`} onClick={e => { e.stopPropagation(); newConv(prov, { cwd: f.cwd !== SCRATCH ? f.cwd : undefined }).catch(toastErr); }}><Icon n="plus" s={13} /></span>
                    </div>
                    {open && <div className="folder-items">
                      {items.slice(0, lim).map(c => <ConvRow key={c.id} c={c} on={c.id === activeId} />)}
                      {items.length > lim && <div className="row muted small" onClick={() => setFLim({ ...fLim, [f.cwd]: lim + 20 })}>Xem thêm {items.length - lim}…</div>}
                    </div>}
                  </div>
                );
              })}
            </>}
          </>}
          {!list.length && <div className="muted small" style={{ padding: '10px 8px' }}>{range === 'all' ? 'Chưa có cuộc trò chuyện. Lịch sử Claude Code / Codex trên máy sẽ tự xuất hiện sau khi quét.' : 'Không có cuộc trò chuyện trong khoảng ngày này.'}</div>}
          <div className="group-h" onClick={async () => { if (archived) setArchived(null); else setArchived(await call('convs.list', { archived: true })); }}><Icon n={archived ? 'chevD' : 'chevR'} s={13} />{t('archived')}</div>
          {archived?.map(c => <ConvRow key={c.id} c={c} on={c.id === activeId} />)}
          <div className="group-h" onClick={() => toggle('projects')}><Icon n={ui.collapsed.projects ? 'chevR' : 'chevD'} s={13} />{t('projects')} <span className="count">({projects.length})</span></div>
          {!ui.collapsed.projects && projects.map((p: any) => (
            <div key={p.id} className="row" onClick={() => { set({ page: 'projects' }); window.dispatchEvent(new CustomEvent('nexora-project', { detail: p.id })); }}>
              <Icon n="folder" s={15} /><span className="t">{p.name}</span>{p.pinned ? <Icon n="pin" s={12} c="var(--warn)" /> : <span className="sub">{p.convs}</span>}
            </div>
          ))}
        </>}
      </div>
      <Resizer side="left" />
    </div>
  );
}

// Throw-away folders (Claude app scratch workspaces, /tmp) are one branch instead of dozens.
const SCRATCH = '#scratch';
const folderKey = (cwd: string | null | undefined) => (!cwd || /\/scratch-workspaces\/|^\/(private\/)?tmp\//.test(cwd) ? SCRATCH : cwd);
const folderName = (p: string) => (p === SCRATCH ? 'Phiên nhanh (không thư mục)' : p.split('/').filter(Boolean).pop() || p);
const tailPath = (p: string) => { const s = shortPath(p); return s.length > 42 ? '…' + s.slice(-41) : s; };

function ConvRow({ c, on, plain }: { c: Conversation; on: boolean; plain?: boolean }) {
  const bgN = useStore(s => s.bg[c.id]?.length || 0); const fresh = useStore(s => !!s.fresh[c.id]);
  const st = c.state === 'idle' && bgN ? 'running' : c.state;
  return (
    <div className={`row ${plain ? 'plain' : ''} ${on ? 'on' : ''} ${fresh ? 'fresh' : ''}`} onClick={() => openConv(c.id)} onContextMenu={e => { e.preventDefault(); showMenu(e, convMenu(c)); }} title={`${c.title || ''}\n${c.cwd || ''}`}>
      {plain ? null : st === 'running' || st === 'starting' ? <span className="dot run" /> : st === 'waiting_approval' ? <span className="dot warn" /> : <ProvBadge p={c.provider} s={14} />}
      <span className="t">{c.title || 'Cuộc trò chuyện mới'}</span>
      {plain && (st === 'running' || st === 'starting') ? <span className="dot run" title={bgN ? 'Đang chạy ngầm' : 'Đang chạy'} /> : plain && st === 'waiting_approval' ? <span className="dot warn" title="Chờ duyệt" /> : fresh ? <span className="dot fresh" title="AI vừa làm xong" /> : null}
      {c.pinned ? <Icon n="pin" s={12} c="var(--text3)" /> : null}
      <span className="more" onClick={e => { e.stopPropagation(); menuAt(e.currentTarget as HTMLElement, convMenu(c)); }}><Icon n="dots" s={15} /></span>
    </div>
  );
}

export function Resizer({ side }: { side: 'left' | 'right' | 'dev' }) {
  const [drag, setDrag] = useState(false);
  return (
    <div className={`${side === 'dev' ? 'resizer-h' : 'resizer'} ${drag ? 'drag' : ''}`} style={side === 'left' ? { right: -3 } : side === 'right' ? { left: -3 } : { top: -3 }}
      onMouseDown={e => {
        e.preventDefault(); setDrag(true);
        const ui = getState().ui; const sx = e.clientX, sy = e.clientY;
        const move = (m: MouseEvent) => {
          if (side === 'left') setUI({ leftW: Math.max(200, Math.min(420, ui.leftW + m.clientX - sx)) });
          else if (side === 'right') setUI({ rightW: Math.max(200, Math.min(380, ui.rightW - (m.clientX - sx))) });
          else setUI({ devH: Math.max(120, Math.min(innerHeight - 260, ui.devH - (m.clientY - sy))) });
        };
        const up = () => { setDrag(false); removeEventListener('mousemove', move); removeEventListener('mouseup', up); };
        addEventListener('mousemove', move); addEventListener('mouseup', up);
      }} />
  );
}

// ---------- move a conversation to another account (e.g. out of tokens) ----------
let moveFn: ((id: string | null) => void) | null = null;
export const openMove = (id: string) => moveFn?.(id);
(window as any).__openMove = openMove; // test hook
const leftOf = (a: any) => { const ws = (a?.usage?.windows || []).filter((w: any) => w.usedPercent != null && !w.stale); return ws.length ? Math.round(100 - Math.max(...ws.map((w: any) => w.usedPercent))) : null; };
export function MoveConvHost() {
  const [id, setId] = useState<string | null>(null); moveFn = setId;
  return id ? <MoveConv id={id} onClose={() => setId(null)} /> : null;
}
function MoveConv({ id, onClose }: { id: string; onClose: () => void }) {
  const accounts = useStore(s => s.accounts); const d = useStore(s => s.data[id]);
  const c: any = d?.conv || getState().convs.find(x => x.id === id);
  const src = accounts.find(a => a.id === c?.account_id);
  const list = accounts.filter(a => (a.provider === 'claude' || a.provider === 'codex') && a.id !== c?.account_id).sort((x, y) => (Number(y.auth_state === 'ok') - Number(x.auth_state === 'ok')) || ((leftOf(y) ?? 50) - (leftOf(x) ?? 50)));
  const [pick, setPick] = useState<string>(list.find(a => a.grp === src?.grp && a.auth_state === 'ok')?.id || list[0]?.id || '');
  const [busy, setBusy] = useState(false); const [autoSend, setAutoSend] = useState(true); const [inst, setInst] = useState(true);
  useEffect(() => { import('../state').then(m => m.loadConvData(id)); }, [id]);
  const tgt = accounts.find(a => a.id === pick); const cross = !!(src && tgt && src.grp !== tgt.grp);
  const msgs = (d?.items || []).filter((x: any) => (x.role === 'user' || x.role === 'assistant') && x.kind === 'text' && x.text);
  const go = async () => {
    if (!tgt || !c) return;
    if (cross && !(await call('dialog.confirm', 'Chuyển giữa Cá nhân và Công ty?', `Nội dung hội thoại và skill của tài khoản ${src?.grp === 'work' ? 'Công ty' : 'Cá nhân'} sẽ được đưa sang tài khoản ${tgt.grp === 'work' ? 'Công ty' : 'Cá nhân'} "${tgt.label}". Chỉ làm vậy nếu nội dung được phép dùng ở đó.`, 'Vẫn chuyển'))) return;
    setBusy(true);
    try {
      const h = await call('convs.handoff', id, tgt.id, { installSkills: inst });
      const prompt = `Mình đang làm dở việc này ở tài khoản khác thì hết hạn mức, giờ chuyển sang đây làm tiếp. NEXORA đã xuất bàn giao ở \`${h.rel}/HANDOFF.md\` (toàn bộ hội thoại ở \`${h.rel}/transcript.md\`${h.skills.length ? `, skill đã dùng ở \`${h.rel}/skills/\`` : ''}). Đọc HANDOFF.md trước, mở các file liên quan để nắm trạng thái thật, tóm tắt ngắn việc đang tới đâu rồi làm tiếp bước còn dở.`;
      selectAccount(tgt.provider, tgt.id);
      const nc = await call('convs.create', { provider: tgt.provider, accountId: tgt.id, cwd: h.cwd, projectId: h.newProject ? undefined : c.project_id || undefined });
      await call('convs.rename', nc.id, `↪ ${c.title || 'Tiếp tục'}`);
      await loadConvs(); await openConv(nc.id);
      if (autoSend) await sendMsg(nc.id, prompt);
      else setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-insert', { detail: { id: nc.id, text: prompt } })), 400);
      toast(`Đã bàn giao sang “${tgt.label}”${autoSend ? ' và gửi luôn' : ''} — HANDOFF.md ở ${h.rel}${h.skills.length ? `, kèm ${h.skills.length} skill` : ''}. Hội thoại cũ vẫn giữ nguyên.`);
      onClose();
    } catch (e) { toastErr(e); } finally { setBusy(false); }
  };
  return <Modal title="Bàn giao sang tài khoản khác" onClose={onClose} width={540}>
    <div className="muted small" style={{ lineHeight: 1.5, marginBottom: 10 }}>Đang ở: <b>{src?.label || '—'}</b>{src && leftOf(src) != null ? ` (còn ${leftOf(src)}%)` : ''}. NEXORA tự viết <b>HANDOFF.md</b> (mục tiêu, việc tới đâu, file đã làm, danh sách việc, lời cuối của AI) + toàn bộ hội thoại + bản sao skill đã dùng vào thư mục <code>handoff/</code> của dự án{c?.cwd ? '' : ' (chat ở thư mục tạm thì tạo thư mục dự án mới)'}, rồi mở chat mới ở tài khoản bạn chọn để đọc và làm tiếp. Không tốn token tài khoản cũ. Hội thoại cũ giữ nguyên.</div>
    <div className="nx-sw-list" style={{ maxHeight: 240 }}>{list.map(a => { const r = leftOf(a); return (
      <label key={a.id} className={`nx-sw-i ${pick === a.id ? 'on' : ''}`}><input type="radio" checked={pick === a.id} onChange={() => setPick(a.id)} />
        <ProvBadge p={a.provider} s={16} /><span className="nx-sw-n">{a.label}</span>
        <small>{a.grp === 'work' ? 'Công ty' : 'Cá nhân'}{a.auth_state !== 'ok' ? ' · chưa đăng nhập' : ''}{r != null ? ` · còn ${r}%` : ''}</small></label>); })}
      {!list.length && <div className="muted small">Chưa có tài khoản Claude Code / Codex nào khác.</div>}</div>
    {cross && <div className="nx-sw-warn" style={{ marginTop: 8 }}>⚠️ Tài khoản đích khác nhóm ({src?.grp === 'work' ? 'Công ty' : 'Cá nhân'} → {tgt?.grp === 'work' ? 'Công ty' : 'Cá nhân'}).</div>}
    {tgt && tgt.provider !== c?.provider && <div className="muted small" style={{ marginTop: 8 }}>Chuyển từ {c?.provider === 'codex' ? 'Codex' : 'Claude Code'} sang {tgt.provider === 'codex' ? 'Codex' : 'Claude Code'}: AI mới đọc bàn giao, không dùng được phiên cũ.</div>}
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12, fontSize: 13 }}>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={autoSend} onChange={e => setAutoSend(e.target.checked)} /><span>Gửi luôn cho AI mới (bỏ chọn để xem lại trước khi gửi)</span></label>
      {tgt?.provider === 'claude' && <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={inst} onChange={e => setInst(e.target.checked)} /><span>Cài skill đã dùng vào <code style={{ display: 'inline' }}>.claude/skills</code> của dự án để tài khoản mới gọi được</span></label>}
    </div>
    <div className="acts"><button className="ghost" onClick={onClose}>Huỷ</button><button className="btn-primary" style={{ padding: '0 16px' }} disabled={busy || !tgt || !msgs.length} onClick={go}>{busy ? 'Đang bàn giao…' : 'Bàn giao & chuyển'}</button></div>
  </Modal>;
}
