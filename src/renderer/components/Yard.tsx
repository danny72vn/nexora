// Home "yard": a wide strip where Nexo walks around, greets you and points at live machine stats — clock/date,
// Wi-Fi, network throughput, CPU, RAM, how much the AI processes use, battery and disk. All numbers come from
// sys.stats (macOS tools on this machine); nothing is simulated. Polls every 3 s only while Home is open.
import { useEffect, useRef, useState } from 'react';
import { call } from '../api';
import { Icon } from './Icon';
import { U } from './Nexo';
import { pickLessons, openNews } from '../pages/Community';
import { sfx, burst } from './Sfx';
import { still } from '../still';
import { tr, langInfo } from '../i18nDom';
import markUrl from '../assets/mark.png';

type S = any;
const GB = (b: number) => (b / 2 ** 30).toFixed(b >= 10 * 2 ** 30 ? 0 : 1);
const rate = (b: number | null) => (b == null ? '—' : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB/s` : b >= 1e3 ? `${Math.round(b / 1e3)} KB/s` : `${Math.round(b)} B/s`);
const pct = (n: number | null | undefined) => (n == null ? '—' : `${Math.round(n)}%`);
const sig = (r: number | null) => (r == null ? null : r >= -60 ? 'mạnh' : r >= -70 ? 'ổn' : 'yếu');
const lvl = (n: number | null | undefined, w = 70, e = 88) => (n == null ? '' : n >= e ? 'err' : n >= w ? 'warn' : 'ok');
const DOW = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

function useSys() {
  const [s, setS] = useState<S | null>(null);
  useEffect(() => {
    let alive = true;
    let n = 0; // every 3 s while in use, every 15 s when the window is in the background
    const tick = () => !document.hidden && (!still || n++ % 5 === 0) && call('sys.stats').then(r => alive && setS(r)).catch(() => {});
    tick(); const t = setInterval(tick, 3000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  return s;
}
function useNow() { const [n, setN] = useState(new Date()); useEffect(() => { const t = setInterval(() => setN(new Date()), 1000); return () => clearInterval(t); }, []); return n; }

// Nexo's own little lines for its chill break (original, light-hearted)
const VERSES = [
  'Gió chiều nhè nhẹ thổi qua, việc nhiều cũng phải pha trà nghỉ ngơi ☕',
  'Code chạy êm như mây trôi, lỗi nào rồi cũng có lời giải thôi 🌤',
  'Mỗi ngày một bước nhỏ xinh, cuối tháng nhìn lại thấy mình đi xa 🌱',
  'Ý tưởng hay hay ghé chơi, những lúc mình thả lỏng người nghỉ tay 🎧',
  'Prompt viết rõ một chút, AI làm đúng ngay phút đầu tiên ✨',
  'Màn hình sáng, mắt cần nghỉ — nhìn xa một chút rồi mình làm tiếp nha 👀',
  'Ngồi đây ngắm số nhảy múa, máy còn khoẻ re, mình cũng chill tí nè 🍃',
  'Uống ngụm nước, vươn vai nào — người khoẻ thì việc nào cũng xong 💧',
];
export function Yard({ right }: { right?: React.ReactNode }) {
  const s = useSys(); const now = useNow();
  const h = now.getHours(); const part = h < 11 ? 'sáng' : h < 13 ? 'trưa' : h < 18 ? 'chiều' : 'tối';
  const memP = s ? (s.mem.used / s.mem.total) * 100 : null;
  const aiCpu = s?.ai?.cpu ?? null;
  const chips: { id: string; icon: string; label: string; value: string; sub?: string; tone?: string; say: () => string }[] = s ? [
    { id: 'wifi', icon: 'sync', label: s.wifi?.on ? 'Wi‑Fi' : s.wifi?.wired ? 'Mạng dây' : 'Mạng', value: s.wifi?.on ? (s.wifi.ssid || s.wifi.band || 'đã kết nối') : s.net.iface ? 'đã kết nối' : 'mất mạng',
      sub: s.wifi?.on ? [s.wifi.rssi != null ? `sóng ${sig(s.wifi.rssi)}` : null, s.wifi.rate ? `${s.wifi.rate} Mbps` : null].filter(Boolean).join(' · ') : undefined, tone: !s.net.iface ? 'err' : s.wifi?.rssi != null && s.wifi.rssi < -70 ? 'warn' : 'ok',
      say: () => !s.net.iface ? tr('Máy đang mất mạng — AI sẽ không chạy được đâu.') : s.wifi?.on ? `${tr(`Sóng Wi‑Fi ${sig(s.wifi.rssi) || 'ổn'}`)} (${s.wifi.rssi ?? '—'} dBm, ${s.wifi.band || '—'}). ${tr(`Tốc độ kết nối ${s.wifi.rate || '—'} Mbps.`)}` : tr('Đang dùng mạng dây, ổn định lắm.') },
    { id: 'net', icon: 'chevD', label: 'Mạng lúc này', value: `↓ ${rate(s.net.rx)}`, sub: `↑ ${rate(s.net.tx)}`, say: () => tr(`Mạng đang tải xuống ${rate(s.net.rx)}, tải lên ${rate(s.net.tx)}.`) },
    { id: 'cpu', icon: 'cpu', label: 'CPU', value: pct(s.cpu), sub: `${s.cores} nhân`, tone: lvl(s.cpu), say: () => `${tr(`CPU đang chạy ${pct(s.cpu)}.`)} ${tr(s.cpu > 80 ? 'Hơi nặng, chờ xíu cho máy thở nha.' : 'Máy còn khoẻ.')}` },
    { id: 'ram', icon: 'layers', label: 'RAM', value: pct(memP), sub: `${GB(s.mem.used)}/${GB(s.mem.total)} GB`, tone: lvl(memP, 80, 92), say: () => `${tr(`RAM đang dùng ${GB(s.mem.used)}/${GB(s.mem.total)} GB (${pct(memP)}).`)}${memP! > 90 ? ' ' + tr('Gần đầy, tắt bớt app không dùng nha.') : ''}` },
    { id: 'ai', icon: 'sparkle', label: 'AI đang dùng', value: `${GB(s.ai.rss)} GB`, sub: `CPU ${pct(aiCpu)} · ${s.ai.n} tiến trình`, tone: lvl((s.ai.rss / s.mem.total) * 100, 30, 50),
      say: () => tr(`Claude Code, Codex và NEXORA đang chiếm ${GB(s.ai.rss)} GB RAM (${pct((s.ai.rss / s.mem.total) * 100)} máy) và ${pct(aiCpu)} CPU.`) },
    ...(s.battery ? [{ id: 'bat', icon: 'plug', label: 'Pin', value: `${s.battery.pct}%`, sub: s.battery.ac ? (s.battery.state === 'charging' ? 'đang sạc' : 'cắm sạc') : s.battery.remaining ? `còn ~${s.battery.remaining}` : 'dùng pin', tone: !s.battery.ac && s.battery.pct < 20 ? 'err' : !s.battery.ac && s.battery.pct < 40 ? 'warn' : 'ok',
      say: () => s.battery.ac ? tr(`Pin ${s.battery.pct}%, đang cắm sạc — cứ chạy AI thoải mái.`) : `${tr(`Pin còn ${s.battery.pct}%.`)}${s.battery.remaining ? ' ' + tr(`Dùng được khoảng ${s.battery.remaining}.`) : ''}${s.battery.pct < 25 ? ' ' + tr('Cắm sạc trước khi gen video dài nha!') : ''}` }] : []),
    ...(s.disk ? [{ id: 'disk', icon: 'db', label: 'Ổ đĩa trống', value: `${GB(s.disk.free)} GB`, sub: `/${GB(s.disk.total)} GB`, tone: s.disk.free < 20 * 2 ** 30 ? 'err' : s.disk.free < 60 * 2 ** 30 ? 'warn' : 'ok', say: () => `${tr(`Ổ đĩa còn trống ${GB(s.disk.free)} GB.`)} ${tr(s.disk.free < 30 * 2 ** 30 ? 'Sắp đầy, dọn bớt video cũ nha.' : 'Đủ chỗ render video.')}` }] : []),
  ] : [];

  // Nexo walks to one chip at a time and talks about it; the greeting comes first
  const [step, setStep] = useState(-1); const [x, setX] = useState(0.55); const [dir, setDir] = useState(1); const [moving, setMoving] = useState(false);
  const lane = useRef<HTMLDivElement>(null); const chipRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const hover = useRef(false); const hold = useRef(0);
  useEffect(() => {
    const t = setInterval(() => { if (hold.current > 0) { hold.current--; return; } if (!hover.current && !document.hidden && !still) setStep(v => v + 1); }, 6500);
    return () => clearInterval(t);
  }, []);
  // each round: every chip, then a greeting; every other round Nexo also suggests a lesson and sits down to chill with a short verse
  const [less, setLess] = useState<any[]>([]);
  useEffect(() => { pickLessons(5).then(setLess).catch(() => {}); }, []);
  const per = chips.length + 3; const round = step < 0 ? 0 : Math.floor(step / per); const slot = step < 0 ? -1 : step % per;
  const extra = slot >= chips.length + 1 && round % 2 === 1 ? (slot === chips.length + 1 ? 'lesson' : 'chill') : null;
  const lesson = extra === 'lesson' && less.length ? less[round % less.length] : null;
  const chill = extra === 'chill' || (extra === 'lesson' && !lesson);
  const cur = step < 0 || !chips.length || extra ? null : chips[slot] || null;
  useEffect(() => { if (chill) hold.current = 2; }, [chill, step]); // sit a little longer
  useEffect(() => {
    const L = lane.current; if (!L) return;
    const W = L.clientWidth || 1;
    let nx = 0.55;
    if (cur) { const el = chipRefs.current[cur.id]; if (el) nx = (el.offsetLeft + el.offsetWidth / 2) / W; }
    nx = Math.max(0.04, Math.min(0.96, nx));
    setDir(nx >= x ? 1 : -1); setMoving(true); setX(nx);
    const t = setTimeout(() => setMoving(false), 1600); return () => clearTimeout(t);
  }, [cur?.id, step < 0]);
  const said = chill ? VERSES[(round + now.getDate()) % VERSES.length] : lesson ? `📘 Có bài này hay nè: “${lesson.title}” — bấm vào mình để đọc nha!` : cur ? cur.say() : tr(`Chào buổi ${part} ${U()}! Hôm nay ${DOW[now.getDay()]}, ${now.getDate()}/${now.getMonth() + 1}/${now.getFullYear()}.`);

  return (
    <div className="yard">
      <div className="yard-bg"><div className="yard-aurora a1" /><div className="yard-aurora a2" /><div className="yard-grid" /><div className="yard-floor"><i /></div><div className="yard-sweep" /></div>
      <div className="yard-edge"><i /></div>
      <div className="yard-sky"><i /><i /><i /><i /><i /><i /><i /><i /></div>
      <div className="yard-top">
        <div className="yard-brand">
          <div className="hhero-logo yard-logo">
            <svg className="intro-rings" viewBox="0 0 300 300">
              <defs><linearGradient id="rg" x1="0" x2="1"><stop offset="0" stopColor="#6b8cff" /><stop offset="1" stopColor="#c86bff" /></linearGradient></defs>
              <circle cx="150" cy="150" r="138" className="r1" /><circle cx="150" cy="150" r="118" className="r2" /><circle cx="150" cy="150" r="98" className="r3" />
              {Array.from({ length: 24 }).map((_, i) => <line key={i} x1="150" y1="6" x2="150" y2={i % 6 ? 14 : 22} className="tick" transform={`rotate(${i * 15} 150 150)`} />)}
            </svg>
            <img src={markUrl} draggable={false} />
            <div className="intro-scan" />
          </div>
          <div className="yard-txt">
            <div className="hhero-name">NEXORA <span>AI Workspace &amp; Monitor</span></div>
            <div className="yard-hi"><span className="notr">{tr(`Chào buổi ${part}, ${U()}`)}</span><small>{s ? `${s.model.replace('Apple ', '')} · ${GB(s.mem.total)} GB RAM · ${s.cores} ${tr('nhân')}` : '…'}</small></div>
          </div>
        </div>
        <span className="spacer" />
        <div className="yard-clock"><b>{String(h).padStart(2, '0')}<span className="blink">:</span>{String(now.getMinutes()).padStart(2, '0')}<em>{String(now.getSeconds()).padStart(2, '0')}</em></b>
          <span>{tr(DOW[now.getDay()])}, {now.toLocaleDateString(langInfo().bcp, { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
        {right && <div className="yard-act">{right}</div>}
      </div>
      <div className="yard-lane" ref={lane}>
        <div className={`yard-bot ${moving ? 'walk' : 'idle'} ${chill ? 'chill' : cur ? 'point' : 'wave'}`} style={{ left: `${x * 100}%` }} onMouseEnter={() => (hover.current = true)} onMouseLeave={() => (hover.current = false)} onClick={e => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); burst(r.left + r.width / 2, r.top + 20, 'heart', 6); sfx('boing'); const el = e.currentTarget as HTMLElement; el.classList.remove('boing'); void el.offsetWidth; el.classList.add('boing'); if (lesson) openNews(lesson); else setStep(v => v + 1); }} title={lesson ? 'Bấm để đọc bài' : 'Bấm để Nexo nói tiếp'}>
          {chill && <div className="yb-chill"><i>♪</i><i>☕</i><i>♫</i></div>}
          <div className={`yard-say ${x > 0.7 ? 'l' : x < 0.3 ? 'r' : ''}`} key={said}><span className="notr">{said}</span></div>
          <div style={{ transform: `scaleX(${dir})` }}><Bot /></div>
        </div>
      </div>
      <div className="yard-chips">
        {chips.map(c => <div key={c.id} ref={el => { chipRefs.current[c.id] = el; }} className={`ychip ${c.tone || ''} ${cur?.id === c.id ? 'on' : ''}`} onClick={() => setStep(chips.indexOf(c) + Math.floor(Math.max(step, 0) / (chips.length + 1)) * (chips.length + 1))}>
          <span className="yc-l"><Icon n={c.icon} s={12} />{c.label}</span><b className="notr">{tr(c.value)}</b>{c.sub && <small className="notr">{tr(c.sub)}</small>}
        </div>)}
        {!s && <div className="muted small">Đang đọc thông tin máy…</div>}
      </div>
    </div>
  );
}

function Bot() {
  return (
    <svg viewBox="0 0 96 96" width="70" height="70" className="ybot">
      <defs>
        <linearGradient id="ybb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8aa2ff" /><stop offset="1" stopColor="#7a4dff" /></linearGradient>
        <radialGradient id="ybg" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#bff3ff" /><stop offset="1" stopColor="#5ad7ff" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="48" cy="92" rx="20" ry="3" fill="#000" opacity=".35" className="yb-shadow" />
      <g className="yb-body">
        <line x1="48" y1="18" x2="48" y2="8" stroke="#8aa2ff" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="48" cy="8" r="7" fill="url(#ybg)" className="yb-ant" /><circle cx="48" cy="8" r="3.2" fill="#d6f7ff" />
        <g className="yb-arm-l"><path d="M18 50 Q8 56 10 66" stroke="#7a6cff" strokeWidth="5" fill="none" strokeLinecap="round" /></g>
        <g className="yb-arm-r"><path d="M78 50 Q90 44 92 34" stroke="#7a6cff" strokeWidth="5" fill="none" strokeLinecap="round" /><circle cx="92" cy="33" r="3.5" fill="#bff3ff" /></g>
        <rect x="16" y="18" width="64" height="52" rx="22" fill="url(#ybb)" />
        <rect x="16" y="18" width="64" height="52" rx="22" fill="none" stroke="#c9d4ff" strokeOpacity=".5" />
        <rect x="24" y="30" width="48" height="27" rx="13" fill="#0d1030" />
        <g className="yb-eyes"><ellipse cx="40" cy="43.5" rx="4.2" ry="5.2" fill="#7fe9ff" /><ellipse cx="57" cy="43.5" rx="4.2" ry="5.2" fill="#7fe9ff" /></g>
        <path d="M42 62 Q48 66 54 62" stroke="#e6ecff" strokeWidth="2" fill="none" strokeLinecap="round" opacity=".85" />
        <g className="yb-legs"><rect className="yb-leg1" x="35" y="69" width="8" height="14" rx="4" fill="#6a5cff" /><rect className="yb-leg2" x="53" y="69" width="8" height="14" rx="4" fill="#6a5cff" /></g>
      </g>
    </svg>
  );
}
