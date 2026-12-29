import logoUrl from '../assets/logo.png';
import { useEffect, useRef, useState } from 'react';
import { call, onEvent } from '../api';
import { useStore, set, setUI, activeAccountId, loadConvs, getState, selectAccount, type Page } from '../state';
import { useT } from '../i18n';
import { Icon, ProvBadge } from './Icon';
import { menuAt, Tip, toastErr, fmtDate, shortPath } from './ui';
import { Resizer } from './Sidebar';
import { openFeedback } from './Contact';
import { LANGS } from '../i18nDom';
import { useCloud, useCommunityBadge, openCommunity } from '../pages/Community';
import { Avatar } from './CloudUi';

/** Everything that isn't chat, gathered under one "Không gian" tab with its own sub-tabs. */
export const SPACE: { id: Page; label: string; icon: string }[] = [
  { id: 'media', label: 'Thành phẩm', icon: 'image' }, { id: 'flows', label: 'Bảng ý tưởng', icon: 'branch' }, { id: 'notes', label: 'Sổ tay', icon: 'file' },
  { id: 'projects', label: 'Dự án', icon: 'folder' }, { id: 'extensions', label: 'Plugins & MCP', icon: 'plug' },
];
export function SpaceTabs() {
  const page = useStore(s => s.page);
  if (!SPACE.some(x => x.id === page)) return null;
  return <div className="space-tabs">{SPACE.map(x => <button key={x.id} className={page === x.id ? 'on' : ''} onClick={() => { localStorage.setItem('space.last', x.id); set({ page: x.id }); }}><Icon n={x.icon} s={14} />{x.label}</button>)}</div>;
}
export function TopBar() {
  const t = useT(); const page = useStore(s => s.page); const ui = useStore(s => s.ui); const accounts = useStore(s => s.accounts); const notifs = useStore(s => s.notifications); const info = useStore(s => s.info);
  const unread = notifs.filter(n => !n.read).length;
  const cloud = useCloud(); const me = cloud?.me; const cb = useCommunityBadge(); const cbN = cb.dm + cb.req + (me?.admin ? cb.newUsers : 0);
  const nav = (p: Page, filter?: 'all' | 'claude' | 'codex') => { set({ page: p }); if (filter && filter !== ui.providerFilter) setUI({ providerFilter: filter }); };
  const isChat = page === 'chat';
  const prov = ui.providerFilter === 'codex' ? 'codex' : 'claude';
  const cur = accounts.find(a => a.id === activeAccountId(prov));
  const hidden = ui.navHidden || [];
  const NAV = [
    { id: 'chat', icon: 'chat', label: 'Tất cả AI', on: () => isChat && ui.providerFilter === 'all', go: () => nav('chat', 'all') },
    { id: 'claude', icon: 'code', label: t('claude'), on: () => isChat && ui.providerFilter === 'claude', go: () => nav('chat', 'claude') },
    { id: 'codex', icon: 'cpu', label: t('codex'), on: () => isChat && ui.providerFilter === 'codex', go: () => nav('chat', 'codex') },
    { id: 'space', icon: 'layers', label: 'Không gian', on: () => SPACE.some(x => x.id === page), go: () => { const l = localStorage.getItem('space.last') as Page; nav(SPACE.some(x => x.id === l) ? l : 'media'); } },
    { id: 'repos', icon: 'star', label: 'Kho tool', on: () => page === 'repos', go: () => nav('repos') },
    { id: 'learn', icon: 'sparkle', label: 'Kiến thức', on: () => page === 'learn', go: () => nav('learn') },
  ];
  return (
    <div className="topbar">
      <div className="brand"><Logo /><span>NEXORA</span><span className="ver">v{info?.version || '1.0.0'}</span></div>
      <Tip text={t('home')}><button data-tour="home" className={`navtab icon ${page === 'home' ? 'on' : ''}`} onClick={() => nav('home')}><Icon n="home" s={16} /></button></Tip>
      {NAV.filter(n => !hidden.includes(n.id)).map(n => (
        <button key={n.id} data-tour={n.id} title={n.id === 'space' ? 'Thành phẩm · Bảng ý tưởng · Sổ tay · Dự án · Plugins & MCP' : n.label} className={`navtab ${n.on() ? 'on' : ''}`} onClick={() => n.go()}><Icon n={n.icon} s={15} /><span className="lbl">{n.label}</span>{n.id === 'community' && cbN > 0 && <span className="nav-count">{cbN > 99 ? '99+' : cbN}</span>}</button>
      ))}
      <span className="spacer" />
      <button className="iconbtn more-btn" data-tour="more" title="Thêm" onClick={e => menuAt(e.currentTarget, [
        ...NAV.filter(n => hidden.includes(n.id)).map(n => ({ label: n.label, icon: n.icon, onClick: n.go })),
        ...SPACE.map(x => ({ label: x.label, icon: x.icon, onClick: () => nav(x.id) })),
        { label: 'Artifacts', icon: 'file', onClick: () => { nav('projects'); window.dispatchEvent(new CustomEvent('nexora-project', { detail: '__artifacts' })); } },
        { label: 'Hướng dẫn sử dụng', icon: 'info', onClick: () => nav('guide') },
        { sep: true, label: '' },
        { label: 'Hiện trên thanh trên', header: true },
        ...NAV.map(n => ({ label: n.label, checked: !hidden.includes(n.id), onClick: () => setUI({ navHidden: hidden.includes(n.id) ? hidden.filter(x => x !== n.id) : [...hidden, n.id] }) })),
        { sep: true, label: '' },
        { label: ui.mascotOff ? 'Hiện linh vật Nexo' : 'Ẩn linh vật Nexo', onClick: () => setUI({ mascotOff: !ui.mascotOff }) },
        { sep: true, label: '' },
        { label: 'Ngôn ngữ', header: true },
        ...LANGS.map(l => ({ label: l.l, checked: ui.lang === l.v, onClick: () => setUI({ lang: l.v }) })),
      ])}><Icon n="dots" /></button>
      <button className="mode-pill" data-tour="mode" title="Chế độ hiển thị (⌘1/⌘2/⌘3)" onClick={e => menuAt(e.currentTarget, (['standard', 'focus', 'developer'] as const).map(m => ({ label: t(m), hint: { standard: 'Đủ 3 cột', focus: 'Chỉ khung chat', developer: 'Thêm panel kỹ thuật' }[m], checked: ui.mode === m, onClick: () => { setUI({ mode: m, ...(m !== 'focus' ? { leftOpen: true } : {}) }); call('settings.set', 'devMode', m === 'developer'); } })))}><Icon n={ui.mode === 'focus' ? 'focus' : ui.mode === 'developer' ? 'terminal' : 'layers'} s={14} /><span className="lbl">{t(ui.mode)}</span><Icon n="chevD" s={12} /></button>
      <button className="acct-pill" data-tour="acct" onClick={e => menuAt(e.currentTarget, [
        ...(['claude', 'codex'] as const).flatMap(p => [{ label: p === 'claude' ? 'Claude Code' : 'Codex', header: true },
          ...accounts.filter(a => a.provider === p).map(a => ({ label: `${a.label}${a.email ? ' · ' + a.email : ''}`, checked: a.id === activeAccountId(p), onClick: () => selectAccount(p, a.id) }))]),
        { sep: true, label: '' }, { label: 'Quản lý tài khoản…', icon: 'user', onClick: () => set({ page: 'settings' }) },
      ])}>{cur ? <><ProvBadge p={cur.provider} s={15} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cur.label}</span></> : 'Tài khoản'}<Icon n="chevD" s={13} /></button>
      <button className="iconbtn" data-tour="bell" title={t('notifications')} onClick={e => menuAt(e.currentTarget, [
        { label: t('notifications'), header: true },
        ...(notifs.length ? notifs.slice(0, 15).map(n => ({ label: `${n.read ? '' : '● '}${n.title}${n.body ? ' — ' + n.body.slice(0, 60) : ''}`, onClick: () => { call('notifications.read', n.id); if (n.ref) set({ page: 'chat' }), import('../state').then(m => m.openConv(n.ref)); } })) : [{ label: t('empty'), onClick: () => {} }]),
        { sep: true, label: '' }, { label: t('markAllRead'), onClick: () => call('notifications.read') }, { label: 'Xoá tất cả', onClick: () => call('notifications.clear') },
      ])}><Icon n="bell" />{unread > 0 && <span className="badge">{unread}</span>}</button>
      {<button className={`iconbtn ${page === 'settings' ? 'on' : ''}`} title={t('settings')} onClick={() => set({ page: 'settings' })}><Icon n="gear" /></button>}
    </div>
  );
}
function Logo() { return <img src={logoUrl} width={30} height={30} alt="" draggable={false} style={{ objectFit: 'contain', filter: 'drop-shadow(0 0 6px rgba(90,110,255,.45))' }} />; }

export function StatusBar() {
  const info = useStore(s => s.info); const accounts = useStore(s => s.accounts); const running = useStore(s => s.running); const ui = useStore(s => s.ui);
  const st = (p: 'claude' | 'codex') => { const cli = info?.[p]; const a = accounts.find(x => x.id === activeAccountId(p)); if (!cli) return ['', 'đang kiểm tra']; if (!cli.path) return ['err', 'chưa cài']; if (a?.auth_state === 'ok') return ['ok', 'Kết nối']; if (a?.auth_state === 'logged_out') return ['warn', 'chưa đăng nhập']; return ['', cli.version?.split(' ')[0] || '']; };
  const [c1, l1] = st('claude'); const [c2, l2] = st('codex');
  return (
    <div className="statusbar">
      <span style={{ display: 'flex', gap: 6, alignItems: 'center' }} title={info?.claude?.path || ''}><span className={`dot ${c1}`} />Claude Code: {l1}</span>
      <span style={{ display: 'flex', gap: 6, alignItems: 'center' }} title={info?.codex?.path || ''}><span className={`dot ${c2}`} />Codex: {l2}</span>
      {running > 0 && <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><span className="dot run" />{running} phiên đang chạy</span>}
      <span className="spacer" />
      <span>Local CLI</span><span>{shortPath(info?.dataDir)}</span>
      <button className="iconbtn" style={{ width: 20, height: 20 }} title="Sidebar trái (⌘B)" onClick={() => setUI({ leftOpen: !ui.leftOpen, mode: ui.mode === 'focus' ? 'standard' : ui.mode })}><Icon n="sidebar" s={13} /></button>
      <button className="iconbtn" style={{ width: 20, height: 20 }} title="Sidebar phải (⌥⌘B)" onClick={() => setUI({ rightOpen: !ui.rightOpen, mode: ui.mode === 'focus' ? 'standard' : ui.mode })}><Icon n="sidebarR" s={13} /></button>
    </div>
  );
}

// ---- Developer Mode panel: raw events, tool calls, diffs, files, environment, terminal ----
export function DevPanel() {
  const ui = useStore(s => s.ui); const activeId = useStore(s => s.activeId); const d = useStore(s => (s.activeId ? s.data[s.activeId] : null)); const info = useStore(s => s.info);
  const [tab, setTab] = useState<'events' | 'tools' | 'diff' | 'files' | 'env' | 'terminal'>('tools');
  const [raw, setRaw] = useState<any[]>([]); const [files, setFiles] = useState<any[]>([]); const [dir, setDir] = useState<string | null>(null);
  const [out, setOut] = useState(''); const [cmd, setCmd] = useState(''); const [proc, setProc] = useState<string | null>(null); const outRef = useRef<HTMLDivElement>(null);
  const cwd = d?.conv.cwd || info?.dataDir || '/';
  useEffect(() => { let live = true; if (tab === 'events' && activeId) call('dev.raw', activeId).then(r => live && setRaw(r)); return () => { live = false; }; }, [tab, activeId, d?.items.length]);
  useEffect(() => { if (tab === 'files') call('file.list', dir || cwd).then(setFiles).catch(e => setFiles([{ name: e.message, path: '', dir: false }])); }, [tab, dir, cwd]);
  useEffect(() => onEvent((ch, p) => { if (ch === 'dev:out' && p.key === proc) { setOut(o => (o + p.text).slice(-200000)); if (p.done) setProc(null); } }), [proc]);
  useEffect(() => { outRef.current?.scrollTo(0, 1e9); }, [out]);
  const tools = (d?.items || []).filter(i => i.kind === 'tool');
  const diffs = tools.flatMap(i => (i.tool?.files || []).filter(f => f.diff).map(f => ({ ...f, status: i.tool?.status })));
  return (
    <div className="devpanel" style={{ height: ui.devH }}>
      <Resizer side="dev" />
      <div className="devtabs">
        {(['tools', 'events', 'diff', 'files', 'env', 'terminal'] as const).map(k => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{{ tools: `Tool calls (${tools.length})`, events: 'Raw events', diff: `Diff (${diffs.length})`, files: 'Workspace', env: 'Môi trường', terminal: 'Terminal' }[k]}</button>)}
        <span className="spacer" /><button onClick={() => call('dev.logPath').then((p: string) => call('clipboard.write', p))}>Chép đường dẫn log</button>
      </div>
      {tab === 'tools' && <div className="devbody selectable">{tools.map(i => `[${i.tool!.status}] ${i.tool!.name} ${JSON.stringify(i.tool!.input)?.slice(0, 600)}\n${i.tool!.output ? '  → ' + i.tool!.output.slice(0, 1500).replace(/\n/g, '\n    ') + '\n' : ''}`).join('\n') || 'Chưa có tool call.'}</div>}
      {tab === 'events' && <div className="devbody selectable">{raw.length ? raw.slice(-300).map(r => `${new Date(r.ts).toLocaleTimeString()} ${r.dir} ${JSON.stringify(r.data).slice(0, 1200)}`).join('\n') : 'Chưa có sự kiện (sự kiện được ghi khi phiên chạy trong lần mở app này).'}</div>}
      {tab === 'diff' && <div className="devbody selectable diff">{diffs.map((f, i) => <div key={i}><b>{f.path}</b> [{f.status}]{'\n'}{f.diff!.split('\n').map((l, j) => <span key={j} className={l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : ''}>{l + '\n'}</span>)}{'\n'}</div>)}{!diffs.length && 'Chưa có thay đổi file.'}</div>}
      {tab === 'files' && <div className="devbody">
        <div className="muted" style={{ marginBottom: 6 }}>{dir || cwd} {dir && <button className="ghost sm" onClick={() => setDir(dir.split('/').slice(0, -1).join('/') || '/')}>↑</button>} <button className="ghost sm" onClick={() => call('dev.openTerminal', dir || cwd)}>Mở Terminal.app</button></div>
        {files.map(f => <div key={f.path} style={{ cursor: 'pointer' }} onClick={() => f.dir ? setDir(f.path) : call('file.open', f.path).catch(toastErr)}>{f.dir ? '📁' : '·'} {f.name}</div>)}
      </div>}
      {tab === 'env' && <div className="devbody selectable">{JSON.stringify({ app: info?.version, electron: info?.electron, node: info?.node, platform: info?.platform, dataDir: info?.dataDir, db: info?.dbFile, claude: info?.claude, codex: info?.codex, conversation: d ? { id: d.conv.id, provider: d.conv.provider, session: d.conv.session_id, cwd: d.conv.cwd, account: d.conv.account_id, model: d.conv.model, permission: d.conv.permission_mode } : null }, null, 2)}</div>}
      {tab === 'terminal' && <>
        <div className="devbody selectable" ref={outRef}>{out || `Shell runner (login shell của bạn) tại ${cwd}. Lệnh chạy đúng như bạn gõ — không qua agent.\n`}</div>
        <div className="term-in"><input className="input mono" placeholder="Lệnh shell, Enter để chạy…" value={cmd} onChange={e => setCmd(e.target.value)} onKeyDown={async e => { if (e.key === 'Enter' && cmd.trim() && !proc) { setOut(o => o + `\n$ ${cmd}\n`); setProc(await call('dev.exec', `dx_${Date.now()}`, cwd, cmd)); setCmd(''); } }} />
          {proc ? <button className="ghost sm danger" onClick={() => call('dev.kill', proc)}>Ctrl-C</button> : <button className="ghost sm" onClick={() => setOut('')}>Xoá</button>}</div>
      </>}
    </div>
  );
}
