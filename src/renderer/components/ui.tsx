import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { curLang, langInfo } from '../i18nDom';

// ---- context menu ----
export type MenuItem = { label: string; icon?: string; onClick?: () => void; danger?: boolean; sep?: boolean; header?: boolean; checked?: boolean; hint?: string };
let showMenuFn: ((x: number, y: number, items: MenuItem[]) => void) | null = null;
export const showMenu = (e: { clientX: number; clientY: number } | { x: number; y: number }, items: MenuItem[]) => {
  const x = 'clientX' in e ? e.clientX : e.x; const y = 'clientY' in e ? e.clientY : e.y;
  showMenuFn?.(x, y, items);
};
export const menuAt = (el: HTMLElement, items: MenuItem[]) => { const r = el.getBoundingClientRect(); showMenu({ x: r.left, y: r.bottom + 4 }, items); };
export function MenuHost() {
  const [m, setM] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  showMenuFn = (x, y, items) => setM({ x, y, items });
  useEffect(() => {
    if (!m) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setM(null); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setM(null);
    setTimeout(() => window.addEventListener('mousedown', close), 0); window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [m]);
  useEffect(() => {
    if (!m || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    if (r.right > innerWidth - 8 || r.bottom > innerHeight - 8) setM({ ...m, x: Math.min(m.x, innerWidth - r.width - 8), y: Math.min(m.y, innerHeight - r.height - 8) });
  }, [m]);
  if (!m) return null;
  return (
    <div className="menu" ref={ref} style={{ left: m.x, top: m.y }}>
      {m.items.map((it, i) => it.sep ? <div key={i} className="sep" /> : it.header ? <div key={i} className="lbl">{it.label}</div> : (
        <div key={i} className={`mi ${it.danger ? 'danger' : ''}`} onClick={() => { setM(null); it.onClick?.(); }}>
          {it.icon ? <Icon n={it.icon} s={14} /> : it.checked !== undefined ? <span style={{ width: 14 }}>{it.checked ? <Icon n="check" s={14} /> : null}</span> : null}
          <span style={{ flex: 1, minWidth: 0 }}>{it.label}{it.hint && <span className="mi-hint">{it.hint}</span>}</span>
        </div>
      ))}
    </div>
  );
}

// ---- modal ----
export function Modal({ title, children, onClose, width }: { title: string; children: ReactNode; onClose: () => void; width?: number }) {
  useEffect(() => { const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [onClose]);
  return <div className="overlay" onMouseDown={e => e.target === e.currentTarget && onClose()}><div className="modal" style={width ? { width: `min(${width}px, 94vw)` } : undefined}><h3>{title}</h3>{children}</div></div>;
}

// ---- prompt ----
type AskOpts = { secret?: boolean; hint?: string };
let promptFn: ((title: string, def: string, o: AskOpts) => Promise<string | null>) | null = null;
export const askText = (title: string, def = '', o: AskOpts = {}) => promptFn ? promptFn(title, def, o) : Promise.resolve(null);
export function PromptHost() {
  const [p, setP] = useState<{ title: string; value: string; o: AskOpts; resolve: (v: string | null) => void } | null>(null);
  promptFn = (title, def, o) => new Promise(resolve => setP({ title, value: def, o, resolve }));
  if (!p) return null;
  const done = (v: string | null) => { p.resolve(v); setP(null); };
  return (
    <Modal title={p.title} onClose={() => done(null)}>
      {p.o.hint && <div className="muted small" style={{ marginBottom: 8, lineHeight: 1.5 }}>{p.o.hint}</div>}
      <input className="input" style={{ width: '100%' }} autoFocus type={p.o.secret ? 'password' : 'text'} autoComplete="off" spellCheck={false} value={p.value} onChange={e => setP({ ...p, value: e.target.value })} onKeyDown={e => e.key === 'Enter' && done(p.value)} />
      <div className="acts"><button className="ghost" onClick={() => done(null)}>Huỷ</button><button className="btn-primary" style={{ padding: '0 16px' }} onClick={() => done(p.value)}>OK</button></div>
    </Modal>
  );
}

// ---- toast ----
let toastFn: ((msg: string, err?: boolean) => void) | null = null;
export const toast = (msg: string, err = false) => toastFn?.(msg, err);
export const toastErr = (e: any) => toast(String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), true);
export function ToastHost() {
  const [t, setT] = useState<{ msg: string; err: boolean } | null>(null);
  const timer = useRef<any>(null);
  toastFn = (msg, err = false) => { setT({ msg, err }); clearTimeout(timer.current); timer.current = setTimeout(() => setT(null), err ? 7000 : 3500); };
  if (!t) return null;
  return <div className={`toast ${t.err ? 'err' : ''}`} onClick={() => setT(null)}>{t.msg}</div>;
}

// ---- tooltip (for the icon rail) ----
export function Tip({ text, children }: { text: string; children: ReactNode }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  return (
    <span onMouseEnter={e => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setPos({ x: r.right + 8, y: r.top + r.height / 2 - 11 }); }} onMouseLeave={() => setPos(null)} style={{ display: 'contents' }}>
      {children}{pos && <span className="tooltip" style={{ left: pos.x, top: pos.y }}>{text}</span>}
    </span>
  );
}

export function Toggle({ on, onChange, disabled }: { on: boolean; onChange?: (v: boolean) => void; disabled?: boolean }) {
  return <button className={`toggle ${on ? 'on' : ''}`} disabled={disabled} onClick={e => { e.stopPropagation(); onChange?.(!on); }} />;
}

// ---- formatting ----
export function relTime(ts: number | null | undefined, _lang?: string) {
  if (!ts) return '—';
  const d = ts - Date.now(); const a = Math.abs(d);
  const m = Math.round(a / 60000), h = Math.floor(a / 3600000), dd = Math.floor(a / 86400000);
  // Built per language: the pieces ("4 ngày 10 giờ") never match one dictionary entry, so the DOM layer can't translate them.
  const U = REL[curLang()] || REL.vi; const pl = (n: number, w: [string, string]) => `${n}${U.sp}${n === 1 ? w[0] : w[1]}`;
  const v = dd >= 1 ? pl(dd, U.d) + (h % 24 ? ' ' + pl(h % 24, U.h) : '') : h >= 1 ? pl(h, U.h) + ' ' + pl(m % 60, U.m) : pl(m, U.m);
  return d > 0 ? U.left(v) : U.ago(v);
}
const REL: Record<string, { sp: string; d: [string, string]; h: [string, string]; m: [string, string]; left: (v: string) => string; ago: (v: string) => string }> = {
  vi: { sp: ' ', d: ['ngày', 'ngày'], h: ['giờ', 'giờ'], m: ['phút', 'phút'], left: v => `còn ${v}`, ago: v => `${v} trước` },
  en: { sp: ' ', d: ['day', 'days'], h: ['hour', 'hours'], m: ['min', 'min'], left: v => `in ${v}`, ago: v => `${v} ago` },
  zh: { sp: '', d: ['天', '天'], h: ['小时', '小时'], m: ['分钟', '分钟'], left: v => `还剩${v.replace(/ /g, '')}`, ago: v => `${v.replace(/ /g, '')}前` },
  ko: { sp: '', d: ['일', '일'], h: ['시간', '시간'], m: ['분', '분'], left: v => `${v} 남음`, ago: v => `${v} 전` },
  ja: { sp: '', d: ['日', '日'], h: ['時間', '時間'], m: ['分', '分'], left: v => `あと${v.replace(/ /g, '')}`, ago: v => `${v.replace(/ /g, '')}前` },
};
/** When a quota resets, said the easy way: "Hôm nay 14:49", "Ngày mai 09:00", "Thứ Sáu 12/12, 16:00". */
export function resetWhen(ts: number | null | undefined) {
  if (!ts) return '—';
  const d = new Date(ts); const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const day0 = new Date(); day0.setHours(0, 0, 0, 0); const dd = Math.floor((new Date(d).setHours(0, 0, 0, 0) - day0.getTime()) / 86400000);
  const days = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  if (dd === 0) return `Hôm nay ${t}`;
  if (dd === 1) return `Ngày mai ${t}`;
  return `${days[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}, ${t}`;
}
export function fmtDate(ts: number | null | undefined, withTime = true) {
  if (!ts) return '—';
  const d = new Date(ts);
  const days = ['CN', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  const same = new Date().toDateString() === d.toDateString();
  const t = d.toLocaleTimeString(langInfo().bcp, { hour: '2-digit', minute: '2-digit' });
  if (same) return withTime ? `Hôm nay, ${t}` : 'Hôm nay';
  return `${days[d.getDay()]}, ${d.toLocaleDateString(langInfo().bcp, { day: '2-digit', month: '2-digit' })}${withTime ? ' ' + t : ''}`;
}
export function shortDur(ts: number | null | undefined) {
  if (!ts) return '';
  const a = Math.max(0, ts - Date.now()); const h = Math.floor(a / 3600000), m = Math.floor(a / 60000) % 60, d = Math.floor(h / 24);
  return d >= 1 ? `${d}d ${h % 24}h` : h >= 1 ? `${h}h ${m}m` : `${m}m`;
}
export const fmtSize = (n?: number | null) => n == null ? '—' : n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;
export const shortPath = (p?: string | null) => p ? p.replace(/^\/Users\/[^/]+/, '~') : '—';

// ---- error boundary: one bad item/page must never blank the whole window ----
export class Boundary extends Component<{ children: ReactNode; label?: string }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  componentDidCatch(err: Error) { console.error('[boundary]', err?.message || err); }
  render() {
    if (!this.state.err) return this.props.children;
    return <div className="boundary-err"><b>{this.props.label || 'Phần này gặp lỗi hiển thị'}</b><span className="mono small">{String(this.state.err?.message || this.state.err).slice(0, 200)}</span><button className="ghost sm" onClick={() => this.setState({ err: null })}>Thử lại</button></div>;
  }
}

/** Instant tooltip for icon buttons (Claude/Codex style): any button with a title shows a small label above it on hover.
 *  The native title is moved to data-tip so macOS doesn't show a second, slow tooltip. */
export function TipHost() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null);
  useEffect(() => {
    let cur: HTMLElement | null = null; let t: any;
    const pick = (el: EventTarget | null) => (el as HTMLElement | null)?.closest?.('button[title], .iconbtn[title], [data-tip], .msgbar [title], .out-dir[title]') as HTMLElement | null;
    const over = (e: MouseEvent) => {
      const el = pick(e.target); if (el === cur) return;
      cur = el; clearTimeout(t); setTip(null); if (!el) return;
      if (el.title) { el.dataset.tip = el.title; el.removeAttribute('title'); }
      const text = el.dataset.tip; if (!text) return;
      t = setTimeout(() => { if (cur !== el || !el.isConnected) return; const r = el.getBoundingClientRect(); const below = r.top < 44; setTip({ text, x: r.left + r.width / 2, y: below ? r.bottom + 6 : r.top - 6, below }); }, 220);
    };
    const hide = () => { cur = null; clearTimeout(t); setTip(null); };
    document.addEventListener('mouseover', over); document.addEventListener('mousedown', hide, true); window.addEventListener('blur', hide); document.addEventListener('wheel', hide, { capture: true, passive: true });
    return () => { document.removeEventListener('mouseover', over); document.removeEventListener('mousedown', hide, true); window.removeEventListener('blur', hide); document.removeEventListener('wheel', hide, true); };
  }, []);
  if (!tip) return null;
  const x = Math.max(8, Math.min(window.innerWidth - 8, tip.x));
  return <div className={`tiphost ${tip.below ? 'below' : ''}`} style={{ left: x, top: tip.y }}>{tip.text}</div>;
}
