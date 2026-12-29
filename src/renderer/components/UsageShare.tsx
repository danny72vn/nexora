// Opt-in usage stats for the admin's "Năng suất" view: minutes active per page + counts from the main process.
// Nothing is sent unless the member said yes; never any message content.
import { useEffect, useState } from 'react';
import { call } from '../api';
import { getState, setUI, useStore } from '../state';

const day = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const KEY = () => `usage.${day()}`;
const read = (): { minutes: number; pages: Record<string, number> } => { try { return JSON.parse(localStorage.getItem(KEY()) || '') || { minutes: 0, pages: {} }; } catch { return { minutes: 0, pages: {} }; } };
let lastAct = Date.now();

export function UsageTracker() {
  const ui = useStore(s => s.ui); const [ask, setAsk] = useState(false);
  useEffect(() => {
    const act = () => { lastAct = Date.now(); };
    addEventListener('mousemove', act); addEventListener('keydown', act);
    const t = setInterval(() => {
      if (document.hidden || Date.now() - lastAct > 2 * 60e3) return; // only count time actually in use
      const r = read(); r.minutes++; const p = getState().page; r.pages[p] = (r.pages[p] || 0) + 1; localStorage.setItem(KEY(), JSON.stringify(r));
    }, 60e3);
    const push = setInterval(async () => {
      if (!getState().ui.shareUsage) return;
      try { const c = await call('stats.today'); const r = read(); await call('cloud.usagePush', { day: day(), minutes: r.minutes, pages: r.pages, ai_msgs: c.day === day() ? c.ai_msgs : 0, convs: c.day === day() ? c.convs : 0, providers: c.day === day() ? c.providers : {} }); } catch { /* offline or signed out */ }
    }, 5 * 60e3);
    const q = setTimeout(() => { if (getState().ui.shareUsage === undefined) setAsk(true); }, 3 * 60e3);
    return () => { removeEventListener('mousemove', act); removeEventListener('keydown', act); clearInterval(t); clearInterval(push); clearTimeout(q); };
  }, []);
  if (!ask || ui.shareUsage !== undefined) return null;
  return <div className="us-ask">
    <b>📊 Chia sẻ thống kê sử dụng với admin?</b>
    <span>Chỉ gửi <b>số lượng</b>: thời gian dùng app, mục hay dùng, số tin nhắn gửi AI. <b>Không</b> gửi nội dung chat, file hay tài khoản. Đổi lại bất cứ lúc nào trong menu của Nexo.</span>
    <div><button className="ghost sm" onClick={() => { setUI({ shareUsage: false }); setAsk(false); }}>Không, cảm ơn</button><button className="btn-primary sm" style={{ padding: '0 12px' }} onClick={() => { setUI({ shareUsage: true }); setAsk(false); }}>Đồng ý</button></div>
  </div>;
}
export async function stopSharing() { setUI({ shareUsage: false }); await call('cloud.usageForget').catch(() => {}); }
