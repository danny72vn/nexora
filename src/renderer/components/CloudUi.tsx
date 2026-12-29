// Shared pieces for NEXORA community: avatars, attachments (images/files from Supabase Storage via short-lived signed
// links), the composer (attach, paste, drag-drop, emoji) and message text.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { call } from '../api';
import { Icon } from './Icon';
import { fmtSize, toast, toastErr } from './ui';

export type FileRef = { path: string; name: string; size: number; type: string; w?: number; h?: number };
export const errText = (e: any) => String(e?.message || e).replace(/^Error invoking remote method[^:]*: (Error: )?/, '');

// ---- signed links (1 h) for private files ----
const urls = new Map<string, { url: string; exp: number }>(); const waiting = new Set<string>(); let timer: any = null; const listeners = new Set<() => void>();
function want(paths: string[]) {
  let added = false;
  for (const p of paths) { const c = urls.get(p); if ((!c || c.exp < Date.now()) && !waiting.has(p)) { waiting.add(p); added = true; } }
  if (added && !timer) timer = setTimeout(async () => {
    timer = null; const batch = [...waiting]; waiting.clear();
    try { const r: Record<string, string> = await call('cloud.signed', batch); for (const [p, u] of Object.entries(r)) urls.set(p, { url: u, exp: Date.now() + 45 * 60e3 }); } catch { /* shown as broken */ }
    listeners.forEach(f => f());
  }, 30);
}
export function useSigned(paths: string[]) {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick(x => x + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  useEffect(() => { if (paths.length) want(paths); }, [paths.join('|')]);
  return (p: string) => urls.get(p)?.url || '';
}

export function Avatar({ src, name, size = 30, admin }: { src?: string | null; name?: string | null; size?: number; admin?: boolean }) {
  const [bad, setBad] = useState(false);
  const s = { width: size, height: size, fontSize: size * 0.42 };
  return <span className={`cx-av ${admin ? 'adm' : ''}`} style={s}>{src && !bad ? <img src={src} referrerPolicy="no-referrer" onError={() => setBad(true)} /> : <b>{(name || '?').trim()[0]?.toUpperCase()}</b>}</span>;
}
export const AdminTag = () => <span className="cx-admin" title="Quản trị viên NEXORA">Admin</span>;

const isImg = (f: FileRef) => /^image\//.test(f.type);
export function Files({ files, compact }: { files?: FileRef[] | null; compact?: boolean }) {
  const list = Array.isArray(files) ? files : [];
  const url = useSigned(list.map(f => f.path));
  const [open, setOpen] = useState<number | null>(null);
  if (!list.length) return null;
  const imgs = list.filter(isImg); const others = list.filter(f => !isImg(f));
  return (
    <div className="cx-files">
      {imgs.length > 0 && <div className={`cx-imgs n${Math.min(imgs.length, 4)} ${compact ? 'compact' : ''}`}>
        {imgs.map((f, i) => <button key={f.path} className="cx-img" onClick={() => setOpen(i)} style={imgs.length === 1 && f.w && f.h ? { aspectRatio: `${f.w} / ${f.h}` } : undefined}>
          {url(f.path) ? <img src={url(f.path)} loading="lazy" draggable={false} /> : <span className="cx-img-ph" />}
        </button>)}
      </div>}
      {others.map(f => <button key={f.path} className="cx-file" title="Tải về thư mục Downloads" onClick={() => call('cloud.download', f.path, f.name).then(() => toast('Đã tải về Downloads')).catch(toastErr)}>
        <Icon n="file" s={16} /><span><b className="notr">{f.name}</b><small>{fmtSize(f.size)}</small></span><Icon n="download" s={14} />
      </button>)}
      {open != null && <Lightbox items={imgs} at={open} url={url} onClose={() => setOpen(null)} />}
    </div>
  );
}
function Lightbox({ items, at, url, onClose }: { items: FileRef[]; at: number; url: (p: string) => string; onClose: () => void }) {
  const [i, setI] = useState(at); const f = items[i];
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') setI(x => Math.min(items.length - 1, x + 1)); if (e.key === 'ArrowLeft') setI(x => Math.max(0, x - 1)); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [items.length]);
  return (
    <div className="cx-lb" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <img src={url(f.path)} draggable={false} />
      <div className="cx-lb-bar">
        <span className="notr">{f.name}</span><span className="muted">{i + 1}/{items.length}</span>
        <button className="ghost sm" onClick={() => call('cloud.download', f.path, f.name).then(() => toast('Đã tải về Downloads')).catch(toastErr)}><Icon n="download" s={13} />Tải về</button>
        <button className="iconbtn" onClick={onClose}><Icon n="x" /></button>
      </div>
      {i > 0 && <button className="cx-lb-nav l" onClick={() => setI(i - 1)}><Icon n="back" s={20} /></button>}
      {i < items.length - 1 && <button className="cx-lb-nav r" onClick={() => setI(i + 1)}><Icon n="chevR" s={20} /></button>}
    </div>
  );
}

// ---- message text: links + big emoji ----
const EMOJI_ONLY = /^(\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️|\s){1,12}$/u;
export function Body({ text }: { text?: string | null }) {
  const t = String(text || ''); if (!t) return null;
  const big = EMOJI_ONLY.test(t) && [...t.replace(/\s/g, '')].length <= 8 && /\p{Extended_Pictographic}/u.test(t);
  const parts = t.split(/(https?:\/\/[^\s<>"')\]]+)/g);
  return <div className={`cx-t notr ${big ? 'big' : ''}`}>{parts.map((p, i) => i % 2 ? <a key={i} href="#" onClick={e => { e.preventDefault(); call('shell.openExternal', p); }}>{p}</a> : p)}</div>;
}

// ---- emoji picker ----
const EMO: [string, string][] = [
  ['😀', '😀 😃 😄 😁 😆 🥹 😅 😂 🤣 🥲 ☺️ 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😝 😜 🤪 🤨 🧐 🤓 😎 🥸 🤩 🥳 😏 😒 😞 😔 😟 😕 🙁 ☹️ 😣 😖 😫 😩 🥺 😢 😭 😤 😠 😡 🤬 🤯 😳 🥵 🥶 😱 😨 😰 😥 😓 🤗 🤔 🫣 🤭 🫢 🫡 🤫 🫠 🤥 😶 😐 😑 😬 🙄 😯 😦 😧 😮 😲 🥱 😴 🤤 😪 😵 🤐 🥴 🤢 🤮 🤧 😷 🤒 🤕 🤑 🤠 😈 👿 👻 💀 ☠️ 👽 🤖 💩 🙈 🙉 🙊'],
  ['👍', '👍 👎 👌 🤌 🤏 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 🫶 👏 🙌 🤝 🙏 ✍️ 💪 🦾 🫵 👀 🧠 🫀 👂 👃 💋 🦷'],
  ['❤️', '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💯 💢 💥 💫 💦 💨 🕳️ 💬 💭 💤 ✨ ⭐ 🌟 🔥 ⚡ 🌈 ☀️ 🌙 ❄️ 🎉 🎊 🎈 🎁 🏆 🥇 🥈 🥉 🎯'],
  ['🐶', '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🐤 🦆 🦉 🦇 🐺 🐴 🦄 🐝 🐛 🦋 🐌 🐞 🐢 🐍 🦖 🐙 🦑 🦀 🐠 🐬 🐳 🦈 🌸 🌹 🌻 🌷 🌱 🌴 🍀 🍁'],
  ['🍜', '🍎 🍊 🍋 🍌 🍉 🍇 🍓 🍒 🍑 🥭 🍍 🥥 🥑 🍅 🌶️ 🌽 🥕 🍞 🧀 🍳 🥓 🍔 🍟 🍕 🌭 🥪 🌮 🍜 🍲 🍣 🍱 🥟 🍤 🍚 🍙 🍦 🍰 🎂 🧁 🍩 🍪 🍫 🍬 ☕ 🧋 🍵 🍺 🍻 🥂 🍷'],
  ['💻', '💻 🖥️ ⌨️ 🖱️ 📱 📷 🎥 🎬 🎧 🎤 🎮 🕹️ 💡 🔋 🔌 💾 💿 📀 🧩 🛠️ ⚙️ 🔧 🔨 🧪 🔬 📈 📉 📊 📌 📎 ✂️ 📝 📚 📦 📮 ✉️ 🔒 🔑 🗂️ 🚀 ✈️ 🚗 🏠 🌏 🗺️ ⏰ ⌛ 💰 💸'],
  ['✅', '✅ ❌ ⭕ ❗ ❓ ‼️ ⁉️ ⚠️ 🚫 ⛔ 🆗 🆕 🆒 🆙 🔝 🔜 ➡️ ⬅️ ⬆️ ⬇️ 🔄 ➕ ➖ ✖️ ➗ 🟢 🟡 🔴 🔵 🟣 ⚫ ⚪ 🇻🇳'],
];
const RECENT = 'cx.emoji.recent';
export function EmojiPicker({ onPick, onClose }: { onPick: (e: string) => void; onClose: () => void }) {
  const [tab, setTab] = useState(-1); const ref = useRef<HTMLDivElement>(null);
  const recent: string[] = (() => { try { return JSON.parse(localStorage.getItem(RECENT) || '[]'); } catch { return []; } })();
  useEffect(() => { const f = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); }; setTimeout(() => window.addEventListener('mousedown', f)); return () => window.removeEventListener('mousedown', f); }, []);
  const list = tab < 0 ? (recent.length ? recent : EMO[0][1].split(' ').slice(0, 40)) : EMO[tab][1].split(' ');
  const pick = (e: string) => { localStorage.setItem(RECENT, JSON.stringify([e, ...recent.filter(x => x !== e)].slice(0, 32))); onPick(e); };
  return (
    <div className="cx-emo" ref={ref}>
      <div className="cx-emo-tabs"><button className={tab < 0 ? 'on' : ''} onClick={() => setTab(-1)} title="Dùng gần đây"><Icon n="clock" s={14} /></button>{EMO.map(([ic], i) => <button key={i} className={tab === i ? 'on' : ''} onClick={() => setTab(i)}>{ic}</button>)}</div>
      <div className="cx-emo-grid">{list.map((e, i) => <button key={i} onClick={() => pick(e)}>{e}</button>)}</div>
    </div>
  );
}

// ---- heavy files go to the community's Telegram group (link set on Home → Cộng đồng NEXORA) ----
export async function telegramLink(): Promise<string | null> {
  const links: { name: string; url: string }[] = await call('settings.get', 'community.links', []).catch(() => []);
  return (links || []).find(l => /t\.me|telegram/i.test(l.url))?.url || null;
}
async function heavyHint(name: string) {
  const tg = await telegramLink();
  if (tg && confirm(`"${name}" nặng quá (tối đa 5 MB trong NEXORA để tiết kiệm dung lượng chung).\n\nMở nhóm Telegram NEXORA để gửi file này ở đó?`)) call('shell.openExternal', tg);
  else if (!tg) toast(`"${name}" nặng quá — tối đa 5 MB. Video/file nặng hãy gửi qua nhóm Telegram của cộng đồng.`, true);
}

// ---- composer: text + attachments ----
type Pending = { id: string; file: File; preview?: string };
async function prepare(f: File): Promise<{ name: string; type: string; bytes: Uint8Array; w?: number; h?: number }> {
  if (/^image\/(png|jpe?g|webp|bmp|heic|heif)$/i.test(f.type)) {
    try {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, 1920 / Math.max(bmp.width, bmp.height)); const w = Math.round(bmp.width * k); const h = Math.round(bmp.height * k);
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
      const blob: Blob = await new Promise(r => c.toBlob(b => r(b!), 'image/webp', 0.86));
      if (blob && (blob.size < f.size || k < 1)) return { name: (f.name || 'anh').replace(/\.[^.]+$/, '') + '.webp', type: 'image/webp', bytes: new Uint8Array(await blob.arrayBuffer()), w, h };
      return { name: f.name || 'anh.png', type: f.type, bytes: new Uint8Array(await f.arrayBuffer()), w: bmp.width, h: bmp.height };
    } catch { /* fall through: send as-is */ }
  }
  return { name: f.name || 'tep', type: f.type || 'application/octet-stream', bytes: new Uint8Array(await f.arrayBuffer()) };
}
export async function uploadAll(files: File[], onStep?: (i: number) => void): Promise<FileRef[]> {
  const out: FileRef[] = [];
  for (let i = 0; i < files.length; i++) {
    onStep?.(i);
    const p = await prepare(files[i]);
    if (p.bytes.byteLength > 5 * 1024 * 1024) throw new Error(`"${p.name}" lớn hơn 5 MB — file nặng/video gửi qua nhóm Telegram nhé.`);
    out.push(await call('cloud.upload', p.name, p.type, p.bytes, p.w, p.h));
  }
  return out;
}

export function Composer({ placeholder, onSend, rows = 1, autoFocus, extra, sendLabel, footer, noFiles, allowEmpty }: {
  placeholder: string; onSend: (text: string, files: FileRef[]) => Promise<any>; rows?: number; autoFocus?: boolean; extra?: ReactNode; sendLabel?: string; footer?: ReactNode; noFiles?: boolean; allowEmpty?: boolean;
}) {
  const [text, setText] = useState(''); const [pend, setPend] = useState<Pending[]>([]); const [busy, setBusy] = useState(''); const [emo, setEmo] = useState(false); const [drag, setDrag] = useState(false); const [focus, setFocus] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null); const picker = useRef<HTMLInputElement>(null); const imgPicker = useRef<HTMLInputElement>(null);
  const post = !!sendLabel;
  useEffect(() => () => pend.forEach(p => p.preview && URL.revokeObjectURL(p.preview)), []);
  // grow with the text (chat: 1 → ~7 lines; post: starts taller)
  useEffect(() => { const el = ta.current; if (!el) return; el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, post ? 320 : 170) + 'px'; }, [text]);
  const add = (fs: FileList | File[] | null) => {
    if (noFiles) return;
    const list = [...(fs || [])].filter(f => f.size > 0);
    if (!list.length) return;
    const tooBig = list.find(f => f.size > 25 * 1024 * 1024 || (!/^image\//.test(f.type) && f.size > 5 * 1024 * 1024));
    if (tooBig) { heavyHint(tooBig.name); return; }
    setPend(p => [...p, ...list.map(f => ({ id: Math.random().toString(36).slice(2), file: f, preview: /^image\//.test(f.type) ? URL.createObjectURL(f) : undefined }))].slice(0, 10));
  };
  const insert = (s: string) => { const el = ta.current; if (!el) { setText(t => t + s); return; } const a = el.selectionStart ?? text.length; const b = el.selectionEnd ?? text.length; const v = text.slice(0, a) + s + text.slice(b); setText(v); requestAnimationFrame(() => { el.focus(); el.selectionStart = el.selectionEnd = a + s.length; }); };
  const send = async (override?: string) => {
    const body = override ?? text.trim();
    if (busy || (!body && !pend.length && !allowEmpty)) return;
    try {
      let refs: FileRef[] = [];
      if (pend.length && override == null) { refs = await uploadAll(pend.map(p => p.file), i => setBusy(`Đang tải lên ${i + 1}/${pend.length}…`)); }
      setBusy('Đang gửi…');
      await onSend(body, refs);
      if (override == null) { pend.forEach(p => p.preview && URL.revokeObjectURL(p.preview)); setText(''); setPend([]); }
    } catch (e) { toast(errText(e), true); }
    finally { setBusy(''); }
  };
  const empty = !text.trim() && !pend.length;
  return (
    <div className={`cx-comp ${post ? 'post' : ''} ${drag ? 'drag' : ''}`} onDragOver={e => { if (!noFiles && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDrag(true); } }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}>
      {extra}
      <div className={`cx-box ${focus ? 'focus' : ''}`}>
        <div className="cx-tbar">
          <div className="cx-emo-wrap"><button type="button" className={`cx-tool ${emo ? 'on' : ''}`} title="Biểu tượng cảm xúc" onClick={() => setEmo(v => !v)}><Icon n="smile" s={17} /></button>{emo && <EmojiPicker onPick={insert} onClose={() => setEmo(false)} />}</div>
          {!noFiles && <>
            <button type="button" className="cx-tool" title="Gửi ảnh (tự nén, hoặc dán thẳng Ctrl/⌘+V)" onClick={() => imgPicker.current?.click()}><Icon n="image" s={17} /></button>
            <button type="button" className="cx-tool" title="Đính kèm tệp (tối đa 5 MB; video, file nặng gửi qua Telegram)" onClick={() => picker.current?.click()}><Icon n="clip" s={17} /></button>
            <input ref={imgPicker} type="file" accept="image/*" multiple hidden onChange={e => { add(e.target.files); e.target.value = ''; }} />
            <input ref={picker} type="file" multiple hidden onChange={e => { add(e.target.files); e.target.value = ''; }} />
          </>}
          <span className="spacer" />
          <small className="cx-hint">{busy || (post ? 'Shift+Enter xuống dòng' : 'Enter gửi · Shift+Enter xuống dòng')}</small>
        </div>
        {pend.length > 0 && <div className="cx-pend">{pend.map(p => <div key={p.id} className="cx-pend-i" title={p.file.name}>
          {p.preview ? <img src={p.preview} /> : <span><Icon n="file" s={16} /><small className="notr">{p.file.name}</small></span>}
          <button onClick={() => setPend(x => x.filter(y => y.id !== p.id))} title="Bỏ tệp này"><Icon n="x" s={10} /></button>
        </div>)}</div>}
        <div className="cx-inrow">
          <textarea ref={ta} className="cx-ta" rows={post ? Math.max(rows, 4) : rows} autoFocus={autoFocus} placeholder={placeholder} value={text} maxLength={4000}
            onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
            onChange={e => setText(e.target.value)}
            onPaste={e => { const fs = [...e.clipboardData.files]; if (fs.length && !noFiles) { e.preventDefault(); add(fs); } }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !post) { e.preventDefault(); send(); } }} />
          {!post && (empty
            ? <button className="cx-like" disabled={!!busy} title="Gửi 👍" onClick={() => send('👍')}>👍</button>
            : <button className="cx-sendr" disabled={!!busy} onClick={() => send()} title="Gửi (Enter)"><Icon n="send" s={15} /></button>)}
        </div>
      </div>
      {post && <div className="cx-foot">{footer ? <div className="cx-foot-note">{footer}</div> : <span className="spacer" />}
        <button className="btn-primary cx-post-btn" disabled={!!busy || (empty && !allowEmpty)} onClick={() => send()}>{busy ? <small>{busy}</small> : <>{sendLabel}<Icon n="send" s={13} /></>}</button></div>}
    </div>
  );
}
