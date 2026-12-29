import l_claude from '../assets/logos/claude.png';
import l_chatgpt from '../assets/logos/chatgpt.png';
import l_codex from '../assets/logos/codex.png';
import l_kling from '../assets/logos/kling.png';
import l_dreamina from '../assets/logos/dreamina.png';
import l_elevenlabs from '../assets/logos/elevenlabs.png';
import l_gemini from '../assets/logos/gemini.png';
import l_flow from '../assets/logos/flow.png';
import l_firefly from '../assets/logos/firefly.png';
import l_suno from '../assets/logos/suno.png';
import l_grok from '../assets/logos/grok.png';
import l_perplexity from '../assets/logos/perplexity.png';
import l_deepseek from '../assets/logos/deepseek.png';
import l_copilot from '../assets/logos/copilot.png';
import l_mistral from '../assets/logos/mistral.png';
import l_qwen from '../assets/logos/qwen.png';
import l_manus from '../assets/logos/manus.png';
import l_genspark from '../assets/logos/genspark.png';
import l_lovable from '../assets/logos/lovable.png';
import l_notebooklm from '../assets/logos/notebooklm.png';
import l_midjourney from '../assets/logos/midjourney.png';
import l_higgsfield from '../assets/logos/higgsfield.png';
import l_runway from '../assets/logos/runway.png';
import l_luma from '../assets/logos/luma.png';
import l_hailuo from '../assets/logos/hailuo.png';
import l_pika from '../assets/logos/pika.png';
import l_heygen from '../assets/logos/heygen.png';
import l_ideogram from '../assets/logos/ideogram.png';
import l_leonardo from '../assets/logos/leonardo.png';
import l_krea from '../assets/logos/krea.png';
import l_capcut from '../assets/logos/capcut.png';
import l_canva from '../assets/logos/canva.png';
import l_udio from '../assets/logos/udio.png';
// Single-stroke icon set (consistent 1.6px line icons).
const P: Record<string, string> = {
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM19 11a7 7 0 0 1-14 0M12 18v3', speaker: 'M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13',
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
  code: 'm9 8-5 4 5 4M15 8l5 4-5 4',
  monitor: 'M3 20h18M6 16V10M10 16V5M14 16v-8M18 16v-4',
  folder: 'M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z',
  plug: 'M9 2v5M15 2v5M6 7h12v4a6 6 0 0 1-12 0zM12 17v5',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-1.5-3-5-3.5-5-1.3C7 7 9.5 7 12 7zM12 7c1.5-3 5-3.5 5-1.3C17 7 14.5 7 12 7z',
  bell: 'M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2 2 0 0 0 4 0',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  star: 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z',
  plus: 'M12 5v14M5 12h14', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3',
  image: 'M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15 9h.01',
  chevD: 'm6 9 6 6 6-6', chevR: 'm9 6 6 6-6 6', chevU: 'm6 15 6-6 6 6', x: 'M18 6 6 18M6 6l12 12', check: 'M20 6 9 17l-5-5',
  send: 'M5 12h14M13 6l6 6-6 6', stop: 'M7 7h10v10H7z', clip: 'm21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', at: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm0 0v1.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-3.5 7.1',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01', refresh: 'M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12A9 9 0 0 1 18.5 5.8L21 8M21 3v5h-5M3 21v-5h5',
  pin: 'M12 17v5M9 3h6l-1 6 4 4H6l4-4z', heart: 'M12 20s-7-4.4-9.2-8.6C1.4 8.6 3 5 6.5 5c2 0 3.5 1.3 5.5 3.5C14 6.3 15.5 5 17.5 5 21 5 22.6 8.6 21.2 11.4 19 15.6 12 20 12 20z', smile: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 14.5s1.3 2 3.5 2 3.5-2 3.5-2M9 9.5h.01M15 9.5h.01', download: 'M12 4v11M7 10l5 5 5-5M5 20h14', users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-3.9 3.1-7 7-7s7 3.1 7 7M16 3.5a4 4 0 0 1 0 7.5M22 21c0-3-1.8-5.6-4.5-6.6', up: 'M12 19V5M5 12l7-7 7 7', back: 'M19 12H5M11 6l-6 6 6 6', mail: 'M3 6h18v12H3zM3 7l9 6 9-6', archive: 'M3 4h18v4H3zM5 8v12h14V8M10 12h4', trash: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z', file: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5',
  terminal: 'm4 17 6-5-6-5M12 19h8', info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01', user: 'M20 21a8 8 0 1 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
  layers: 'm12 2 10 6-10 6L2 8zM2 16l10 6 10-6M2 12l10 6 10-6', cpu: 'M6 6h12v12H6zM9 9h6v6H9zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4',
  sidebar: 'M3 4h18v16H3zM9 4v16', sidebarR: 'M3 4h18v16H3zM15 4v16', focus: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4', ext: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  cal: 'M4 5h16v16H4zM4 10h16M9 3v4M15 3v4', sync: 'M4 12a8 8 0 0 1 14-5.3L20 9M20 12a8 8 0 0 1-14 5.3L4 15M20 4v5h-5M4 20v-5h5', save: 'M5 3h11l3 3v15H5zM8 3v5h8M8 21v-7h8v7',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', retry: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5', branch: 'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9',
  play: 'M7 4v16l13-8z', eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', key: 'M15 7a4 4 0 1 1-3.7 5.5L4 20v-3h3v-3h3l1.3-1.3A4 4 0 0 1 15 7z', db: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  link: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
  sparkle: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6',
};
export function Icon({ n, s = 16, c, style }: { n: keyof typeof P | string; s?: number; c?: string; style?: React.CSSProperties }) {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c || 'currentColor'} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none', ...style }}>
      <path d={P[n] || P.info} />
    </svg>
  );
}
// Official logos, taken from each platform's own website (favicon / app icon). Trademarks of their owners; used only to label the service.
const LOGOS: Record<string, string> = { claude: l_claude, chatgpt: l_chatgpt, codex: l_codex, kling: l_kling, dreamina: l_dreamina, elevenlabs: l_elevenlabs, gemini: l_gemini, flow: l_flow, firefly: l_firefly, suno: l_suno, grok: l_grok, perplexity: l_perplexity, deepseek: l_deepseek, copilot: l_copilot, mistral: l_mistral, qwen: l_qwen, manus: l_manus, genspark: l_genspark, lovable: l_lovable, notebooklm: l_notebooklm, midjourney: l_midjourney, higgsfield: l_higgsfield, runway: l_runway, luma: l_luma, hailuo: l_hailuo, pika: l_pika, heygen: l_heygen, ideogram: l_ideogram, leonardo: l_leonardo, krea: l_krea, capcut: l_capcut, canva: l_canva, udio: l_udio };
const logo = (n: string) => LOGOS[n];
const LOGO_OF: Record<string, { img: string; bg?: string; invert?: boolean }> = {
  claude: { img: 'claude', bg: '#000' }, 'claude-web': { img: 'claude', bg: '#000' },
  codex: { img: 'codex', invert: true }, chatgpt: { img: 'chatgpt' },
  kling: { img: 'kling' }, dreamina: { img: 'dreamina' }, elevenlabs: { img: 'elevenlabs' },
  gemini: { img: 'gemini', bg: '#fff' }, flow: { img: 'flow' }, firefly: { img: 'firefly' }, suno: { img: 'suno' },
  grok: { img: 'grok' }, perplexity: { img: 'perplexity' }, deepseek: { img: 'deepseek' }, copilot: { img: 'copilot' }, mistral: { img: 'mistral' }, qwen: { img: 'qwen' }, manus: { img: 'manus' }, genspark: { img: 'genspark' }, lovable: { img: 'lovable' }, notebooklm: { img: 'notebooklm' }, midjourney: { img: 'midjourney' }, higgsfield: { img: 'higgsfield' }, runway: { img: 'runway' }, luma: { img: 'luma', bg: "#000" }, hailuo: { img: 'hailuo' }, pika: { img: 'pika' }, heygen: { img: 'heygen' }, ideogram: { img: 'ideogram' }, leonardo: { img: 'leonardo' }, krea: { img: 'krea' }, capcut: { img: 'capcut' }, canva: { img: 'canva' }, udio: { img: 'udio' },
};
// Site icons NEXORA fetched for platforms the user added (Cài đặt → Thêm nền tảng).
const CUSTOM: Record<string, string> = {};
export function setProviderLogos(list: { id: string; logo?: string | null }[]) { for (const p of list || []) if (p.logo) CUSTOM[p.id] = p.logo; else delete CUSTOM[p.id]; }
export function ProvBadge({ p, s = 16 }: { p: string; s?: number }) {
  const L = LOGO_OF[p] || (CUSTOM[p] ? { img: '', bg: '#fff' } : undefined); const src = L && (logo(L.img) || CUSTOM[p]);
  if (src) return <span className="prov logo" style={{ width: s, height: s, background: L.bg || 'transparent', borderRadius: Math.max(3, s * 0.24) }}><img src={src} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'contain', filter: L.invert ? 'invert(1)' : undefined, borderRadius: 'inherit' }} /></span>;
  return <span className={`prov ${p === 'claude' ? 'claude' : p === 'codex' ? 'codex' : 'other'}`} style={{ width: s, height: s, fontSize: s * 0.55 }}>{p.slice(0, 1).toUpperCase()}</span>;
}
