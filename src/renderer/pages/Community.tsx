// Sign-in gate + Community page. Backed by NEXORA's Supabase project (see cloud/SETUP.md).
// If the project isn't configured yet the gate stays off and the Community page explains how to turn it on.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { call, onEvent } from '../api';
import { Icon } from '../components/Icon';
import { toast, toastErr, relTime, menuAt, showMenu, Modal, fmtSize } from '../components/ui';
import { Avatar, AdminTag, Body, Composer, Files, uploadAll, useSigned, errText, telegramLink, type FileRef } from '../components/CloudUi';
import markUrl from '../assets/mark.png';
import { useStore, accountsFor, getState, setUI } from '../state';
import { nexoAccId } from '../components/Nexo';

export type Me = { id: string; email: string; name: string; avatar: string | null; admin: boolean };
type St = { configured: boolean; me: Me | null } | null;

let cur: St = null; const subs = new Set<(s: St) => void>();
const put = (s: St) => { cur = s; subs.forEach(f => f(s)); };
export function loadCloud() { return call('cloud.status').then(put).catch(() => put({ configured: false, me: null })); }
onEvent((ch, p) => { if (ch === 'cloud:auth') put({ configured: true, me: p ? { ...p, admin: p.admin || !!cur?.me?.admin } : null }); });
export function useCloud() {
  const [s, setS] = useState<St>(cur);
  useEffect(() => { subs.add(setS); if (!cur) loadCloud(); return () => { subs.delete(setS); }; }, []);
  return s;
}

/** Full-window sign-in screen shown before the app when the cloud is configured and nobody is signed in. */
export function LoginGate() {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try { const me = await call('cloud.signIn'); put({ configured: true, me }); toast(`Chào ${me.name}!`); }
    catch (e: any) { setErr(String(e?.message || e).replace(/^Error invoking remote method[^:]*: (Error: )?/, '')); }
    finally { setBusy(false); }
  };
  return (
    <div className="login">
      <div className="intro-grid" /><div className="intro-glow" />
      <div className="login-card">
        <div className="hhero-logo login-logo">
          <svg className="intro-rings" viewBox="0 0 300 300">
            <defs><linearGradient id="rg" x1="0" x2="1"><stop offset="0" stopColor="#6b8cff" /><stop offset="1" stopColor="#c86bff" /></linearGradient></defs>
            <circle cx="150" cy="150" r="138" className="r1" /><circle cx="150" cy="150" r="118" className="r2" /><circle cx="150" cy="150" r="98" className="r3" />
            {Array.from({ length: 24 }).map((_, i) => <line key={i} x1="150" y1="6" x2="150" y2={i % 6 ? 14 : 22} className="tick" transform={`rotate(${i * 15} 150 150)`} />)}
          </svg>
          <img src={markUrl} draggable={false} /><div className="intro-scan" />
        </div>
        <div className="hhero-name login-name">NEXORA</div>
        <div className="login-sub">AI Workspace &amp; Monitor</div>
        <button className="login-btn" disabled={busy} onClick={go}>
          <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
          {busy ? 'Đang chờ đăng nhập trên trình duyệt…' : 'Đăng nhập bằng Google'}
        </button>
        {busy && <button className="linkbtn small" onClick={() => { call('cloud.cancel'); setBusy(false); }}>Huỷ</button>}
        {!busy && <button className="login-guest" onClick={() => { setUI({ guest: true }); toast('Đang dùng chế độ khách — muốn trò chuyện với mọi người thì đăng nhập Google sau nhé.'); }}>Dùng với tư cách khách</button>}
        {err && <div className="login-err">{err}</div>}
        <div className="login-note">Trình duyệt mặc định sẽ mở trang đăng nhập Google — NEXORA không bao giờ thấy mật khẩu của bạn.<br />Khi đăng nhập, NEXORA lưu tên, email, ảnh đại diện và thời điểm dùng app để quản lý người dùng và cộng đồng. Lịch sử chat với AI, file và tài khoản AI vẫn chỉ nằm trên máy bạn.</div>
      </div>
      <div className="intro-by">by Danny</div>
    </div>
  );
}

// ---------- background watch: unread DMs, friend requests, new users (admin) → badges ----------
type Badge = { dm: number; req: number; newUsers: number };
let badge: Badge = { dm: 0, req: 0, newUsers: 0 }; const bsubs = new Set<(b: Badge) => void>();
const setBadge = (p: Partial<Badge>) => { badge = { ...badge, ...p }; bsubs.forEach(f => f(badge)); };
export function useCommunityBadge() { const [b, setB] = useState(badge); useEffect(() => { bsubs.add(setB); return () => { bsubs.delete(setB); }; }, []); return b; }
let watching = false;
export async function refreshBadges() {
  if (!cur?.me) return;
  const [inbox, fr] = await Promise.all([call('cloud.dmInbox').catch(() => []), call('cloud.friends').catch(() => [])]);
  const p: Partial<Badge> = { dm: inbox.reduce((n: number, c: any) => n + c.unread, 0), req: fr.filter((f: any) => f.incoming).length };
  if (cur.me.admin) { const seen = await call('settings.get', 'community.adminSeen', 0); const us = await call('cloud.users').catch(() => []); p.newUsers = us.filter((u: any) => Date.parse(u.created_at) > seen).length; }
  setBadge(p);
}
export function startCommunityWatch() {
  if (watching || !cur?.me) return; watching = true;
  call('cloud.startChat').catch(() => {});
  refreshBadges();
  onEvent((ch, p) => { if (ch === 'cloud:rt' && ['dms', 'friendships', 'profiles'].includes(p?.table)) refreshBadges(); });
}

// ---------- page ----------
type View = { k: 'chat' } | { k: 'forum'; kind: Kind } | { k: 'post'; kind: Kind; id: string } | { k: 'friends' } | { k: 'dm'; other: string } | { k: 'admin' } | { k: 'news' };
type Kind = 'qa' | 'show' | 'idea';
const KIND: Record<Kind, { label: string; icon: string; what: string; add: string; empty: string }> = {
  qa: { label: 'Hỏi đáp', icon: 'info', what: 'Đặt câu hỏi về NEXORA, Claude, Codex, AI… Người hỏi chọn câu trả lời đúng để đánh dấu “Đã giải”.', add: 'Đặt câu hỏi', empty: 'Chưa có câu hỏi nào.' },
  show: { label: 'Khoe thành phẩm', icon: 'image', what: 'Khoe video, ảnh, tool bạn làm bằng AI bằng link (Drive, Behance, YouTube, TikTok, Telegram…) — không tải tệp lên nên không tốn dung lượng. Thả tim và bình luận cho nhau.', add: 'Đăng thành phẩm', empty: 'Chưa ai khoe gì — mở hàng đi!' },
  idea: { label: 'Góp ý app', icon: 'edit', what: 'Đề xuất tính năng hoặc báo lỗi — góp ý được gửi thẳng tới email tác giả. Bấm ▲ để ủng hộ góp ý bạn thấy cần.', add: 'Gửi góp ý', empty: 'Chưa có góp ý nào.' },
};
const IDEA_ST: Record<string, [string, string]> = { open: ['Mới', ''], planned: ['Sẽ làm', 'info'], doing: ['Đang làm', 'warn'], done: ['Đã xong', 'ok'], declined: ['Không làm', 'err'] };
let lastView: View = { k: 'chat' };
export const communityViewK = () => lastView.k;
export const openCommunity = (v: View) => { lastView = v; window.dispatchEvent(new CustomEvent('nexora-community', { detail: v })); window.dispatchEvent(new CustomEvent('community-view', { detail: v.k })); };

export function CommunityPage() {
  const st = useCloud();
  if (!st) return <div className="page muted">Đang tải…</div>;
  if (!st.configured) return <SetupNeeded />;
  if (!st.me) return <GuestWall />;
  return <Hub me={st.me} />;
}

/** Guest mode: everything else in NEXORA works; talking with other people needs a Google sign-in. */
export function GuestWall({ what = 'Cộng đồng' }: { what?: string }) {
  const [busy, setBusy] = useState(false);
  const go = () => { setBusy(true); call('cloud.signIn').then(me => { put({ configured: true, me }); setUI({ guest: false }); toast(`Chào ${me.name}!`); }).catch(toastErr).finally(() => setBusy(false)); };
  return <div className="page"><div className="guest-wall">
    <div className="gw-ic"><Icon n="users" s={26} /></div>
    <b>{what} cần đăng nhập Google</b>
    <p>Bạn đang dùng NEXORA ở chế độ khách. Chat với AI, tài khoản Claude/Codex, MCP, sổ tay, thành phẩm… vẫn dùng bình thường. Chỉ phần nói chuyện với mọi người (Phòng chung, Hỏi đáp, Góp ý, bạn bè, tin nhắn) mới cần đăng nhập để mọi người biết ai đang nói.</p>
    <button className="btn-primary" style={{ padding: '0 18px' }} disabled={busy} onClick={go}>{busy ? 'Đang chờ đăng nhập trên trình duyệt…' : 'Đăng nhập bằng Google'}</button>
    {busy && <button className="linkbtn small" onClick={() => { call('cloud.cancel'); setBusy(false); }}>Huỷ</button>}
  </div></div>;
}

function Hub({ me }: { me: Me }) {
  const [v, setV0] = useState<View>(lastView.k === 'news' ? { k: 'chat' } : lastView); const [mOpen, setMOpen] = useMembersOpen(); const setV = (x: View) => { lastView = x; setV0(x); window.dispatchEvent(new CustomEvent('community-view', { detail: x.k })); };
  const b = useCommunityBadge(); const [inbox, setInbox] = useState<any[]>([]); const [ppl, setPpl] = useState<Record<string, any>>({});
  useEffect(() => { startCommunityWatch(); const f = (e: any) => setV(e.detail); window.addEventListener('nexora-community', f); return () => window.removeEventListener('nexora-community', f); }, []);
  const loadInbox = () => call('cloud.dmInbox').then(async (l: any[]) => { setInbox(l); if (l.length) setPpl(await call('cloud.people', l.map(x => x.other))); }).catch(() => {});
  useEffect(() => { loadInbox(); }, [b.dm]);
  useEffect(() => onEvent((ch, p) => { if (ch === 'cloud:rt' && p?.table === 'dms') loadInbox(); }), []);
  const on = (x: View) => JSON.stringify(x) === JSON.stringify(v) || (x.k === 'forum' && v.k === 'post' && x.kind === v.kind);
  const signOut = async () => { if (!confirm('Đăng xuất khỏi NEXORA?')) return; await call('cloud.signOut'); watching = false; put({ configured: true, me: null }); };
  return (
    <div className="cmx">
      <aside className="cmx-rooms">
        <button className="cmx-me" onClick={e => menuAt(e.currentTarget, [{ label: me.email, header: true }, { label: 'Đăng xuất', icon: 'x', danger: true, onClick: signOut }])}>
          <Avatar src={me.avatar} name={me.name} size={34} admin={me.admin} /><div className="notr"><b>{me.name}{me.admin && <AdminTag />}</b><small>{me.email}</small></div>
        </button>
        <div className="cmx-lh">Trò chuyện</div>
        <button className={`rp-cat ${on({ k: 'chat' }) ? 'on' : ''}`} onClick={() => setV({ k: 'chat' })}><Icon n="chat" s={14} /><span>Phòng chung</span></button>
        <div className="cmx-lh">Diễn đàn</div>
        {(Object.keys(KIND) as Kind[]).map(k => <button key={k} className={`rp-cat ${on({ k: 'forum', kind: k }) ? 'on' : ''}`} onClick={() => setV({ k: 'forum', kind: k })}><Icon n={KIND[k].icon} s={14} /><span>{KIND[k].label}</span></button>)}
        <div className="cmx-lh">Bạn bè</div>
        <button className={`rp-cat ${on({ k: 'friends' }) ? 'on' : ''}`} onClick={() => setV({ k: 'friends' })}><Icon n="users" s={14} /><span>Bạn bè & kết bạn</span>{b.req ? <small className="cmx-badge">{b.req}</small> : null}</button>
        {inbox.map(c => { const p = ppl[c.other]; if (!p) return null; return (
          <button key={c.other} className={`rp-cat cmx-dmi ${v.k === 'dm' && v.other === c.other ? 'on' : ''}`} onClick={() => setV({ k: 'dm', other: c.other })}>
            <Avatar src={p.avatar} name={p.name} size={20} /><span className="notr">{p.name}</span>{c.unread ? <small className="cmx-badge">{c.unread}</small> : null}
          </button>); })}
        {me.admin && <><div className="cmx-lh">Quản trị</div><button className={`rp-cat ${on({ k: 'admin' }) ? 'on' : ''}`} onClick={() => setV({ k: 'admin' })}><Icon n="shield" s={14} /><span>Bảng admin</span>{b.newUsers ? <small className="cmx-badge">{b.newUsers} mới</small> : null}</button></>}
        <span className="spacer" />
        <div className="muted small cmx-foot">Ảnh/tệp lưu trên máy chủ NEXORA (Supabase), không chiếm dung lượng máy bạn.</div>
      </aside>
      {v.k === 'chat' && <Room me={me} onPerson={(id) => personMenu(id, me, setV)} />}
      {v.k === 'chat' && mOpen && <Members me={me} onPerson={(id) => personMenu(id, me, setV)} onClose={() => setMOpen(false)} />}
      {v.k === 'forum' && <Forum me={me} kind={v.kind} open={id => setV({ k: 'post', kind: v.kind, id })} />}
      {v.k === 'post' && <PostView me={me} id={v.id} kind={v.kind} back={() => setV({ k: 'forum', kind: v.kind })} onPerson={(id) => personMenu(id, me, setV)} />}
      {v.k === 'friends' && <Friends me={me} openDm={o => setV({ k: 'dm', other: o })} />}
      {v.k === 'dm' && <Dm me={me} other={v.other} onGone={() => setV({ k: 'friends' })} />}
      {v.k === 'admin' && me.admin && <Admin me={me} />}
    </div>
  );
}

// click on someone's name/avatar → Kết bạn / Nhắn riêng
async function personMenu(id: string, me: Me, setV: (v: View) => void) {
  if (id === me.id) return;
  const [pp, fr] = await Promise.all([call('cloud.people', [id]).catch(() => ({})), call('cloud.friends').catch(() => [])]);
  const p = pp[id]; const f = fr.find((x: any) => x.other === id);
  const pos = { x: (window as any).__lastClick?.x || 300, y: (window as any).__lastClick?.y || 200 };
  showMenu(pos, [
    { label: p?.name || 'Người dùng', header: true },
    ...(f?.status === 'accepted' ? [{ label: 'Nhắn riêng', icon: 'chat', onClick: () => setV({ k: 'dm', other: id }) }]
      : f?.incoming ? [{ label: 'Chấp nhận kết bạn', icon: 'check', onClick: () => call('cloud.acceptFriend', id).then(() => { toast('Đã thành bạn bè'); refreshBadges(); }).catch(toastErr) }]
      : f ? [{ label: 'Đã gửi lời mời kết bạn', icon: 'clock', onClick: () => {} }]
      : [{ label: 'Kết bạn', icon: 'plus', onClick: () => call('cloud.befriend', id).then(s => toast(s === 'accepted' ? 'Đã thành bạn bè' : 'Đã gửi lời mời kết bạn')).catch(toastErr) }]),
  ]);
}
if (typeof window !== 'undefined') window.addEventListener('mousedown', e => { (window as any).__lastClick = { x: e.clientX, y: e.clientY }; }, true);

function useAdmins(ids: string[]) {
  const [m, setM] = useState<Record<string, any>>({});
  useEffect(() => { const need = ids.filter(i => i && !(i in m)); if (need.length) call('cloud.people', [...new Set(need)]).then(r => setM(x => ({ ...x, ...Object.fromEntries(need.map(i => [i, r[i] || null])) }))).catch(() => {}); }, [ids.join(',')]);
  return (id: string) => !!m[id]?.admin;
}

// ---------- Phòng chung ----------
/** Phòng chung side list: everyone in NEXORA, online first (seen in the last 5 minutes). */
// member list is a panel you open from the room header (remembered), not always on screen
let membersOpen = localStorage.getItem('cm.members') === '1'; const msubs = new Set<(v: boolean) => void>();
function useMembersOpen(): [boolean, (v: boolean) => void] {
  const [o, setO] = useState(membersOpen);
  useEffect(() => { msubs.add(setO); return () => { msubs.delete(setO); }; }, []);
  return [o, (v: boolean) => { membersOpen = v; localStorage.setItem('cm.members', v ? '1' : '0'); msubs.forEach(f => f(v)); }];
}
function MembersBtn() {
  const [o, set] = useMembersOpen(); const [n, setN] = useState<number | null>(null);
  useEffect(() => { const f = () => call('cloud.members').then((r: any[]) => setN(r.filter(u => u.last_seen && Date.now() - Date.parse(u.last_seen) < 5 * 60e3).length)).catch(() => {}); f(); const t = setInterval(f, 90e3); return () => clearInterval(t); }, []);
  return <button className={`ghost sm mb-toggle ${o ? 'on' : ''}`} title={o ? 'Ẩn danh sách thành viên' : 'Xem ai đang online'} onClick={() => set(!o)}><Icon n="users" s={13} />Thành viên{n != null && <span className="mb-dot">{Math.max(1, n)} online</span>}</button>;
}
function Members({ me, onPerson, onClose }: { me: Me; onPerson: (id: string) => void; onClose: () => void }) {
  const [rows, setRows] = useState<any[] | null>(null); const [q, setQ] = useState(''); const [, tick] = useState(0);
  useEffect(() => {
    const load = () => call('cloud.members').then(setRows).catch(() => setRows([]));
    load(); const t = setInterval(load, 90e3); const t2 = setInterval(() => tick(x => x + 1), 30e3);
    const off = onEvent((ch, p) => { if (ch === 'cloud:rt' && p?.table === 'profiles') load(); });
    return () => { clearInterval(t); clearInterval(t2); off?.(); };
  }, []);
  const on = (u: any) => u.id === me.id || (u.last_seen && Date.now() - Date.parse(u.last_seen) < 5 * 60e3);
  const list = (rows || []).filter(u => !q || String(u.name || '').toLowerCase().includes(q.toLowerCase()));
  const onl = list.filter(on), off = list.filter(u => !on(u));
  const row = (u: any) => <button key={u.id} className={`mb-u ${on(u) ? 'on' : ''}`} onClick={() => u.id !== me.id && onPerson(u.id)} title={on(u) ? 'Đang online' : u.last_seen ? `Online ${relTime(Date.parse(u.last_seen))}` : 'Chưa online'}>
    <span className="mb-av"><Avatar src={u.avatar} name={u.name} size={28} /><i /></span>
    <span className="mb-n"><b className="notr">{u.name || 'Thành viên'}{u.id === me.id ? ' (bạn)' : ''}</b><small>{on(u) ? 'Đang online' : u.last_seen ? relTime(Date.parse(u.last_seen)) : '—'}</small></span></button>;
  return <aside className="mb-side">
    <div className="mb-h"><b>Thành viên</b><span className="muted small">{rows ? `${onl.length} online · ${rows.length}` : '…'}</span><button className="iconbtn sm" title="Đóng" onClick={onClose}><Icon n="x" s={13} /></button></div>
    <input className="input mb-q" placeholder="Tìm thành viên…" value={q} onChange={e => setQ(e.target.value)} />
    <div className="mb-list">
      {rows === null && <div className="muted small" style={{ padding: 8 }}>Đang tải…</div>}
      {onl.length > 0 && <div className="mb-g">🟢 Đang online — {onl.length}</div>}{onl.map(row)}
      {off.length > 0 && <div className="mb-g">⚪ Offline — {off.length}</div>}{off.map(row)}
    </div>
  </aside>;
}
function Room({ me, onPerson }: { me: Me; onPerson: (id: string) => void }) {
  const [msgs, setMsgs] = useState<any[]>([]); const [loading, setLoading] = useState(true); const [err, setErr] = useState('');
  const list = useRef<HTMLDivElement>(null); const [tg, setTg] = useState<string | null>(null);
  useEffect(() => { telegramLink().then(setTg); }, []);
  const stick = () => requestAnimationFrame(() => { const l = list.current; if (l) l.scrollTop = l.scrollHeight; });
  useEffect(() => { call('cloud.messages', 'chung').then(m => { setMsgs(m); stick(); setTimeout(stick, 400); }).catch(e => setErr(errText(e))).finally(() => setLoading(false)); }, []);
  useEffect(() => onEvent((ch, p) => {
    if (ch === 'cloud:msg' && p?.room === 'chung') { setMsgs(m => (m.some(x => x.id === p.id) ? m : [...m, p])); stick(); }
    if (ch === 'cloud:msgdel') setMsgs(m => m.filter(x => x.id !== p));
  }), []);
  const isAdm = useAdmins(msgs.map(m => m.user_id));
  const more = async () => { if (!msgs.length) return; const older = await call('cloud.messages', 'chung', msgs[0].created_at).catch(() => []); setMsgs(m => [...older, ...m]); };
  return (
    <section className="cmx-main">
      <div className="cmx-h"><b>Phòng chung</b><span className="muted small">Mọi người dùng NEXORA đã đăng nhập đều đọc được. Lịch sự, không đăng thông tin cá nhân hay mã API.</span><MembersBtn />{tg && <button className="ghost sm" title="Video, file nặng gửi trong nhóm Telegram" onClick={() => call('shell.openExternal', tg)}><Icon n="send" s={12} />Nhóm Telegram</button>}</div>
      <div className="cmx-list" ref={list}>
        {msgs.length >= 80 && <button className="linkbtn small cmx-more" onClick={more}>Tải tin cũ hơn</button>}
        {loading && <div className="muted small">Đang tải tin nhắn…</div>}
        {err && <div className="rp-err">{err}</div>}
        {!loading && !err && !msgs.length && <div className="muted cmx-none">Chưa có tin nào — chào mọi người một câu đi! 👋</div>}
        <Msgs items={msgs} me={me} who={m => ({ id: m.user_id, name: m.author_name, avatar: m.author_avatar, admin: isAdm(m.user_id) })} onPerson={onPerson}
          canDel={m => m.user_id === me.id || me.admin} onDel={m => call('cloud.remove', m.id).then(() => setMsgs(x => x.filter(y => y.id !== m.id)))} />
      </div>
      <Composer placeholder="Nhắn vào Phòng chung…" onSend={async (t, f) => { const m = await call('cloud.send', 'chung', t, f); if (m) { setMsgs(x => (x.some(y => y.id === m.id) ? x : [...x, m])); stick(); } }} />
    </section>
  );
}

function Msgs({ items, me, who, onPerson, canDel, onDel }: { items: any[]; me: Me; who: (m: any) => { id: string; name: string; avatar: string | null; admin?: boolean }; onPerson?: (id: string) => void; canDel: (m: any) => boolean; onDel: (m: any) => Promise<any> }) {
  return <>{items.map((m, i) => {
    const w = who(m); const prev = items[i - 1]; const mine = w.id === me.id;
    const cont = !!prev && who(prev).id === w.id && Date.parse(m.created_at) - Date.parse(prev.created_at) < 5 * 60e3;
    const day = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
    return (
      <div key={m.id}>
        {day && <div className="cmx-day"><span>{new Date(m.created_at).toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric' })}</span></div>}
        <div className={`cmx-msg ${mine ? 'me' : ''} ${cont && !day ? 'cont' : ''}`}>
          {!(cont && !day) ? <button className="cmx-avb" onClick={() => onPerson?.(w.id)}><Avatar src={w.avatar} name={w.name} size={32} admin={w.admin} /></button> : <span className="cmx-avs" />}
          <div className="cmx-b">
            {!(cont && !day) && <div className="cmx-n"><button className="cmx-name notr" onClick={() => onPerson?.(w.id)}>{w.name || 'Ẩn danh'}</button>{w.admin && <AdminTag />}<span className="muted small" title={new Date(m.created_at).toLocaleString()}>{new Date(m.created_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span></div>}
            <Body text={m.body} />
            <Files files={m.files} />
          </div>
          {canDel(m) && <button className="iconbtn sm cmx-del" title="Xoá" onClick={() => confirm('Xoá tin nhắn này?') && onDel(m).catch(toastErr)}><Icon n="trash" s={12} /></button>}
        </div>
      </div>);
  })}</>;
}

// ---------- Diễn đàn ----------
function Forum({ me, kind, open }: { me: Me; kind: Kind; open: (id: string) => void }) {
  const K = KIND[kind];
  const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState('');
  const [sort, setSort] = useState<'new' | 'top'>(kind === 'idea' ? 'top' : 'new'); const [status, setStatus] = useState(''); const [q, setQ] = useState(''); const [adding, setAdding] = useState(false);
  const load = () => call('cloud.posts', kind, { sort, status, q: q.trim() || undefined }).then(setRows).catch(e => setErr(errText(e)));
  useEffect(() => { setRows(null); setErr(''); setStatus(''); setSort(kind === 'idea' ? 'top' : 'new'); }, [kind]);
  useEffect(() => { const t = setTimeout(load, q ? 300 : 0); return () => clearTimeout(t); }, [kind, sort, status, q]);
  useEffect(() => onEvent((ch, p) => { if (ch === 'cloud:rt' && p?.table === 'posts' && (p.row?.kind === kind || p.old?.kind === kind || p.type === 'DELETE')) load(); }), [kind, sort, status, q]);
  const vote = async (p: any) => { const r = await call('cloud.vote', p.id, !p.voted).catch(toastErr); if (r) setRows(x => x!.map(y => (y.id === p.id ? { ...y, ...r } : y))); };
  const filters: [string, string][] = kind === 'qa' ? [['', 'Tất cả'], ['unanswered', 'Chưa ai trả lời'], ['open', 'Chưa giải'], ['solved', 'Đã giải']] : kind === 'idea' ? [['', 'Tất cả'], ...Object.entries(IDEA_ST).map(([k, [l]]) => [k, l] as [string, string])] : [];
  return (
    <section className="cmx-main">
      <div className="cmx-h"><b>{K.label}</b><span className="muted small">{K.what}</span><span className="spacer" /><button className="btn-primary cx-addbtn" onClick={() => setAdding(true)}><Icon n="plus" s={13} />{K.add}</button></div>
      <div className="cx-tools">
        <div className="seg">{(['new', 'top'] as const).map(s => <button key={s} className={sort === s ? 'on' : ''} onClick={() => setSort(s)}>{s === 'new' ? 'Mới nhất' : kind === 'show' ? 'Nhiều tim' : 'Nhiều ủng hộ'}</button>)}</div>
        {filters.length > 0 && <div className="seg">{filters.map(([k, l]) => <button key={k} className={status === k ? 'on' : ''} onClick={() => setStatus(k)}>{l}</button>)}</div>}
        <span className="spacer" /><input className="input" style={{ width: 220 }} placeholder="Tìm trong mục này…" value={q} onChange={e => setQ(e.target.value)} />
      </div>
      <div className="cmx-list cx-forum">
        {err && <div className="rp-err">{err}</div>}
        {!rows && !err && <div className="muted small">Đang tải…</div>}
        {rows && !rows.length && <div className="muted cmx-none">{q || status ? 'Không có bài nào khớp.' : K.empty}</div>}
        {rows && kind === 'show' && <div className="cx-gallery">{rows.map(p => <ShowCard key={p.id} p={p} open={() => open(p.id)} vote={() => vote(p)} />)}</div>}
        {rows && kind !== 'show' && rows.map(p => (
          <div key={p.id} className="cx-row" onClick={() => open(p.id)}>
            <button className={`cx-vote ${p.voted ? 'on' : ''}`} title={p.voted ? 'Bỏ ủng hộ' : 'Ủng hộ'} onClick={e => { e.stopPropagation(); vote(p); }}><Icon n="up" s={13} /><b>{p.vote_count}</b></button>
            <div className="cx-row-m">
              <div className="cx-row-t">{p.pinned && <Icon n="pin" s={12} />}<b className="notr">{p.title}</b>
                {kind === 'qa' ? <span className={`chip ${p.status === 'solved' ? 'ok' : ''}`}>{p.status === 'solved' ? '✓ Đã giải' : 'Chưa giải'}</span> : <span className={`chip ${IDEA_ST[p.status]?.[1] || ''}`}>{IDEA_ST[p.status]?.[0] || p.status}</span>}
              </div>
              {p.body && <div className="cx-row-b notr">{p.body.slice(0, 180)}</div>}
              <div className="cx-row-f muted small"><Avatar src={p.author_avatar} name={p.author_name} size={16} /><span className="notr">{p.author_name}</span>· {relTime(Date.parse(p.created_at))}{p.files?.length ? <> · <Icon n="clip" s={11} />{p.files.length}</> : null}</div>
            </div>
            <div className="cx-row-n"><b>{p.reply_count}</b><small>{kind === 'qa' ? 'trả lời' : 'bình luận'}</small></div>
          </div>))}
      </div>
      {adding && <NewPost kind={kind} onClose={() => setAdding(false)} onDone={p => { setAdding(false); setRows(r => [p, ...(r || [])]); open(p.id); }} />}
    </section>
  );
}
function ShowCard({ p, open, vote }: { p: any; open: () => void; vote: () => void }) {
  const cover = (p.files || []).find((f: FileRef) => /^image\//.test(f.type)); const url = useSigned(cover ? [cover.path] : []);
  const img = p.cover || (cover ? url(cover.path) : null);
  return (
    <div className="cx-card" onClick={open}>
      <div className="cx-card-img">{img ? <img src={img} loading="lazy" referrerPolicy="no-referrer" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} /> : <Icon n={p.link ? 'link' : 'file'} s={28} />}
        {p.site && <small className="cx-site notr">{p.site}</small>}{p.files?.length > 1 && <small className="cx-card-n">+{p.files.length - 1}</small>}{p.pinned && <small className="cx-card-pin"><Icon n="pin" s={11} /></small>}</div>
      <div className="cx-card-m"><b className="notr">{p.title}</b>
        <div className="cx-card-f"><Avatar src={p.author_avatar} name={p.author_name} size={18} /><span className="notr muted small">{p.author_name}</span><span className="spacer" />
          <button className={`cx-heart ${p.voted ? 'on' : ''}`} onClick={e => { e.stopPropagation(); vote(); }}><Icon n="heart" s={13} />{p.vote_count}</button><span className="muted small"><Icon n="chat" s={12} /> {p.reply_count}</span></div>
      </div>
    </div>
  );
}
function NewPost({ kind, onClose, onDone }: { kind: Kind; onClose: () => void; onDone: (p: any) => void }) {
  const [title, setTitle] = useState(''); const [link, setLink] = useState(''); const [pv, setPv] = useState<any>(null); const [pvBusy, setPvBusy] = useState(false);
  const show = kind === 'show';
  useEffect(() => {
    if (!show) return; const u = link.trim(); setPv(null);
    if (!/^https?:\/\/\S+\.\S+/.test(u)) return;
    const t = setTimeout(() => { setPvBusy(true); call('cloud.previewLink', u).then(x => { setPv(x); if (!title.trim() && x?.title) setTitle(x.title); }).catch(e => setPv({ err: errText(e) })).finally(() => setPvBusy(false)); }, 500);
    return () => clearTimeout(t);
  }, [link]);
  const note = kind === 'idea' ? null : 'Bài đăng hiện cho mọi người dùng NEXORA đã đăng nhập. Đừng đăng mã API, mật khẩu hay thông tin cá nhân.';
  return (
    <Modal title={KIND[kind].add} onClose={onClose} width={640}>
      <div className="cx-np">
        {show && <label><span>Link thành phẩm</span>
          <input className="input" autoFocus placeholder="Dán link Google Drive, Behance, YouTube, TikTok, Telegram, Facebook…" value={link} onChange={e => setLink(e.target.value)} />
          {(pvBusy || pv) && <div className="cx-lp">{pvBusy ? <><span className="ph">…</span><div><b>Đang xem trước link…</b></div></> : pv?.err ? <div><b>{pv.err}</b></div> : <>
            {pv.image ? <img src={pv.image} referrerPolicy="no-referrer" /> : <span className="ph notr">{pv.site}</span>}
            <div><b className="notr">{pv.title || 'Không lấy được tiêu đề — tự đặt bên dưới'}</b><small className="notr">{pv.site} · {pv.url}</small></div></>}</div>}
        </label>}
        <label><span>{kind === 'qa' ? 'Câu hỏi' : show ? 'Tên thành phẩm' : 'Tiêu đề'}</span>
          <input className="input" autoFocus={!show} maxLength={200} placeholder={kind === 'qa' ? 'Câu hỏi của bạn (ngắn gọn)…' : show ? 'Tên thành phẩm…' : 'Tóm tắt góp ý / lỗi…'} value={title} onChange={e => setTitle(e.target.value)} /></label>
        {kind === 'idea' && <div className="cx-np-mail"><Icon n="mail" s={14} /><span>Góp ý được gửi thẳng tới email tác giả NEXORA và hiện trong mục Góp ý để mọi người ủng hộ.</span></div>}
        <Composer rows={5} sendLabel="Đăng" noFiles={show} allowEmpty={show} footer={note}
          placeholder={kind === 'qa' ? 'Mô tả chi tiết: bạn đang làm gì, lỗi hiện ra sao (dán ảnh chụp màn hình được)…' : show ? 'Kể chút về thành phẩm: làm bằng tool gì, prompt, mất bao lâu…' : 'Bạn muốn NEXORA có thêm gì, hay gặp lỗi ở đâu? (dán ảnh chụp màn hình được)'}
          onSend={async (body, files) => {
            if (show && !link.trim()) throw new Error('Dán link thành phẩm trước đã.');
            if (!show && title.trim().length < 2) throw new Error('Nhập tiêu đề trước đã.');
            const p = await call('cloud.createPost', kind, title, body, files, show ? link.trim() : undefined);
            if (kind === 'idea') toast('Đã gửi góp ý — cảm ơn bạn!');
            onDone(p);
          }} />
      </div>
    </Modal>
  );
}

function PostView({ me, id, kind, back, onPerson }: { me: Me; id: string; kind: Kind; back: () => void; onPerson: (id: string) => void }) {
  const [p, setP] = useState<any>(null); const [err, setErr] = useState(''); const [editing, setEditing] = useState(false);
  const load = () => call('cloud.post', id).then(setP).catch(e => setErr(errText(e)));
  useEffect(() => { setP(null); load(); }, [id]);
  useEffect(() => onEvent((ch, x) => { if (ch === 'cloud:rt' && ((x?.table === 'post_replies' && (x.row?.post_id === id || x.old?.post_id === id)) || (x?.table === 'posts' && (x.row?.id === id)))) load(); }), [id]);
  const isAdm = useAdmins(p ? [p.user_id, ...p.replies.map((r: any) => r.user_id)] : []);
  if (err) return <section className="cmx-main"><div className="cmx-h"><button className="ghost sm" onClick={back}><Icon n="back" s={13} />Quay lại</button></div><div className="rp-err">{err}</div></section>;
  if (!p) return <section className="cmx-main"><div className="muted small" style={{ padding: 20 }}>Đang tải…</div></section>;
  const own = p.user_id === me.id; const canMod = own || me.admin;
  const vote = async () => { const r = await call('cloud.vote', p.id, !p.voted).catch(toastErr); if (r) setP({ ...p, ...r }); };
  const set = (patch: any) => call('cloud.updatePost', p.id, patch).then(x => setP({ ...p, ...x })).catch(toastErr);
  return (
    <section className="cmx-main">
      <div className="cmx-h"><button className="ghost sm" onClick={back}><Icon n="back" s={13} />{KIND[kind].label}</button><span className="spacer" />
        {me.admin && <button className="ghost sm" onClick={() => set({ pinned: !p.pinned })}><Icon n="pin" s={12} />{p.pinned ? 'Bỏ ghim' : 'Ghim'}</button>}
        {me.admin && kind === 'idea' && <button className="ghost sm" onClick={e => menuAt(e.currentTarget, Object.entries(IDEA_ST).map(([k, [l]]) => ({ label: l, checked: p.status === k, onClick: () => set({ status: k }) })))}>Trạng thái: {IDEA_ST[p.status]?.[0]}<Icon n="chevD" s={12} /></button>}
        {own && <button className="ghost sm" onClick={() => setEditing(true)}><Icon n="edit" s={12} />Sửa</button>}
        {canMod && <button className="ghost sm danger" onClick={() => confirm('Xoá bài này cùng mọi trả lời?') && call('cloud.deletePost', p.id).then(back).catch(toastErr)}><Icon n="trash" s={12} />Xoá</button>}
      </div>
      <div className="cmx-list cx-post">
        <div className="cx-post-head">
          <button className={`${kind === 'show' ? 'cx-heart big' : 'cx-vote'} ${p.voted ? 'on' : ''}`} onClick={vote}><Icon n={kind === 'show' ? 'heart' : 'up'} s={15} /><b>{p.vote_count}</b></button>
          <div>
            <h2 className="notr">{p.pinned && <Icon n="pin" s={14} />} {p.title}</h2>
            <div className="cx-row-f muted small"><button className="cmx-avb" onClick={() => onPerson(p.user_id)}><Avatar src={p.author_avatar} name={p.author_name} size={18} admin={isAdm(p.user_id)} /></button><span className="notr">{p.author_name}</span>{isAdm(p.user_id) && <AdminTag />}· {new Date(p.created_at).toLocaleString('vi-VN')}
              {kind === 'qa' && <span className={`chip ${p.status === 'solved' ? 'ok' : ''}`}>{p.status === 'solved' ? '✓ Đã giải' : 'Chưa giải'}</span>}
              {kind === 'idea' && <span className={`chip ${IDEA_ST[p.status]?.[1] || ''}`}>{IDEA_ST[p.status]?.[0]}</span>}</div>
          </div>
        </div>
        {editing ? <EditPost p={p} onDone={x => { setEditing(false); if (x) setP({ ...p, ...x }); }} /> : <div className="cx-post-body">{p.link && <button className="cx-linkcard" onClick={() => call('shell.openExternal', p.link)}>{p.cover && <img src={p.cover} referrerPolicy="no-referrer" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />}<div><b className="notr">Mở trên {p.site || 'web'} ↗</b><small className="notr">{p.link}</small></div></button>}<Body text={p.body} /><Files files={p.files} /></div>}
        <div className="cx-replies-h">{p.replies.length ? `${p.replies.length} ${kind === 'qa' ? 'câu trả lời' : 'bình luận'}` : kind === 'qa' ? 'Chưa có câu trả lời — bạn biết thì giúp một tay nhé.' : 'Chưa có bình luận.'}</div>
        {[...p.replies].sort((a: any, b: any) => (b.accepted ? 1 : 0) - (a.accepted ? 1 : 0)).map((r: any) => (
          <div key={r.id} className={`cx-reply ${r.accepted ? 'acc' : ''}`}>
            <button className="cmx-avb" onClick={() => onPerson(r.user_id)}><Avatar src={r.author_avatar} name={r.author_name} size={28} admin={isAdm(r.user_id)} /></button>
            <div className="cmx-b">
              <div className="cmx-n"><button className="cmx-name notr" onClick={() => onPerson(r.user_id)}>{r.author_name}</button>{isAdm(r.user_id) && <AdminTag />}<span className="muted small">{relTime(Date.parse(r.created_at))}</span>{r.accepted && <span className="chip ok">✓ Câu trả lời đúng</span>}</div>
              <Body text={r.body} /><Files files={r.files} />
              <div className="cx-reply-acts">
                {kind === 'qa' && (own || me.admin) && r.user_id !== p.user_id && <button className="linkbtn small" onClick={() => call('cloud.accept', r.id, !r.accepted).then(load).catch(toastErr)}>{r.accepted ? 'Bỏ chọn' : '✓ Chọn là câu trả lời đúng'}</button>}
                {(r.user_id === me.id || me.admin) && <button className="linkbtn small" onClick={() => confirm('Xoá trả lời này?') && call('cloud.deleteReply', r.id).then(load).catch(toastErr)}>Xoá</button>}
              </div>
            </div>
          </div>))}
      </div>
      <Composer placeholder={kind === 'qa' ? 'Viết câu trả lời…' : 'Viết bình luận…'} onSend={async (t, f) => { const r = await call('cloud.reply', p.id, t, f); if (r) setP((x: any) => ({ ...x, replies: x.replies.some((y: any) => y.id === r.id) ? x.replies : [...x.replies, r], reply_count: x.reply_count + 1 })); }} />
    </section>
  );
}
function EditPost({ p, onDone }: { p: any; onDone: (x: any) => void }) {
  const [t, setT] = useState(p.title); const [b, setB] = useState(p.body);
  return <div className="cx-edit"><input className="input" value={t} maxLength={200} onChange={e => setT(e.target.value)} /><textarea className="input" rows={6} value={b} maxLength={8000} onChange={e => setB(e.target.value)} />
    <div style={{ display: 'flex', gap: 8 }}><button className="btn-primary" style={{ padding: '0 14px' }} onClick={() => call('cloud.updatePost', p.id, { title: t, body: b }).then(onDone).catch(toastErr)}>Lưu</button><button className="ghost" onClick={() => onDone(null)}>Huỷ</button></div></div>;
}

// ---------- Bạn bè ----------
function Friends({ me, openDm }: { me: Me; openDm: (id: string) => void }) {
  const [rows, setRows] = useState<any[] | null>(null); const [term, setTerm] = useState(''); const [found, setFound] = useState<any[] | null>(null); const [busy, setBusy] = useState(false);
  const load = () => call('cloud.friends').then(r => { setRows(r); refreshBadges(); }).catch(toastErr);
  useEffect(() => { load(); }, []);
  useEffect(() => onEvent((ch, p) => { if (ch === 'cloud:rt' && p?.table === 'friendships') load(); }), []);
  useEffect(() => { const t = term.trim(); if (t.length < 2) { setFound(null); return; } setBusy(true); const h = setTimeout(() => call('cloud.findPeople', t).then(setFound).catch(() => setFound([])).finally(() => setBusy(false)), 350); return () => clearTimeout(h); }, [term]);
  const rel = (id: string) => rows?.find(r => r.other === id);
  const act = (fn: Promise<any>, msg: string) => fn.then(() => { toast(msg); load(); }).catch(toastErr);
  const incoming = (rows || []).filter(r => r.incoming); const outgoing = (rows || []).filter(r => r.status === 'pending' && !r.incoming); const friends = (rows || []).filter(r => r.status === 'accepted');
  const Person = ({ p, children }: { p: any; children: ReactNode }) => <div className="cx-person"><Avatar src={p.avatar} name={p.name} size={34} admin={p.admin} /><div><b className="notr">{p.name}</b>{p.admin && <AdminTag />}<small className="muted">{Date.now() - Date.parse(p.last_seen) < 10 * 60e3 ? '● đang online' : `hoạt động ${relTime(Date.parse(p.last_seen))}`}</small></div><span className="spacer" />{children}</div>;
  return (
    <section className="cmx-main">
      <div className="cmx-h"><b>Bạn bè</b><span className="muted small">Kết bạn rồi mới nhắn riêng được. Tin nhắn riêng chỉ 2 người xem được (admin cũng không đọc qua app).</span></div>
      <div className="cmx-list cx-friends">
        <div className="cx-search"><Icon n="search" s={14} /><input className="input" placeholder="Tìm theo tên, hoặc nhập đúng Gmail của bạn bè…" value={term} onChange={e => setTerm(e.target.value)} /></div>
        {found && <div className="cx-group"><div className="cmx-lh">Kết quả tìm</div>
          {busy && <div className="muted small">Đang tìm…</div>}
          {!busy && !found.length && <div className="muted small">Không thấy ai. Người đó cần đăng nhập NEXORA ít nhất 1 lần; tìm bằng Gmail thì phải gõ đúng cả địa chỉ.</div>}
          {found.map(p => { const r = rel(p.id); return <Person key={p.id} p={p}>{r?.status === 'accepted' ? <button className="ghost sm" onClick={() => openDm(p.id)}>Nhắn tin</button> : r?.incoming ? <button className="btn-primary sm" onClick={() => act(call('cloud.acceptFriend', p.id), 'Đã thành bạn bè')}>Chấp nhận</button> : r ? <span className="muted small">Đã gửi lời mời</span> : <button className="btn-primary sm" onClick={() => act(call('cloud.befriend', p.id), 'Đã gửi lời mời kết bạn')}><Icon n="plus" s={12} />Kết bạn</button>}</Person>; })}
        </div>}
        {incoming.length > 0 && <div className="cx-group"><div className="cmx-lh">Lời mời kết bạn ({incoming.length})</div>{incoming.map(r => <Person key={r.other} p={r.person}><button className="btn-primary sm" onClick={() => act(call('cloud.acceptFriend', r.other), 'Đã thành bạn bè')}>Chấp nhận</button><button className="ghost sm" onClick={() => act(call('cloud.unfriend', r.other), 'Đã từ chối')}>Từ chối</button></Person>)}</div>}
        <div className="cx-group"><div className="cmx-lh">Bạn bè ({friends.length})</div>
          {!rows && <div className="muted small">Đang tải…</div>}
          {rows && !friends.length && <div className="muted small">Chưa có bạn nào. Tìm ở ô trên, hoặc bấm vào tên ai đó trong Phòng chung để kết bạn.</div>}
          {friends.map(r => <Person key={r.other} p={r.person}><button className="btn-primary sm" onClick={() => openDm(r.other)}><Icon n="chat" s={12} />Nhắn tin</button><button className="iconbtn" onClick={e => menuAt(e.currentTarget, [{ label: 'Huỷ kết bạn', icon: 'x', danger: true, onClick: () => confirm(`Huỷ kết bạn với ${r.person.name}?`) && act(call('cloud.unfriend', r.other), 'Đã huỷ kết bạn') }])}><Icon n="dots" /></button></Person>)}
        </div>
        {outgoing.length > 0 && <div className="cx-group"><div className="cmx-lh">Đang chờ đồng ý ({outgoing.length})</div>{outgoing.map(r => <Person key={r.other} p={r.person}><button className="ghost sm" onClick={() => act(call('cloud.unfriend', r.other), 'Đã huỷ lời mời')}>Huỷ lời mời</button></Person>)}</div>}
      </div>
    </section>
  );
}

// ---------- Tin nhắn riêng ----------
function Dm({ me, other, onGone }: { me: Me; other: string; onGone: () => void }) {
  const [p, setP] = useState<any>(null); const [msgs, setMsgs] = useState<any[]>([]); const [friend, setFriend] = useState<boolean | null>(null);
  const list = useRef<HTMLDivElement>(null); const stick = () => requestAnimationFrame(() => { const l = list.current; if (l) l.scrollTop = l.scrollHeight; });
  const mark = () => call('cloud.dmRead', other).then(refreshBadges).catch(() => {});
  useEffect(() => {
    setMsgs([]); setP(null);
    call('cloud.people', [other]).then(r => setP(r[other] || null));
    call('cloud.friends').then((f: any[]) => setFriend(f.some(x => x.other === other && x.status === 'accepted'))).catch(() => setFriend(false));
    call('cloud.dmThread', other).then(m => { setMsgs(m); stick(); setTimeout(stick, 400); mark(); }).catch(toastErr);
  }, [other]);
  useEffect(() => onEvent((ch, x) => {
    if (ch !== 'cloud:rt' || x?.table !== 'dms') return;
    const r = x.type === 'DELETE' ? x.old : x.row; if (!r || ![r.a, r.b].includes(other)) return;
    if (x.type === 'INSERT') { setMsgs(m => (m.some(y => y.id === r.id) ? m : [...m, r])); stick(); if (r.sender !== me.id) mark(); }
    if (x.type === 'DELETE') setMsgs(m => m.filter(y => y.id !== r.id));
    if (x.type === 'UPDATE') setMsgs(m => m.map(y => (y.id === r.id ? r : y)));
  }), [other]);
  const lastMineRead = [...msgs].reverse().find(m => m.sender === me.id)?.read_at;
  return (
    <section className="cmx-main">
      <div className="cmx-h">{p ? <><Avatar src={p.avatar} name={p.name} size={26} admin={p.admin} /><b className="notr">{p.name}</b>{p.admin && <AdminTag />}<span className="muted small">{Date.now() - Date.parse(p.last_seen) < 10 * 60e3 ? '● đang online' : `hoạt động ${relTime(Date.parse(p.last_seen))}`}</span></> : <b>Tin nhắn riêng</b>}<span className="spacer" /><span className="muted small"><Icon n="shield" s={12} /> Chỉ 2 người xem được</span></div>
      <div className="cmx-list" ref={list}>
        {msgs.length >= 80 && <button className="linkbtn small cmx-more" onClick={async () => { const o = await call('cloud.dmThread', other, msgs[0].created_at).catch(() => []); setMsgs(m => [...o, ...m]); }}>Tải tin cũ hơn</button>}
        {!msgs.length && <div className="muted cmx-none">Bắt đầu trò chuyện với {p?.name || 'bạn'} 👋</div>}
        <Msgs items={msgs} me={me} who={m => (m.sender === me.id ? { id: me.id, name: me.name, avatar: me.avatar, admin: me.admin } : { id: other, name: p?.name || '…', avatar: p?.avatar || null, admin: p?.admin })}
          canDel={m => m.sender === me.id} onDel={m => call('cloud.dmDelete', m.id).then(() => setMsgs(x => x.filter(y => y.id !== m.id)))} />
        {lastMineRead && msgs[msgs.length - 1]?.sender === me.id && <div className="cx-seen muted small">Đã xem</div>}
      </div>
      {friend === false ? <div className="cx-notfriend muted small">Hai bạn chưa (hoặc không còn) là bạn bè nên không nhắn riêng được. <button className="linkbtn small" onClick={onGone}>Mở Bạn bè</button></div>
        : <Composer placeholder={`Nhắn cho ${p?.name || 'bạn'}…`} onSend={async (t, f) => { const m = await call('cloud.dmSend', other, t, f); if (m) { setMsgs(x => (x.some(y => y.id === m.id) ? x : [...x, m])); stick(); } }} />}
    </section>
  );
}

// ---------- Admin ----------
const FREE = { storage: 1024 ** 3, db: 500 * 1024 ** 2 };
// ---------- Tin tức & bài học AI (RSS công khai, đọc thẳng từ trang gốc) ----------
const NEWS_CATS: [string, string, string][] = [
  ['ai', 'Tin AI', 'Tin mới về mô hình, công cụ AI'],
  ['learn', 'Bài học & cách dùng AI', 'Kinh nghiệm thực tế áp dụng AI vào công việc'],
  ['mkt', 'Marketing & Content', 'AI cho marketing, SEO, viết content, mạng xã hội'],
  ['mmo', 'Kiếm tiền online', 'Creator economy, bán hàng, kinh doanh online với AI'],
  ['code', 'Code & tool', 'Lập trình với AI, agent, Claude Code, Codex, GitHub'],
];
// "Mục tiêu" the reader picks; each matches articles by words in the title/summary
const GOALS: { id: string; label: string; emo: string; re: RegExp }[] = [
  { id: 'video', label: 'Làm video bằng AI', emo: '🎬', re: /video|veo|sora|kling|runway|seedance|dreamina|hailuo|higgsfield|luma|pika|capcut|heygen|avatar|lip ?sync|dựng|clip|phim|motion/i },
  { id: 'social', label: 'YouTube · TikTok · Reels', emo: '📱', re: /youtube|tiktok|reels?|shorts|instagram|facebook|creator|viral|kênh|follower|thuật toán|algorithm|views?/i },
  { id: 'image', label: 'Thiết kế & ảnh AI', emo: '🎨', re: /image|ảnh|midjourney|firefly|ideogram|leonardo|flux|krea|canva|design|thiết kế|photoshop|nano banana|banner|poster|logo/i },
  { id: 'content', label: 'Viết content & kịch bản', emo: '✍️', re: /content|copywrit|writing|viết|kịch bản|script|prompt|caption|blog|newsletter|storytell|hook/i },
  { id: 'mkt', label: 'Marketing & quảng cáo', emo: '📣', re: /marketing|ads?\b|quảng cáo|seo|brand|campaign|funnel|landing|conversion|email|khách hàng|customer|growth/i },
  { id: 'mmo', label: 'Kiếm tiền online / MMO', emo: '💰', re: /kiếm tiền|thu nhập|affiliate|monetiz|income|revenue|side hustle|bán hàng|ecommerce|e-commerce|shopee|tiktok shop|dropship|startup|creator economy|sale|giảm giá|deal/i },
  { id: 'code', label: 'Lập trình & tự động hoá', emo: '💻', re: /code|coding|codex|claude code|cursor|copilot|developer|lập trình|agent|automation|tự động|n8n|zapier|api|mcp|github|vibe cod/i },
  { id: 'tools', label: 'Công cụ & mẹo dùng AI', emo: '🧰', re: /mẹo|tips?|how to|cách|hướng dẫn|guide|tutorial|tài liệu|workflow|quy trình|plugin|extension|tính năng|feature|update|cập nhật/i },
  { id: 'news', label: 'Tin nóng công nghệ', emo: '⚡', re: /openai|anthropic|google|meta|microsoft|nvidia|apple|xai|grok|gpt|claude|gemini|deepseek|qwen|model|mô hình|ra mắt|launch|release|funding|gọi vốn/i },
];
const loadGoals = (): string[] => { try { return JSON.parse(localStorage.getItem('news.goals') || '[]'); } catch { return []; } };
const loadRead = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem('news.read') || '[]')); } catch { return new Set(); } };
const fmtFull = (t: number) => { const d = new Date(t); const p = (n: number) => String(n).padStart(2, '0'); return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const HUE = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const srcName = (s: string) => s.replace(/\s*\((YouTube|Telegram)\)/, '');
function Cover({ i }: { i: any }) {
  const [bad, setBad] = useState(false);
  return <>
    <span className="nw-ph" style={{ background: `linear-gradient(135deg, hsl(${HUE(i.source)} 55% 32%), hsl(${(HUE(i.source) + 50) % 360} 50% 18%))` }}><i className="notr">{srcName(i.source)}</i></span>
    {i.image && !bad && <img src={i.image} loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} />}
    {i.video && <em>▶</em>}
  </>;
}
function Badges({ i }: { i: any }) {
  return <>{i.hot && <span className="nw-b hot" title="Nhiều nguồn cùng đưa tin này / được đọc nhiều">🔥 Hot</span>}
    {i.pick && <span className="nw-b pick" title={`Hợp mục tiêu: ${i.pick}`}>⭐ Nên đọc</span>}
    {i.reads > 0 && <span className="nw-b reads" title="Số người dùng NEXORA đã mở bài này (7 ngày)">👁 {i.reads}</span>}</>;
}
function NwMeta({ i }: { i: any }) {
  return <div className="nw-meta"><span className={`nw-srcc ${i.lang}`}>{srcName(i.source)}</span>{i.tag && <span className="nw-tag notr">{i.tag}</span>}<Badges i={i} />
    {i.date ? <span className="nw-time" title={fmtFull(i.date)}>{fmtFull(i.date)} · {relTime(i.date)}</span> : null}</div>;
}
function Reader({ i, onClose }: { i: any; onClose: () => void }) {
  useEffect(() => { const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [onClose]);
  const paras = String(i.body || i.summary || '').split(/\n+/).map((x: string) => x.trim()).filter(Boolean);
  const site = /t\.me\//.test(i.link) ? 'Telegram' : /youtube\.com|youtu\.be/.test(i.link) ? 'YouTube' : 'trang gốc';
  return (
    <div className="overlay" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <article className="nw-reader">
        <button className="nw-x" onClick={onClose} title="Đóng (Esc)"><Icon n="x" s={14} /></button>
        {i.image && <div className="nw-rimg"><img src={i.image} referrerPolicy="no-referrer" onError={e => { (e.currentTarget.parentElement as HTMLElement).style.display = 'none'; }} />{i.video && <em>▶</em>}</div>}
        <div className="nw-rb">
          <NwMeta i={i} />
          <h1 className="notr">{i.title}</h1>
          {i.pick && <div className="nw-why">⭐ Gợi ý vì bạn quan tâm: <b>{i.pick}</b></div>}
          <div className="nw-rtext notr">{paras.map((p: string, k: number) => <p key={k}><Body text={p} /></p>)}</div>
          {!i.full && <div className="nw-rnote">Đây là phần tóm tắt trang {i.source} cung cấp — bấm nút dưới để đọc trọn bài.</div>}
          <AskAI i={i} onSent={onClose} />
          <div className="nw-rfoot">
            <span className="muted small">Nguồn: <b>{i.source}</b> · nội dung thuộc về tác giả gốc</span><span className="spacer" />
            <SaveBtn i={i} big />
            <button className="ghost sm" onClick={() => { navigator.clipboard.writeText(i.link); toast('Đã chép link'); }}><Icon n="link" s={12} />Chép link</button>
            <button className="btn-primary sm nw-open" onClick={() => call('shell.openExternal', i.link)}>{i.video && site !== 'trang gốc' ? `Xem video trên ${site}` : `Mở trên ${site}`} ↗</button>
          </div>
        </div>
      </article>
    </div>
  );
}
const ASKS = ['Tóm tắt dễ hiểu bằng tiếng Việt', 'Mình áp dụng vào công việc thế nào?', 'Có gì đáng thử ngay không?', 'Giải thích các thuật ngữ khó'];
/** Ask the AI about this article, on an account the user allowed for news (the default account always is). */
function AskAI({ i, onSent }: { i: any; onSent: () => void }) {
  useStore(s => s.accounts); useStore(s => s.ui.accPerms);
  const list = accountsFor('news'); const nx = nexoAccId();
  const [acc, setAcc] = useState<string>(() => (list.find(a => a.id === nx) || list[0])?.id || '');
  const [q, setQ] = useState('');
  const ask = (question: string) => {
    question = question.trim(); if (!question || !acc) return;
    const body = String(i.body || i.summary || '').replace(/\s+/g, ' ').slice(0, 1800);
    const text = `Mình đang đọc bài “${i.title}” (${i.source}${i.date ? `, ${new Date(i.date).toLocaleDateString('vi-VN')}` : ''}) — ${i.link}\nNội dung tóm tắt: ${body}\n\nCâu hỏi: ${question}\n(Trả lời bằng tiếng Việt, gọn mà đủ ý, tối đa khoảng 8 câu. Dựa vào nội dung trên; chỉ mở link nếu thật cần.)`;
    window.dispatchEvent(new CustomEvent('nexo-ask', { detail: { text, accId: acc } })); onSent();
  };
  if (!list.length) return <div className="nw-ask"><div className="nw-ask-h"><b>✨ Hỏi AI về bài này</b></div><div className="muted small">Chưa có tài khoản Claude/Codex nào được cấp quyền “Hỏi AI về tin tức”. Đặt một tài khoản làm mặc định hoặc bật quyền ở Tài khoản → ⋯ → Quyền sử dụng.</div></div>;
  return <div className="nw-ask">
    <div className="nw-ask-h"><b>✨ Hỏi AI về bài này</b><span className="spacer" /><span className="muted small">bằng</span>
      <select className="input nw-ask-acc" value={acc} onChange={e => setAcc(e.target.value)}>{list.map(a => <option key={a.id} value={a.id}>{a.provider === 'codex' ? 'Codex' : 'Claude'} · {a.label}{a.is_default ? ' (mặc định)' : ''}</option>)}</select></div>
    <div className="nw-ask-chips">{ASKS.map(x => <button key={x} className="nw-ask-c" onClick={() => ask(x)}>{x}</button>)}</div>
    <div className="nw-ask-row"><input className="input" placeholder="Hoặc gõ câu hỏi của bạn…" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') ask(q); }} /><button className="btn-primary sm nw-open" disabled={!q.trim()} onClick={() => ask(q)}>Hỏi</button></div>
    <div className="muted small">Câu trả lời hiện ở khung Nexo, lưu trong lịch sử Nexo của tài khoản đã chọn.</div>
  </div>;
}
function GoalPicker({ goals, onSave, onClose }: { goals: string[]; onSave: (g: string[]) => void; onClose?: () => void }) {
  const [g, setG] = useState<string[]>(goals);
  const tog = (id: string) => setG(x => x.includes(id) ? x.filter(y => y !== id) : [...x, id]);
  return <div className="nw-goals">
    <div className="nw-goals-h"><b>🎯 Bạn muốn đọc để làm gì?</b><span className="muted small">Chọn vài mục tiêu — tab “Dành cho bạn” sẽ gợi ý bài hợp nhất và đánh dấu ⭐ Nên đọc.</span></div>
    <div className="nw-goal-list">{GOALS.map(x => <button key={x.id} className={`nw-goal ${g.includes(x.id) ? 'on' : ''}`} onClick={() => tog(x.id)}><span>{x.emo}</span>{x.label}{g.includes(x.id) && <Icon n="check" s={12} />}</button>)}</div>
    <div className="nw-goals-f">{onClose && <button className="ghost sm" onClick={onClose}>Để sau</button>}<button className="btn-primary sm nw-open" disabled={!g.length} onClick={() => onSave(g)}>Lưu mục tiêu ({g.length})</button></div>
  </div>;
}

let newsCat = ''; let newsLang = 'all';
// ---- saved articles (kept on this Mac, in NEXORA's settings) ----
const slim = (i: any) => ({ id: i.id || i.link, link: i.link, platform: i.platform || '', topic: i.topic || '', short: !!i.short, title: i.title, source: i.source, image: i.image || null, date: i.date || null, summary: String(i.summary || '').slice(0, 400), body: String(i.body || '').slice(0, 4000), tag: i.tag || '', video: !!i.video, full: !!i.full, lang: i.lang || '', savedAt: Date.now() });
export const isSaved = (link: string) => (getState().ui.savedNews || []).some((x: any) => x.link === link);
export function toggleSave(i: any) {
  const cur = getState().ui.savedNews || []; const has = cur.some((x: any) => x.link === i.link);
  setUI({ savedNews: has ? cur.filter((x: any) => x.link !== i.link) : [slim(i), ...cur].slice(0, 500) });
  toast(has ? 'Đã bỏ lưu bài' : '🔖 Đã lưu — xem lại ở Tin tức → Đã lưu');
}
/** Practical "how-to" lessons first (for Nexo and Trang chủ): tutorials, guides, tips — newest first, unread first. */
const HOWTO = /how to|how i|hướng dẫn|cách |tutorial|guide|step[- ]by[- ]step|mẹo|tips?\b|bài học|workflow|prompt|build|setup|cài đặt|tự động/i;
export async function pickLessons(n = 3): Promise<any[]> {
  const [a, b] = await Promise.all([call('news.list', 'learn', {}).catch(() => ({ items: [] })), call('news.list', 'code', {}).catch(() => ({ items: [] }))]);
  let read: string[] = []; try { read = JSON.parse(localStorage.getItem('news.read') || '[]'); } catch { /* */ }
  const seen = new Set<string>(); const all = [...(a.items || []), ...(b.items || [])].filter((i: any) => !seen.has(i.link) && seen.add(i.link));
  const sc = (i: any) => (HOWTO.test(i.title + ' ' + (i.tag || '')) ? 4 : 0) + (i.hot ? 2 : 0) + (i.image ? 1 : 0) + (read.includes(i.link) ? -6 : 0) + (i.lang === 'vi' ? 1 : 0) - (Date.now() - (i.date || 0)) / 864e5 / 3;
  return all.sort((x: any, y: any) => sc(y) - sc(x)).slice(0, n);
}
/** Open a news item from anywhere (Nexo, Trang chủ): jumps to Cộng đồng → Tin tức and opens the reader. */
let pendingNews: any = null;
export function openNews(i?: any) { pendingNews = i || null; import('../state').then(m => m.set({ page: 'learn' })); setTimeout(() => window.dispatchEvent(new Event('news-open')), 60); }
function SaveBtn({ i, big }: { i: any; big?: boolean }) {
  const saved = useStore(s => (s.ui.savedNews || []).some((x: any) => x.link === i.link));
  return big ? <button className={`ghost sm ${saved ? 'nw-saved' : ''}`} onClick={() => toggleSave(i)}>{saved ? '🔖 Đã lưu' : '🔖 Lưu bài'}</button>
    : <span role="button" className={`nw-save ${saved ? 'on' : ''}`} title={saved ? 'Bỏ lưu' : 'Lưu để đọc sau'} onClick={e => { e.stopPropagation(); toggleSave(i); }}>{saved ? '🔖' : '＋🔖'}</span>;
}
/** “Kiến thức” page on the main nav: news & lessons full width, no community sidebar. */
let learnMode = localStorage.getItem('learn.mode') || 'read';
export function LearnPage() {
  const [m, setM0] = useState(learnMode); const setM = (x: string) => { learnMode = x; localStorage.setItem('learn.mode', x); setM0(x); };
  return <div className="cmx learn-page"><div className="learn-mode seg"><button className={m === 'read' ? 'on' : ''} onClick={() => setM('read')}>📰 Bài viết</button><button className={m === 'video' ? 'on' : ''} onClick={() => setM('video')}>🎬 Video</button></div>{m === 'video' ? <VideoFeed /> : <News />}</div>;
}
function News() {
  const [cat, setCat0] = useState(newsCat && !['foryou', 'video'].includes(newsCat) ? newsCat : 'all'); const [langF, setLangF0] = useState(newsLang);
  const setCat = (c: string) => { newsCat = c; setCat0(c); }; const setLangF = (v: string) => { newsLang = v; setLangF0(v); };
  const [d, setD] = useState<{ items: any[]; failed: string[]; sources: string[] } | null>(null); const [busy, setBusy] = useState(false); const [q, setQ] = useState(''); const req = useRef(0);
  const [top, setTop] = useState<any[]>([]); const [read, setRead] = useState<Set<string>>(loadRead); const [open, setOpen] = useState<any>(null);
  const [sort, setSort] = useState<'smart' | 'new'>('smart');
  const [tr, setTr0] = useState(vTr); const setTr = (x: boolean) => { vTr = x; localStorage.setItem('video.tr', x ? '1' : '0'); setTr0(x); }; const [, bump] = useState(0); const [trBusy, setTrBusy] = useState(false);
  const loadTop = () => call('news.top', 7, 12).then(setTop).catch(() => {});
  const saved = useStore(st => st.ui.savedNews) || NO_SAVED;
  const src = cat === 'hot' ? 'all' : cat; const opt = { lang: langF === 'vi' ? 'vi' : '' };
  const load = (force = false) => { if (cat === 'saved') { setD({ items: [], failed: [], sources: [] }); return; } const id = ++req.current; setBusy(true); if (force) setD(null); call('news.list', src, { ...opt, force }).then(x => { if (id === req.current) setD(x); }).catch(e => { if (id === req.current) setD({ items: [], failed: [errText(e)], sources: [] }); }).finally(() => { if (id === req.current) setBusy(false); }); };
  useEffect(() => { setD(null); load(); }, [src, langF]);
  const [fresh, setFresh] = useFreshCheck(d, cat === 'saved' ? null : () => call('news.list', src, opt), [src, langF]);
  useEffect(() => { loadTop(); }, []);
  useEffect(() => { const f = () => { if (pendingNews) { const i = pendingNews; pendingNews = null; openItem(i); } }; f(); window.addEventListener('news-open', f); return () => window.removeEventListener('news-open', f); }, [read]);
  const readsOf = useMemo(() => new Map(top.map(t => [t.link, Number(t.reads)])), [top]);
  const openItem = (i: any) => {
    setOpen(i);
    if (!read.has(i.link)) { const n = new Set(read); n.add(i.link); setRead(n); localStorage.setItem('news.read', JSON.stringify([...n].slice(-800))); }
    call('news.read', { link: i.link, title: i.title, source: i.source, image: i.image }).then(loadTop).catch(() => {});
  };
  // 🔥 launches several sources wrote about in the last 4 days (same product-name matcher as Video)
  const trends = useMemo(() => {
    const cut = Date.now() - 4 * 864e5; const m = new Map<string, { s: Set<string>; n: number }>();
    for (const i of d?.items || []) if (i.date > cut) for (const t of trendTerms(`${i.title} ${i.tag || ''}`)) { const e = m.get(t) || { s: new Set(), n: 0 }; e.s.add(i.source); e.n++; m.set(t, e); }
    return [...m.entries()].filter(([, e]) => e.s.size >= 2).sort((a, b) => b[1].s.size - a[1].s.size || b[1].n - a[1].n).slice(0, 12).map(([t, e]) => ({ t, ch: e.s.size, n: e.n }));
  }, [d]);
  const all = useMemo(() => {
    const hotT = new Set(trends.map(x => x.t)); const now = Date.now();
    return (d?.items || []).map((i: any) => { const reads = readsOf.get(i.link) || 0; const fresh4 = i.date && now - i.date < 4 * 864e5; return { ...i, reads, hot: i.hot || reads >= 3 || (fresh4 && trendTerms(i.title).some(t => hotT.has(t))) }; });
  }, [d, readsOf, trends]);
  const langOk = (i: any) => langF === 'all' || i.lang === langF;
  const items = useMemo(() => {
    const k = q.trim().toLowerCase(); const now = Date.now(); const maxReads = Math.max(1, ...readsOf.values());
    let list = (cat === 'saved' ? saved : all).filter((i: any) => (cat !== 'hot' || i.hot) && (cat === 'saved' || langOk(i)) && (!k || `${i.title} ${trMap.get(i.title) || ''} ${i.summary} ${i.source}`.toLowerCase().includes(k)));
    if (cat === 'saved' || sort === 'new') return [...list].sort((a: any, b: any) => (b.date || 0) - (a.date || 0));
    const sc = (i: any) => { const ageH = i.date ? (now - i.date) / 3600_000 : 999; return (i.hot ? 3 : 0) + ((i.reads || 0) / maxReads) * 3 + Math.max(0, 3 - ageH / 24) + (read.has(i.link) ? -4 : 0); };
    return [...list].sort((a: any, b: any) => sc(b) - sc(a));
  }, [all, q, readsOf, read, cat, sort, saved, langF]);
  useEffect(() => {
    if (!tr) return; const need = [...new Set(items.slice(0, 120).filter((i: any) => i.lang !== 'vi').map((i: any) => i.title).filter((t: string) => t && !trMap.has(t)))] as string[]; if (!need.length) return;
    let dead = false; setTrBusy(true);
    (async () => { for (let k = 0; k < need.length && !dead; k += 40) { const part = need.slice(k, k + 40); const r: string[] = await call('videos.translate', part).catch(() => part); part.forEach((t, j) => trMap.set(t, r[j] || t)); if (!dead) bump(n => n + 1); } if (!dead) setTrBusy(false); })();
    return () => { dead = true; setTrBusy(false); };
  }, [tr, items]);
  const T = (t: string) => (tr && trMap.get(t)) || t;
  const hero = items.find(i => i.image && !read.has(i.link)) || items.find(i => i.image) || null; const rest = items.filter(i => i !== hero);
  const topShown = top.filter(t => t.reads > 0).slice(0, 6);
  const nHot = all.filter(i => i.hot && langOk(i)).length;
  const tabs: [string, string][] = [['hot', `🔥 Đang hot${d && cat !== 'saved' ? ` ${nHot}` : ''}`], ['all', 'Tất cả'], ...NEWS_CATS.map(([k, l]) => [k, l] as [string, string])];
  return (
    <section className="cmx-main">
      <div className="cmx-h"><b>Tin tức & bài học AI</b><span className="muted small">Tin và bài về AI từ {d?.sources.length || '…'} nguồn — tự cập nhật mỗi ngày</span><span className="spacer" />
        <button className={`ghost sm ${cat === 'saved' ? 'nw-saved' : ''}`} onClick={() => setCat(cat === 'saved' ? 'all' : 'saved')}>🔖 Đã lưu{saved.length ? ` (${saved.length})` : ''}</button>
        <button className="ghost sm" disabled={busy} onClick={() => { load(true); loadTop(); }}>{busy ? <span className="spin-s" /> : <Icon n="refresh" s={13} />}Làm mới</button></div>
      <div className="cx-tools">
        <div className="seg vf-tabs">{tabs.map(([k, l]) => <button key={k} className={cat === k ? 'on' : ''} onClick={() => setCat(k)}>{l}</button>)}</div>
      </div>
      <div className="cx-tools vf-plats">
        <select className="select vf-lang" value={langF} onChange={e => setLangF(e.target.value)} title="Lọc theo ngôn ngữ của bài">{[['all', '🌍 Mọi ngôn ngữ'], ['vi', '🇻🇳 Tiếng Việt'], ['en', '🇺🇸 🇬🇧 English']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <input className="input" style={{ width: 220 }} placeholder={cat === 'saved' ? 'Tìm trong bài đã lưu…' : 'Tìm bài…'} value={q} onChange={e => setQ(e.target.value)} />
        <span className="spacer" />
        <div className="seg"><button className={sort === 'smart' ? 'on' : ''} onClick={() => setSort('smart')} title="Ưu tiên 🔥 hot, mới, được đọc nhiều">Nổi bật</button><button className={sort === 'new' ? 'on' : ''} onClick={() => setSort('new')}>Mới nhất</button></div>
        <label className="nw-vi" title="Dịch tiêu đề bài tiếng nước ngoài sang tiếng Việt"><input type="checkbox" checked={tr} onChange={e => setTr(e.target.checked)} />🌐 Dịch sang tiếng Việt{trBusy ? <span className="spin-s" /> : null}</label>
      </div>
      {trends.length > 0 && cat !== 'saved' && <div className="vf-trend"><b>🔥 Đang hot 4 ngày qua</b>{trends.map(x => <button key={x.t} className={`vf-tt ${q.toLowerCase() === x.t.toLowerCase() ? 'on' : ''}`} onClick={() => setQ(q.toLowerCase() === x.t.toLowerCase() ? '' : x.t)} title={`${x.ch} nguồn, ${x.n} bài nói về ${x.t}`}>{x.t}<small>{x.ch} nguồn</small></button>)}</div>}
      {fresh && <FreshBar n={fresh.n} what="bài" onShow={() => { setD(fresh.d); setFresh(null); document.querySelector('.learn-page .cmx-list')?.scrollTo({ top: 0 }); }} />}
      {busy && d && <div className="rp-progress"><i /></div>}
      <div className="cmx-list nw-wrap">
        {topShown.length > 0 && !q && cat !== 'saved' && cat !== 'hot' && <div className="nw-top">
          <div className="nw-top-h">👁 Đọc nhiều nhất 7 ngày <span className="muted small">— trong cộng đồng NEXORA</span></div>
          <div className="nw-top-list">{topShown.map((t, k) => { const it = (d?.items || []).find(x => x.link === t.link) || { ...t, id: t.link, summary: '', body: '', full: false, lang: '', date: Date.parse(t.last_read) }; return (
            <button key={t.link} className="nw-top-i" onClick={() => openItem({ ...it, reads: Number(t.reads) })}><b className="nw-rank">{k + 1}</b><div><span className="notr">{T(t.title || t.link)}</span><small>{srcName(t.source || '')} · {t.reads} lượt đọc</small></div></button>); })}</div>
        </div>}
        {!d && <div className="nw-grid">{[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="nw-card rp-skel"><span className="nw-cov" /><div className="nw-cb"><b /><small /></div></div>)}</div>}
        {d && !items.length && <div className="cm-empty"><b>{q ? 'Không có bài khớp.' : cat === 'saved' ? 'Chưa lưu bài nào — bấm 🔖 trên bài bạn thấy hay để đọc lại sau.' : cat === 'hot' ? 'Chưa có tin nào đang hot.' : langF !== 'all' ? 'Mục này chưa có bài ngôn ngữ này — chọn “Mọi ngôn ngữ” để xem thêm.' : 'Chưa tải được bài nào — kiểm tra mạng rồi bấm Làm mới.'}</b></div>}
        {hero && <button className={`nw-hero ${read.has(hero.link) ? 'seen' : ''}`} onClick={() => openItem(hero)} title={T(hero.title) !== hero.title ? `Gốc: ${hero.title}` : undefined}>
          <span className="nw-cov"><Cover i={hero} /></span>
          <SaveBtn i={hero} /><div className="nw-cb"><NwMeta i={hero} /><h2 className="notr">{T(hero.title)}</h2>{hero.summary && <p className="notr">{hero.summary}</p>}<span className="nw-more">{read.has(hero.link) ? 'Đã đọc · đọc lại →' : 'Đọc ngay →'}</span></div>
        </button>}
        {rest.length > 0 && <div className="nw-grid">{rest.map(i => (
          <button key={i.id} className={`nw-card ${i.image ? '' : 'noimg'} ${read.has(i.link) ? 'seen' : ''}`} onClick={() => openItem(i)} title={T(i.title) !== i.title ? `${T(i.title)}\n— Gốc: ${i.title}` : i.title} style={i.image ? undefined : { borderTopColor: `hsl(${HUE(i.source)} 60% 55%)` }}>
            {i.image && <span className="nw-cov"><Cover i={i} /></span>}<SaveBtn i={i} />
            <div className="nw-cb"><NwMeta i={i} /><b className="notr">{T(i.title)}</b>{i.summary && <p className="notr">{i.summary}</p>}{read.has(i.link) && <small className="nw-seen">✓ Đã đọc</small>}</div>
          </button>))}</div>}
        {d && d.failed.length > 0 && <div className="muted small" style={{ padding: '8px 4px' }}>Tạm không tải được: {d.failed.join(', ')}.</div>}
        {d && <div className="muted small nw-src-l">🔥 Hot = sản phẩm AI mới được ≥2 nguồn cùng đưa tin trong 4 ngày, nhiều nguồn cùng một tin, hoặc ≥3 người NEXORA đọc · 👁 = lượt đọc trong NEXORA (chỉ đếm tổng).<br />Nguồn: {d.sources.join(' · ')}. Bài thuộc về tác giả/trang gốc.</div>}
      </div>
      {open && <Reader i={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

// ---------- Kiến thức → Video: real videos only (YouTube channels + video links members share) ----------
const VTOPICS: [string, string][] = [['all', 'Tất cả'], ['mmo', '💰 Kiếm tiền với AI'], ['prompt', '✍️ Prompt, content & ý tưởng'], ['aivideo', '🎬 Làm video / ảnh AI'], ['code', '🤖 Agent & tự động hoá'], ['howto', '📘 Hướng dẫn'], ['news', '⚡ Tin AI']];
const PLAT: Record<string, { name: string; c: string }> = { youtube: { name: 'YouTube', c: '#ff3b3b' }, tiktok: { name: 'TikTok', c: '#25f4ee' }, douyin: { name: 'Douyin', c: '#fe2c55' }, instagram: { name: 'Instagram', c: '#e1306c' }, x: { name: 'X', c: '#e7e9ea' }, facebook: { name: 'Facebook', c: '#1877f2' } };
const platOf = (u: string) => /youtube\.com|youtu\.be/.test(u) ? 'youtube' : /tiktok\.com/.test(u) ? 'tiktok' : /douyin\.com/.test(u) ? 'douyin' : /instagram\.com/.test(u) ? 'instagram' : /(^|\/\/)(www\.|mobile\.)?(x|twitter)\.com/.test(u) ? 'x' : /facebook\.com|fb\.watch/.test(u) ? 'facebook' : '';
const fmtViews = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.0', '')}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n));
/** Embeddable player URL, or null when the platform only plays on its own site (X, Facebook). */
function embedUrl(v: any): string | null {
  const yt = /(?:v=|youtu\.be\/|shorts\/|live\/)([\w-]{11})/.exec(v.link); if (v.platform === 'youtube' && yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}?autoplay=1&rel=0${vTr ? '&hl=vi&cc_lang_pref=vi&cc_load_policy=1' : ''}`;
  const tt = /\/video\/(\d+)/.exec(v.link); if (v.platform === 'tiktok' && tt) return `https://www.tiktok.com/player/v1/${tt[1]}?autoplay=1&description=1&music_info=1`;
  const dy = /douyin\.com\/(?:video|note)\/(\d+)|iesdouyin\.com\/share\/video\/(\d+)/.exec(v.link); if (v.platform === 'douyin' && dy) return `https://open.douyin.com/player/video?vid=${dy[1] || dy[2]}&autoplay=1`;
  const ig = /instagram\.com\/(?:[\w.]+\/)?(reels?|p|tv)\/([\w-]+)/.exec(v.link); if (v.platform === 'instagram' && ig) return `https://www.instagram.com/${ig[1] === 'reels' ? 'reel' : ig[1]}/${ig[2]}/embed`;
  return null;
}
const VLANGS: [string, string][] = [['all', '🌍 Mọi ngôn ngữ'], ['vi', '🇻🇳 Tiếng Việt'], ['en', '🇺🇸 🇬🇧 English'], ['ja', '🇯🇵 Nhật'], ['ko', '🇰🇷 Hàn'], ['zh', '🇨🇳 🇹🇼 Trung · Đài'], ['de', '🇩🇪 Đức'], ['hi', '🇮🇳 Ấn Độ']];
const VFLAG: Record<string, string> = { vi: '🇻🇳', en: '', ja: '🇯🇵', ko: '🇰🇷', zh: '🇨🇳', de: '🇩🇪', hi: '🇮🇳' };
// product names that make a launch "trending" when several channels mention them within a few days
const BRANDS = ['Nano Banana', 'Gemini', 'GPT', 'ChatGPT', 'Claude', 'Codex', 'Antigravity', 'NotebookLM', 'Veo', 'Sora', 'Kling', 'Seedance', 'Grok', 'DeepSeek', 'Qwen', 'Llama', 'MiniMax', 'HappyWan', 'Wan', 'Hailuo', 'Higgsfield', 'Midjourney', 'Runway', 'Suno', 'ElevenLabs', 'HeyGen', 'Cursor', 'n8n', 'Manus', 'Perplexity', 'Copilot', 'Firefly', 'Flux', 'Dreamina', 'Jimeng', 'CapCut', 'OpenWorks', 'Genie', 'Opal', 'Mistral', 'Kimi', 'GLM', 'Doubao'];
const BARE_OK = new Set(['Nano Banana', 'Codex', 'Antigravity', 'NotebookLM', 'HappyWan', 'Higgsfield', 'OpenWorks', 'Genie', 'Opal', 'Manus', 'Seedance', 'MiniMax', 'Kimi']);
const TREND_RE = new RegExp(`(?<![\\w])(${BRANDS.map(b => b.replace(/ /g, '\\s')).join('|')})((?:[\\s-](?:\\d+(?:\\.\\d+)*|Pro|Flash|Ultra|Mini|Nano|Code|Cowork|Fable|Opus|Sonnet|Haiku|Omni|Agent|Turbo|Image|Video|Live|Neon|Astra))*)(?![\\w])`, 'gi');
function trendTerms(text: string): string[] {
  const out = new Set<string>(); let m: RegExpExecArray | null; TREND_RE.lastIndex = 0;
  while ((m = TREND_RE.exec(text))) {
    const brand = BRANDS.find(b => b.toLowerCase() === m![1].toLowerCase().replace(/\s+/g, ' ')) || m[1];
    const suf = m[2].trim().replace(/\s+/g, ' ').split(/[\s-]+/).filter(Boolean).map(w => (/^\d/.test(w) ? w : w[0].toUpperCase() + w.slice(1).toLowerCase())).join(' ');
    if (suf) out.add(`${brand}${brand === 'GPT' ? '-' : ' '}${suf}`.replace('GPT- ', 'GPT-')); else if (BARE_OK.has(brand)) out.add(brand);
  }
  return [...out];
}
// While a feed stays open, check again every 31 min (the main-process cache lives 30 min) and offer the new items
// in a banner instead of reshuffling the list under the reader.
function useFreshCheck(d: { items: any[] } | null, fetch: (() => Promise<any>) | null, deps: any[]) {
  const [fresh, setFresh] = useState<{ d: any; n: number } | null>(null); const cur = useRef(d); cur.current = d;
  useEffect(() => {
    setFresh(null); if (!fetch) return;
    const t = setInterval(() => {
      if (document.hidden || !cur.current) return;
      fetch().then(x => { const old = new Set((cur.current?.items || []).map((i: any) => i.link)); const n = (x?.items || []).filter((i: any) => !old.has(i.link)).length; if (n) setFresh({ d: x, n }); }).catch(() => {});
    }, 31 * 60_000);
    return () => clearInterval(t);
  }, deps);
  return [fresh, setFresh] as const;
}
function FreshBar({ n, what, onShow }: { n: number; what: string; onShow: () => void }) {
  return <button className="vf-fresh" onClick={onShow}>✨ Có {n} {what} mới — bấm để xem</button>;
}
let vTopic = 'all', vLangF = 'all', vLen = 'all', vTr = localStorage.getItem('video.tr') === '1';
const trMap = new Map<string, string>();
function VideoFeed() {
  const [chans, setChans] = useState(false);
  const [topic, setTopic0] = useState(vTopic === 'foryou' ? 'all' : vTopic); const [langF, setLangF0] = useState(vLangF); const [len, setLen0] = useState(vLen);
  const setTopic = (x: string) => { vTopic = x; setTopic0(x); }; const setLangF = (x: string) => { vLangF = x; setLangF0(x); }; const setLen = (x: string) => { vLen = x; setLen0(x); };
  const [d, setD] = useState<{ items: any[]; shared: any[]; failed: string[]; sources: string[]; mine?: any[] } | null>(null); const [busy, setBusy] = useState(false);
  const [q, setQ] = useState(''); const [sort, setSort] = useState<'smart' | 'new'>('smart'); const [savedOnly, setSavedOnly] = useState(false);
  const [open, setOpen] = useState<any>(null); const [read, setRead] = useState<Set<string>>(loadRead);
  const [top, setTop] = useState<any[]>([]); const [me, setMe] = useState<any>(null);
  const [tr, setTr0] = useState(vTr); const setTr = (x: boolean) => { vTr = x; localStorage.setItem('video.tr', x ? '1' : '0'); setTr0(x); }; const [, bump] = useState(0); const [trBusy, setTrBusy] = useState(false);
  const saved = (useStore(st => st.ui.savedNews) || NO_SAVED).filter((x: any) => x.video && platOf(x.link) === 'youtube');
  const load = (force = false) => { setBusy(true); call('videos.list', force).then(setD).catch(e => setD({ items: [], shared: [], failed: [errText(e)], sources: [] })).finally(() => setBusy(false)); };
  const [fresh, setFresh] = useFreshCheck(d, () => call('videos.list', false), []);
  useEffect(() => { load(); call('news.top', 7, 40).then(setTop).catch(() => {}); call('cloud.status').then((s: any) => setMe(s?.me || null)).catch(() => {}); }, []);
  const reads = useMemo(() => new Map(top.map(t => [t.link, Number(t.reads)])), [top]);
  // 🔥 what's launching right now: product names several channels covered in the last 4 days
  const trends = useMemo(() => {
    const cut = Date.now() - 4 * 864e5; const m = new Map<string, { ch: Set<string>; n: number }>();
    for (const v of d?.items || []) if (v.date > cut) for (const t of trendTerms(v.title)) { const e = m.get(t) || { ch: new Set(), n: 0 }; e.ch.add(v.source); e.n++; m.set(t, e); }
    return [...m.entries()].filter(([, e]) => e.ch.size >= 3).sort((a, b) => b[1].ch.size - a[1].ch.size || b[1].n - a[1].n).slice(0, 12).map(([t, e]) => ({ t, ch: e.ch.size, n: e.n }));
  }, [d]);
  const all = useMemo(() => {
    const shared = (d?.shared || []).filter((s: any) => s.platform === 'youtube').map((s: any) => ({ id: `sh:${s.id}`, shareId: s.id, title: s.title, link: s.url, platform: s.platform, image: s.cover, date: Date.parse(s.created_at), source: s.author || 'YouTube', lang: s.lang, topic: s.topic, short: /\/shorts\//.test(s.url), views: 0, desc: s.note || '', by: 'member', sharer: s.sharer_name, sharerId: s.user_id }));
    const seen = new Set<string>(); const now = Date.now(); const hotT = new Set(trends.map(x => x.t));
    const key = (v: any) => { const yt = /(?:v=|youtu\.be\/|shorts\/|live\/)([\w-]{11})/.exec(v.link); return yt ? `yt:${yt[1]}` : v.link.replace(/[?#].*$/, ''); };
    const list = [...shared, ...(d?.items || [])].filter(v => { const k = key(v); if (seen.has(k)) return false; seen.add(k); return true; });
    // views per day among this week's videos: the top 8% (and ≥20K views) count as 🔥 too
    const vel = (v: any) => (v.views || 0) / Math.max(0.5, (now - v.date) / 864e5);
    const week = list.filter(v => now - v.date < 7 * 864e5 && v.views).map(vel).sort((a, b) => b - a); const velCut = week[Math.floor(week.length * 0.08)] || Infinity;
    return list.map(v => {
      const ageD = (now - (v.date || 0)) / 864e5; const terms = ageD < 4 ? trendTerms(v.title).filter(t => hotT.has(t)) : [];
      const hot = terms.length > 0 || (ageD < 7 && v.views >= 20000 && vel(v) >= velCut);
      return { ...v, video: true, summary: v.desc, body: v.desc, reads: reads.get(v.link) || 0, hot, hotWhy: terms.length ? `Đang hot: ${terms.join(', ')} — nhiều kênh cùng làm video về chủ đề này` : hot ? 'Lên view rất nhanh trong tuần này' : '' };
    });
  }, [d, reads, trends]);
  const langOk = (v: any) => langF === 'all' || v.lang === langF;
  const items = useMemo(() => {
    const k = q.trim().toLowerCase(); const now = Date.now();
    let list = (savedOnly ? saved.map((x: any) => ({ ...x, platform: 'youtube', video: true })) : all).filter((v: any) =>
      (topic === 'all' || (topic === 'hot' ? v.hot : topic === 'mine' ? v.by === 'mine' : v.topic === topic)) && langOk(v) && (len === 'all' || (len === 'short' ? v.short : !v.short))
      && (!k || `${v.title} ${trMap.get(v.title) || ''} ${v.source} ${v.desc || ''} ${v.sharer || ''}`.toLowerCase().includes(k)));
    if (sort === 'new' || savedOnly) return [...list].sort((a: any, b: any) => (b.date || 0) - (a.date || 0));
    const sc = (v: any) => Math.log10(1 + (v.views || 0)) + (v.hot ? 3 : 0) + (v.reads || 0) * 1.5 + (v.by === 'member' ? 2 : v.by === 'mine' ? 2.5 : 0) + (v.lang === 'vi' ? 0.5 : 0) + Math.max(0, 4 - (now - (v.date || 0)) / 864e5 / 2) + (read.has(v.link) ? -3 : 0);
    return [...list].sort((a: any, b: any) => sc(b) - sc(a));
  }, [all, saved, savedOnly, topic, langF, len, q, sort, read]);
  useEffect(() => {
    if (!tr) return; const need = [...new Set(items.slice(0, 160).filter((v: any) => v.lang !== 'vi').map((v: any) => v.title).filter((t: string) => t && !trMap.has(t)))] as string[]; if (!need.length) return;
    let dead = false; setTrBusy(true);
    (async () => { for (let i = 0; i < need.length && !dead; i += 40) { const part = need.slice(i, i + 40); const r: string[] = await call('videos.translate', part).catch(() => part); part.forEach((t, k) => trMap.set(t, r[k] || t)); if (!dead) bump(n => n + 1); } if (!dead) setTrBusy(false); })();
    return () => { dead = true; setTrBusy(false); };
  }, [tr, items]);
  const T = (t: string) => (tr && trMap.get(t)) || t;
  const openItem = (v: any) => {
    setOpen(v);
    if (!read.has(v.link)) { const n = new Set(read); n.add(v.link); setRead(n); localStorage.setItem('news.read', JSON.stringify([...n].slice(-800))); }
    call('news.read', { link: v.link, title: v.title, source: v.source, image: v.image }).catch(() => {});
  };
  const nHot = all.filter(v => v.hot && langOk(v)).length; const nMine = d?.mine?.length || 0;
  const tabs: [string, string][] = [...(nMine ? [['mine', `📌 Kênh của bạn (${nMine})`]] as [string, string][] : []), ['hot', `🔥 Đang hot${d ? ` ${nHot}` : ''}`], ...VTOPICS];
  return (
    <section className="cmx-main">
      <div className="cmx-h"><b>Video AI hay</b><span className="muted small">Video YouTube về AI từ {d?.sources.length || '…'} kênh khắp thế giới — tự cập nhật mỗi ngày</span><span className="spacer" />
        <button className={`ghost sm ${savedOnly ? 'nw-saved' : ''}`} onClick={() => setSavedOnly(v => !v)}>🔖 Đã lưu{saved.length ? ` (${saved.length})` : ''}</button>
        <button className="ghost sm" onClick={() => setChans(true)} title="Thêm kênh YouTube bạn thích — video mới của kênh sẽ tự vào đây"><Icon n="plus" s={12} />Thêm kênh</button>
        <button className="ghost sm" disabled={busy} onClick={() => load(true)}>{busy ? <span className="spin-s" /> : <Icon n="refresh" s={13} />}Làm mới</button></div>
      <div className="cx-tools">
        <div className="seg vf-tabs">{tabs.map(([k, l]) => <button key={k} className={topic === k ? 'on' : ''} onClick={() => setTopic(k)}>{l}</button>)}</div>
      </div>
      <div className="cx-tools vf-plats">
        <div className="seg">{([['all', 'Tất cả'], ['long', '▭ Video ngang'], ['short', '▯ Shorts']] as const).map(([k, l]) => <button key={k} className={len === k ? 'on' : ''} onClick={() => setLen(k)}>{l}</button>)}</div>
        <select className="select vf-lang" value={langF} onChange={e => setLangF(e.target.value)} title="Lọc theo ngôn ngữ của video">{VLANGS.map(([k, l]) => <option key={k} value={k}>{l}{d && k !== 'all' ? ` (${all.filter(v => v.lang === k).length})` : ''}</option>)}</select>
        <input className="input" style={{ width: 180 }} placeholder="Tìm video…" value={q} onChange={e => setQ(e.target.value)} />
        <span className="spacer" />
        <div className="seg"><button className={sort === 'smart' ? 'on' : ''} onClick={() => setSort('smart')} title="Ưu tiên 🔥 hot, ⭐ hợp nhu cầu, mới, nhiều lượt xem">Nổi bật</button><button className={sort === 'new' ? 'on' : ''} onClick={() => setSort('new')}>Mới nhất</button></div>
        <label className="nw-vi" title="Dịch tiêu đề video nước ngoài sang tiếng Việt, và bật phụ đề tiếng Việt khi xem"><input type="checkbox" checked={tr} onChange={e => setTr(e.target.checked)} />🌐 Dịch sang tiếng Việt{trBusy ? <span className="spin-s" /> : null}</label>
      </div>
      {trends.length > 0 && !savedOnly && <div className="vf-trend"><b>🔥 Đang hot 4 ngày qua</b>{trends.map(x => <button key={x.t} className={`vf-tt ${q.toLowerCase() === x.t.toLowerCase() ? 'on' : ''}`} onClick={() => { setQ(q.toLowerCase() === x.t.toLowerCase() ? '' : x.t); if (topic !== 'all' && topic !== 'hot') setTopic('all'); }} title={`${x.ch} kênh, ${x.n} video nói về ${x.t}`}>{x.t}<small>{x.ch} kênh</small></button>)}</div>}
      {busy && d && <div className="rp-progress"><i /></div>}
      {fresh && <FreshBar n={fresh.n} what="video" onShow={() => { setD(fresh.d); setFresh(null); document.querySelector('.learn-page .cmx-list')?.scrollTo({ top: 0 }); }} />}
      <div className="cmx-list nw-wrap">
        {!d && <div className="vf-grid">{[0, 1, 2, 3, 4, 5, 6, 7].map(i => <div key={i} className="vf-card rp-skel"><span className="vf-th" /></div>)}</div>}
        {d && !items.length && <div className="cm-empty"><b>{savedOnly ? 'Chưa lưu video nào — bấm 🔖 trên video bạn thấy hay.' : q ? 'Không có video khớp.' : langF !== 'all' ? 'Chưa có video ngôn ngữ này cho bộ lọc hiện tại — chọn "Mọi ngôn ngữ" để xem thêm.' : 'Chưa tải được video — kiểm tra mạng rồi bấm Làm mới.'}</b></div>}
        {items.length > 0 && <div className="vf-grid">{items.slice(0, 600).map((v: any) => (
          <button key={v.id} className={`vf-card ${read.has(v.link) ? 'seen' : ''}`} onClick={() => openItem(v)} title={T(v.title) !== v.title ? `${T(v.title)}\n— Gốc: ${v.title}` : v.title}>
            <span className="vf-th">{v.image ? <img src={v.image} loading="lazy" referrerPolicy="no-referrer" onError={e => { e.currentTarget.style.display = 'none'; }} /> : <span className="vf-noimg"><b>YouTube</b><small className="notr">{v.source}</small></span>}
              <em>▶</em>{v.hot && <span className="vf-badges"><span className="nw-b hot" title={v.hotWhy}>🔥 Hot</span></span>}
              {v.short && <span className="vf-short">Shorts</span>}<SaveBtn i={v} /></span>
            <div className="vf-cb"><b className="notr">{T(v.title)}</b>
              <small className="notr">{VFLAG[v.lang] ? `${VFLAG[v.lang]} ` : ''}{v.source}{v.views ? ` · ${fmtViews(v.views)} lượt xem` : ''}{v.date ? ` · ${relTime(v.date)}` : ''}</small>
              {v.by === 'member' && <small className="vf-by notr">↗ {v.sharer || 'Thành viên'} chia sẻ</small>}{v.by === 'mine' && <small className="vf-by">📌 Kênh bạn thêm</small>}{v.reads > 0 && <small className="vf-by">👁 {v.reads} người NEXORA đã xem</small>}</div>
          </button>))}</div>}
        {d && <div className="muted small nw-src-l">🔥 Hot = sản phẩm AI mới được ≥3 kênh cùng làm video trong 4 ngày, hoặc video lên view rất nhanh tuần này Video lấy từ {d.sources.length} kênh YouTube (Việt, Mỹ, Anh, Nhật, Hàn, Trung, Đài, Đức, Ấn) qua RSS công khai, gồm video ngang lẫn Shorts. Video thuộc về tác giả gốc; NEXORA chỉ phát bằng trình phát chính thức của YouTube.{d.failed.length ? ` Tạm không tải được: ${d.failed.join(', ')}.` : ''}</div>}
      </div>
      {open && <VideoReader v={open} me={me} tr={tr} onClose={() => setOpen(null)} onRemoved={() => { setOpen(null); load(); }} />}
      {chans && <MyChannels list={d?.mine || []} onClose={() => setChans(false)} onChanged={() => load(true)} onPick={() => { setChans(false); setTopic('mine'); }} />}
    </section>
  );
}
function VideoReader({ v, me, tr, onClose, onRemoved }: { v: any; me: any; tr: boolean; onClose: () => void; onRemoved: () => void }) {
  const [dz, setDz] = useState<string>(''); useEffect(() => { if (tr && v.desc && v.lang !== 'vi') call('videos.translate', [v.desc.slice(0, 900)]).then((r: string[]) => setDz(r[0] || '')).catch(() => {}); }, [tr, v]);
  useEffect(() => { const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [onClose]);
  const src = embedUrl(v); const vertical = v.platform !== 'youtube' || v.short; const P = PLAT[v.platform] || { name: 'trang gốc' };
  return (
    <div className="overlay" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <article className={`nw-reader vf-reader ${vertical ? 'tall' : ''}`}>
        <button className="nw-x" onClick={onClose} title="Đóng (Esc)"><Icon n="x" s={14} /></button>
        <div className={`vf-player ${vertical ? 'tall' : ''}`}>
          {src ? <iframe src={src} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
            : <button className="vf-ext" onClick={() => call('shell.openExternal', v.link)}>{v.image && <img src={v.image} referrerPolicy="no-referrer" />}<span>▶ {P.name} chỉ cho phát trên trang của họ — bấm để xem</span></button>}
        </div>
        <div className="nw-rb">
          <div className="nw-meta"><span className="vf-pb inline" style={{ background: (PLAT[v.platform] || {}).c }}>{P.name}</span><span className={`nw-srcc ${v.lang}`}>{v.source}</span>{v.views ? <span className="nw-time">{fmtViews(v.views)} lượt xem</span> : null}{v.date ? <span className="nw-time">{fmtFull(v.date)} · {relTime(v.date)}</span> : null}</div>
          <h1 className="notr">{(tr && trMap.get(v.title)) || v.title}</h1>
          {tr && trMap.get(v.title) && trMap.get(v.title) !== v.title && <div className="muted small notr">Gốc: {v.title}</div>}
          {tr && v.platform === 'youtube' && v.lang !== 'vi' && <div className="muted small">💬 Đã bật phụ đề tiếng Việt. Nếu video không có sẵn, bấm ⚙ trong trình phát → Phụ đề → Tự động dịch → Tiếng Việt.</div>}
          {v.by === 'member' && <div className="nw-why">↗ {v.sharer || 'Thành viên'} chia sẻ{v.desc ? `: ${v.desc}` : ''}</div>}
          {v.by !== 'member' && v.desc && <div className="nw-rtext notr vf-desc"><p><Body text={(dz || v.desc).slice(0, 900)} /></p></div>}
          <AskAI i={{ ...v, body: `${v.desc || ''}\n(Đây là video ${P.name} của ${v.source}.)` }} onSent={onClose} />
          <div className="nw-rfoot">
            <span className="muted small">Video thuộc về <b>{v.source}</b></span><span className="spacer" />
            {v.shareId && me && (me.id === v.sharerId || me.admin) && <button className="ghost sm danger" onClick={async () => { if (!confirm('Gỡ video này khỏi mục chia sẻ?')) return; try { await call('videos.unshare', v.shareId); toast('Đã gỡ'); onRemoved(); } catch (e) { toastErr(e); } }}>Gỡ</button>}
            <SaveBtn i={v} big />
            <button className="ghost sm" onClick={() => { navigator.clipboard.writeText(v.link); toast('Đã chép link'); }}><Icon n="link" s={12} />Chép link</button>
            <button className="btn-primary sm nw-open" onClick={() => call('shell.openExternal', v.link)}>Mở trên {P.name} ↗</button>
          </div>
        </div>
      </article>
    </div>
  );
}
function MyChannels({ list, onClose, onChanged, onPick }: { list: any[]; onClose: () => void; onChanged: () => void; onPick: () => void }) {
  const [url, setUrl] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const add = async () => {
    if (!url.trim() || busy) return; setBusy(true); setErr('');
    try { const c = await call('videos.addChannel', url.trim()); setUrl(''); toast(c.already ? `${c.name} đã có trong danh sách` : `Đã thêm kênh ${c.name}`); if (!c.already) onChanged(); }
    catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  const del = async (c: any) => { await call('videos.removeChannel', c.ch); toast(`Đã bỏ kênh ${c.name}`); onChanged(); };
  return (
    <Modal title="Kênh YouTube của bạn" onClose={onClose} width={560}>
      <div className="muted small" style={{ marginBottom: 10 }}>Dán link kênh, <b>@tên kênh</b> hoặc link một video bất kỳ của kênh. Video mới của kênh sẽ tự vào mục Video (tab 📌 Kênh của bạn). Danh sách chỉ lưu trên máy này.</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="input" style={{ flex: 1 }} autoFocus placeholder="https://www.youtube.com/@tenkenh" value={url} onChange={e => setUrl(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
        <button className="btn-primary sm" disabled={busy || !url.trim()} onClick={add}>{busy ? <span className="spin-s" /> : <Icon n="plus" s={12} />}Thêm kênh</button>
      </div>
      {err && <div className="small" style={{ marginTop: 8, color: '#ff8a6a' }}>{err}</div>}
      <div className="vf-mych">
        {!list.length && <div className="muted small">Chưa thêm kênh nào.</div>}
        {list.map(c => <div key={c.ch} className="vf-mych-r"><b className="notr">{c.name}</b><small className="muted">{VLANGS.find(l => l[0] === c.lang)?.[1] || c.lang} · {VTOPICS.find(t => t[0] === c.topic)?.[1] || c.topic}</small><span className="spacer" /><button className="ghost sm" onClick={() => del(c)}>Bỏ</button></div>)}
      </div>
      {list.length > 0 && <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}><button className="ghost sm" onClick={onPick}>Xem video các kênh này →</button></div>}
    </Modal>
  );
}

function Admin({ me }: { me: Me }) {
  const [s, setS] = useState<any>(null); const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState(''); const [term, setTerm] = useState(''); const [filter, setFilter] = useState<'all' | 'new' | 'online' | 'banned'>('all');
  const [seen, setSeen] = useState<number>(0); const [tab, setTab] = useState<'users' | 'ann' | 'usage' | 'fb'>('users');
  const load = () => Promise.all([call('cloud.stats').then(setS), call('cloud.users').then(setRows)]).catch(e => setErr(errText(e)));
  useEffect(() => { call('settings.get', 'community.adminSeen', 0).then((v: number) => { setSeen(v); load(); call('settings.set', 'community.adminSeen', Date.now()).then(refreshBadges); }); }, []);
  useEffect(() => onEvent((ch, p) => { if (ch === 'cloud:rt' && p?.table === 'profiles' && p.type === 'INSERT') { toast(`Người dùng mới: ${p.row?.name || p.row?.email}`); load(); } }), []);
  const isNew = (u: any) => Date.parse(u.created_at) > seen || Date.now() - Date.parse(u.created_at) < 864e5;
  const online = (u: any) => Date.now() - Date.parse(u.last_seen) < 10 * 60e3;
  const list = useMemo(() => (rows || []).filter(u => (filter === 'new' ? isNew(u) : filter === 'online' ? online(u) : filter === 'banned' ? u.banned : true) && `${u.name} ${u.email}`.toLowerCase().includes(term.toLowerCase())), [rows, term, filter, seen]);
  const pct = (a: number, b: number) => `${Math.min(100, (a / b) * 100).toFixed(1)}%`;
  return (
    <section className="cmx-main">
      <div className="cmx-h"><b>Bảng admin</b><span className="muted small">Chỉ tài khoản admin thấy trang này. Admin được ghim/xoá mọi bài, đổi trạng thái góp ý, chặn người dùng.</span><span className="spacer" /><button className="ghost sm" onClick={load}><Icon n="refresh" s={12} />Làm mới</button></div>
      <div className="cmx-list cx-adminp">
        {err && <div className="rp-err">{err}</div>}
        {s && <div className="cx-kpis">
          {[['Người dùng', s.users, ''], ['Mới 24 giờ', s.new24h, s.new24h ? 'hot' : ''], ['Mới 7 ngày', s.new7d, ''], ['Dùng trong 7 ngày', s.active7d, ''], ['Đang online', s.online, 'ok'], ['Tin nhắn 24 giờ', s.messages24h, ''], ['Bài diễn đàn', s.posts, ''], ['Bị chặn', s.banned, s.banned ? 'err' : '']].map(([l, n, c]) => <div key={l as string} className={`cx-kpi ${c}`}><b>{n as number}</b><small>{l}</small></div>)}
          <div className="cx-kpi wide"><small>Ảnh & tệp ({s.files} tệp)</small><b>{fmtSize(s.storageBytes)} <span className="muted small">/ 1 GB miễn phí</span></b><i><em style={{ width: pct(s.storageBytes, FREE.storage) }} /></i></div>
          <div className="cx-kpi wide"><small>Database</small><b>{fmtSize(s.dbBytes)} <span className="muted small">/ 500 MB miễn phí</span></b><i><em style={{ width: pct(s.dbBytes, FREE.db) }} /></i></div>
        </div>}
        <div className="seg" style={{ alignSelf: 'flex-start' }}>{([['users', '👥 Người dùng'], ['ann', '📢 Thông báo trang chủ'], ['usage', '📊 Năng suất'], ['fb', '💌 Hộp góp ý']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        {tab === 'ann' && <AnnounceAdmin />}
        {tab === 'usage' && <UsageAdmin users={rows || []} />}
        {tab === 'fb' && <FeedbackAdmin users={rows || []} />}
        {tab === 'users' && <>
        {s && <Cleanup s={s} onDone={load} />}
        <div className="cx-tools">
          <div className="seg">{([['all', 'Tất cả'], ['new', 'Người mới'], ['online', 'Đang online'], ['banned', 'Bị chặn']] as const).map(([k, l]) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>)}</div>
          <span className="spacer" /><input className="input" style={{ width: 240 }} placeholder="Tìm tên, email…" value={term} onChange={e => setTerm(e.target.value)} />
        </div>
        <div className="cmx-users">
          <div className="cmx-ur head"><span>Người dùng</span><span>Lần đầu</span><span>Gần nhất</span><span>Phiên bản</span><span /></div>
          {list.map(u => <div key={u.id} className={`cmx-ur ${u.banned ? 'banned' : ''}`}>
            <span className="notr"><Avatar src={u.avatar} name={u.name} size={26} /><b>{u.name}</b>{isNew(u) && <span className="chip warn">Mới</span>}{online(u) && <i className="cx-online" title="Đang online" />}<small>{u.email}</small></span>
            <span>{new Date(u.created_at).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })}</span><span>{relTime(Date.parse(u.last_seen))}</span><span className="notr muted small">{u.app_version} · {u.os}</span>
            <span>{u.id !== me.id && <button className={`ghost sm ${u.banned ? '' : 'danger'}`} onClick={() => confirm(u.banned ? `Bỏ chặn ${u.name}?` : `Chặn ${u.name}? Người này vẫn đăng nhập được nhưng không gửi tin, đăng bài hay tải tệp lên được nữa.`) && call('cloud.setBan', u.id, !u.banned).then(load).catch(toastErr)}>{u.banned ? 'Bỏ chặn' : 'Chặn'}</button>}</span>
          </div>)}
        </div>
        </>}
        <div className="muted small" style={{ padding: '8px 2px', lineHeight: 1.6 }}>Ảnh/tệp mọi người gửi nằm trên Supabase (gói miễn phí: 1 GB tệp, 500 MB database, 5 GB tải xuống/tháng) — không nằm trên máy bạn hay máy người khác. Ảnh được nén còn ~200–500 KB trước khi tải lên, mỗi tệp tối đa 5 MB (video, file nặng gửi qua nhóm Telegram). Xoá tin/bài thì tệp đính kèm cũng bị xoá.</div>
      </div>
    </section>
  );
}

/** Admin: write the notices shown on everyone's Trang chủ. */
function AnnounceAdmin() {
  const blank = { title: '', body: '', level: 'info', link: '', pinned: false, days: '', files: [] as FileRef[] };
  const [f, setF] = useState<any>(blank); const [up, setUp] = useState(false); const pick = useRef<HTMLInputElement>(null);
  const addImgs = async (fs: File[]) => { const imgs = fs.filter(x => /^image\//.test(x.type)).slice(0, 4 - (f.files?.length || 0)); if (!imgs.length) return; setUp(true); try { const r = await uploadAll(imgs); setF((o: any) => ({ ...o, files: [...(o.files || []), ...r] })); } catch (e) { toastErr(e); } finally { setUp(false); } }; const [list, setList] = useState<any[] | null>(null); const [busy, setBusy] = useState(false);
  const load = () => call('cloud.announcements').then(setList).catch(toastErr);
  useEffect(() => { load(); }, []);
  const save = async () => {
    setBusy(true);
    try { await call('cloud.announce', { id: f.id, title: f.title, body: f.body, level: f.level, link: f.link || null, pinned: f.pinned, files: f.files || [], expires_at: f.days ? new Date(Date.now() + Number(f.days) * 864e5).toISOString() : f.expires_at || null }); toast(f.id ? 'Đã sửa thông báo' : 'Đã đăng thông báo lên Trang chủ của mọi người'); setF(blank); load(); }
    catch (e) { toastErr(e); } finally { setBusy(false); }
  };
  return <div className="ann-admin">
    <div className="ann-form">
      <b>{f.id ? 'Sửa thông báo' : 'Viết thông báo mới'}</b>
      <input className="input" placeholder="Tiêu đề (vd: NEXORA 1.2 có Hỏi AI trong tin tức)" maxLength={160} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} />
      <textarea className="input" rows={4} placeholder="Nội dung (tuỳ chọn) — dán ảnh vào đây cũng được" maxLength={4000} value={f.body} onChange={e => setF({ ...f, body: e.target.value })} onPaste={e => { const fs = [...e.clipboardData.files]; if (fs.length) { e.preventDefault(); addImgs(fs); } }} />
      <div className="ann-imgs">
        {(f.files || []).map((x: FileRef, k: number) => <div key={x.path} className="ann-img"><Files files={[x]} compact /><button className="iconbtn sm" title="Bỏ ảnh" onClick={() => setF({ ...f, files: f.files.filter((_: any, i: number) => i !== k) })}><Icon n="x" s={12} /></button></div>)}
        {(f.files?.length || 0) < 4 && <button className="ghost sm" disabled={up} onClick={() => pick.current?.click()}><Icon n="image" s={13} />{up ? 'Đang tải ảnh…' : 'Thêm ảnh (tối đa 4)'}</button>}
        <input ref={pick} type="file" accept="image/*" multiple hidden onChange={e => { addImgs([...(e.target.files || [])]); e.target.value = ''; }} />
      </div>
      <input className="input" placeholder="Link kèm theo (tuỳ chọn, https://…)" value={f.link || ''} onChange={e => setF({ ...f, link: e.target.value })} />
      <div className="ann-row">
        <div className="seg">{([['info', '📢 Thông báo'], ['new', '✨ Mới'], ['warn', '⚠️ Quan trọng']] as const).map(([k, l]) => <button key={k} className={f.level === k ? 'on' : ''} onClick={() => setF({ ...f, level: k })}>{l}</button>)}</div>
        <label className="nx-sw-opt" style={{ margin: 0 }}><input type="checkbox" checked={f.pinned} onChange={e => setF({ ...f, pinned: e.target.checked })} />Ghim lên đầu</label>
        <select className="input" style={{ width: 150 }} value={f.days} onChange={e => setF({ ...f, days: e.target.value })}><option value="">Không tự ẩn</option><option value="1">Tự ẩn sau 1 ngày</option><option value="3">Tự ẩn sau 3 ngày</option><option value="7">Tự ẩn sau 7 ngày</option><option value="30">Tự ẩn sau 30 ngày</option></select>
        <span className="spacer" />{f.id && <button className="ghost sm" onClick={() => setF(blank)}>Huỷ sửa</button>}
        <button className="btn-primary sm" style={{ padding: '0 14px' }} disabled={busy || !f.title.trim()} onClick={save}>{busy ? 'Đang đăng…' : f.id ? 'Lưu' : 'Đăng thông báo'}</button>
      </div>
    </div>
    <div className="ann-list">
      {list === null && <div className="muted small">Đang tải…</div>}
      {list && !list.length && <div className="muted small">Chưa có thông báo nào.</div>}
      {list?.map(a => <div key={a.id} className={`hb-ann ${a.level} ${a.pinned ? 'pin' : ''}`}>
        <div className="hb-ann-h"><span className="hb-lv">{a.level === 'warn' ? '⚠️ Quan trọng' : a.level === 'new' ? '✨ Mới' : '📢 Thông báo'}</span>{a.pinned && <span className="hb-pin">📌 Ghim</span>}<span className="spacer" /><span className="muted small">{relTime(Date.parse(a.created_at))}{a.expires_at ? ` · ẩn ${new Date(a.expires_at).toLocaleDateString('vi-VN')}` : ''}</span></div>
        <b>{a.title}</b>{a.body && <p>{a.body}</p>}{a.files?.length ? <Files files={a.files} compact /> : null}
        <div className="ann-acts"><button className="ghost sm" onClick={() => setF({ ...a, link: a.link || '', days: '', files: a.files || [] })}>Sửa</button><button className="ghost sm" onClick={() => call('cloud.announce', { ...a, pinned: !a.pinned }).then(load).catch(toastErr)}>{a.pinned ? 'Bỏ ghim' : 'Ghim'}</button><button className="ghost sm danger" onClick={() => confirm(`Xoá thông báo “${a.title}”?`) && call('cloud.unannounce', a.id).then(load).catch(toastErr)}>Xoá</button></div>
      </div>)}
    </div>
  </div>;
}

/** Admin: private feedback sent from “Góp ý cho tác giả” / “Liên hệ” (newest first). */
function FeedbackAdmin({ users }: { users: any[] }) {
  const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState('');
  const load = () => { setRows(null); setErr(''); call('cloud.feedbackList', 300).then(setRows).catch(e => setErr(errText(e))); };
  useEffect(load, []);
  const who = (id: string | null) => { const u = id && users.find(x => x.id === id); return u ? `${u.name} · ${u.email}` : 'Khách (chưa đăng nhập)'; };
  return <div className="usage-admin">
    <div className="cx-tools"><span className="muted small">Góp ý riêng gửi cho tác giả — chỉ admin đọc được, người gửi không sửa/xoá được.</span><span className="spacer" /><button className="ghost sm" onClick={load}>Tải lại</button></div>
    {err && <div className="rp-err">{err}</div>}
    {rows === null && !err && <div className="muted small">Đang tải…</div>}
    {rows && !rows.length && <div className="muted small" style={{ padding: 8 }}>Chưa có góp ý nào.</div>}
    {rows && rows.map(r => <div key={r.id} className="fb-item">
      <div className="fb-h"><b>{who(r.user_id)}</b><span className="muted small">{new Date(r.created_at).toLocaleString('vi-VN')} · v{r.version || '?'} · {r.platform || ''}</span></div>
      <div className="fb-m">{r.message}</div>
      {r.contact && <div className="muted small">Liên hệ lại: {r.contact}</div>}
    </div>)}
  </div>;
}

const NO_SAVED: any[] = [];
const PAGE_VN: Record<string, string> = { chat: 'Trò chuyện', home: 'Trang chủ', community: 'Cộng đồng', media: 'Thành phẩm', flows: 'Bảng ý tưởng', notes: 'Sổ tay', projects: 'Dự án', repos: 'Kho tool', extensions: 'Plugins', settings: 'Cài đặt', monitor: 'Theo dõi', guide: 'Hướng dẫn' };
/** Admin: what members who chose to share stats did over the last days (counts only — never message content). */
function UsageAdmin({ users }: { users: any[] }) {
  const [days, setDays] = useState(7); const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState('');
  useEffect(() => { setRows(null); call('cloud.usageAdmin', days).then(setRows).catch(e => setErr(errText(e))); }, [days]);
  const by = useMemo(() => {
    const m = new Map<string, any>();
    for (const r of rows || []) {
      const x = m.get(r.user_id) || { id: r.user_id, minutes: 0, ai: 0, convs: 0, days: 0, pages: {} as Record<string, number>, prov: {} as Record<string, number>, last: '' };
      x.minutes += r.minutes; x.ai += r.ai_msgs; x.convs += r.convs; x.days++; if (r.day > x.last) x.last = r.day;
      for (const [k, v] of Object.entries(r.pages || {})) x.pages[k] = (x.pages[k] || 0) + Number(v);
      for (const [k, v] of Object.entries(r.providers || {})) x.prov[k] = (x.prov[k] || 0) + Number(v);
      m.set(r.user_id, x);
    }
    return [...m.values()].sort((a, b) => b.minutes - a.minutes);
  }, [rows]);
  const u = (id: string) => users.find(x => x.id === id);
  const hm = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}g ${m % 60}p` : `${m}p`);
  const maxM = Math.max(1, ...by.map(b => b.minutes));
  return <div className="usage-admin">
    <div className="cx-tools"><div className="seg">{[1, 7, 30].map(d => <button key={d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>{d === 1 ? 'Hôm nay' : `${d} ngày`}</button>)}</div><span className="spacer" /><span className="muted small">Chỉ thành viên đã đồng ý chia sẻ · chỉ số lượng, không có nội dung chat</span></div>
    {err && <div className="rp-err">{err}</div>}
    {rows === null && !err && <div className="muted small">Đang tải…</div>}
    {rows && !by.length && <div className="muted small" style={{ padding: 8 }}>Chưa có ai chia sẻ thống kê trong khoảng này.</div>}
    {by.length > 0 && <div className="cmx-users">
      <div className="cmx-ur head ua"><span>Thành viên</span><span>Thời gian dùng</span><span>Tin nhắn AI</span><span>Hội thoại mới</span><span>Dùng nhiều nhất</span></div>
      {by.map(b => { const p = u(b.id); const topP = Object.entries(b.pages).sort((x: any, y: any) => y[1] - x[1]).slice(0, 3).map(([k, v]) => `${PAGE_VN[k] || k} ${hm(Number(v))}`).join(' · '); const pv = Object.entries(b.prov).map(([k, v]) => `${k === 'codex' ? 'Codex' : 'Claude'} ${v}`).join(' · '); return (
        <div key={b.id} className="cmx-ur ua">
          <span className="notr"><Avatar src={p?.avatar} name={p?.name || '?'} size={26} /><b>{p?.name || b.id.slice(0, 8)}</b><small>{b.days} ngày có dùng · gần nhất {b.last}</small></span>
          <span><b>{hm(b.minutes)}</b><i className="ua-bar"><em style={{ width: `${(b.minutes / maxM) * 100}%` }} /></i></span>
          <span><b>{b.ai}</b>{pv && <small className="muted"> {pv}</small>}</span><span>{b.convs}</span><span className="muted small">{topP || '—'}</span>
        </div>); })}
    </div>}
  </div>;
}

function Cleanup({ s, onDone }: { s: any; onDone: () => void }) {
  const [busy, setBusy] = useState('');
  const used = s.storageBytes / FREE.storage; const dbUsed = s.dbBytes / FREE.db;
  const run = async (label: string, ask: string, fn: () => Promise<any>, msg: (r: any) => string) => {
    if (!confirm(ask)) return;
    setBusy(label);
    try { const r = await fn(); toast(msg(r)); onDone(); } catch (e) { toastErr(e); } finally { setBusy(''); }
  };
  const files = (days: number | null) => run(days == null ? 'all' : `d${days}`,
    days == null ? 'Xoá TOÀN BỘ ảnh/tệp mọi người đã gửi (chat, diễn đàn, tin riêng)? Chữ vẫn giữ. Không khôi phục được.' : `Xoá mọi ảnh/tệp gửi trước ${days} ngày qua? Chữ vẫn giữ. Không khôi phục được.`,
    () => call('cloud.adminCleanFiles', days), r => `Đã xoá ${r.removed} tệp`);
  return (
    <div className={`cx-clean ${used > 0.8 || dbUsed > 0.8 ? 'warn' : ''}`}>
      <div className="cx-clean-h"><b>Dọn dung lượng</b>
        {used > 0.8 || dbUsed > 0.8 ? <span className="chip err">Sắp đầy gói miễn phí — nên dọn</span> : <span className="muted small">Gói miễn phí còn dư. Khi gần đầy, dọn ở đây thay vì nâng gói.</span>}</div>
      <div className="cx-clean-b">
        <button className="ghost sm" disabled={!!busy} onClick={() => files(90)}>{busy === 'd90' ? 'Đang xoá…' : 'Xoá ảnh/tệp cũ hơn 90 ngày'}</button>
        <button className="ghost sm" disabled={!!busy} onClick={() => files(30)}>{busy === 'd30' ? 'Đang xoá…' : 'Xoá ảnh/tệp cũ hơn 30 ngày'}</button>
        <button className="ghost sm danger" disabled={!!busy} onClick={() => files(null)}>{busy === 'all' ? 'Đang xoá…' : 'Xoá toàn bộ ảnh/tệp'}</button>
        <button className="ghost sm danger" disabled={!!busy} onClick={() => run('chat', 'Xoá SẠCH Phòng chung (mọi tin nhắn + ảnh trong đó) để bắt đầu lại? Diễn đàn và tin nhắn riêng vẫn giữ. Không khôi phục được.', () => call('cloud.adminClearChat'), r => `Đã xoá ${r.messages} tin, ${r.files} tệp — Phòng chung trống`)}>{busy === 'chat' ? 'Đang xoá…' : 'Reset Phòng chung'}</button>
      </div>
    </div>
  );
}

function SetupNeeded() {
  return (
    <div className="page">
      <h2>Cộng đồng NEXORA</h2>
      <div className="hcard" style={{ maxWidth: 720, lineHeight: 1.6 }}>
        <b>Chưa bật máy chủ cộng đồng.</b>
        <div className="muted small" style={{ marginTop: 6 }}>Đăng nhập bằng Gmail và phòng chat cần một dự án Supabase (miễn phí). Tác giả làm 1 lần theo file <code>cloud/SETUP.md</code> trong thư mục mã nguồn NEXORA, dán địa chỉ và khoá công khai vào <code>src/main/cloud.config.json</code>, build lại — từ đó mọi người mở app sẽ phải đăng nhập Google và chat được với nhau ở đây.</div>
      </div>
    </div>
  );
}
