// "Nexo": the little helper robot. It shows tips for the current page, now and then pops a short bubble
// (approvals waiting, low quota, picking up where you left off, lunch / late-night / break reminders) built only
// from NEXORA's own data and the clock, and you can talk to it by voice: your words are transcribed on this Mac,
// sent to a Claude Code chat on your active Claude account (you see it as the "Nexo" tab), and the reply is read aloud.
import { useEffect, useRef, useState } from 'react';
import { call } from '../api';
import { useStore, setUI, set, getState, openConv, setActive, accountById, loadConvs, bootWork, nexoIds, loadNexoIds, loadConvData, closeTab, can, accountsFor, watching } from '../state';
import { openGuide, GUIDE } from '../pages/Guide';
import { relTime, menuAt, toast, resetWhen } from './ui';
import { Icon } from './Icon';
import { curLang, langInfo, tr } from '../i18nDom';
import { useRecorder, speak, stopSpeak, openVoicePicker, sayClip, cuteOn, greetClipKey } from './Voice';
import { pickLessons, openNews } from '../pages/Community';
import { stopSharing } from './UsageShare';
import { sfx, burst } from './Sfx';
import { startTour } from './Tour';
import { openSchedule } from './Schedule';

const PAGE_SEC: Record<string, string> = { home: 'home', monitor: 'home', notes: 'notes', media: 'media', settings: 'accounts', chat: 'start', projects: 'media', guide: 'start', flows: 'flows', repos: 'start', community: 'start', learn: 'start' };
// small, practical tips Nexo drops every ~12 minutes when nothing more urgent is going on
const TIPS = [
  'Gõ ⌘K để tìm nhanh mọi cuộc trò chuyện, kể cả nội dung bên trong.',
  'Sắp hết hạn mức? Bấm ⋯ trên cuộc trò chuyện → “Chuyển sang tài khoản khác” để làm tiếp ở tài khoản còn nhiều token.',
  'Viết prompt rõ 3 ý: mục tiêu, đầu vào, kết quả mong muốn — AI làm đúng ý ngay lần đầu hơn hẳn.',
  'Nhờ AI “hỏi lại mình 3 câu trước khi làm” khi việc còn mơ hồ — đỡ phải sửa đi sửa lại.',
  'Thấy bài hay ở Tin tức? Bấm 🔖 Lưu để sau tìm lại trong mục Đã lưu.',
  'Mỗi bài báo có nút “Hỏi AI” — nhờ tóm tắt tiếng Việt hoặc hỏi cách áp dụng vào việc của mình.',
  'Việc dài: chia nhỏ từng bước và bảo AI dừng sau mỗi bước để mình duyệt.',
  'Dán ảnh chụp màn hình lỗi vào khung chat — AI đọc được ảnh, nhanh hơn gõ mô tả.',
  'Đặt tên cho cuộc trò chuyện quan trọng (⋯ → Đổi tên) để tuần sau còn tìm ra.',
  'Bấm 🎤 để nói thay vì gõ — nhận giọng ngay trên máy, không gửi ra ngoài.',
  'Nghỉ mắt 20-20-20: cứ 20 phút nhìn xa 20 giây nha.',
];
const CHAT_TIPS = ['Nút ⑂ trên đầu khung chat mở Sơ đồ chạy — xem AI đang gọi app nào, ô nào đang chạy.', 'Rê chuột vào câu trả lời → 🔖 để lưu vào Sổ tay.', 'Nút ☰ cạnh khung chat chèn mẫu prompt có sẵn; nút 🎤 để nói thay vì gõ.', 'Vòng tròn cạnh nút gửi cho biết hạn mức còn lại của tài khoản.'];

// ---------- nudges ----------
type Nudge = { id: string; prio: number; text: string; acts?: { label: string; fn: () => void }[]; talk?: boolean };
const SEEN = 'nexo:seen';
const seen = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(SEEN) || '{}'); } catch { return {}; } };
const markSeen = (id: string) => { const s = seen(); s[id] = Date.now(); for (const k in s) if (Date.now() - s[k] > 3 * 864e5) delete s[k]; localStorage.setItem(SEEN, JSON.stringify(s)); };
const base = (p: string | null) => (p || '').split('/').filter(Boolean).pop() || '';
// How Nexo addresses the user: name + form of address chosen on first launch (Settings → đổi cách gọi).
export const CALLS = [{ v: 'anh', l: 'Anh' }, { v: 'chị', l: 'Chị' }, { v: 'em', l: 'Em' }, { v: 'bạn', l: 'Bạn' }, { v: 'ten', l: 'Chỉ gọi tên' }];
const YOU: Record<string, string> = { en: 'friend', zh: '朋友', ko: '친구', ja: 'あなた' };
export const U = () => { const ui = getState().ui; const n = (ui.userName || '').trim(); const c = ui.userCall || 'bạn'; const L = ui.lang || 'vi'; if (L !== 'vi') return n || YOU[L] || 'friend'; if (!n) return c === 'ten' ? 'bạn' : c; return c === 'ten' ? n : `${c} ${n}`; };
export const Uc = () => { const u = U(); return (getState().ui.lang || 'vi') === 'vi' ? u.charAt(0).toUpperCase() + u.slice(1) : u; };
export const M = () => (['anh', 'chị'].includes(getState().ui.userCall || '') ? 'em' : 'mình');
let streakStart = Date.now(); let lastAct = Date.now(); let lastBreak = Date.now();
/** when Nexo last dropped a tip/bubble — read by the “Lịch nói & âm thanh” panel */
export const nexoClock = { lastChat: Date.now(), get lastBreak() { return lastBreak; }, get lastAct() { return lastAct; } };
// Break reminders: while you keep working (no 10-minute pause), every N minutes Nexo suggests a short break.
const BREAKS = () => [
  `Uống một cốc nước đi ${U()} 💧 Não cũng cần nước mới chạy mượt.`,
  `Đứng dậy vươn vai, xoay cổ và vai 10 vòng với ${M()} nhé 🙆`,
  'Cho mắt nghỉ chút: nhìn xa khoảng 6 mét trong 20 giây 👀',
  'Làm 10 cái squat hoặc đi bộ 2 phút cho máu lưu thông nha 🏃',
  'Hít sâu 4 giây, giữ 4 giây, thở ra 6 giây — làm 3 lần là đầu nhẹ hẳn 🌬️',
  'Duỗi cổ tay, nắm mở bàn tay 10 lần — gõ phím nhiều dễ mỏi lắm ✋',
  'Ngồi thẳng lưng lên chút nào, vai thả lỏng 🧘',
];
let lastDone = 0;
/** which recorded line goes with a bubble (prefix of its id) */
const CLIP_OF: [string, string | ((id: string) => string)][] = [['tip:', id => `tip${id.split(':')[1]}`], ['ap:', 'approval'], ['q:', 'lowquota'], ['break:', 'break'], ['late:', 'late'], ['lunch:', 'lunch'], ['dinner:', 'dinner'], ['morning:', 'greet_morning'], ['resume:', 'resume'], ['back:', 'resume'], ['today:', 'today'], ['ask:', 'ask'], ['lesson', 'lesson'], ['resume-crash', 'resumecrash']];
const clipFor = (id: string) => { const m = CLIP_OF.find(([p]) => id.startsWith(p)); return m ? (typeof m[1] === 'function' ? m[1](id) : m[1]) : ''; };
export function breakNudge(min: number): Nudge {
  const B = BREAKS(); const tip = B[Math.floor(Date.now() / 60e3) % B.length];
  return { id: `break:${Date.now()}`, prio: 60, text: `${Uc()} ơi, ${U()} làm liên tục ${min >= 60 ? `${Math.floor(min / 60)} tiếng${min % 60 >= 10 ? ` ${min % 60} phút` : ''}` : `${min} phút`} rồi. ${tip}` };
}

(window as any).__nexoNudges = () => buildNudges();
function buildNudges(all = false): Nudge[] {
  const s = getState(); const d = new Date(); const h = d.getHours(), m = d.getMinutes(); const day = d.toDateString(); const out: Nudge[] = [];
  const sod = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  for (const x of Object.values(s.data)) if (x?.approvals?.length) {
    const id = x.conv.id; out.push({ id: `ap:${id}:${x.approvals.length}`, prio: 100, text: `“${x.conv.title || 'Cuộc trò chuyện'}” đang chờ ${U()} duyệt ${x.approvals.length} thao tác.`, acts: [{ label: 'Mở ngay', fn: () => setActive(id) }] });
  }
  for (const a of s.accounts) for (const w of a.usage?.windows || []) {
    if (!['five_hour', 'seven_day'].includes(w.metric) || w.usedPercent == null || w.stale) continue;
    const rem = Math.round(100 - w.usedPercent); if (rem >= 20) continue;
    out.push({ id: `q:${a.id}:${w.metric}:${Math.floor(rem / 5)}`, prio: 80, text: `Tài khoản ${a.label} chỉ còn ${rem}% ${w.metric === 'five_hour' ? 'phiên 5 giờ' : 'hạn mức tuần'}${w.resetsAt ? `, làm mới ${resetWhen(w.resetsAt)} (${relTime(w.resetsAt)})` : ''}.${(() => { const alt = accountsFor('switch', a.provider).find(x => x.id !== a.id && x.grp === a.grp && x.auth_state === 'ok'); return alt ? ` Có thể chuyển sang “${alt.label}” (tài khoản dự phòng).` : ' Cân nhắc đổi tài khoản khác nha.'; })()}`, acts: [...(a.id === nexoAccId() ? [{ label: 'Đổi tài khoản Nexo', fn: () => window.dispatchEvent(new Event('nexo-switch')) }] : []), { label: 'Xem Trang chủ', fn: () => set({ page: 'home' }) }] });
  }
  const convs = s.convs.filter(c => !c.archived && c.title && c.source);
  const recent = [...convs].sort((a, b) => b.updated_at - a.updated_at);
  const today = convs.filter(c => c.updated_at >= sod).length;
  const last = recent[0];
  if (h >= 11 && (h < 13 || (h === 13 && m < 30))) out.push({ id: `lunch:${day}`, prio: 40, text: `Trưa rồi đó, ${U()} ăn cơm chưa? 🍚 Nghỉ tay chút rồi làm tiếp nha, ${M()} trông máy cho.`, talk: true });
  if (h >= 18 && h < 20) out.push({ id: `dinner:${day}`, prio: 40, text: `Tối rồi, ${U()} ăn tối chưa? 🍜${today ? ` Hôm nay ${U()} đã làm ${today} cuộc trò chuyện rồi đấy.` : ''}`, talk: true });
  if (h >= 23 || h < 4) out.push({ id: `late:${day}:${h}`, prio: 45, text: 'Khuya rồi 🌙 Làm nốt việc rồi ngủ sớm cho khoẻ nha, mai làm tiếp vẫn kịp.' });
  if (h >= 7 && h < 10) out.push({ id: `morning:${day}`, prio: 42, text: `Chào buổi sáng ☀️ Hôm nay ${U()} định làm gì?${last ? ` Hôm qua ${U()} dừng ở “${last.title}”.` : ''}`, talk: true, acts: last ? [{ label: 'Mở lại', fn: () => openConv(last.id) }] : undefined });
  if (last && Date.now() - last.updated_at > 2 * 3600e3 && Date.now() - last.updated_at < 4 * 864e5) out.push({ id: `resume:${last.id}`, prio: 30, text: `Lần trước ${U()} đang làm “${last.title}” (${relTime(last.updated_at)}). Mở lại làm tiếp không?`, acts: [{ label: 'Mở lại', fn: () => openConv(last.id) }] });
  if (today >= 4) out.push({ id: `today:${day}:${Math.floor(today / 5)}`, prio: 25, text: `Hôm nay ${U()} đã làm ${today} cuộc trò chuyện với Claude/Codex rồi, chăm ghê 💪 Có đoạn nào hay cần lưu vào Sổ tay không?`, acts: [{ label: 'Mở Sổ tay', fn: () => set({ page: 'notes' }) }] });
  const week = convs.filter(c => Date.now() - c.updated_at < 7 * 864e5); const by = new Map<string, number>();
  for (const c of week) { const b = base(c.cwd); if (b) by.set(b, (by.get(b) || 0) + 1); }
  const top = [...by].sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] >= 3) out.push({ id: `proj:${top[0]}:${day}`, prio: 15, text: `Tuần này ${U()} làm nhiều nhất ở thư mục “${top[0]}” (${top[1]} cuộc trò chuyện). Dự án này đang tới đâu rồi? Kể ${M()} nghe với.`, talk: true });
  out.push({ id: `ask:${day}:${Math.floor(h / 3)}`, prio: 5, text: [`${Uc()} ơi, hôm nay đang làm gì thế? Kể ${M()} nghe với 😄`, `Hôm nay ${U()} thấy trong người ổn không? Nhớ chớp mắt, nghỉ mắt nha 👀`, `${Uc()} có ý tưởng gì mới không? Nói ${M()} nghe, ${M()} ghi lại giúp cho.`, `Hôm nay có chuyện gì vui không ${U()}? Kể ${M()} nghe với 🥰`][Math.floor(h / 3) % 4], talk: true });
  if (all) return out.sort((a, b) => b.prio - a.prio);
  const sn = seen(); const cool = (n: Nudge) => n.prio >= 80 ? 0 : 6 * 3600e3;
  return out.filter(n => !(sn[n.id] && Date.now() - sn[n.id] < (cool(n) || 864e5 * 3))).sort((a, b) => b.prio - a.prio);
}

// ---------- Nexo account ----------
/** The account Nexo answers with: the user's pick, else the default Claude account, else any Claude/Codex account. */
export function nexoAccId(): string | undefined {
  const s = getState(); const accs = s.accounts.filter(a => a.provider === 'claude' || a.provider === 'codex');
  const pick = accs.find(a => a.id === s.ui.nexoAccount); if (pick && can(pick, 'nexo')) return pick.id;
  return (accs.find(a => a.provider === 'claude' && a.is_default) || accs.find(a => a.provider === 'claude') || accs[0])?.id;
}
/** Strip the hidden instructions Nexo sends with the first message, so history shows only what was said. */
const cleanNexo = (t: string) => t.replace(/^Bạn là Nexo[\s\S]*?Mình nói: /, '').replace(/^\[Reply in [^\]]+\] /, '').trim();
const remainOf = (a: any) => { const ws = (a?.usage?.windows || []).filter((w: any) => w.usedPercent != null && !w.stale); return ws.length ? Math.round(100 - Math.max(...ws.map((w: any) => w.usedPercent))) : null; };
const grpName = (g: string) => (g === 'work' ? 'Công ty' : 'Cá nhân');

/** Switching Nexo to another account: ask first, back up the old chat, optionally carry a short memo (same group only). */
function NexoSwitch({ from, to, accs, hasHist, hist, onClose, onDone }: { from: string | null; to: string | null; accs: any[]; hasHist: boolean; hist: { role: string; text: string }[]; onClose: () => void; onDone: (id: string) => void }) {
  const cur = from ? accountById(from) : null;
  const [pick, setPick] = useState<string>(to || accs.find(a => a.id !== from && can(a, 'nexo') && a.auth_state === 'ok')?.id || accs.find(a => a.id !== from && can(a, 'nexo'))?.id || '');
  const tgt = accountById(pick); const cross = !!(cur && tgt && cur.grp !== tgt.grp);
  const [backup, setBackup] = useState(true); const [carry, setCarry] = useState(true); const [busy, setBusy] = useState(false);
  useEffect(() => { if (cross) setCarry(false); }, [cross]);
  const go = async () => {
    if (!tgt || tgt.id === from) { onClose(); return; }
    setBusy(true);
    try {
      if (hasHist && backup) {
        const md = `# Nexo — ${cur?.label}\n\nSao lưu lúc ${new Date().toLocaleString('vi-VN')} trước khi đổi sang “${tgt.label}”.\n\n` + hist.map(m => `**${m.role === 'user' ? 'Bạn' : 'Nexo'}:** ${m.text}`).join('\n\n') + '\n';
        const f = await call('nexo.backup', { label: cur?.label || 'nexo', md });
        toast(`Đã sao lưu lịch sử Nexo (${hist.length} tin) vào máy.`); call('nexo.showBackup', f).catch(() => {});
      }
      if (hasHist && carry && !cross) {
        const memo = hist.slice(-12).map(m => `- ${m.role === 'user' ? 'Mình' : 'Nexo'}: ${m.text.replace(/\s+/g, ' ').slice(0, 220)}`).join('\n');
        await call('settings.set', `nexoMemo.${tgt.id}`, memo);
      }
      onDone(tgt.id);
      toast(`Nexo giờ trả lời bằng “${tgt.label}”.${hasHist ? ' Lịch sử cũ vẫn giữ ở tài khoản cũ — đổi lại là thấy.' : ''}`);
    } catch (e: any) { toast(e.message || String(e), true); } finally { setBusy(false); }
  };
  return (
    <div className="nx-sw" onMouseDown={e => e.stopPropagation()}>
      <b>Đổi tài khoản cho Nexo</b>
      <div className="muted small">Đang dùng: <b>{cur ? `${cur.provider === 'codex' ? 'Codex' : 'Claude'} · ${cur.label}` : 'chưa có'}</b>{cur ? ` (${grpName(cur.grp)})` : ''}. Mỗi tài khoản có lịch sử Nexo riêng, không trộn lẫn.</div>
      <div className="nx-sw-list">{accs.filter(a => a.id !== from && can(a, 'nexo')).map(a => { const r = remainOf(a); return (
        <label key={a.id} className={`nx-sw-i ${pick === a.id ? 'on' : ''}`}><input type="radio" checked={pick === a.id} onChange={() => setPick(a.id)} />
          <span className="nx-sw-dot" style={{ background: a.color || '#888' }} /><span className="nx-sw-n">{a.provider === 'codex' ? 'Codex' : 'Claude'} · {a.label}</span>
          <small>{grpName(a.grp)}{a.auth_state !== 'ok' ? ' · chưa đăng nhập' : ''}{r != null ? ` · còn ${r}%` : ''}</small></label>); })}
        {accs.filter(a => a.id !== from && can(a, 'nexo')).length === 0 && <div className="muted small">Chưa có tài khoản nào khác được cấp quyền “Trò chuyện với Nexo”.</div>}</div>
      {accs.some(a => a.id !== from && !can(a, 'nexo')) && <div className="muted small">Thiếu tài khoản? Bật quyền ở Theo dõi / Cài đặt → Tài khoản → ⋯ → Quyền sử dụng.</div>}
      {cross && <div className="nx-sw-warn">⚠️ Đổi giữa tài khoản <b>{grpName(cur!.grp)}</b> và <b>{grpName(tgt!.grp)}</b>: lịch sử không được mang sang để giữ tách bạch cá nhân / công ty.</div>}
      {hasHist && <label className="nx-sw-opt"><input type="checkbox" checked={backup} onChange={e => setBackup(e.target.checked)} />Sao lưu lịch sử Nexo hiện tại ra file trên máy (Markdown)</label>}
      {hasHist && <label className={`nx-sw-opt ${cross ? 'dis' : ''}`}><input type="checkbox" disabled={cross} checked={carry && !cross} onChange={e => setCarry(e.target.checked)} />Mang ghi chú tóm tắt (12 tin gần nhất) sang để Nexo nhớ bối cảnh</label>}
      {tgt && tgt.auth_state !== 'ok' && <div className="nx-sw-warn">Tài khoản này chưa đăng nhập — Nexo sẽ báo lỗi tới khi đăng nhập ở Cài đặt → Tài khoản.</div>}
      <div className="nx-sw-f"><button className="ghost sm" onClick={onClose}>Huỷ</button><button className="btn-primary sm" style={{ padding: '0 12px' }} disabled={busy || !tgt} onClick={go}>{busy ? 'Đang chuyển…' : 'Đổi tài khoản'}</button></div>
    </div>
  );
}

// ---------- component ----------
type Talk = { phase: 'idle' | 'rec' | 'stt' | 'think' | 'speak'; you?: string; reply?: string; err?: string };

export function Mascot() {
  const ui = useStore(s => s.ui); const page = useStore(s => s.page); const approvals = useStore(s => (s.activeId ? s.data[s.activeId]?.approvals?.length || 0 : 0));
  const [open, setOpen] = useState(false); const [eye, setEye] = useState({ x: 0, y: 0 }); const [blink, setBlink] = useState(false);
  const [bubble, setBubble] = useState<Nudge | null>(null); const [talk, setTalk] = useState<Talk>({ phase: 'idle' }); const [typed, setTyped] = useState('');
  const [talkId, setTalkId] = useState<string | null>(null); const [tipI, setTipI] = useState(0); const lastNote = useRef<string | null>(null); const resumed = useRef(false);
  const nd = useStore(s => (talkId ? s.data[talkId] : null));
  const rec = useRecorder();
  const ref = useRef<HTMLDivElement>(null); const drag = useRef<{ sx: number; sy: number; x: number; y: number; moved: boolean } | null>(null);
  const sentRes = useRef<any>(undefined); const hover = useRef(false); const hoverAt = useRef(0); const feedEnd = useRef<HTMLDivElement>(null);
  useEffect(() => { feedEnd.current?.scrollIntoView({ block: 'end' }); }, [nd?.items?.length, talk.phase, open]);
  const [p, setP] = useState(ui.mascotPos || { x: innerWidth - 92, y: innerHeight - 128 });
  useEffect(() => { setP(ui.mascotPos || { x: innerWidth - 92, y: innerHeight - 128 }); }, [ui.mascotPos]);
  useEffect(() => {
    const mv = (e: MouseEvent) => { const r = ref.current?.getBoundingClientRect(); if (!r) return; const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2); const d = Math.max(1, Math.hypot(dx, dy)); setEye({ x: (dx / d) * Math.min(3.2, d / 40), y: (dy / d) * Math.min(2.4, d / 50) }); };
    const act = () => { const n = Date.now(); if (n - lastAct > 10 * 60e3) { streakStart = n; lastBreak = n; } lastAct = n; };
    window.addEventListener('mousemove', mv); window.addEventListener('mousemove', act); window.addEventListener('keydown', act);
    const bl = setInterval(() => { setBlink(true); setTimeout(() => setBlink(false), 140); }, 4200);
    return () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mousemove', act); window.removeEventListener('keydown', act); clearInterval(bl); };
  }, []);

  // bubbles: urgent ones (approval / low quota) checked every minute, chatty ones about every 35 minutes
  const busyRef = useRef(false); busyRef.current = open || talk.phase !== 'idle' || !!bubble;
  useEffect(() => {
    if (ui.mascotOff || ui.nexoQuiet) return;
    nexoClock.lastChat = Date.now(); // the launch greeting covers the start; next tip/bubble in ~12 min
    const tick = () => {
      if (busyRef.current || document.hidden) return;
      const every = (getState().ui.nexoBreakMin ?? 50) * 60e3;
      if (every > 0 && Date.now() - lastAct < 3 * 60e3 && Date.now() - lastBreak >= every) {
        lastBreak = Date.now(); setBubble(breakNudge(Math.round((Date.now() - streakStart) / 60e3))); return;
      }
      const list = buildNudges(); const urgent = list.find(n => n.prio >= 80);
      const due = Date.now() - nexoClock.lastChat > (getState().ui.tipMin ?? 12) * 60e3;
      const tip = (): Nudge => { const k = Math.floor(Date.now() / 60e3) % TIPS.length; return { id: `tip:${k}:${new Date().toDateString()}`, prio: 5, text: `💡 Mẹo nhỏ: ${TIPS[k]}` }; };
      const pickN = urgent || (due ? (list.find(n => n.prio >= 20) || tip()) : null);
      if (!pickN) return;
      if (!urgent) nexoClock.lastChat = Date.now();
      markSeen(pickN.id); setBubble(pickN);
    };
    const t = setInterval(tick, 60e3);
    return () => clearInterval(t);
  }, [ui.mascotOff, ui.nexoQuiet]);
  // every launch: greet (time of day) + the most useful thing right now (approval, low quota, unfinished chat…)
  useEffect(() => {
    // Closed unexpectedly last time? Take the user straight back to the chat they were in, and say so.
    let cancelled = false;
    (async () => {
      const ex = await call('app.lastExit').catch(() => null); const w = bootWork;
      for (let i = 0; i < 40 && !getState().ready; i++) await new Promise(r => setTimeout(r, 250));
      if (cancelled || !ex?.unclean || !w?.convId) return;
      const id = w.convId; const wasRunning = ex.interrupted.includes(id);
      const draft = (localStorage.getItem(`draft:${id}`) || '').trim();
      try { await openConv(id); } catch { return; }
      const title = getState().data[id]?.conv?.title || w.title || 'cuộc trò chuyện';
      const text = `${Uc()} ơi, lúc nãy NEXORA bị tắt đột ngột. ${M() === 'em' ? 'Em' : 'Mình'} đã mở lại đúng chỗ ${U()} đang làm dở: “${title}”.${wasRunning ? ' Lượt đang chạy bị ngắt giữa chừng, gửi một tin nhắn (vd. “làm tiếp”) để chạy tiếp nhé.' : ''}${draft ? ' Tin nhắn đang soạn vẫn còn trong ô nhập.' : ''}`;
      resumed.current = true;
      if (getState().ui.mascotOff) import('./ui').then(m => m.toast(text));
      else setBubble({ id: 'resume-crash', prio: 200, text, acts: [{ label: 'Tới chỗ đó', fn: () => openConv(id) }, ...(wasRunning ? [{ label: 'Làm tiếp', fn: () => { openConv(id); setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-insert', { detail: { id, text: draft || 'Làm tiếp phần đang dở nhé.' } })), 400); } }] : [])] });
    })();
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (ui.mascotOff || ui.nexoQuiet) return;
    let n = 0;
    const t = setInterval(() => {
      const s = getState(); n++;
      if (!s.ready || !s.ui.onboarded || (!s.convs.length && n < 16)) return;
      clearInterval(t);
      if (resumed.current) return; // the unexpected-quit message already greeted
      const h = new Date().getHours();
      const hi = h < 5 ? `Khuya rồi mà ${U()} vẫn làm à 🌙` : h < 11 ? `Chào buổi sáng ${U()} ☀️` : h < 14 ? `Chào buổi trưa ${U()} 🍚` : h < 18 ? `Chào buổi chiều ${U()} 👋` : `Chào buổi tối ${U()} 🌙`;
      const w = bootWork; const urgent = buildNudges(true).find(x => x.prio >= 80);
      const back = w?.convId && Date.now() - w.ts < 3 * 864e5 ? { id: `back:${w.convId}`, prio: 70, text: `Lần trước ${U()} dừng ở “${w.title || 'cuộc trò chuyện'}”.`, acts: [{ label: 'Mở lại', fn: () => openConv(w.convId!) }] } : null;
      const top = urgent || back || buildNudges(true).find(x => !x.id.startsWith('ask:'));
      if (top) markSeen(top.id);
      setBubble(top ? { ...top, id: 'greet', text: `${tr(hi)} ${tr(top.text)}` } : { id: 'greet', prio: 1, text: `${tr(hi)} ${tr(`Hôm nay ${U()} định làm gì? Nói ${M()} nghe nhé.`)}`, talk: true }); // two sentences: translate each, the joined text matches no entry
      if (!s.ui.greetOff && !s.ui.nexoMute) setTimeout(() => sayClip(greetClipKey(h), '', () => setTimeout(() => sayClip(back && !urgent ? 'welcome_back' : 'welcome_guide', ''), 450)), 600);
    }, 500);
    return () => clearInterval(t);
  }, []);
  // entering the forum: suggest one practical lesson worth learning today (once a day)
  useEffect(() => {
    if ((page !== 'community' && page !== 'learn') || ui.mascotOff || ui.nexoQuiet) return;
    const k = `lesson:${new Date().toDateString()}`; if (localStorage.getItem(k)) return;
    let off = false;
    const t = setTimeout(async () => {
      const [l] = await pickLessons(1).catch(() => []); if (off || !l || busyRef.current) return;
      localStorage.setItem(k, '1');
      setBubble({ id: 'lesson', prio: 30, text: `Vào diễn đàn rồi nè! Hôm nay có bài này đáng học nè ${U()}: “${l.title}” (${l.source}).`, acts: [{ label: 'Đọc ngay', fn: () => openNews(l) }, { label: 'Nhờ Nexo tóm tắt', fn: () => window.dispatchEvent(new CustomEvent('nexo-ask', { detail: { text: `Tóm tắt dễ hiểu bằng tiếng Việt và gợi ý mình nên áp dụng gì từ bài “${l.title}” (${l.source}) — ${l.link}\nTóm tắt gốc: ${String(l.summary || '').slice(0, 1200)}` } })) }] });
    }, 1500);
    return () => { off = true; clearTimeout(t); };
  }, [page]);
  // AI finished a task (not Nexo's own chat): a short "Xong rồi nè!" in the Nexo cute voice, at most once per 30 s
  const notifs = useStore(st => (st as any).notifications) as any[] | undefined;
  const doneAt = useRef(Date.now());
  useEffect(() => {
    const n = (notifs || []).find(x => x.type === 'task_done' || x.type === 'community'); if (!n || n.ts <= doneAt.current) return;
    doneAt.current = Math.max(n.ts, Date.now()); if (n.ref && nexoIds.has(n.ref)) return;
    // You are looking at that very chat: you can see it finished, no need to say it.
    if (n.type === 'task_done' && watching(n.ref)) return;
    const u = getState().ui; if (u.nexoMute || u.mascotOff || !cuteOn() || talk.phase !== 'idle') return;
    if (Date.now() - lastDone < 30e3) return; lastDone = Date.now(); if (n.type !== 'task_done' && !document.hasFocus()) return; sfx(n.type === 'community' ? 'ting' : 'heart', n.type === 'task_done'); sayClip(n.type === 'community' ? 'msg' : 'done', '');
  }, [notifs]);
  useEffect(() => {
    if (!bubble) return; lastNote.current = bubble.text; if (bubble.id === 'greet') return;
    sfx(bubble.id.startsWith('tip') ? 'ting' : 'sparkle');
    // Nexo cute says the short recorded line for the common nudges (offline, free); nothing is spoken when muted
    const u = getState().ui; if (u.nexoMute || !cuteOn()) return;
    const key = clipFor(bubble.id);
    if (key) setTimeout(() => sayClip(key, bubble.text), 350);
  }, [bubble]);
  useEffect(() => { if (!bubble) return; const t = setInterval(() => { if (!hover.current) setBubble(null); }, 16000); return () => clearInterval(t); }, [bubble]);

  // reply from the Nexo chat
  useEffect(() => {
    if (talk.phase !== 'think' || !nd) return;
    if (nd.state === 'waiting_approval') { if (talkId) openConv(talkId); setTalk(t => ({ ...t, phase: 'idle', reply: `Nexo muốn chạy một thao tác — ${M()} đã mở cuộc trò chuyện Nexo để ${U()} xem và duyệt.` })); return; }
    if (nd.state === 'error') { setTalk(t => ({ ...t, phase: 'idle', err: nd.error || 'Tài khoản đang dùng cho Nexo báo lỗi.' })); return; }
    if (nd.lastResult === sentRes.current || ['running', 'starting'].includes(nd.state)) return;
    const lu = nd.items.map(x => x.role).lastIndexOf('user');
    const reply = nd.items.slice(lu + 1).filter(x => x.role === 'assistant' && x.kind === 'text' && x.text).map(x => x.text).join('\n').trim();
    if (!reply) return;
    sfx('heart');
    if (ui.nexoMute) setTalk(t => ({ ...t, phase: 'idle', reply }));
    else if (cuteOn()) { setTalk(t => ({ ...t, phase: 'idle', reply })); sayClip('reply', ''); }
    else { setTalk(t => ({ ...t, phase: 'speak', reply })); speak(reply, () => setTalk(t => (t.phase === 'speak' ? { ...t, phase: 'idle' } : t))); }
  }, [nd?.state, nd?.lastResult, nd?.items, talk.phase]);

  if (ui.mascotOff) return null;
  const sec = PAGE_SEC[page] || 'start'; const g = GUIDE.find(x => x.id === sec)!;
  const tips = page === 'chat' ? CHAT_TIPS : g.steps.slice(0, 3);
  const clamp = (x: number, y: number) => ({ x: Math.max(4, Math.min(innerWidth - 70, x)), y: Math.max(50, Math.min(innerHeight - 90, y)) });
  const cute = (kind: 'heart' | 'sparkle' = 'heart') => { const el = ref.current; if (!el) return; const r = el.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + 10, kind, 6); el.classList.remove('boing'); void el.offsetWidth; el.classList.add('boing'); setTimeout(() => el.classList.remove('boing'), 520); };
  const down = (e: React.MouseEvent) => {
    drag.current = { sx: e.clientX, sy: e.clientY, x: p.x, y: p.y, moved: false };
    const mv = (m: MouseEvent) => { const d = drag.current!; const dx = m.clientX - d.sx, dy = m.clientY - d.sy; if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true; if (d.moved) setP(clamp(d.x + dx, d.y + dy)); };
    const up = (m: MouseEvent) => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); const d = drag.current!; if (d.moved) setUI({ mascotPos: clamp(d.x + m.clientX - d.sx, d.y + m.clientY - d.sy) }); else { setBubble(null); setOpen(o => { sfx(o ? 'whoosh' : 'pop'); if (!o && !getState().ui.nexoMute && cuteOn() && Math.random() < 0.35) setTimeout(() => sayClip('poke', ''), 250); return !o; }); cute(); } drag.current = null; };
    addEventListener('mousemove', mv); addEventListener('mouseup', up);
  };

  // Nexo talks on one Claude Code or Codex account the user picks; each account keeps its own Nexo chat
  const accs = useStore(st => st.accounts).filter(a => a.provider === 'claude' || a.provider === 'codex');
  const [over, setOver] = useState<string | null>(null); // account picked for one question (e.g. "Hỏi AI" on a news item)
  const accId = (over && accountById(over) ? over : null) || nexoAccId(); const acc = accId ? accountById(accId) : null;
  const [switching, setSwitching] = useState<string | null | false>(false);
  useEffect(() => { if (!open) setOver(null); }, [open]);
  const sendRef = useRef<(t: string, id?: string) => void>(() => {});
  useEffect(() => { const f = (e: Event) => { const d = (e as CustomEvent).detail || {}; setBubble(null); setOpen(true); setSwitching(false); if (d.accId && d.accId !== nexoAccId()) setOver(d.accId); sendRef.current(String(d.text || ''), d.accId); }; window.addEventListener('nexo-ask', f); return () => window.removeEventListener('nexo-ask', f); }, []);
  useEffect(() => { const f = () => { setBubble(null); setOpen(true); setSwitching(null); }; window.addEventListener('nexo-switch', f); return () => window.removeEventListener('nexo-switch', f); }, []);
  // show this account's Nexo history as soon as the panel opens
  useEffect(() => { if (!open || !accId) return; let off = false; (async () => { const m = await loadNexoIds(); const id = m[accId]; if (off) return; setTalkId(id || null); if (id) { await loadConvData(id); if (getState().tabs.includes(id)) closeTab(id); } })(); return () => { off = true; }; }, [open, accId]);
  const pickAcc = () => setSwitching(null);
  const send = async (text: string, aid0?: string) => {
    const accId = aid0 && accountById(aid0) ? aid0 : (over && accountById(over) ? over : nexoAccId()); const acc = accId ? accountById(accId) : null;
    text = text.trim(); if (!text) { setTalk({ phase: 'idle', err: `${M() === 'em' ? 'Em' : 'Mình'} chưa nghe rõ, ${U()} nói lại nhé.` }); return; }
    if (!accId || !acc) { setTalk({ phase: 'idle', err: 'Chưa có tài khoản Claude Code / Codex nào trong NEXORA.' }); return; }
    setTalk({ phase: 'think', you: text }); if (!getState().ui.nexoMute) sayClip('think', '');
    try {
      const map = await loadNexoIds();
      let id: string | null = map[accId] || null; let fresh = false;
      if (id) { await loadConvData(id); if (getState().data[id]?.error) id = null; }
      if (!id) {
        const c = await call('convs.create', { provider: acc.provider, accountId: accId, ...(acc.provider === 'claude' ? { permissionMode: 'default' } : {}) });
        await call('convs.rename', c.id, `Nexo · ${acc.label}`);
        id = c.id; fresh = true; nexoIds.add(c.id);
        await call('settings.set', 'nexoConvs', { ...map, [accId]: c.id }); await loadConvs(); await loadConvData(c.id);
      }
      if (getState().tabs.includes(id!)) closeTab(id!);
      setTalkId(id); sentRes.current = getState().data[id!]?.lastResult;
      const memo = fresh ? await call('settings.get', `nexoMemo.${accId}`, null) : null;
      const pre = fresh ? `Bạn là Nexo, người bạn nhỏ trong app NEXORA, thân thiết như người nhà. Hãy gọi mình là “${U()}” và tự xưng “${M()}”. Trò chuyện tự nhiên, ấm áp, quan tâm bằng ${langInfo().name} như nói chuyện: ngắn gọn 1–3 câu, không dùng markdown, không dùng công cụ trừ khi mình nhờ rõ ràng.${curLang() === 'vi' ? '' : ` Always reply in ${langInfo().name}.`}${memo ? `\n\nGhi chú từ cuộc trò chuyện trước của mình với Nexo (trên tài khoản khác, chỉ để nhớ bối cảnh):\n${memo}\n\n` : ' '}Mình nói: ` : curLang() !== 'vi' ? `[Reply in ${langInfo().name}] ` : '';
      if (memo) await call('settings.set', `nexoMemo.${accId}`, null);
      await call('convs.send', id, pre + text, [], {});
    } catch (e: any) { setTalk({ phase: 'idle', you: text, err: e.message || String(e) }); if (!getState().ui.nexoMute) sayClip('err', ''); }
  };
  sendRef.current = send;
  const mic = async () => {
    try {
      if (talk.phase === 'speak') { stopSpeak(); setTalk(t => ({ ...t, phase: 'idle' })); return; }
      if (rec.phase === 'idle') { stopSpeak(); await rec.start(); setTalk(t => ({ ...t, phase: 'rec', err: undefined })); }
      else if (rec.phase === 'rec') { setTalk(t => ({ ...t, phase: 'stt' })); const txt = await rec.stop(); await send(txt); }
    } catch (e: any) { rec.cancel(); setTalk({ phase: 'idle', err: e.message || String(e) }); }
  };
  const startTalk = () => { setBubble(null); setOpen(true); setTimeout(() => { if (rec.phase === 'idle') mic(); }, 50); };
  const hist = (nd?.items || []).filter(x => (x.role === 'user' || x.role === 'assistant') && x.kind === 'text' && x.text).map(x => ({ id: x.id, role: x.role, text: cleanNexo(x.text!) })).filter(x => x.text).slice(-60);
  const left = p.x < innerWidth / 2;
  const status = { idle: '', rec: 'Đang nghe… bấm lần nữa để gửi', stt: 'Đang chuyển giọng nói thành chữ…', think: 'Nexo đang nghĩ…', speak: 'Nexo đang nói… bấm để dừng' }[talk.phase];

  return (
    <div className="mascot" style={{ left: p.x, top: p.y }}>
      {bubble && !open && <div className={`nexo-bubble ${left ? 'l' : 'r'}`} onMouseEnter={() => (hover.current = true)} onMouseLeave={() => (hover.current = false)} onMouseDown={e => e.stopPropagation()}>
        <span className="nb-x" onClick={() => setBubble(null)}><Icon n="x" s={12} /></span>
        <div>{bubble.text}</div>
        {(bubble.acts?.length || bubble.talk) && <div className="nb-acts">
          {bubble.acts?.map(a => <button key={a.label} className="ghost sm" onClick={() => { setBubble(null); a.fn(); }}>{a.label}</button>)}
          {bubble.talk && <button className="ghost sm" onClick={startTalk}><Icon n="mic" s={12} />Trả lời Nexo</button>}
        </div>}
      </div>}
      {open && <div className={`nx-pop ${left ? 'l' : 'r'} ${ui.nexoBig ? 'big' : ''}`} onMouseDown={e => e.stopPropagation()}>
        <div className="nx-head">
          <span className="nx-ava"><i /><i /></span>
          <div className="nx-id"><b>NEXO</b><span><i className={`nx-live ${talk.phase}`} />{talk.phase === 'idle' ? 'trợ lý NEXORA' : status.replace('…', '').replace(/ bấm.*$/, '')}</span></div>
          <span className="spacer" />
          <button className="nx-ib" title={ui.nexoBig ? 'Thu nhỏ' : 'Mở rộng khung chat'} onClick={() => setUI({ nexoBig: !ui.nexoBig })}><Icon n="focus" s={14} /></button>
          <button className="nx-ib" title="Hướng dẫn trang này" onClick={() => { setOpen(false); openGuide(sec); }}><Icon n="info" s={14} /></button>
          <button className="nx-ib" title={ui.nexoMute ? 'Bật giọng Nexo' : 'Tắt giọng Nexo'} onClick={() => { stopSpeak(); setUI({ nexoMute: !ui.nexoMute }); }}><Icon n={ui.nexoMute ? 'x' : 'speaker'} s={14} /></button>
          <button className="nx-ib" title="Thêm" onClick={e => { const el = e.currentTarget; menuAt(el, [
            { label: `Đổi cách gọi (đang gọi: ${U()})`, icon: 'user', onClick: () => { setOpen(false); openHello(); } },
            { label: ui.shareUsage ? 'Ngừng chia sẻ thống kê với admin (xoá số liệu đã gửi)' : 'Chia sẻ thống kê sử dụng với admin', icon: 'info', onClick: () => ui.shareUsage ? stopSharing().then(() => toast('Đã ngừng chia sẻ và xoá số liệu đã gửi')) : (setUI({ shareUsage: true }), toast('Cảm ơn! Chỉ gửi số lượng, không gửi nội dung.')) },
            { label: ui.sfxOff ? 'Bật âm thanh hiệu ứng cute' : 'Tắt âm thanh hiệu ứng cute', icon: 'speaker', onClick: () => { setUI({ sfxOff: !ui.sfxOff }); if (ui.sfxOff) setTimeout(() => sfx('sparkle'), 50); } },
            { label: 'Quản lý giọng Nexo — câu nào nói, câu nào tắt', icon: 'clock', onClick: () => { setOpen(false); openSchedule(); } },
            { label: 'Hướng dẫn từng bước (Nexo dẫn đi)', icon: 'sparkle', onClick: () => { setOpen(false); startTour(true); } },
            { label: `Đổi giọng Nexo${ui.voiceEngine === 'eleven' && ui.elevenVoice ? ` (đang: ${ui.elevenVoice.name})` : ''}…`, icon: 'speaker', onClick: () => openVoicePicker() },
            { label: 'Tất cả hướng dẫn', icon: 'info', onClick: () => { setOpen(false); set({ page: 'guide' }); } },
            { label: ui.nexoBig ? 'Thu nhỏ khung chat' : 'Mở rộng khung chat', icon: 'focus', onClick: () => setUI({ nexoBig: !ui.nexoBig }) },
            { label: `Đổi tài khoản Nexo (đang: ${acc?.label || 'chưa có'})…`, icon: 'user', onClick: pickAcc },
            { sep: true, label: '' },
            { label: 'Bật/tắt Nexo nổi ngoài màn hình (khi bạn ở app khác)', icon: 'focus', onClick: () => call<boolean>('nexo.desk').then(on => call<boolean>('nexo.desk', !on)).then(v => toast(v ? 'Đã bật: ra app khác là Nexo nổi ở góc màn hình, bấm vào để quay lại NEXORA' : 'Đã tắt Nexo ngoài màn hình')) },
            { label: ui.nexoQuiet ? 'Bật lời nhắc' : 'Tắt lời nhắc', icon: 'bell', onClick: () => setUI({ nexoQuiet: !ui.nexoQuiet }) },
            { label: 'Ẩn Nexo', icon: 'x', onClick: () => { setOpen(false); setUI({ mascotOff: true }); } },
          ]); }}><Icon n="dots" s={14} /></button>
          <button className="nx-ib" title="Đóng" onClick={() => setOpen(false)}><Icon n="x" s={14} /></button>
        </div>
        <div className="nx-feed">
          <div className="nx-msg bot">{lastNote.current || `${Uc()} ơi, ${M()} đây! Cần gì cứ nói ${M()} nghe nhé.`}</div>
          {approvals > 0 && <div className="nx-msg bot warn">Phiên đang mở có {approvals} yêu cầu chờ {U()} duyệt.</div>}
          <div className="nx-tip" onClick={() => setTipI(i => i + 1)} title="Bấm để xem mẹo khác"><span>MẸO · {page === 'chat' ? 'Trò chuyện' : g.title}</span>{tips[tipI % tips.length]}</div>
          {hist.length > 0 && <div className="nx-hist-h">Lịch sử trò chuyện với Nexo · {acc?.label}</div>}
          {hist.map(m => <div key={m.id} className={`nx-msg ${m.role === 'user' ? 'me' : 'bot'}`}>{m.text}</div>)}
          {talk.you && !hist.some(m => m.role === 'user' && m.text === talk.you) && <div className="nx-msg me">{talk.you}</div>}
          {(talk.phase === 'stt' || talk.phase === 'think') && <div className="nx-msg bot typing"><i /><i /><i /></div>}
          {talk.reply && !hist.some(m => m.text === talk.reply) && <div className="nx-msg bot">{talk.reply}</div>}
          <div ref={feedEnd} />
          {talk.err && <div className="nx-msg bot err">{talk.err}</div>}
        </div>
        <form className={`nx-input ${talk.phase}`} onSubmit={e => { e.preventDefault(); const v = typed; setTyped(''); send(v); }}>
          <input placeholder={status || 'Hỏi Nexo, hoặc bấm mic để nói…'} value={typed} onChange={e => setTyped(e.target.value)} disabled={talk.phase !== 'idle'} />
          <button type="button" className={`nx-mic ${talk.phase}`} onClick={mic} disabled={talk.phase === 'stt' || talk.phase === 'think'} title={talk.phase === 'rec' ? 'Bấm để gửi' : talk.phase === 'speak' ? 'Dừng đọc' : 'Nói với Nexo'} style={talk.phase === 'rec' ? { boxShadow: `0 0 0 ${2 + rec.level * 8}px rgba(255,90,110,.25)` } : undefined}>
            {talk.phase === 'stt' || talk.phase === 'think' ? <span className="spin-s" /> : <Icon n={talk.phase === 'speak' ? 'stop' : 'mic'} s={15} />}
          </button>
        </form>
        <div className="nx-foot"><span>🎙 trên máy</span><button className="nx-accbtn" onClick={pickAcc} title={`Nexo đang trả lời bằng ${acc ? acc.label : '—'} — bấm để đổi`}><span className="nx-acct">{acc ? `${acc.provider === 'codex' ? 'Codex' : 'Claude'} · ${acc.label}${over ? ' (hỏi tin tức)' : ''}` : 'Chọn tài khoản'}</span><Icon n="chevD" s={10} /></button></div>
        {switching !== false && <NexoSwitch from={accId || null} to={switching} accs={accs} hasHist={hist.length > 0} hist={hist} onClose={() => setSwitching(false)} onDone={id => { setSwitching(false); setTalkId(null); setTalk({ phase: 'idle' }); setUI({ nexoAccount: id }); }} />}
      </div>}
      <div ref={ref} className={`nexo ${open ? 'on' : ''} ${talk.phase === 'speak' ? 'talking' : ''} ${talk.phase === 'rec' ? 'listening' : ''}`} onMouseDown={down} onMouseEnter={() => { if (Date.now() - hoverAt.current > 5000) { hoverAt.current = Date.now(); sfx('squeak'); cute('sparkle'); } }} title="Nexo — bấm để xem gợi ý và trò chuyện, kéo để di chuyển">
        <svg viewBox="0 0 80 86" width="64" height="69">
          <defs>
            <linearGradient id="nb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8aa2ff" /><stop offset="1" stopColor="#7a4dff" /></linearGradient>
            <radialGradient id="ng" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#bff3ff" /><stop offset="1" stopColor="#5ad7ff" stopOpacity="0" /></radialGradient>
          </defs>
          <ellipse cx="40" cy="82" rx="18" ry="3" fill="#000" opacity=".35" className="nexo-shadow" />
          <g className="nexo-body">
            <line x1="40" y1="16" x2="40" y2="6" stroke="#8aa2ff" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="40" cy="6" r="7" fill="url(#ng)" className="nexo-ant" /><circle cx="40" cy="6" r="3.2" fill="#d6f7ff" />
            <rect x="8" y="16" width="64" height="52" rx="22" fill="url(#nb)" />
            <rect x="8" y="16" width="64" height="52" rx="22" fill="none" stroke="#c9d4ff" strokeOpacity=".5" />
            <rect x="16" y="28" width="48" height="27" rx="13" fill="#0d1030" />
            <g transform={`translate(${eye.x} ${eye.y})`}>
              <ellipse cx="31" cy="41.5" rx="4.2" ry={blink ? 0.6 : 5.2} fill="#7fe9ff" className="nexo-eye" />
              <ellipse cx="49" cy="41.5" rx="4.2" ry={blink ? 0.6 : 5.2} fill="#7fe9ff" className="nexo-eye" />
            </g>
            <path d="M34 60 Q40 64 46 60" stroke="#e6ecff" strokeWidth="2" fill="none" strokeLinecap="round" opacity=".8" className="nexo-mouth" />
            <circle cx="13" cy="44" r="4" fill="#6a5cff" /><circle cx="67" cy="44" r="4" fill="#6a5cff" />
          </g>
        </svg>
        {bubble && !open && <span className="nexo-dot" />}
      </div>
    </div>
  );
}

/** First launch (and "Đổi cách gọi"): Nexo introduces itself and asks how to address you. */
export const openHello = () => window.dispatchEvent(new Event('nexo-hello'));
export function NexoHello() {
  const ui = useStore(s => s.ui); const ready = useStore(s => s.ready);
  const [force, setForce] = useState(false);
  const [name, setName] = useState(ui.userName || ''); const [callAs, setCallAs] = useState(ui.userCall || 'anh');
  useEffect(() => { const h = () => { setName(getState().ui.userName || ''); setCallAs(getState().ui.userCall || 'anh'); setForce(true); }; window.addEventListener('nexo-hello', h); return () => window.removeEventListener('nexo-hello', h); }, []);
  if (!ready || (ui.onboarded && !force)) return null;
  const n = name.trim(); const who = !n ? (callAs === 'ten' ? 'bạn' : callAs) : callAs === 'ten' ? n : `${callAs} ${n}`;
  const me = ['anh', 'chị'].includes(callAs) ? 'em' : 'mình';
  const h = new Date().getHours(); const part = h < 11 ? 'sáng' : h < 14 ? 'trưa' : h < 18 ? 'chiều' : 'tối';
  const done = (save: boolean) => { setUI(save ? { userName: n, userCall: callAs, onboarded: true } : { onboarded: true }); setForce(false); };
  return (
    <div className="nx-hello-bg">
      <div className="nx-hello">
        <div className="nx-hello-ava"><span className="nx-ava big"><i /><i /></span><span className="nx-hello-ring" /></div>
        <div className="nx-hello-t">{force && ui.onboarded ? 'Đổi cách Nexo gọi bạn' : 'Chào lần đầu gặp mặt! 👋'}</div>
        <div className="nx-hello-s">Mình là <b>Nexo</b>, người bạn nhỏ ở góc màn hình: nhắc ăn uống, nghỉ ngơi, việc còn dở, và giúp bạn dùng NEXORA. Mình nên gọi bạn là gì nhỉ?</div>
        <input autoFocus className="nx-hello-in" placeholder="Tên của bạn, ví dụ: Danny" value={name} maxLength={30} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && n) done(true); }} />
        <div className="nx-hello-chips">{CALLS.map(c => <button key={c.v} className={callAs === c.v ? 'on' : ''} onClick={() => setCallAs(c.v)}>{c.l}</button>)}</div>
        <div className="nx-hello-prev"><span>NEXO SẼ NÓI</span>“Chào buổi {part} {who}! Hôm nay {who} định làm gì? Kể {me} nghe với nha 🥰”</div>
        <div className="nx-hello-acts">
          <button className="ghost sm" onClick={() => done(false)}>{force && ui.onboarded ? 'Huỷ' : 'Để sau'}</button>
          <button className="btn-primary" disabled={!n} onClick={() => done(true)}>{force && ui.onboarded ? 'Lưu' : 'Làm quen thôi'}</button>
        </div>
      </div>
    </div>
  );
}
