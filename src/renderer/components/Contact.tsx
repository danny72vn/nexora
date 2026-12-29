// Contact for the person who designed NEXORA (Danny) — shown in Nexo, the ··· menu, Settings and the guide.
import { useState } from 'react';
import { call } from '../api';
import { getState, useStore } from '../state';
import { Modal, toast, toastErr } from './ui';
import { Icon } from './Icon';

export const ADMIN = { name: 'Danny', phone: '', url: '' }; // no personal contact in the public app
export const openZalo = () => { if (ADMIN.url) call('shell.openExternal', ADMIN.url); };

export const ZaloMark = ({ s = 18 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" aria-hidden><rect width="24" height="24" rx="6" fill="#0068ff" /><text x="12" y="15.6" textAnchor="middle" fontSize="8.4" fontWeight="800" fill="#fff" fontFamily="Arial, sans-serif">Zalo</text></svg>
);

/** One compact clickable pill: Zalo mark · "Liên hệ admin" · Danny → opens the Zalo link. */
export function ContactAdmin({ compact = false }: { compact?: boolean }) {
  return (
    <button className={`contact-admin ${compact ? 'compact' : ''}`} onClick={openZalo} title="Nhắn Zalo cho admin">
      <ZaloMark s={compact ? 20 : 24} />
      <span className="ca-t"><b>Liên hệ admin</b>{!compact && <span>Góp ý · báo lỗi · cần hỗ trợ</span>}</span>
      <span className="ca-who">{ADMIN.name}</span>
      <svg className="ca-arr" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M9 7h8v8" /></svg>
    </button>
  );
}

// ---- Feedback to the author: typed here, saved to the private feedback inbox on the NEXORA server when you press Gửi. ----
export const FEEDBACK_TO = ''; // no personal email in the public app
const mailto = (msg: string) => call('shell.openExternal', `mailto:${FEEDBACK_TO}?subject=${encodeURIComponent('NEXORA góp ý')}&body=${encodeURIComponent(msg)}`);
export function FeedbackBox({ onDone }: { onDone?: () => void }) {
  const [msg, setMsg] = useState(''); const [contact, setContact] = useState(''); const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ t: string; err?: boolean } | null>(null);
  const send = async () => {
    const m = msg.trim(); if (m.length < 3 || busy) return;
    setBusy(true); setNote(null);
    try {
      const r = await call('feedback.send', { message: m, contact, lang: getState().ui.lang });
      if (r.ok) { toast('Đã gửi góp ý — cảm ơn bạn nhiều!'); setMsg(''); setContact(''); onDone?.(); }
      else if (r.activation) setNote({ t: 'Hộp góp ý đang chờ tác giả kích hoạt lần đầu — góp ý này chưa tới được. Bạn có thể gửi tạm qua email.', err: true });
      else if (r.queued) { toast('Máy chủ góp ý đang bận — đã lưu lại, NEXORA sẽ tự gửi lại sau.'); setMsg(''); setContact(''); onDone?.(); }
      else setNote({ t: 'Chưa gửi được góp ý. Bạn có thể gửi qua email.', err: true });
    } catch (e: any) { setNote({ t: 'Chưa gửi được góp ý (mạng?). Bạn có thể gửi qua email.', err: true }); toastErr(e); }
    finally { setBusy(false); }
  };
  return (
    <div className="fb-box">
      <textarea className="input" rows={4} value={msg} onChange={e => setMsg(e.target.value)} placeholder="Bạn muốn NEXORA có thêm gì, chỗ nào chưa tiện, lỗi gặp phải…" onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(); }} />
      <div className="fb-row">
        <input className="input" value={contact} onChange={e => setContact(e.target.value)} placeholder="Email / Zalo để tác giả trả lời (không bắt buộc)" />
        <button className="btn-primary" disabled={busy || msg.trim().length < 3} onClick={send}><Icon n="send" s={14} /> {busy ? 'Đang gửi…' : 'Gửi góp ý'}</button>
      </div>
      {note && <div className={`fb-note ${note.err ? 'err' : ''}`}>{note.t} <button className="linkbtn" onClick={() => mailto(msg.trim() + (contact ? `\n\n— ${contact}` : ''))}>Gửi qua email</button></div>}
      <div className="muted small">Chỉ gửi nội dung bạn gõ + phiên bản app, ngôn ngữ, hệ điều hành. Không gửi chat hay dữ liệu tài khoản.</div>
    </div>
  );
}
let setFbOpen: ((v: boolean) => void) | null = null;
/** "Góp ý cho tác giả" opens the Góp ý app page in Cộng đồng (falls back to the quick form when signed out of the community). */
export const openFeedback = () => { import('../state').then(st => { if (!st.getState().ui) return setFbOpen?.(true); st.set({ page: 'community' }); import('../pages/Community').then(c => c.openCommunity({ k: 'forum', kind: 'idea' } as any)); }).catch(() => setFbOpen?.(true)); };
export function FeedbackHost() {
  const [open, setOpen] = useState(false); setFbOpen = setOpen; useStore(s => s.ui.lang);
  if (!open) return null;
  return <Modal title="Góp ý cho tác giả" onClose={() => setOpen(false)} width={520}><FeedbackBox onDone={() => setOpen(false)} /></Modal>;
}
