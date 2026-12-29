// Microphone → text (transcribed on this Mac by whisper.cpp) and text → speech (macOS voices, e.g. "Linh").
import { useEffect, useRef, useState } from 'react';
import { call } from '../api';
import { Icon } from './Icon';
import { toastErr, toast, Modal } from './ui';
import { getState, setUI, useStore } from '../state';
import { curLang, langInfo, tr } from '../i18nDom';

let mediaOk = false;
export function useRecorder() {
  const [phase, setPhase] = useState<'idle' | 'rec' | 'stt'>('idle'); const [level, setLevel] = useState(0);
  const r = useRef<{ mr: MediaRecorder; chunks: Blob[]; stream: MediaStream; raf: number; ctx: AudioContext } | null>(null);
  const start = async () => {
    if (phase !== 'idle') return;
    if (!mediaOk) { const ok = await call('voice.askMic'); if (!ok) throw new Error('Chưa được cấp quyền micro. Mở Cài đặt hệ thống → Quyền riêng tư → Micro → bật NEXORA.'); mediaOk = true; }
    const st = await call('voice.status'); if (!st.whisper || !st.model) throw new Error('Không tìm thấy whisper-cli hoặc model Whisper trên máy.');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const mr = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' }); const chunks: Blob[] = [];
    mr.ondataavailable = e => e.data.size && chunks.push(e.data);
    const ctx = new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 256; ctx.createMediaStreamSource(stream).connect(an);
    const buf = new Uint8Array(an.frequencyBinCount);
    const tick = () => { an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128)); setLevel(m / 128); r.current && (r.current.raf = requestAnimationFrame(tick)); };
    r.current = { mr, chunks, stream, raf: requestAnimationFrame(tick), ctx };
    mr.start(250); setPhase('rec');
  };
  /** Stops and returns the transcript ('' if nothing was said). */
  const stop = async (): Promise<string> => {
    const c = r.current; if (!c) return '';
    r.current = null; cancelAnimationFrame(c.raf); setLevel(0);
    await new Promise<void>(res => { c.mr.onstop = () => res(); c.mr.stop(); });
    c.stream.getTracks().forEach(t => t.stop()); c.ctx.close().catch(() => {});
    setPhase('stt');
    try {
      const blob = new Blob(c.chunks, { type: 'audio/webm' }); if (blob.size < 2000) return '';
      return await call('voice.transcribe', new Uint8Array(await blob.arrayBuffer()), curLang());
    } finally { setPhase('idle'); }
  };
  const cancel = () => { const c = r.current; if (!c) return; r.current = null; cancelAnimationFrame(c.raf); try { c.mr.stop(); } catch { /* */ } c.stream.getTracks().forEach(t => t.stop()); c.ctx.close().catch(() => {}); setPhase('idle'); setLevel(0); };
  return { phase, level, start, stop, cancel };
}

const clean = (t: string) => t.replace(/```[\s\S]*?```/g, ' ').replace(/`([^`]*)`/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[#*_>|~]/g, '').replace(/https?:\/\/\S+/g, curLang() === 'vi' ? 'đường link' : 'link').replace(/\s+/g, ' ').trim();
let audio: HTMLAudioElement | null = null; let seq = 0;
function speakMac(text: string, onEnd?: () => void) {
  const s = window.speechSynthesis; if (!s) return onEnd?.();
  s.cancel();
  const L = langInfo(); const vi = L.v === 'vi'; const want = getState().ui.macVoice;
  const u = new SpeechSynthesisUtterance(text);
  const v = s.getVoices(); u.voice = (want && v.find(x => x.name === want)) || (vi && v.find(x => /Linh/i.test(x.name))) || v.find(x => x.lang?.replace('_', '-') === L.bcp) || v.find(x => x.lang?.startsWith(L.v)) || null; u.lang = u.voice?.lang || L.bcp; u.rate = vi ? 1.05 : 1;
  u.onend = () => onEnd?.(); u.onerror = () => onEnd?.();
  s.speak(u);
}
// ---------- "Nexo cute" offline: lines recorded once with the designed voice, shipped inside the app (no key, no network) ----------
const CLIPS = import.meta.glob('../assets/voice/*.mp3', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const clipUrl = (k: string) => CLIPS[`../assets/voice/${k}.mp3`];
export const cuteOn = () => { const e = getState().ui.voiceEngine; return !e || e === 'cute'; };
/** Plays a pre-recorded Nexo cute line when that voice is chosen (Vietnamese UI); otherwise speaks `fallback` with the picked voice. */
/** test hook: resolves with the playback position after ~1.2 s (> 0 means sound really played) */ (window as any).__nexoClip = (k: string) => new Promise(r => { sayClip(k, ''); setTimeout(() => r(audio ? +audio.currentTime.toFixed(2) : -1), 1200); });
/** Situations with several recorded takes: one is picked at random so Nexo doesn't sound like a broken record. */
const VARIANTS: Record<string, string[]> = { done: ['done', 'done2'], poke: ['poke', 'poke2', 'poke3'], break: ['break', 'break2'] };
export const hasClip = (k: string) => !!clipUrl(k);
/** You're in another app: Nexo stays quiet, except to tell you an AI task finished. */
export const away = () => !document.hasFocus();
const AWAY_OK = new Set(['done']);
/** The row a recorded take belongs to in “Quản lý giọng Nexo” (tip3 → tip0, done2 → done…). */
export const lineGroup = (k: string) => /^tip\d+$/.test(k) ? 'tip0' : /^tour\d+$/.test(k) ? 'tour0' : k === 'done2' ? 'done' : /^poke\d$/.test(k) ? 'poke' : k === 'break2' ? 'break' : k;
/** Lines you asked for (you clicked Nexo, asked it something, started the tour): always allowed. */
const ASKED = new Set(['poke', 'think', 'reply', 'err', 'listen', 'first_hello', 'tour0', 'tour_done']);
/** Lines worth interrupting for. */
export const IMPORTANT = new Set(['done', 'approval', 'lowquota']);
/** Would the current talk level hold this line back (ignoring per-line switches)? */
export const heldByLevel = (k: string) => { const g = lineGroup(k); const m = getState().ui.nexoTalk || 'all'; return !ASKED.has(g) && (m === 'never' || (m === 'important' && !IMPORTANT.has(g))); };
// you're typing / working: Nexo holds back the chit-chat for a while so it doesn't make you jump
let lastKey = 0;
window.addEventListener('keydown', () => { lastKey = Date.now(); }, true);
/** Whether Nexo may say this line right now, following “Quản lý giọng Nexo”. */
export function lineAllowed(key: string) {
  const g = lineGroup(key); const ui = getState().ui;
  if (ui.lineOff?.includes(g)) return false;
  if (ASKED.has(g) || ui.lineOn?.includes(g)) return true; // lineOn: you switched this one on even though the talk level would hold it
  const mode = ui.nexoTalk || 'all';
  if (mode === 'never') return false;
  if (IMPORTANT.has(g)) return true;
  if (mode === 'important') return false;
  return Date.now() - lastKey > 30_000;
}
/** ▶ in the manager: play a line even if it's switched off. */
export const previewClip = (key: string) => playClip(key, '');
export function sayClip(key: string, fallback: string, onEnd?: () => void) {
  if (away() && !AWAY_OK.has(key)) return onEnd?.();
  if (!lineAllowed(key)) return onEnd?.();
  return playClip(key, fallback, onEnd);
}
function playClip(key: string, fallback: string, onEnd?: () => void) {
  const vs = (VARIANTS[key] || [key]).filter(hasClip); key = vs[Math.floor(Math.random() * vs.length)] || key;
  const url = clipUrl(key);
  // Nexo cute speaks ONLY its recorded lines — no robotic machine voice for anything else
  if (cuteOn()) { if (!url) return onEnd?.(); }
  else if (!url || curLang() !== 'vi') return speak(fallback, onEnd);
  stopSpeak(); const my = seq;
  // packaged app: <audio> refuses file:// URLs, so load the bytes and play from a blob URL (cached per clip)
  const blob = blobs[key] || (blobs[key] = fetch(url).then(r => r.blob()).then(b => URL.createObjectURL(b)));
  blob.then(u => {
    if (my !== seq) return;
    audio = new Audio(u); audio.onended = () => { if (my === seq) onEnd?.(); }; audio.onerror = () => { if (my === seq) onEnd?.(); };
    audio.play().catch(() => onEnd?.());
  }).catch(() => { delete blobs[key]; if (my === seq) onEnd?.(); });
}
const blobs: Record<string, Promise<string>> = {};
export const greetClipKey = (h = new Date().getHours()) => h < 5 ? 'greet_late' : h < 11 ? 'greet_morning' : h < 14 ? 'greet_noon' : h < 18 ? 'greet_afternoon' : h < 23 ? 'greet_evening' : 'greet_late';

export const isSpeaking = () => !!(audio && !audio.paused) || !!window.speechSynthesis?.speaking;
/** Speaks with the voice the user picked: an ElevenLabs voice (cached per line) or a macOS voice. Falls back to macOS on any error. */
export function speak(text: string, onEnd?: () => void) {
  if (away()) return onEnd?.();
  stopSpeak(); const my = ++seq;
  const t = clean(tr(text)).slice(0, 900); if (!t) return onEnd?.();
  const ui = getState().ui;
  // free-form text: the picked ElevenLabs voice, or with "Nexo cute" the same designed voice (needs a valid ElevenLabs key; each new line uses characters, repeats are cached)
  if (cuteOn()) return onEnd?.(); // Nexo cute: recorded lines only (sayClip), never read arbitrary text
  const vid = ui.voiceEngine === 'eleven' ? ui.elevenVoice?.id : null;
  if (vid) {
    call('tts.speak', t.slice(0, 600), vid).then((b: Uint8Array) => {
      if (my !== seq) return;
      const url = URL.createObjectURL(new Blob([b as any], { type: 'audio/mpeg' }));
      audio = new Audio(url); audio.onended = () => { URL.revokeObjectURL(url); onEnd?.(); }; audio.onerror = () => onEnd?.();
      audio.play().catch(() => onEnd?.());
    }).catch((e: any) => {
      if (my !== seq) return; console.warn('tts', e?.message);
      speakMac(t, onEnd);
    });
    return;
  }
  speakMac(t, onEnd);
}
export const stopSpeak = () => { seq++; window.speechSynthesis?.cancel(); if (audio) { audio.pause(); audio = null; } };
window.speechSynthesis?.getVoices();

/** Mic button for the chat box: speak, and the words are typed into the box (not sent). */
export function MicButton({ onText }: { onText: (t: string) => void }) {
  const rec = useRecorder();
  const click = async () => {
    try {
      if (rec.phase === 'idle') await rec.start();
      else if (rec.phase === 'rec') { const t = await rec.stop(); if (t) onText(t); }
    } catch (e) { toastErr(e); rec.cancel(); }
  };
  return (
    <button className={`iconbtn mic ${rec.phase}`} title={rec.phase === 'rec' ? 'Bấm để dừng và chuyển thành chữ' : rec.phase === 'stt' ? 'Đang chuyển giọng nói thành chữ…' : 'Nói để nhập (chuyển thành chữ ngay trên máy, không gửi lên mạng)'} onClick={click} disabled={rec.phase === 'stt'} style={rec.phase === 'rec' ? { boxShadow: `0 0 0 ${2 + rec.level * 7}px rgba(255,80,80,.25)` } : undefined}>
      {rec.phase === 'stt' ? <span className="spin-s" /> : <Icon n="mic" s={16} />}
    </button>
  );
}

// ---------- voice picker ----------
const SWEET = /sweet|cute|soft|gentle|warm|young|bright|cheer|playful|friendly|calm|ngọt|dễ thương|nhẹ nhàng|trẻ|ấm/i;
let pickerFn: ((v: boolean) => void) | null = null;
export const openVoicePicker = () => pickerFn?.(true);
export function VoicePickerHost() {
  const [open, setOpen] = useState(false); pickerFn = setOpen;
  return open ? <VoicePicker onClose={() => setOpen(false)} /> : null;
}
function VoicePicker({ onClose }: { onClose: () => void }) {
  const ui = useStore(s => s.ui);
  const [tab, setTab] = useState<'cute' | 'eleven' | 'mac'>(ui.voiceEngine === 'mac' ? 'mac' : ui.voiceEngine === 'eleven' ? 'eleven' : 'cute');
  const [has, setHas] = useState<boolean | null>(null); const [err, setErr] = useState('');
  const [mine, setMine] = useState<any[]>([]); const [pub, setPub] = useState<any[]>([]); const [busy, setBusy] = useState(''); const [q, setQ] = useState('');
  const [lang, setLang] = useState('vi');
  const prev = useRef<HTMLAudioElement | null>(null); const [playing, setPlaying] = useState('');
  const load = async (search = q, language = lang) => {
    setErr(''); setBusy('load');
    try {
      const [m, p] = await Promise.all([call('tts.voices').catch((e: any) => { throw e; }), call('tts.shared', { search, language, gender: 'female', age: 'young' }).catch(() => [])]);
      setMine(m); setPub(p.sort((a: any, b: any) => Number(SWEET.test(b.desc + JSON.stringify(b.labels))) - Number(SWEET.test(a.desc + JSON.stringify(a.labels)))));
    } catch (e: any) { setErr(e.message || String(e)); } finally { setBusy(''); }
  };
  useEffect(() => { call('tts.hasKey').then((h: boolean) => { setHas(h); if (h) load(); }); }, []);
  const play = (v: any) => {
    prev.current?.pause(); if (playing === v.id) { setPlaying(''); return; }
    if (!v.preview) { toast('Giọng này không có bản nghe thử.'); return; }
    const a = new Audio(v.preview); prev.current = a; setPlaying(v.id); a.onended = () => setPlaying(''); a.play().catch(() => setPlaying(''));
  };
  const use = async (v: any, fromPub = false) => {
    setBusy(v.id);
    try {
      const id = fromPub && v.owner ? await call('tts.add', v.owner, v.id, `Nexo · ${v.name}`) : v.id;
      setUI({ voiceEngine: 'eleven', elevenVoice: { id, name: v.name } }); toast(`Nexo giờ nói bằng giọng “${v.name}”`);
      if (fromPub) setMine(m => [{ ...v, id }, ...m]);
    } catch (e: any) { toastErr(e); } finally { setBusy(''); }
  };
  const tryLine = () => speak(`Xin chào ${ui.userCall || 'bạn'} ${ui.userName || ''}! Nexo đây, hôm nay mình làm gì nè?`);
  const macs = (window.speechSynthesis?.getVoices() || []).filter(v => /^(vi|en|ja|ko|zh)/.test(v.lang)).sort((a, b) => Number(b.lang.startsWith('vi')) - Number(a.lang.startsWith('vi')));
  const row = (v: any, fromPub: boolean) => {
    const on = ui.voiceEngine === 'eleven' && ui.elevenVoice?.id === v.id; const sweet = SWEET.test(v.desc + JSON.stringify(v.labels));
    return <div key={v.id} className={`vp-row ${on ? 'on' : ''}`}>
      <button className="vp-play" onClick={() => play(v)} title="Nghe thử (miễn phí)">{playing === v.id ? '❚❚' : '▶'}</button>
      <div className="vp-n"><b>{v.name}</b>{sweet && <span className="vp-tag">💗 ngọt</span>}<small>{[v.labels?.accent, v.labels?.age, v.labels?.gender, v.lang, v.labels?.use_case || v.category].filter(Boolean).join(' · ')}{v.desc ? ` — ${String(v.desc).slice(0, 90)}` : ''}</small></div>
      {on ? <span className="vp-on">Đang dùng</span> : <button className="btn-primary sm" style={{ padding: '0 12px' }} disabled={!!busy} onClick={() => use(v, fromPub)}>{busy === v.id ? '…' : 'Dùng'}</button>}
    </div>;
  };
  return <Modal title="Giọng của Nexo" onClose={() => { prev.current?.pause(); onClose(); }} width={640}>
    <div className="seg" style={{ marginBottom: 10 }}><button className={tab === 'cute' ? 'on' : ''} onClick={() => setTab('cute')}>Nexo cute 🎀</button><button className={tab === 'eleven' ? 'on' : ''} onClick={() => setTab('eleven')}>ElevenLabs (giọng thật)</button><button className={tab === 'mac' ? 'on' : ''} onClick={() => setTab('mac')}>Giọng máy Mac (miễn phí)</button></div>
    {tab === 'cute' && <div className="vp-list">
      <div className={`vp-row ${cuteOn() ? 'on' : ''}`}>
        <button className="vp-play" onClick={() => sayClip(greetClipKey(), 'Xin chào')} title="Nghe thử">▶</button>
        <div className="vp-n"><b>Nexo cute</b><span className="vp-tag">💗 ngọt</span><small>Giọng riêng của Nexo, đã ghi sẵn trong app — chạy offline, không cần API key, không tốn ký tự. Nexo chỉ nói những câu thu sẵn (chào, hướng dẫn, mẹo, nhắc nhở) — không đọc chữ bằng giọng máy. Xem lịch Nexo nói ở menu Nexo → “Quản lý giọng Nexo” (tắt được từng câu).</small></div>
        {cuteOn() ? <span className="vp-on">Đang dùng</span> : <button className="btn-primary sm" style={{ padding: '0 12px' }} onClick={() => { setUI({ voiceEngine: 'cute' }); toast('Nexo dùng giọng Nexo cute (offline) 🎀'); }}>Dùng</button>}
      </div>
    </div>}
    {tab === 'eleven' && <>
      {has === false && <div className="nx-sw-warn">Chưa có API key ElevenLabs. Vào <b>Theo dõi → ElevenLabs → ⋯ → API key</b>, dán key có quyền <b>Text to Speech</b> và <b>Voices (Read/Write)</b>.</div>}
      {err && <div className="nx-sw-warn">{err}</div>}
      {has && <>
        <div className="muted small" style={{ marginBottom: 8, lineHeight: 1.5 }}>Nghe thử miễn phí. Khi Nexo nói, mỗi câu tốn ký tự ElevenLabs (câu lặp lại như lời chào được lưu sẵn, không tốn lần 2). Đã ưu tiên giọng nữ trẻ, ngọt ngào 💗.</div>
        <div className="vp-search"><select className="input" value={lang} onChange={e => { setLang(e.target.value); load(q, e.target.value); }}><option value="vi">Tiếng Việt</option><option value="en">English</option><option value="ja">日本語</option><option value="ko">한국어</option><option value="">Mọi ngôn ngữ</option></select>
          <input className="input" placeholder="Tìm: sweet, cute, soft…" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && load()} /><button className="ghost sm" onClick={() => load()}>{busy === 'load' ? 'Đang tải…' : 'Tìm'}</button></div>
        <CloneBox onDone={v => setMine(m => [v, ...m])} />
        <div className="vp-list">
          {pub.length > 0 && <div className="vp-h">Thư viện công khai — gợi ý cho Nexo</div>}
          {pub.map(v => row(v, true))}
          {mine.length > 0 && <div className="vp-h">Giọng trong tài khoản của bạn</div>}
          {mine.map(v => row(v, false))}
          {busy === 'load' && <div className="muted small">Đang tải danh sách giọng…</div>}
        </div>
      </>}
    </>}
    {tab === 'mac' && <div className="vp-list">
      {macs.map(v => { const on = ui.voiceEngine === 'mac' && (ui.macVoice || '') === v.name; return <div key={v.name} className={`vp-row ${on ? 'on' : ''}`}>
        <button className="vp-play" onClick={() => { const u = new SpeechSynthesisUtterance(v.lang.startsWith('vi') ? 'Xin chào, mình là Nexo nè!' : 'Hi, I am Nexo!'); u.voice = v; speechSynthesis.cancel(); speechSynthesis.speak(u); }}>▶</button>
        <div className="vp-n"><b>{v.name}</b><small>{v.lang}</small></div>
        {on ? <span className="vp-on">Đang dùng</span> : <button className="btn-primary sm" style={{ padding: '0 12px' }} onClick={() => { setUI({ voiceEngine: 'mac', macVoice: v.name }); toast(`Nexo dùng giọng máy “${v.name}”`); }}>Dùng</button>}
      </div>; })}
    </div>}
    <div className="acts" style={{ justifyContent: 'space-between' }}>
      <label className="nx-sw-opt" style={{ margin: 0 }}><input type="checkbox" checked={!ui.greetOff} onChange={e => setUI({ greetOff: !e.target.checked })} />Nexo chào bằng giọng nói khi mở app</label>
      <span style={{ display: 'flex', gap: 6 }}><button className="ghost" onClick={tryLine}>Thử câu chào</button><button className="btn-primary" style={{ padding: '0 16px' }} onClick={onClose}>Xong</button></span>
    </div>
  </Modal>;
}

/** Make Nexo's own voice from a sample file (ElevenLabs instant voice clone). Only with the user's confirmation that they may use that voice. */
function CloneBox({ onDone }: { onDone: (v: any) => void }) {
  const [file, setFile] = useState<string | null>(null); const [name, setName] = useState('Nexo cute'); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false); const [open, setOpen] = useState(false);
  const go = async () => {
    if (!file) return; setBusy(true);
    try { const v = await call('tts.clone', name, file); setUI({ voiceEngine: 'eleven', elevenVoice: { id: v.id, name: v.name } }); onDone({ id: v.id, name: v.name, labels: {}, desc: 'Giọng riêng tạo từ file mẫu', category: 'cloned' }); toast(`Đã tạo giọng “${v.name}” và đặt làm giọng của Nexo 🎀`); setOpen(false); }
    catch (e: any) { toastErr(e); } finally { setBusy(false); }
  };
  if (!open) return <button className="vp-clone-btn" onClick={() => setOpen(true)}>🎀 Tạo giọng riêng cho Nexo từ file mẫu (mp3)…</button>;
  return <div className="vp-clone">
    <b>🎀 Giọng riêng từ file mẫu</b>
    <div className="vp-clone-r"><button className="ghost sm" onClick={async () => { const f = await call('tts.pickSample'); if (f) setFile(f); }}>Chọn file…</button><span className="muted small notr" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{file ? file.split('/').pop() : 'chưa chọn (nên 30 giây – 2 phút, rõ tiếng, ít nhạc nền)'}</span></div>
    <input className="input" value={name} maxLength={60} onChange={e => setName(e.target.value)} placeholder="Tên giọng" />
    <label className="nx-sw-opt" style={{ margin: 0 }}><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} />Đây là giọng của tôi, hoặc tôi được người đó cho phép dùng để tạo giọng AI.</label>
    <div className="muted small">Cần gói ElevenLabs có Instant Voice Cloning (Starter trở lên). File được gửi lên ElevenLabs để tạo giọng.</div>
    <div className="vp-clone-r" style={{ justifyContent: 'flex-end' }}><button className="ghost sm" onClick={() => setOpen(false)}>Huỷ</button><button className="btn-primary sm" style={{ padding: '0 12px' }} disabled={!file || !ok || busy || !name.trim()} onClick={go}>{busy ? 'Đang tạo…' : 'Tạo giọng'}</button></div>
  </div>;
}
