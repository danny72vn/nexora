// First-run intro film, rendered live in 3D (three.js): a dark circuit city glowing ice-blue, a chip at its heart opens,
// Nexo pops out of it, zips across the city to six floating "tech worlds" (one per feature) pointing at each, then dives
// back into the chip where the NEXORA mark lights up. Original scene built in code — no third-party footage or assets.
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import markUrl from '../assets/mark.png';
import { getState } from '../state';
import { sayClip } from './Voice';

const WORLDS = [
  { emo: '💬', title: 'Claude Code & Codex', line: 'Nhiều tài khoản, mỗi tài khoản một lịch sử riêng — không bao giờ lẫn.', accent: '#ff9a62' },
  { emo: '📊', title: 'Hạn mức trong tầm mắt', line: 'Biết còn bao nhiêu % từng tài khoản. Sắp hết? Chuyển hội thoại sang tài khoản khác.', accent: '#5ef0b0' },
  { emo: '🗂', title: 'Không gian', line: 'Thành phẩm · Bảng ý tưởng · Sổ tay · Dự án · Plugins — gọn trong một chỗ.', accent: '#a493ff' },
  { emo: '⭐', title: 'Kho tool', line: 'Tool & skill hay cho AI, chọn sẵn, cài một chạm.', accent: '#ffc46b' },
  { emo: '📚', title: 'Kiến thức', line: 'Tin tức & bài học AI mỗi ngày — Hỏi AI tóm tắt tiếng Việt.', accent: '#6fd3ff' },
];
// timeline (seconds)
const T_POP = 2.4, T_FLY = 3.3, TRAVEL = 0.62, HOLD = 1.18, SEG = TRAVEL + HOLD;
const T_BACK = T_FLY + WORLDS.length * SEG; // ≈ 14.1
const T_DIVE = T_BACK + 0.85, T_LOGO = T_DIVE + 0.6, T_END = T_LOGO + 4.4;

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const back = (x: number) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

function dotTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
function holoTex(emo: string, accent: string) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!;
  const g = x.createRadialGradient(128, 128, 10, 128, 128, 128); g.addColorStop(0, accent + '66'); g.addColorStop(1, accent + '00');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = accent; x.lineWidth = 5; x.beginPath(); x.arc(128, 128, 92, 0, Math.PI * 2); x.stroke();
  x.setLineDash([5, 11]); x.lineWidth = 2; x.beginPath(); x.arc(128, 128, 112, 0, Math.PI * 2); x.stroke();
  x.setLineDash([]); x.font = '92px "Apple Color Emoji","Segoe UI Emoji",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(emo, 128, 136);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function makeBot() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(1.5, 1.2, 1.15, 6, 0.42), new THREE.MeshStandardMaterial({ color: 0x8d7bff, metalness: 0.25, roughness: 0.32, emissive: 0x2c2170, emissiveIntensity: 0.35 }));
  const visor = new THREE.Mesh(new RoundedBoxGeometry(1.16, 0.7, 0.22, 5, 0.17), new THREE.MeshStandardMaterial({ color: 0x0d1230, metalness: 0.6, roughness: 0.18 }));
  visor.position.set(0, 0.03, 0.5);
  const eyeM = new THREE.MeshBasicMaterial({ color: new THREE.Color('#7fe9ff').multiplyScalar(1.5), toneMapped: false });
  const eyes = [-0.23, 0.23].map(x => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), eyeM); e.scale.set(1, 1.45, 0.45); e.position.set(x, 0.04, 0.63); return e; });
  const cheekM = new THREE.MeshBasicMaterial({ color: 0xff9cc8, transparent: true, opacity: 0.75 });
  const cheeks = [-0.45, 0.45].map(x => { const c = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), cheekM); c.scale.set(1, 0.6, 0.3); c.position.set(x, -0.24, 0.56); return c; });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.32, 8), new THREE.MeshStandardMaterial({ color: 0xcfd6ff, metalness: 0.4, roughness: 0.4 }));
  stem.position.y = 0.76;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), eyeM); ball.position.y = 0.96;
  const armPivot = new THREE.Group(); armPivot.position.set(0.78, -0.12, 0.05);
  const armGeo = new THREE.CapsuleGeometry(0.09, 0.34, 4, 10); armGeo.rotateX(Math.PI / 2); armGeo.translate(0, 0, 0.26);
  const arm = new THREE.Mesh(armGeo, new THREE.MeshStandardMaterial({ color: 0x9d8dff, metalness: 0.25, roughness: 0.35, emissive: 0x2c2170, emissiveIntensity: 0.6 }));
  armPivot.add(arm);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex(), color: new THREE.Color('#7fe9ff').multiplyScalar(1.6), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  glow.scale.set(1.1, 1.1, 1); glow.material.opacity = 0.7; glow.position.y = -0.85;
  g.add(body, visor, ...eyes, ...cheeks, stem, ball, armPivot, glow);
  return { g, armPivot, eyes };
}

type Props = { onDone: () => void; onSkip: () => void; onFail: () => void };
export default function Intro3D({ onDone, onSkip, onFail }: Props) {
  const host = useRef<HTMLDivElement>(null); const tag = useRef<HTMLDivElement>(null); const speed = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null); const flash = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(-1); const [end, setEnd] = useState(false);
  const cb = useRef({ onDone, onSkip }); cb.current = { onDone, onSkip };
  const name = getState().ui.userName;

  useEffect(() => {
    const el = host.current!; let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); }
    catch { onFail(); return; }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.setSize(innerWidth, innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
    el.prepend(renderer.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#03060f'); scene.fog = new THREE.FogExp2('#050b1c', 0.028);
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.28;
    const cam = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.1, 220);
    scene.add(new THREE.HemisphereLight(0x6fa8ff, 0x02040a, 0.4));
    const sun = new THREE.DirectionalLight(0x9cc8ff, 0.7); sun.position.set(8, 14, 6); scene.add(sun);
    const chipLight = new THREE.PointLight(0x7fc8ff, 40, 26, 2); chipLight.position.set(0, 2.6, 0); scene.add(chipLight);
    const disposables: { dispose: () => void }[] = [];
    const dot = dotTex(); disposables.push(dot);

    // ground + circuit city
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshStandardMaterial({ color: 0x04070f, metalness: 0.6, roughness: 0.5 }));
    ground.rotation.x = -Math.PI / 2; scene.add(ground);
    const N = 60, S = 1.15, ROAD = 7; const cells: [number, number, number][] = [];
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = -N / 2; i < N / 2; i++) for (let j = -N / 2; j < N / 2; j++) {
      if (i % ROAD === 0 || j % ROAD === 0) continue; const d = Math.hypot(i * S, j * S); if (d < 5.2) continue;
      cells.push([i * S, j * S, 0.2 + Math.pow(rnd(), 3) * 2.8 + (d < 9 ? 0 : rnd() * 0.3)]);
    }
    const boxGeo = new THREE.BoxGeometry(1, 1, 1); boxGeo.translate(0, 0.5, 0);
    const city = new THREE.InstancedMesh(boxGeo, new THREE.MeshStandardMaterial({ color: 0x0d1628, metalness: 0.85, roughness: 0.38 }), cells.length);
    const tops = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), cells.length);
    const m4 = new THREE.Matrix4(); const ice = new THREE.Color('#78c8ff'); const col = new THREE.Color(); let nt = 0;
    cells.forEach(([x, z, h], k) => {
      m4.compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion(), new THREE.Vector3(S * 0.86, h, S * 0.86)); city.setMatrixAt(k, m4);
      if (rnd() < 0.42) { m4.compose(new THREE.Vector3(x, h + 0.01, z), new THREE.Quaternion(), new THREE.Vector3(S * 0.7, 1, S * 0.7)); tops.setMatrixAt(nt, m4); tops.setColorAt(nt, col.copy(ice).multiplyScalar(0.1 + Math.pow(rnd(), 2) * 1.05)); nt++; }
    });
    tops.count = nt; scene.add(city, tops);
    // roads + data pulses
    const rl: number[] = []; const L = (N / 2) * S;
    for (let i = -N / 2; i < N / 2; i++) if (i % ROAD === 0) { rl.push(i * S, 0.02, -L, i * S, 0.02, L, -L, 0.02, i * S, L, 0.02, i * S); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rl, 3));
    scene.add(new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x2a6cff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, toneMapped: false })));
    const roads: number[] = []; for (let i = -N / 2; i < N / 2; i++) if (i % ROAD === 0) roads.push(i * S);
    const NP = 320; const pulse = Array.from({ length: NP }, () => ({ ax: rnd() < 0.5 ? 0 : 1, lane: roads[Math.floor(rnd() * roads.length)], off: rnd() * 2 * L, sp: 4 + rnd() * 9, dir: rnd() < 0.5 ? 1 : -1 }));
    const pp = new Float32Array(NP * 3); const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
    scene.add(new THREE.Points(pg, new THREE.PointsMaterial({ map: dot, size: 0.42, color: new THREE.Color('#8fe3ff').multiplyScalar(2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
    // floating bokeh
    const NB = 1400; const bp = new Float32Array(NB * 3); for (let i = 0; i < NB; i++) { bp[i * 3] = (rnd() - 0.5) * 80; bp[i * 3 + 1] = rnd() * 18; bp[i * 3 + 2] = (rnd() - 0.5) * 80; }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(bp, 3));
    const bokeh = new THREE.Points(bg, new THREE.PointsMaterial({ map: dot, size: 0.16, color: 0xa9dcff, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending })); scene.add(bokeh);

    // the chip
    const chip = new THREE.Group(); scene.add(chip);
    const base = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.8, 6.4), new THREE.MeshStandardMaterial({ color: 0x0a1222, metalness: 0.9, roughness: 0.3 })); base.position.y = 0.4;
    const edgeM = new THREE.LineBasicMaterial({ color: new THREE.Color('#8fd6ff').multiplyScalar(1.6), toneMapped: false });
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(base.geometry), edgeM); edges.position.y = 0.4;
    const pinGeo = new THREE.BoxGeometry(0.12, 0.12, 0.5); const pins = new THREE.InstancedMesh(pinGeo, new THREE.MeshStandardMaterial({ color: 0xb8c6dc, metalness: 1, roughness: 0.25 }), 4 * 18); let pk = 0;
    for (let s = 0; s < 4; s++) for (let k = 0; k < 18; k++) { const o = -2.8 + k * 0.33; const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (s * Math.PI) / 2); const p = new THREE.Vector3(o, 0.25, 3.45).applyQuaternion(q); m4.compose(p, q, new THREE.Vector3(1, 1, 1)); pins.setMatrixAt(pk++, m4); }
    const coreM = new THREE.MeshStandardMaterial({ color: 0x0b1a33, emissive: 0x5fb8ff, emissiveIntensity: 1.6, metalness: 0.4, roughness: 0.3 });
    const core = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.5, 3.7), coreM); core.position.y = 1.05;
    const lidM = new THREE.MeshStandardMaterial({ color: 0x0c1830, metalness: 0.9, roughness: 0.22, transparent: true });
    const lid = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.34, 4.3), lidM); lid.position.y = 1.45;
    const lidEdges = new THREE.LineSegments(new THREE.EdgesGeometry(lid.geometry), new THREE.LineBasicMaterial({ color: new THREE.Color('#9fe0ff').multiplyScalar(1.8), transparent: true, toneMapped: false })); lid.add(lidEdges);
    const logoTex = new THREE.TextureLoader().load(markUrl); logoTex.colorSpace = THREE.SRGBColorSpace; disposables.push(logoTex);
    const logo = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: logoTex, color: new THREE.Color(1.25, 1.25, 1.25), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    logo.position.y = 1.32;
    const beamM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uO: { value: 0 }, uC: { value: new THREE.Color('#8fd6ff') } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform float uO; uniform vec3 uC; varying vec2 vUv; void main(){ float a=pow(1.-vUv.y,2.2)*uO; gl_FragColor=vec4(uC*1.8,a); }' });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.85, 16, 40, 1, true), beamM); beam.position.y = 9.2;
    const rings = [0, 1, 2].map(() => { const r = new THREE.Mesh(new THREE.RingGeometry(1, 1.06, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color('#9fe0ff').multiplyScalar(2), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); r.position.y = 1.36; return r; });
    chip.add(base, edges, pins, core, lid, logo, beam, ...rings);

    // six feature worlds floating above the city
    const worlds = WORLDS.map((w, k) => {
      const a = (k / WORLDS.length) * Math.PI * 2 + 0.5; const r = 16 + (k % 2) * 3.5;
      const pos = new THREE.Vector3(Math.cos(a) * r, 5.2 + (k % 3) * 1.1, Math.sin(a) * r);
      const g = new THREE.Group(); g.position.copy(pos); scene.add(g);
      const ac = new THREE.Color(w.accent);
      const plat = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 2.2, 0.55, 6), new THREE.MeshStandardMaterial({ color: 0x0b1426, metalness: 0.85, roughness: 0.3 }));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.35, 0.045, 8, 96).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: ac.clone().multiplyScalar(1.5), toneMapped: false })); ring.position.y = 0.3;
      g.add(plat, ring);
      for (let t = 0; t < 9; t++) { const h = 0.4 + rnd() * 1.6; const tw = new THREE.Mesh(new THREE.BoxGeometry(0.42, h, 0.42), new THREE.MeshStandardMaterial({ color: 0x101c33, metalness: 0.8, roughness: 0.3, emissive: ac, emissiveIntensity: 0.12 + rnd() * 0.35 }));
        const aa = rnd() * Math.PI * 2, rr = 0.6 + rnd() * 1.9; tw.position.set(Math.cos(aa) * rr, 0.27 + h / 2, Math.sin(aa) * rr); g.add(tw); }
      const tex = holoTex(w.emo, w.accent); disposables.push(tex);
      const holo = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.55 })); holo.position.y = 3.2; g.add(holo);
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, pos.y, 6), new THREE.MeshBasicMaterial({ color: ac.clone().multiplyScalar(1.4), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      stalk.position.y = -pos.y / 2; g.add(stalk);
      const pl = new THREE.PointLight(ac, 6, 12, 2); pl.position.y = 2; g.add(pl);
      const toC = new THREE.Vector3(-pos.x, 0, -pos.z).normalize();
      const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), toC).normalize();
      const hover = pos.clone().addScaledVector(toC, 3.4).add(new THREE.Vector3(0, 2.0, 0)).addScaledVector(side, -2.2);
      const camAt = pos.clone().addScaledVector(toC, 12.5).addScaledVector(side, -1.2).add(new THREE.Vector3(0, 3.4, 0));
      return { g, holo, pos, hover, camAt };
    });

    // Nexo + its light trail
    const bot = makeBot(); scene.add(bot.g); bot.g.scale.setScalar(0.01); bot.g.position.set(0, 1.2, 0);
    const TN = 56; const tp = new Float32Array(TN * 3); const ta = new Float32Array(TN); const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setAttribute('aA', new THREE.BufferAttribute(ta, 1));
    const trail = new THREE.Points(tg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color('#7fe9ff') } },
      vertexShader: 'attribute float aA; varying float vA; void main(){ vA=aA; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=(4.+30.*aA)*(9./-mv.z); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform vec3 uC; varying float vA; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(uC*1.7, smoothstep(.5,0.,d)*vA*.9); }' }));
    trail.frustumCulled = false; scene.add(trail); const hist: THREE.Vector3[] = [];

    // post: bloom
    const comp = new EffectComposer(renderer); comp.addPass(new RenderPass(scene, cam));
    const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.62, 0.42, 0.42); comp.addPass(bloom); comp.addPass(new OutputPass());
    const onResize = () => { renderer.setSize(innerWidth, innerHeight); comp.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); };
    addEventListener('resize', onResize);

    // sound: a soft synth pad + whooshes/hits (WebAudio, generated — silent when SFX are off)
    const quiet = !!getState().ui.sfxOff; let ac: AudioContext | null = null; let master: GainNode | null = null;
    if (!quiet) { try { ac = new AudioContext(); master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination); master.gain.linearRampToValueAtTime(0.5, ac.currentTime + 1.5);
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.connect(master);
      [110, 164.8, 220.4, 329.6].forEach((f, i) => { const o = ac!.createOscillator(); o.type = i % 2 ? 'sawtooth' : 'triangle'; o.frequency.value = f; o.detune.value = (i - 1.5) * 7; const g = ac!.createGain(); g.gain.value = 0.035; o.connect(g).connect(lp); o.start(); });
    } catch { ac = null; } }
    const whoosh = (vol = 0.4) => { if (!ac || !master) return; const t = ac.currentTime; const n = ac.sampleRate * 0.45; const b = ac.createBuffer(1, n, ac.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / n) * Math.PI);
      const s = ac.createBufferSource(); s.buffer = b; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(3200, t + 0.4); const g = ac.createGain(); g.gain.value = vol; s.connect(f).connect(g).connect(master); s.start(t); };
    const tone = (f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine') => { if (!ac || !master) return; const t = ac.currentTime; const o = ac.createOscillator(); const g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05); };
    const chime = () => { [1318, 1760, 2637].forEach((f, i) => setTimeout(() => tone(f, f, 0.5, 0.06), i * 70)); };
    const boom = () => { tone(140, 38, 1.4, 0.7); tone(70, 30, 1.8, 0.5, 'triangle'); };

    // camera state (smoothed follow)
    const cp = new THREE.Vector3(14, 8, 6), ct = new THREE.Vector3(0, 1, 0); const up = new THREE.Vector3(0, 1, 0);
    const want = new THREE.Vector3(), wantT = new THREE.Vector3(), tmp = new THREE.Vector3(), prevBot = new THREE.Vector3();
    const fired = new Set<string>(); const once = (k: string, f: () => void) => { if (!fired.has(k)) { fired.add(k); f(); } };
    let curIdx = -1; let raf = 0; const t0 = performance.now(); let last = t0;
    const bez = (a: THREE.Vector3, b: THREE.Vector3, h: number, x: number) => { const m = a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, h, 0)); return a.clone().multiplyScalar((1 - x) ** 2).addScaledVector(m, 2 * (1 - x) * x).addScaledVector(b, x * x); };
    const popAt = new THREE.Vector3(0, 3.4, 0);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const t = (now - t0) / 1000; const dt = Math.min(0.05, (now - last) / 1000); last = now;
      // pulses + bokeh drift
      for (let i = 0; i < NP; i++) { const p = pulse[i]; p.off = (p.off + p.sp * dt * p.dir + 2 * L) % (2 * L); const v = p.off - L; if (p.ax === 0) { pp[i * 3] = p.lane; pp[i * 3 + 2] = v; } else { pp[i * 3] = v; pp[i * 3 + 2] = p.lane; } pp[i * 3 + 1] = 0.08; }
      pg.attributes.position.needsUpdate = true; bokeh.rotation.y += dt * 0.012;
      // chip: lid lifts, beam rises, core breathes
      const open = ease(seg(t, 0.7, 2.0)); lid.position.y = 1.45 + open * 2.6; lid.rotation.y = open * 0.5; lidM.opacity = 1 - seg(t, 1.6, 2.4); lidEdges.material.opacity = lidM.opacity; lid.visible = lidM.opacity > 0.01;
      beamM.uniforms.uO.value = open * (1 - seg(t, T_FLY, T_FLY + 1.5)) * 0.7;
      coreM.emissiveIntensity = (1.1 + open * 1.1 + Math.sin(t * 3) * 0.2 + (t > T_DIVE ? 1.6 * (1 - seg(t, T_LOGO, T_LOGO + 0.9)) : 0)) * (t > T_LOGO ? 1 - 0.65 * seg(t, T_LOGO, T_LOGO + 1.2) : 1);
      chipLight.intensity = (25 + open * 35) * (t > T_LOGO ? 0.55 : 1);

      // Nexo's path
      const b = bot.g.position; prevBot.copy(b); let travel = 0; let pointAt: THREE.Vector3 | null = null; let speedK = 6;
      if (t < T_POP) { bot.g.scale.setScalar(0.01); b.set(0, 1.2, 0); }
      else if (t < T_FLY) { const x = seg(t, T_POP, T_POP + 0.85); bot.g.scale.setScalar(Math.max(0.01, back(x))); b.set(0, 1.2 + (popAt.y - 1.2) * ease(x), 0);
        once('pop', () => { tone(520, 1560, 0.35, 0.18); chime(); if (!getState().ui.nexoMute) sayClip('first_hello', ''); }); }
      else if (t < T_BACK) {
        const k = Math.floor((t - T_FLY) / SEG); const lt = t - T_FLY - k * SEG; const from = k ? worlds[k - 1].hover : popAt; const w = worlds[k];
        if (lt < TRAVEL) { const x = ease(lt / TRAVEL); b.copy(bez(from, w.hover, 3.5, x)); travel = Math.sin(Math.PI * (lt / TRAVEL)); once('go' + k, () => { whoosh(0.45); setIdx(k); curIdx = -1; }); }
        else { b.copy(w.hover); b.y += Math.sin(t * 3.2) * 0.12; pointAt = w.pos.clone().add(new THREE.Vector3(0, 2.6, 0)); once('at' + k, () => { chime(); curIdx = k; }); }
        bot.g.scale.setScalar(1);
      } else if (t < T_DIVE) { const x = ease(seg(t, T_BACK, T_DIVE)); b.copy(bez(worlds[WORLDS.length - 1].hover, new THREE.Vector3(0, 4.6, 0), 4, x)); travel = Math.sin(Math.PI * x);
        once('back', () => { whoosh(0.55); curIdx = -1; setIdx(-1); }); }
      else { const x = ease(seg(t, T_DIVE, T_LOGO)); b.set(0, 4.6 - 3.3 * x, 0); bot.g.scale.setScalar(Math.max(0.01, 1 - 0.85 * x)); bot.g.visible = t < T_LOGO; }
      // facing: along the flight, or at the camera while pointing
      const vel = tmp.subVectors(b, prevBot);
      if (pointAt) { bot.g.lookAt(cam.position.x, b.y, cam.position.z); bot.armPivot.lookAt(pointAt); }
      else if (vel.lengthSq() > 1e-6) { bot.g.lookAt(b.clone().add(vel.setY(0).normalize())); bot.armPivot.rotation.set(0.5, 0.4, 0); }
      else { bot.g.lookAt(cam.position.x, b.y, cam.position.z); bot.armPivot.rotation.set(-0.6 + Math.sin(t * 6) * 0.5, 0.5, 0); }
      bot.g.rotation.z += -travel * 0.25; bot.eyes.forEach(e => (e.scale.y = 1.45 * (Math.sin(t * 2.3) > 0.985 ? 0.15 : 1)));
      // trail
      hist.unshift(b.clone()); if (hist.length > TN) hist.pop();
      for (let i = 0; i < TN; i++) { const p = hist[Math.min(i, hist.length - 1)]; tp[i * 3] = p.x; tp[i * 3 + 1] = p.y - 0.3; tp[i * 3 + 2] = p.z; ta[i] = t > T_POP && t < T_LOGO ? (1 - i / TN) * (0.25 + travel * 0.9) : 0; }
      tg.attributes.position.needsUpdate = true; tg.attributes.aA.needsUpdate = true;
      // holograms face the camera and brighten when it's their turn
      worlds.forEach((w, k) => { w.holo.lookAt(cam.position); const on = k === curIdx; const m = w.holo.material as THREE.MeshBasicMaterial; m.opacity += ((on ? 1 : 0.45) - m.opacity) * Math.min(1, dt * 6); w.holo.scale.setScalar(1 + (on ? 0.18 : 0) + Math.sin(t * 2 + k) * 0.03); w.g.rotation.y += dt * 0.08; });

      // camera
      if (t < T_POP) { const a = -0.9 + t * 0.16; want.set(Math.cos(a) * 13, 7.2 - t * 0.5, Math.sin(a) * 13); wantT.set(0, 1.3, 0); speedK = 3; }
      else if (t < T_FLY) { const a = -0.9 + t * 0.16; want.set(Math.cos(a) * 9.5, 5.2, Math.sin(a) * 9.5); wantT.set(0, 2.6, 0); speedK = 2.5; }
      else if (t < T_BACK) { const k = Math.floor((t - T_FLY) / SEG); const lt = t - T_FLY - k * SEG; const w = worlds[k];
        if (lt < TRAVEL) { const dir = tmp.subVectors(b, prevBot); dir.y = 0; if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0); dir.normalize(); want.copy(b).addScaledVector(dir, -7).add(new THREE.Vector3(0, 2.6, 0)); wantT.copy(b).addScaledVector(dir, 3); speedK = 5.5; }
        else { want.copy(w.camAt); wantT.copy(w.hover).lerp(w.pos, 0.55).add(new THREE.Vector3(0, 1.2, 0)); speedK = 5.5; } }
      else if (t < T_LOGO) { want.set(0.001, 15.5, 0.001); wantT.set(0, 1, -2.2); speedK = 3.4; }
      else { const x = seg(t, T_LOGO, T_END); want.set(0.001, 15.5 - 2 * ease(x), 0.001); wantT.set(0, 1, -2.2); speedK = 2; }
      const kk = 1 - Math.exp(-dt * speedK); cp.lerp(want, kk); ct.lerp(wantT, kk);
      const wantUp = t > T_BACK ? tmp.set(Math.cos(-0.785 + (t - T_LOGO) * 0.05), 0, Math.sin(-0.785 + (t - T_LOGO) * 0.05)) : tmp.set(0, 1, 0);
      up.lerp(wantUp, 1 - Math.exp(-dt * 2.2)).normalize(); cam.up.copy(up); cam.position.copy(cp); cam.lookAt(ct);
      cam.fov = 46 + travel * 12; cam.updateProjectionMatrix();

      // logo reveal
      if (t > T_LOGO) { once('logo', () => { boom(); chime(); setEnd(true); if (flash.current) { flash.current.classList.remove('go'); void flash.current.offsetWidth; flash.current.classList.add('go'); } });
        (logo.material as THREE.MeshBasicMaterial).opacity = seg(t, T_LOGO, T_LOGO + 0.8);
        rings.forEach((r, i) => { const x = ((t - T_LOGO) * 0.55 + i / 3) % 1; r.scale.setScalar(1.6 + x * 7); (r.material as THREE.MeshBasicMaterial).opacity = (1 - x) * 0.5; }); }
      bloom.strength = 0.62 + travel * 0.25 + (t > T_DIVE ? 0.35 * (1 - seg(t, T_LOGO, T_LOGO + 1.2)) : 0);

      // overlay: speed lines, pointer tag, progress
      if (speed.current) speed.current.style.opacity = String(travel * 0.9);
      if (tag.current) { if (curIdx >= 0) { const p = worlds[curIdx].pos.clone().add(new THREE.Vector3(0, 4.7, 0)).project(cam); tag.current.style.opacity = '1'; tag.current.style.transform = `translate(${((p.x + 1) / 2) * innerWidth}px, ${((1 - p.y) / 2) * innerHeight}px)`; } else tag.current.style.opacity = '0'; }
      if (bar.current) bar.current.style.width = `${Math.min(100, (t / T_END) * 100)}%`;
      comp.render(dt);
      if (t > T_END + 1.2) { cancelAnimationFrame(raf); cb.current.onDone(); }
    };
    raf = requestAnimationFrame(frame);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') cb.current.onSkip(); if (e.key === 'Enter') cb.current.onDone(); };
    addEventListener('keydown', key);
    return () => {
      cancelAnimationFrame(raf); removeEventListener('resize', onResize); removeEventListener('keydown', key);
      if (ac && master) { const a = ac; master.gain.linearRampToValueAtTime(0, a.currentTime + 0.3); setTimeout(() => a.close().catch(() => {}), 400); }
      scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mat = m.material as THREE.Material | THREE.Material[] | undefined; (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach(x => x.dispose()); });
      disposables.forEach(d => d.dispose()); pm.dispose(); comp.dispose(); renderer.dispose(); renderer.domElement.remove();
    };
  }, []);

  const w = idx >= 0 ? WORLDS[idx] : null;
  return <div className="i3" ref={host}>
    <div className="i3-vig" /><div className="i3-speed" ref={speed} /><div className="i3-flash" ref={flash} />
    <div className="i3-tag" ref={tag}>{w && <><i style={{ background: w.accent, boxShadow: `0 0 14px ${w.accent}` }} /><span>{w.title}</span></>}</div>
    {w && <div className="i3-cap" key={idx} style={{ ['--ac' as any]: w.accent }}>
      <span className="i3-idx">{String(idx + 1).padStart(2, '0')} <em>/ {String(WORLDS.length).padStart(2, '0')}</em></span>
      <h2>{w.title}</h2><p>{w.line}</p><b className="i3-rule" />
    </div>}
    {end && <div className="i3-end">
      <h1>{'NEXORA'.split('').map((c, i) => <span key={i} style={{ animationDelay: `${0.25 + i * 0.07}s` }}>{c}</span>)}</h1>
      <p className="i3-sub">Mọi AI của bạn · <em>một chỗ</em></p>
      <p className="i3-hi">{name ? `Sẵn sàng chưa, ${name}?` : 'Sẵn sàng chưa?'} Nexo dẫn bạn đi một vòng nhé ✨</p>
      <button className="btn-primary" onClick={() => cb.current.onDone()}>Vào hướng dẫn →</button>
    </div>}
    <div className="i3-top"><span>NEXORA <em>· giới thiệu</em></span><button className="ghost sm" onClick={() => cb.current.onSkip()}>Bỏ qua (Esc)</button></div>
    <div className="i3-bar"><i ref={bar} /></div>
  </div>;
}
