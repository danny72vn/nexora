// Nexo's voice through ElevenLabs, using the API key the user saved for their ElevenLabs account (Keychain).
// Spoken lines are cached on disk by (voice, text), so a repeated greeting never costs credits twice.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { q } from './db';
import { dataDir, log } from './core';
import { getSecret } from './accounts';

const API = 'https://api.elevenlabs.io/v1';
function key(): string {
  for (const a of q.all<{ id: string }>("SELECT id FROM accounts WHERE provider='elevenlabs' ORDER BY is_default DESC, created_at")) { const k = getSecret(`${a.id}:apiKey`); if (k) return k; }
  throw new Error('Chưa có API key ElevenLabs — thêm ở Theo dõi → ElevenLabs → API key.');
}
async function api(p: string, init: RequestInit = {}) {
  const r = await fetch(API + p, { ...init, headers: { 'xi-api-key': key(), ...(init.headers || {}) }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) {
    const t = await r.text().catch(() => ''); let detail = ''; try { const j = JSON.parse(t); detail = j?.detail?.message || j?.detail?.status || (typeof j?.detail === 'string' ? j.detail : '') || j?.message || ''; } catch { /* */ }
    let msg = `ElevenLabs lỗi ${r.status}${detail ? `: ${String(detail).slice(0, 200)}` : ''}`;
    if (/API key ID used as API key|start with 'sk_'/i.test(t)) msg = 'Key ElevenLabs đã lưu là “Key ID”, không phải API key. Vào elevenlabs.io → Developers → API Keys → tạo key mới (bắt đầu bằng sk_) có quyền Text to Speech + Voices, rồi dán lại ở Theo dõi → ElevenLabs → API key.';
    else if (r.status === 401 && /permission|missing/i.test(t)) msg = 'API key ElevenLabs thiếu quyền — tạo key mới có quyền Text to Speech + Voices (Read/Write) rồi dán lại.';
    else if (r.status === 401) msg = 'API key ElevenLabs không hợp lệ.';
    else if (/quota|credits/i.test(t)) msg = 'ElevenLabs hết ký tự trong tháng.';
    throw new Error(msg);
  }
  return r;
}
const pick = (v: any) => ({ id: v.voice_id, name: v.name, preview: v.preview_url || null, category: v.category || null, labels: v.labels || {}, desc: v.description || v.labels?.description || '', owner: v.public_owner_id || null, lang: v.language || v.labels?.language || null });

/** Voices in the user's own ElevenLabs library (premade ones included). */
export async function voices() { const j: any = await (await api('/voices')).json(); return (j.voices || []).map(pick); }
/** Search ElevenLabs' public voice library (free to browse). */
export async function shared(o: { search?: string; language?: string; gender?: string; age?: string }) {
  const u = new URLSearchParams({ page_size: '30', ...(o.search ? { search: o.search } : {}), ...(o.language ? { language: o.language } : {}), ...(o.gender ? { gender: o.gender } : {}), ...(o.age ? { age: o.age } : {}) });
  const j: any = await (await api(`/shared-voices?${u}`)).json(); return (j.voices || []).map(pick);
}
/** Adds a public voice to the user's library so it can be used for speech. */
export async function add(owner: string, id: string, name: string) {
  const r: any = await (await api(`/voices/add/${owner}/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ new_name: name.slice(0, 60) }) })).json();
  return r.voice_id || id;
}
/** Speech for one line (MP3 bytes). Cached by voice + text. */
export async function speak(text: string, voiceId: string) {
  text = text.slice(0, 600);
  const dir = path.join(dataDir(), 'cache', 'tts'); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, crypto.createHash('sha1').update(voiceId + '\n' + text).digest('hex') + '.mp3');
  if (fs.existsSync(f)) return new Uint8Array(fs.readFileSync(f));
  const r = await api(`/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_64`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: 'eleven_flash_v2_5', voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true } }) });
  const b = Buffer.from(await r.arrayBuffer()); fs.writeFileSync(f, b);
  // keep the cache small: drop the oldest files past 300
  try { const all = fs.readdirSync(dir).map(n => ({ n, t: fs.statSync(path.join(dir, n)).mtimeMs })).sort((a, b) => b.t - a.t); for (const x of all.slice(300)) fs.unlinkSync(path.join(dir, x.n)); } catch (e) { log('warn', 'tts cache trim', String(e).slice(0, 80)); }
  return new Uint8Array(b);
}
export const hasKey = () => { try { key(); return true; } catch { return false; } };
/** Instant voice clone from a sample file the user picked (they confirm they have the right to use that voice). */
export async function clone(name: string, file: string) {
  if (!/\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(file) || !fs.existsSync(file)) throw new Error('Chọn file âm thanh (mp3, wav, m4a…).');
  const st = fs.statSync(file); if (st.size > 10 * 1024 * 1024) throw new Error('File mẫu tối đa 10 MB.');
  const fd = new FormData();
  fd.append('name', name.slice(0, 60) || 'Nexo cute');
  fd.append('description', 'Giọng cho Nexo trong NEXORA');
  fd.append('remove_background_noise', 'true');
  fd.append('files', new Blob([fs.readFileSync(file)]), path.basename(file));
  const r: any = await (await api('/voices/add', { method: 'POST', body: fd as any })).json();
  return { id: r.voice_id as string, name };
}
