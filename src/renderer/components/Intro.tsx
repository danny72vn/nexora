// Launch intro (animated logo) and the animated hero at the top of Home.
import { useEffect, useState } from 'react';
import markUrl from '../assets/mark.png';
import { call } from '../api';

export function Intro({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const [t0] = useState(() => Date.now()); const [out, setOut] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const left = Math.max(0, 2900 - (Date.now() - t0));
    const a = setTimeout(() => setOut(true), left); const b = setTimeout(onDone, left + 600);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [ready]);
  const skip = () => { if (!ready) return; setOut(true); setTimeout(onDone, 350); };
  return (
    <div className={`intro ${out ? 'out' : ''}`} onClick={skip}>
      <div className="intro-grid" />
      <div className="intro-glow" />
      <div className="intro-core">
        <svg className="intro-rings" viewBox="0 0 300 300">
          <defs><linearGradient id="rg" x1="0" x2="1"><stop offset="0" stopColor="#6b8cff" /><stop offset="1" stopColor="#c86bff" /></linearGradient></defs>
          <circle cx="150" cy="150" r="138" className="r1" />
          <circle cx="150" cy="150" r="118" className="r2" />
          <circle cx="150" cy="150" r="98" className="r3" />
          {Array.from({ length: 24 }).map((_, i) => <line key={i} x1="150" y1="6" x2="150" y2={i % 6 ? 14 : 22} className="tick" transform={`rotate(${i * 15} 150 150)`} />)}
        </svg>
        <img src={markUrl} className="intro-logo" draggable={false} />
        <div className="intro-scan" />
      </div>
      <div className="intro-name">{'NEXORA'.split('').map((c, i) => <span key={i} style={{ animationDelay: `${0.55 + i * 0.07}s` }}>{c}</span>)}</div>
      <div className="intro-tag">AI Workspace &amp; Monitor</div>
      <div className="intro-sub">Claude Code · Codex · Kling · Dreamina · ElevenLabs — làm việc, theo dõi hạn mức và lưu bài học ở một nơi</div>
      <div className="intro-by">by <span className="notr">Hoang Duc Anh (Danny)</span> {ready ? '· bấm để vào' : '· đang khởi động…'}</div>
    </div>
  );
}

/** Content of the small launch window: the intro, which turns to "bấm để vào" once the main window is ready. */
export function Splash() {
  const [ready, setReady] = useState(false);
  useEffect(() => { const t = setInterval(() => call('app.isReady').then((r: boolean) => { if (r) { setReady(true); clearInterval(t); } }).catch(() => {}), 300); return () => clearInterval(t); }, []);
  return <Intro ready={ready} onDone={() => call('splash.done')} />;
}

/** Top of the Home page: the logo with the same orbit/scan motion as the launch intro, and what NEXORA is for. */
export function HomeHero({ right }: { right?: React.ReactNode }) {
  return (
    <div className="hhero">
      <div className="hhero-grid" />
      <div className="hhero-logo">
        <svg className="intro-rings" viewBox="0 0 300 300">
          <defs><linearGradient id="rg" x1="0" x2="1"><stop offset="0" stopColor="#6b8cff" /><stop offset="1" stopColor="#c86bff" /></linearGradient></defs>
          <circle cx="150" cy="150" r="138" className="r1" />
          <circle cx="150" cy="150" r="118" className="r2" />
          <circle cx="150" cy="150" r="98" className="r3" />
          {Array.from({ length: 24 }).map((_, i) => <line key={i} x1="150" y1="6" x2="150" y2={i % 6 ? 14 : 22} className="tick" transform={`rotate(${i * 15} 150 150)`} />)}
        </svg>
        <img src={markUrl} draggable={false} />
        <div className="intro-scan" />
      </div>
      <div className="hhero-txt">
        <div className="hhero-name">NEXORA <span>AI Workspace &amp; Monitor</span></div>
        <div className="hhero-sub">Claude Code, Codex và các nền tảng tạo ảnh/video/giọng ở một chỗ: trò chuyện với agent, theo dõi hạn mức còn lại, token đã đốt, lưu bài học vào Sổ tay và xem lại thành phẩm.</div>
      </div>
      {right && <div className="hhero-act">{right}</div>}
    </div>
  );
}
