// Nexo's cute sound effects, made on the fly with WebAudio (no audio files, nothing copied): pop, boing, sparkle,
// squeak, blip, whoosh, heart. Quiet by default; muted with the Nexo speaker toggle or ui.sfxOff.
import { getState } from '../state';

let ctx: AudioContext | null = null; let last = 0;
const ac = () => (ctx ||= new AudioContext());
let master: GainNode | null = null;
// master gain: the effects were too quiet to notice next to music/video
const out = () => { if (!master) { master = ac().createGain(); master.gain.value = 2.4; master.connect(ac().destination); } return master; };
const off = () => { const u = getState().ui; return !!(u.sfxOff || u.mascotOff); };
function tone(f0: number, f1: number, dur: number, type: OscillatorType = 'sine', vol = 0.12, delay = 0) {
  const c = ac(); const t = c.currentTime + delay; const o = c.createOscillator(); const g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out()); o.start(t); o.stop(t + dur + 0.02);
}
const S = {
  pop: () => { tone(420, 1200, 0.09, 'sine', 0.16); tone(900, 1800, 0.05, 'triangle', 0.05, 0.02); },
  boing: () => { const c = ac(); const t = c.currentTime; const o = c.createOscillator(); const g = c.createGain(); const lfo = c.createOscillator(); const lg = c.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(520, t + 0.18); lfo.frequency.value = 18; lg.gain.value = 40; lfo.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.14, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(g).connect(out()); o.start(t); lfo.start(t); o.stop(t + 0.4); lfo.stop(t + 0.4); },
  sparkle: () => { [1568, 2093, 2637, 3136].forEach((f, i) => tone(f, f * 1.01, 0.22, 'sine', 0.05, i * 0.055)); },
  squeak: () => { tone(900, 1700, 0.07, 'square', 0.035); tone(1700, 1100, 0.08, 'sine', 0.06, 0.07); },
  blip: () => tone(1300, 1600, 0.04, 'sine', 0.04),
  whoosh: () => { const c = ac(); const t = c.currentTime; const n = c.sampleRate * 0.25; const b = c.createBuffer(1, n, c.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = c.createBufferSource(); s.buffer = b; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(600, t); f.frequency.exponentialRampToValueAtTime(2400, t + 0.22); const g = c.createGain(); g.gain.value = 0.09; s.connect(f).connect(g).connect(out()); s.start(t); },
  heart: () => { tone(660, 880, 0.12, 'sine', 0.08); tone(990, 1320, 0.16, 'sine', 0.07, 0.1); },
  ting: () => { tone(1760, 1760, 0.35, 'sine', 0.06); tone(2640, 2640, 0.25, 'sine', 0.03, 0.01); },
};
export type Sfx = keyof typeof S;
/** Play one cute sound (throttled so rapid clicks don't pile up). */
/** `away` = play even when NEXORA isn't the app in front (only the 'AI finished' cue does). */
export function sfx(k: Sfx, away = false) { if (off()) return; if (!away && !document.hasFocus()) return; const n = performance.now(); if (n - last < 60) return; last = n; try { if (ac().state === 'suspended') ac().resume(); S[k](); } catch { /* audio not ready */ } }

/** Hearts/sparkles bursting out of a point on screen. */
export function burst(x: number, y: number, kind: 'heart' | 'sparkle' | 'note' = 'heart', n = 7) {
  const set = kind === 'heart' ? ['💗', '💖', '💕', '🩷'] : kind === 'note' ? ['♪', '♫', '🎵'] : ['✨', '⭐', '💫'];
  for (let i = 0; i < n; i++) {
    const e = document.createElement('span'); e.className = 'fx-p'; e.textContent = set[i % set.length];
    const a = (-Math.PI / 2) + (Math.random() - 0.5) * 2.2; const d = 40 + Math.random() * 50;
    e.style.left = `${x}px`; e.style.top = `${y}px`; e.style.setProperty('--dx', `${Math.cos(a) * d}px`); e.style.setProperty('--dy', `${Math.sin(a) * d}px`); e.style.setProperty('--r', `${(Math.random() - 0.5) * 60}deg`); e.style.animationDelay = `${i * 25}ms`;
    document.body.appendChild(e); setTimeout(() => e.remove(), 1100);
  }
}
