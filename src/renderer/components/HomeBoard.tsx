// Trang chủ: Claude Code / Codex release notes + a few practical lessons worth reading today (click → Cộng đồng → Tin tức).
import { useEffect, useState } from 'react';
import { call, onEvent } from '../api';
import { Icon } from './Icon';
import { relTime } from './ui';
import { pickLessons, openNews } from '../pages/Community';
import { set } from '../state';

const UP_NAME = { claude: 'Claude Code', codex: 'Codex' } as const;
/** Claude Code / Codex just updated on this Mac: their official notes, newest first. */
function UpstreamNews() {
  const [list, setList] = useState<any[]>([]); const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const load = () => call('upstream.list').then(setList).catch(() => {});
    load(); const off = onEvent(ch => { if (ch === 'upstream:changed') load(); }); return () => { off?.(); };
  }, []);
  return <>{list.slice(0, 3).map(n => { const on = open === n.id; const main = n.items.filter((i: any) => i.sec === 'Mới'); const show = on ? n.items : (main.length ? main : n.items).slice(0, 2); return (
    <div key={n.id} className={`hb-ann new up ${n.read ? '' : 'unread'}`} onClick={() => { setOpen(on ? null : n.id); if (!n.read) call('upstream.read', n.id); }}>
      <div className="hb-ann-h"><span className="hb-lv">{n.tool === 'claude' ? '🟠' : '⚫'} {UP_NAME[n.tool as 'claude' | 'codex']} {n.version}</span>{!n.read && <span className="up-dot">mới cập nhật</span>}<span className="spacer" /><span className="muted small">{relTime(n.at)}</span>
        <button className="up-x" title="Ẩn" onClick={e => { e.stopPropagation(); call('upstream.dismiss', n.id); }}>×</button></div>
      <ul className="up-l notr">{show.map((i: any, k: number) => <li key={k} className={on ? '' : 'clip'}>{on && <em>{i.sec} · </em>}{i.text}</li>)}</ul>
      {!on && n.items.length > show.length && <span className="muted small">+{n.items.length - show.length} mục nữa — bấm để xem</span>}
      {on && <div className="up-act"><button className="linkbtn small" onClick={e => { e.stopPropagation(); call('upstream.explain', n.id); }}>Nhờ Claude giải thích tiếng Việt</button><button className="linkbtn small" onClick={e => { e.stopPropagation(); call('shell.openExternal', n.url); }}>Trang gốc ↗</button></div>}
    </div>); })}</>;
}
export function HomeBoard() {
  const [less, setLess] = useState<any[] | null>(null); const [upN, setUpN] = useState<number | null>(null);
  useEffect(() => {
    pickLessons(4).then(setLess).catch(() => setLess([]));
    const load = () => call('upstream.list').then((l: any[]) => setUpN(l.length)).catch(() => setUpN(0));
    load(); const off = onEvent(ch => { if (ch === 'upstream:changed') load(); }); return () => { off?.(); };
  }, []);
  return (
    <div className="hb">
      <div className="hb-col">
        <div className="hcard-h"><Icon n="bell" s={14} />Bảng thông báo<span className="spacer" /><span className="muted small">Claude Code & Codex</span></div>
        <UpstreamNews />
        {upN === 0 && <div className="muted small hb-empty">Chưa có cập nhật mới. Khi Claude Code hay Codex lên bản mới, ghi chú sẽ hiện ở đây.</div>}
      </div>
      <div className="hb-col">
        <div className="hcard-h"><Icon n="sparkle" s={14} />Bài hay nên đọc hôm nay<span className="spacer" /><button className="linkbtn small" onClick={() => set({ page: 'learn' })}>Xem tất cả →</button></div>
        {less === null && <div className="muted small hb-empty">Đang tìm bài hay cho bạn…</div>}
        {less && !less.length && <div className="muted small hb-empty">Chưa tải được bài — kiểm tra mạng.</div>}
        <div className="hb-less">{less?.map(l => (
          <button key={l.link} className="hb-l" onClick={() => openNews(l)} title={l.title}>
            {l.image ? <img src={l.image} referrerPolicy="no-referrer" onError={e => { e.currentTarget.style.display = 'none'; }} /> : <span className="hb-l-ph">📘</span>}
            <span className="hb-l-t"><b className="notr">{l.title}</b><small>{l.source}{l.date ? ` · ${relTime(l.date)}` : ''}</small></span>
          </button>))}</div>
      </div>
    </div>
  );
}
