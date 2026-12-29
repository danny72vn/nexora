// First-visit welcome like a game: a short motion intro, then Nexo flies around the screen, dims everything except
// the part it's explaining, taps it with a pointer and tells you what it does. "Tiếp" / "Bỏ qua" any time.
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
const Intro3D = lazy(() => import('./Intro3D'));
import markUrl from '../assets/mark.png';
import { getState, set, setUI, useStore, type Page } from '../state';
import { sfx, burst } from './Sfx';
import { sayClip, stopSpeak } from './Voice';

type Step = { sel?: string; page?: Page; emo: string; title: string; body: string; say?: string };
const STEPS: Step[] = [
  { sel: '[data-tour="home"]', page: 'home', emo: '🏠', title: 'Trang chủ', body: 'Xem nhanh mọi thứ: máy đang chạy ra sao, hạn mức từng tài khoản AI, thông báo từ admin và bài hay nên đọc hôm nay.' },
  { sel: '[data-tour="claude"]', page: 'chat', emo: '💬', title: 'Claude Code', body: 'Trò chuyện và giao việc cho Claude Code. Mỗi tài khoản có lịch sử riêng, không lẫn lộn.' },
  { sel: '[data-tour="codex"]', emo: '⚙️', title: 'Codex', body: 'Tương tự với Codex. Bên trái là danh sách hội thoại theo thư mục, bên phải là hạn mức đang dùng.' },
  { sel: '[data-tour="acct"]', emo: '👤', title: 'Đổi tài khoản', body: 'Có nhiều tài khoản Cá nhân / Công ty? Chọn ở đây. Hết token giữa chừng thì ⋯ trên hội thoại → “Chuyển sang tài khoản khác”.' },
  { sel: '[data-tour="space"]', emo: '🗂', title: 'Không gian', body: 'Thành phẩm, Bảng ý tưởng, Sổ tay, Dự án và Plugins & MCP — gom chung một chỗ cho gọn. Kho tool nằm ngay cạnh trên thanh menu.' },
  { sel: '[data-tour="learn"]', emo: '📚', title: 'Kiến thức', body: 'Tin tức & bài học AI chọn theo mục tiêu của bạn. Mỗi bài có nút Hỏi AI (tóm tắt tiếng Việt) và nút Lưu để đọc sau.' },
  { sel: '[data-tour="mode"]', emo: '🧭', title: 'Chế độ hiển thị', body: 'Standard đủ 3 cột, Focus chỉ khung chat, Developer thêm panel kỹ thuật. Phím tắt ⌘1 / ⌘2 / ⌘3.' },
  { sel: '[data-tour="bell"]', emo: '🔔', title: 'Thông báo', body: 'AI làm xong, chờ bạn duyệt, tin nhắn bạn bè… đều báo ở đây.' },
  { sel: '.mascot', emo: '🤖', title: 'Nexo — trợ lý của bạn', body: 'Bấm vào mình để trò chuyện bằng giọng nói, đổi giọng, nhận mẹo hay. Kéo mình đi chỗ khác nếu che mất nha!' },
  { sel: '[data-tour="more"]', emo: '✨', title: 'Thêm', body: 'Hướng dẫn, ngôn ngữ, ẩn/hiện mục trên thanh trên, góp ý cho tác giả. Xem lại hướng dẫn này bất cứ lúc nào trong menu Nexo.' },
];

let startFn: ((intro: boolean) => void) | null = null;
export const startTour = (intro = false) => startFn?.(intro);
(window as any).__startTour = startTour; // test hook

export function TourHost() {
  const ui = useStore(s => s.ui); const ready = useStore(s => s.ready);
  const [mode, setMode] = useState<null | 'intro' | 'tour'>(null);
  startFn = (intro) => { setMode(intro ? 'intro' : 'tour'); };
  // first visit (after Nexo learned your name): intro then tour, once
  useEffect(() => { if (ready && ui.onboarded && !ui.tourDone && !mode) { const t = setTimeout(() => setMode('intro'), 1200); return () => clearTimeout(t); } }, [ready, ui.onboarded]);
  useEffect(() => { document.body.classList.toggle('touring', !!mode); }, [mode]);
  const end = () => { setMode(null); stopSpeak(); setUI({ tourDone: true }); };
  const [flat, setFlat] = useState(false); // WebGL unavailable → the 2D intro
  if (mode === 'intro') return flat ? <IntroFilm onDone={() => setMode('tour')} onSkip={end} /> : <Suspense fallback={<div className="i3" />}><Intro3D onDone={() => setMode('tour')} onSkip={end} onFail={() => setFlat(true)} /></Suspense>;
  if (mode === 'tour') return <Spot onEnd={end} />;
  return null;
}

/** ~9 s motion intro: logo assembles, the four big ideas fly in, then "Bắt đầu nào". */
function IntroFilm({ onDone, onSkip }: { onDone: () => void; onSkip: () => void }) {
  const [sc, setSc] = useState(0);
  useEffect(() => {
    const T = [0, 2600, 5600, 8200]; const ts = T.map((t, i) => setTimeout(() => { setSc(i); sfx(i === 0 ? 'sparkle' : i === 3 ? 'heart' : 'whoosh'); }, t));
    const e = setTimeout(onDone, 9600);
    const k = (ev: KeyboardEvent) => { if (ev.key === 'Escape') onSkip(); if (ev.key === 'Enter') onDone(); };
    addEventListener('keydown', k);
    return () => { ts.forEach(clearTimeout); clearTimeout(e); removeEventListener('keydown', k); };
  }, []);
  const name = getState().ui.userName;
  return <div className="film">
    <div className="film-bg"><i className="f-grid" /><i className="f-orb o1" /><i className="f-orb o2" /><i className="f-beam" />{Array.from({ length: 26 }).map((_, i) => <b key={i} className="f-star" style={{ left: `${(i * 37) % 100}%`, top: `${(i * 53) % 100}%`, animationDelay: `${(i % 7) * 0.4}s` }} />)}</div>
    {sc === 0 && <div className="film-s s0"><div className="f-logo"><span className="f-ring r1" /><span className="f-ring r2" /><img src={markUrl} draggable={false} /></div><h1>{'NEXORA'.split('').map((c, i) => <span key={i} style={{ animationDelay: `${0.5 + i * 0.08}s` }}>{c}</span>)}</h1><p>AI Workspace & Monitor</p></div>}
    {sc === 1 && <div className="film-s s1"><h2>Mọi AI của bạn, <em>một chỗ</em></h2><div className="f-cards">{[['💬', 'Claude Code & Codex', 'nhiều tài khoản, lịch sử riêng'], ['📊', 'Hạn mức & credit', 'biết còn bao nhiêu, nên dùng tk nào'], ['🗂', 'Không gian làm việc', 'thành phẩm, quy trình, dự án']].map(([e, t, d], i) => <div key={t} className="f-card" style={{ animationDelay: `${i * 0.25}s` }}><span>{e}</span><b>{t}</b><small>{d}</small></div>)}</div></div>}
    {sc === 2 && <div className="film-s s1"><h2>Học & làm cùng <em>cộng đồng</em></h2><div className="f-cards">{[['🌐', 'Phòng chung', 'ai đang online, hỏi đáp, khoe thành phẩm'], ['📰', 'Tin tức & bài học AI', 'Hỏi AI, lưu bài đọc sau'], ['🤖', 'Nexo', 'trợ lý biết nói, nhắc mẹo hay']].map(([e, t, d], i) => <div key={t} className="f-card" style={{ animationDelay: `${i * 0.25}s` }}><span>{e}</span><b>{t}</b><small>{d}</small></div>)}</div></div>}
    {sc === 3 && <div className="film-s s3"><h2>{name ? `Sẵn sàng chưa, ${name}?` : 'Sẵn sàng chưa?'}</h2><p>Nexo dẫn bạn đi một vòng nhé ✨</p></div>}
    <div className="film-bar"><i style={{ animationDuration: '9.6s' }} /></div>
    <div className="film-acts"><button className="ghost sm" onClick={onSkip}>Bỏ qua</button><button className="btn-primary sm" style={{ padding: '0 14px' }} onClick={onDone}>Vào hướng dẫn →</button></div>
  </div>;
}

/** The spotlight tour: dims the screen except the step's target; Nexo hovers beside it and taps it. */
function Spot({ onEnd }: { onEnd: () => void }) {
  const [i, setI] = useState(0); const [r, setR] = useState<DOMRect | null>(null); const [vw, setVw] = useState({ w: innerWidth, h: innerHeight });
  const st = STEPS[i]; const botRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (st.page && getState().page !== st.page) set({ page: st.page }); sfx(i ? 'pop' : 'sparkle'); if (!getState().ui.nexoMute) sayClip(`tour${i}`, `${st.title}. ${st.body}`); }, [i]);
  useLayoutEffect(() => {
    let n = 0; const find = () => { const el = st.sel ? document.querySelector(st.sel) as HTMLElement | null : null; setR(el ? el.getBoundingClientRect() : null); if (!el && n++ < 10) t = setTimeout(find, 120); };
    let t: any = setTimeout(find, 80); const rs = () => { setVw({ w: innerWidth, h: innerHeight }); find(); }; addEventListener('resize', rs);
    return () => { clearTimeout(t); removeEventListener('resize', rs); };
  }, [i]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onEnd(); if (e.key === 'ArrowRight' || e.key === 'Enter') next(); if (e.key === 'ArrowLeft') setI(x => Math.max(0, x - 1)); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); });
  const next = () => { if (i < STEPS.length - 1) setI(i + 1); else { const b = botRef.current?.getBoundingClientRect(); if (b) burst(b.left + 30, b.top + 10, 'heart', 10); sfx('heart'); if (!getState().ui.nexoMute) sayClip('tour_done', ''); setTimeout(onEnd, 350); } };
  const pad = 8; const hole = r ? { left: r.left - pad, top: r.top - pad, width: r.width + pad * 2, height: r.height + pad * 2 } : { left: vw.w / 2, top: vw.h / 2, width: 0, height: 0 };
  // card + Nexo go below the target if there's room, otherwise above; clamp inside the window
  const below = !r || r.bottom + 260 < vw.h; const cw = 380;
  const cx = Math.max(16, Math.min(vw.w - cw - 16, (r ? r.left + r.width / 2 : vw.w / 2) - cw / 2 + 40));
  const cy = r ? (below ? r.bottom + 70 : Math.max(16, r.top - 250)) : vw.h / 2 - 110;
  const bx = Math.max(8, Math.min(vw.w - 90, (r ? r.left + r.width / 2 : vw.w / 2) - 120)); const by = r ? (below ? r.bottom + 14 : r.top - 80) : cy - 80;
  return <div className="spot" onMouseDown={e => e.stopPropagation()}>
    <div className="spot-hole" style={hole} />
    {r && <div className="spot-tap" style={{ left: r.left + r.width / 2, top: r.top + r.height / 2 }}><i /><span>👆</span></div>}
    <div ref={botRef} className="spot-bot" style={{ left: bx, top: by }}><MiniBot /></div>
    <div className="spot-card" style={{ left: cx, top: cy, width: cw }} key={i}>
      <div className="spot-ill">{st.emo}</div>
      <div className="spot-c">
        <div className="spot-k">Bước {i + 1}/{STEPS.length}</div>
        <b>{st.title}</b><p>{st.body}</p>
        <div className="spot-dots">{STEPS.map((_, k) => <i key={k} className={k === i ? 'on' : k < i ? 'done' : ''} onClick={() => setI(k)} />)}</div>
        <div className="spot-acts"><button className="ghost sm" onClick={onEnd}>Bỏ qua</button><span className="spacer" />{i > 0 && <button className="ghost sm" onClick={() => setI(i - 1)}>← Trước</button>}<button className="btn-primary sm" style={{ padding: '0 14px' }} onClick={next}>{i < STEPS.length - 1 ? 'Tiếp →' : 'Xong 🎉'}</button></div>
      </div>
    </div>
  </div>;
}
function MiniBot() {
  return <svg viewBox="0 0 80 80" width="64" height="64">
    <defs><linearGradient id="tb" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#8d7bff" /><stop offset="1" stopColor="#5aa8ff" /></linearGradient></defs>
    <line x1="40" y1="8" x2="40" y2="16" stroke="#cfd6ff" strokeWidth="2" /><circle cx="40" cy="7" r="4" fill="#7fe9ff" className="tb-ant" />
    <rect x="14" y="16" width="52" height="42" rx="18" fill="url(#tb)" /><rect x="21" y="25" width="38" height="22" rx="10" fill="#141a3a" />
    <ellipse cx="32" cy="36" rx="3.6" ry="4.4" fill="#7fe9ff" className="tb-eye" /><ellipse cx="48" cy="36" rx="3.6" ry="4.4" fill="#7fe9ff" className="tb-eye" />
    <circle cx="25" cy="49" r="3" fill="#ff9cc8" opacity=".6" /><circle cx="55" cy="49" r="3" fill="#ff9cc8" opacity=".6" />
    <path d="M34 52 Q40 56 46 52" stroke="#e6ecff" strokeWidth="2" fill="none" strokeLinecap="round" />
    <rect x="62" y="30" width="12" height="7" rx="3.5" fill="#8d7bff" className="tb-arm" />
  </svg>;
}
