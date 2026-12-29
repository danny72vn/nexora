import { useEffect, useState } from 'react';
import { call } from '../api';
import { HelpBtn } from '../components/Help';
import { useStore, setUI } from '../state';
import { Icon, ProvBadge } from '../components/Icon';
import { askText, fmtDate, fmtSize, Modal, shortPath, Toggle, toast, toastErr, showMenu } from '../components/ui';
import { usageStatus } from '../components/Quota';
import { LANGS } from '../i18nDom';
import { openHello, U } from '../components/Nexo';
import { AddAccountModal, AccountActions, ProviderModal, accountMenu, dupOf, switchLogin } from './Monitor';
import { useCloud, openCommunity } from './Community';
import { Avatar, AdminTag } from '../components/CloudUi';
import { set as setPage } from '../state';

export function SettingsPage() {
  const [tab, setTab] = useState<'accounts' | 'cli' | 'appearance' | 'notifications' | 'data'>('accounts');
  return (
    <div className="page">
      <h2>Cài đặt <HelpBtn id="settings" /></h2><div className="sub">Mọi dữ liệu NEXORA nằm trên máy này. Cấu hình gốc của Claude Code và Codex không bị NEXORA sửa.</div>
      <div className="seg" style={{ marginBottom: 16 }}>
        {(['accounts', 'cli', 'appearance', 'notifications', 'data'] as const).map(k => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{{ accounts: 'Tài khoản', cli: 'Claude Code & Codex', appearance: 'Giao diện', notifications: 'Thông báo', data: 'Dữ liệu & Backup' }[k]}</button>)}
      </div>
      {tab === 'accounts' && <Accounts />}
      {tab === 'cli' && <Cli />}
      {tab === 'appearance' && <Appearance />}
      {tab === 'notifications' && <Notifs />}
      {tab === 'data' && <Data />}
      <div className="muted small" style={{ marginTop: 28 }}>NEXORA — AI Workspace & Monitor · <span>Tác giả</span>: <span className="notr">Hoang Duc Anh (Danny) · anhhd72@gmail.com</span></div>
    </div>
  );
}

function NexoraAccount() {
  const st = useCloud(); const me = st?.me; if (!me) return null;
  const go = (k: 'chat' | 'friends' | 'admin') => { setPage({ page: 'community' }); setTimeout(() => openCommunity({ k } as any)); };
  return (
    <div className="hcard nx-acc">
      <Avatar src={me.avatar} name={me.name} size={52} admin={me.admin} />
      <div className="nx-acc-m"><b className="notr">{me.name}{me.admin && <AdminTag />}</b><span className="muted notr">{me.email}</span><small className="muted">Tài khoản NEXORA (đăng nhập Google) — dùng cho Cộng đồng, bạn bè, tin nhắn. Khác với tài khoản Claude/Codex bên dưới.</small></div>
      <span className="spacer" />
      <button className="ghost sm" onClick={() => go('chat')}><Icon n="chat" s={13} />Cộng đồng</button>
      <button className="ghost sm" onClick={() => go('friends')}><Icon n="users" s={13} />Bạn bè</button>
      {me.admin && <button className="ghost sm" onClick={() => go('admin')}><Icon n="shield" s={13} />Bảng admin</button>}
      <button className="ghost sm danger" onClick={async () => { if (confirm('Đăng xuất khỏi NEXORA?')) { await call('cloud.signOut'); location.reload(); } }}>Đăng xuất</button>
    </div>
  );
}

function Accounts() {
  const accounts = useStore(s => s.accounts); const providers = useStore(s => s.providers);
  const [add, setAdd] = useState(false); const [prov, setProv] = useState<any>(null); const [iso, setIso] = useState<any>(null); const [checking, setChecking] = useState(false);
  return (
    <>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button className="ghost" onClick={() => setAdd(true)}><Icon n="plus" s={14} />Thêm tài khoản</button>
        <button className="ghost" onClick={() => setProv({})}><Icon n="plus" s={14} />Thêm nền tảng mới</button>
        <button className="ghost" disabled={checking} onClick={async () => { setChecking(true); try { setIso(await call('accounts.isolation')); } catch (e) { toastErr(e); } finally { setChecking(false); } }}><Icon n="shield" s={14} />{checking ? 'Đang kiểm tra…' : 'Kiểm tra cách ly tài khoản'}</button>
      </div>
      <table className="table"><thead><tr><th>Tài khoản</th><th>Nền tảng</th><th>Email / gói</th><th>Nhóm</th><th>Trạng thái</th><th>Hồ sơ</th><th></th></tr></thead><tbody>
        {accounts.map(a => { const st = usageStatus(a); const p = providers.find((x: any) => x.id === a.provider); return (
          <tr key={a.id}>
            <td><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: a.color || p?.color, marginRight: 6 }} /><b>{a.label}</b>{a.is_default ? <span className="chip" style={{ marginLeft: 6, height: 18 }}>mặc định</span> : null}</td>
            <td><ProvBadge p={a.provider} s={14} /> {p?.name}</td>
            <td className="small">{a.email || '—'}<div className="muted">{a.plan || ''}</div></td>
            <td>{a.grp === 'work' ? 'Công ty' : 'Cá nhân'}</td>
            <td><span className={`chip ${st.tone}`}>{st.label}</span>{(() => { const d = dupOf(a, accounts); return d ? <div className="acc-dup" title="Hai hồ sơ đăng nhập cùng một tài khoản: hạn mức và lịch sử là một, không độc lập. Bấm Đổi tài khoản ở một trong hai để đăng nhập đúng tài khoản.">⚠ Trùng với {d.label}</div> : null; })()}<div className="muted small">{a.auth_checked_at ? fmtDate(a.auth_checked_at) : ''}</div></td>
            <td className="mono small" title={a.config_dir_effective || ''}>{a.config_dir_effective ? shortPath(a.config_dir_effective) : '—'}</td>
            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
              {(a.provider === 'claude' || a.provider === 'codex') && <button className="ghost sm" onClick={() => call('accounts.checkAuth', a.id).then(r => toast(`${r.label}: ${r.auth_state}`)).catch(toastErr)}>Kiểm tra</button>}{' '}
              {(a.provider === 'claude' || a.provider === 'codex') && a.auth_state === 'not_installed' && <button className="btn-primary sm" onClick={() => call('shell.openExternal', a.provider === 'claude' ? 'https://docs.claude.com/en/docs/claude-code/setup' : 'https://github.com/openai/codex')}>Hướng dẫn cài</button>}
              {(a.provider === 'claude' || a.provider === 'codex') && a.auth_state !== 'ok' && a.auth_state !== 'not_installed' && <button className="ghost sm" onClick={() => call('accounts.openLogin', a.id).catch(toastErr)}>Đăng nhập</button>}{' '}
              {(a.provider === 'claude' || a.provider === 'codex') && a.auth_state === 'ok' && <button className={dupOf(a, accounts) ? 'btn-primary sm' : 'ghost sm'} onClick={() => switchLogin(a)}>Đổi tài khoản</button>}{' '}
              {a.provider !== 'claude' && a.provider !== 'codex' && <AccountActions a={a} p={p} compact />}{' '}
              <button className="iconbtn" onClick={e => showMenu(e, accountMenu(a, p, { editProvider: () => call('providers.custom').then(l => setProv(l.find((x: any) => x.id === p.id))) }))}><Icon n="dots" /></button>
            </td>
          </tr>
        ); })}
      </tbody></table>
      <div className="muted small" style={{ marginTop: 10, lineHeight: 1.6 }}>
        • Tài khoản "Mặc định" dùng thư mục gốc của CLI (~/.claude, ~/.codex) — chính là phiên bạn đang đăng nhập; NEXORA không đăng xuất hay đăng nhập lại.<br />
        • Tài khoản thêm mới có hồ sơ riêng (CLAUDE_CONFIG_DIR / CODEX_HOME) trong thư mục dữ liệu NEXORA: đăng nhập, lịch sử, MCP, plugin, skill tách biệt. Claude Code lưu token trong Keychain theo từng thư mục cấu hình.<br />
        • Chuyển tài khoản trên thanh trên sẽ đổi lịch sử, MCP/plugin, hạn mức và model khả dụng theo tài khoản đó.<br />
        • Kling và nền tảng MCP khác: mỗi tài khoản đăng nhập trong cửa sổ riêng (cookie riêng), nên nhiều tài khoản Kling không dính nhau. Nếu hai tài khoản trong NEXORA đăng nhập cùng một tài khoản thật, NEXORA sẽ báo.<br />
        • Nền tảng chưa có trong danh sách: bấm "Thêm nền tảng mới", sau đó thêm tài khoản cho nền tảng đó.
      </div>
      {add && <AddAccountModal onClose={() => setAdd(false)} />}
      {prov && <ProviderModal init={prov.id ? prov : undefined} onClose={() => setProv(null)} />}
      {iso && <Modal title="Kết quả kiểm tra cách ly" onClose={() => setIso(null)} width={760}>
        <table className="table"><thead><tr><th>Tài khoản</th><th>Thư mục cấu hình</th><th>Xác thực</th><th>Email thực tế</th></tr></thead><tbody>
          {iso.results.map((r: any) => <tr key={r.id}><td>{r.label}</td><td className="mono small">{shortPath(r.configDir)}{r.dirExists ? '' : ' (chưa tạo)'}</td><td>{r.auth}</td><td>{r.email || '—'}</td></tr>)}
        </tbody></table>
        <div style={{ marginTop: 10 }}>{iso.warnings.map((w: string, i: number) => <div key={i} className={`notice ${i < iso.warnings.length - 1 ? 'err' : ''}`} style={{ marginLeft: 0, marginBottom: 6 }}>{w}</div>)}</div>
      </Modal>}
    </>
  );
}

function Cli() {
  const [info, setInfo] = useState<any>(null);
  useEffect(() => { call('cli.detect', false).then(setInfo); }, []);
  const row = (name: 'claude' | 'codex') => { const c = info?.[name]; return (
    <div className="acard" key={name}>
      <div className="top"><ProvBadge p={name} s={24} /><div style={{ flex: 1 }}><div className="name">{name === 'claude' ? 'Claude Code' : 'Codex CLI'}</div><div className="em">{c ? (c.path ? `${c.version || 'không đọc được phiên bản'}` : 'Không tìm thấy trên máy') : 'Đang kiểm tra…'}</div></div>
        <span className={`chip ${c?.path ? 'ok' : 'err'}`}>{c?.path ? 'Đã phát hiện' : 'Chưa cài'}</span></div>
      {c && <div className="kv small"><span className="k">Executable</span><span className="v mono" title={c.path}>{c.path || '—'}</span><span className="k">Nguồn</span><span className="v">{{ manual: 'Chọn thủ công', path: 'PATH (login shell)', known: 'Vị trí cài phổ biến', none: '—' }[c.source as string]}</span>
        {c.candidates?.length > 1 && <><span className="k">Khác</span><span className="v mono">{c.candidates.join(', ')}</span></>}{c.error && <><span className="k">Lỗi</span><span className="v" style={{ color: 'var(--err)' }}>{c.error}</span></>}</div>}
      <div style={{ display: 'flex', gap: 6 }}>
        <button className="ghost sm" onClick={async () => setInfo({ ...info, [name]: await call('cli.setPath', name, null) })}>Phát hiện lại</button>
        <button className="ghost sm" onClick={async () => { const p = await askText(`Đường dẫn executable ${name}`, c?.path || ''); if (p) setInfo({ ...info, [name]: await call('cli.setPath', name, p) }); }}>Chọn thủ công</button>
        {!c?.path && <button className="ghost sm" onClick={() => call('shell.openExternal', name === 'claude' ? 'https://docs.claude.com/en/docs/claude-code/setup' : 'https://github.com/openai/codex')}>Hướng dẫn cài</button>}
      </div>
    </div>
  ); };
  return (
    <>
      <div className="grid">{row('claude')}{row('codex')}</div>
      <div className="section-h">Cơ chế kết nối</div>
      <div className="muted small" style={{ lineHeight: 1.7 }}>
        • Claude Code: Claude Agent SDK chính thức, chạy chính file <span className="mono">claude</span> đã cài với hồ sơ của tài khoản (stream-json, tool calls, approval, resume). Biến ANTHROPIC_API_KEY bị loại khỏi môi trường để luôn dùng gói đăng ký — không phát sinh phí API.<br />
        • Codex: <span className="mono">codex app-server</span> (JSON-RPC, cùng giao thức của Codex Desktop/IDE): thread, turn, streaming, approval, hạn mức.<br />
        • Không tự cài lại, không tự đăng xuất, không mở trang tải khi CLI đã sẵn sàng.
      </div>
      <DefaultCwd />
    </>
  );
}
function DefaultCwd() {
  const [d, setD] = useState<string | null>(null);
  useEffect(() => { call('settings.get', 'defaultCwd', null).then(setD); }, []);
  return <><div className="section-h">Workspace mặc định cho cuộc trò chuyện mới</div><div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className="mono">{d || '~ (thư mục home)'}</span><button className="ghost sm" onClick={async () => { const p = await call('dialog.pickFolder'); if (p) { await call('settings.set', 'defaultCwd', p); setD(p); } }}>Chọn…</button></div></>;
}

function Appearance() {
  const ui = useStore(s => s.ui);
  const [iv, setIv] = useState(15);
  useEffect(() => { call('settings.get', 'usageIntervalMin', 15).then(setIv); }, []);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 560 }}>
      <div className="field"><label>Giao diện</label><div className="seg">{(['dark', 'light', 'system'] as const).map(t => <button key={t} className={ui.theme === t ? 'on' : ''} onClick={() => setUI({ theme: t })}>{{ dark: 'Tối', light: 'Sáng', system: 'Theo hệ thống' }[t]}</button>)}</div></div>
      <div className="field"><label>Ngôn ngữ</label><div className="seg notr">{LANGS.map(l => <button key={l.v} className={ui.lang === l.v ? 'on' : ''} onClick={() => setUI({ lang: l.v })}>{l.l}</button>)}</div></div>
      <div className="field"><label>Chế độ hiển thị</label><div className="seg">{(['standard', 'focus', 'developer'] as const).map(m => <button key={m} className={ui.mode === m ? 'on' : ''} onClick={() => { setUI({ mode: m }); call('settings.set', 'devMode', m === 'developer'); }}>{m}</button>)}</div></div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Toggle on={ui.rightOpen} onChange={v => setUI({ rightOpen: v })} />Hiện sidebar phải</div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Toggle on={!ui.introOff} onChange={v => setUI({ introOff: !v })} />Hiệu ứng logo khi mở app</div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Toggle on={!ui.mascotOff} onChange={v => setUI({ mascotOff: !v, mascotPos: null })} />Linh vật Nexo (gợi ý & hướng dẫn)</div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>Nexo đang gọi bạn là <b>{U()}</b><button className="ghost sm" onClick={openHello}>Đổi tên / cách gọi</button></div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Toggle on={!ui.nexoQuiet} onChange={v => setUI({ nexoQuiet: !v })} />Nexo thỉnh thoảng hỏi thăm & nhắc việc (giờ ăn, nghỉ giải lao, việc dở, hạn mức thấp, chờ duyệt)</div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Toggle on={!ui.nexoMute} onChange={v => setUI({ nexoMute: !v })} />Nexo đọc to câu trả lời (giọng Linh của macOS)</div>
      <div className="field"><label>Nhắc nghỉ ngơi khi làm liên tục (uống nước, vươn vai, nghỉ mắt…)</label><div className="seg">{[0, 30, 45, 50, 60, 90].map(m => <button key={m} className={(ui.nexoBreakMin ?? 50) === m ? 'on' : ''} onClick={() => setUI({ nexoBreakMin: m })}>{m ? `${m} phút` : 'Tắt'}</button>)}</div></div>
      <div className="field"><label>Chu kỳ đồng bộ hạn mức (phút, áp dụng sau khi khởi động lại) — mỗi lần đồng bộ Claude Code mở một phiên kiểm tra ngắn, không gửi prompt</label><input className="input" type="number" min={5} max={120} value={iv} onChange={e => { const v = Math.max(5, Number(e.target.value) || 15); setIv(v); call('settings.set', 'usageIntervalMin', v); }} style={{ width: 100 }} /></div>
      <button className="ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setUI({ leftW: 248, rightW: 232, devH: 260, collapsed: {} })}>Khôi phục kích thước panel mặc định</button>
    </div>
  );
}

function Notifs() {
  const [p, setP] = useState<Record<string, boolean> | null>(null);
  useEffect(() => { call('notifications.prefs').then(setP); }, []);
  if (!p) return null;
  const L: Record<string, string> = { task_done: 'Claude Code / Codex hoàn thành nhiệm vụ', approval: 'Agent cần phê duyệt', quota_low: 'Hạn mức sắp hết (còn ≤ 15%)', quota_reset: 'Hạn mức được reset', disconnected: 'Tài khoản mất kết nối', mcp_error: 'Plugin hoặc MCP gặp lỗi', renewal: 'Gói đăng ký sắp gia hạn' };
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>{Object.keys(L).map(k => <div key={k} style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Toggle on={p[k] !== false} onChange={v => { const n = { ...p, [k]: v }; setP(n); call('settings.set', 'notifications', n); }} />{L[k]}</div>)}</div>;
}

function Data() {
  const info = useStore(s => s.info);
  const [b, setB] = useState<any[]>([]); const [ok, setOk] = useState<boolean | null>(null);
  const load = () => call('data.backups').then(setB);
  useEffect(() => { load(); call('data.integrity').then(setOk); }, []);
  return (
    <>
      <div className="kv" style={{ gridTemplateColumns: '140px 1fr', maxWidth: 760 }}>
        <span className="k">Thư mục dữ liệu</span><span className="v mono">{info?.dataDir}</span>
        <span className="k">Database</span><span className="v mono">{info?.dbFile}</span>
        <span className="k">Toàn vẹn</span><span className="v">{ok == null ? '…' : ok ? <span style={{ color: 'var(--ok)' }}>OK (PRAGMA quick_check)</span> : <span style={{ color: 'var(--err)' }}>Lỗi — hãy khôi phục từ backup</span>}</span>
      </div>
      <div style={{ display: 'flex', gap: 8, margin: '14px 0' }}>
        <button className="ghost" onClick={() => call('data.backup').then(() => { toast('Đã tạo backup'); load(); }).catch(toastErr)}><Icon n="db" s={14} />Backup ngay</button>
        <button className="ghost" onClick={() => call('data.export').then(p => p && toast('Đã xuất ' + p)).catch(toastErr)}>Xuất JSON</button>
        <button className="ghost" onClick={() => call('data.openDir')}>Mở thư mục dữ liệu</button>
        <button className="ghost" onClick={() => call('history.reindex').then(() => toast('Đã quét lại lịch sử CLI'))}>Quét lại lịch sử CLI</button>
      </div>
      <div className="section-h">Bản backup (tự động mỗi ngày, giữ 15 bản)</div>
      <table className="table"><tbody>{b.map(x => <tr key={x.file}><td className="mono small">{x.name}</td><td className="muted">{fmtSize(x.size)}</td><td className="muted">{fmtDate(x.mtime)}</td><td style={{ textAlign: 'right' }}><button className="ghost sm" onClick={() => call('data.restore', x.file).catch(toastErr)}>Khôi phục</button></td></tr>)}{!b.length && <tr><td className="muted">Chưa có backup.</td></tr>}</tbody></table>
    </>
  );
}
