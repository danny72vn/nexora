import { relTime, fmtDate, shortDur, resetWhen } from './ui';
import { useT } from '../i18n';
import { useStore } from '../state';

/** Thin quota bar. The bar shows what is LEFT; the text states both remaining and used, so they can't be confused. */
export function QuotaBar({ w, compact = false }: { w: any; compact?: boolean }) {
  const t = useT(); const lang = useStore(s => s.ui.lang);
  if (w.usedPercent == null && w.total != null) {
    // credit-style metric
    const left = w.used != null ? w.total - w.used : w.total;
    const pct = w.used != null && w.total ? (left / w.total) * 100 : null;
    return (
      <div className="meter" title={`Nguồn: ${w.source} · cập nhật ${fmtDate(w.fetchedAt)}`}>
        <div className="l"><span>{w.label}</span><b>{Math.round(left).toLocaleString('vi-VN')}{w.unit ? ` ${w.unit}` : ''}{w.total && w.used != null ? ` / ${Math.round(w.total).toLocaleString('vi-VN')}` : ''}</b></div>
        {pct != null && <div className={`bar ${cls(pct)}`}><i style={{ width: `${pct}%` }} /></div>}
        {!compact && w.resetsAt && <div className="muted small">{/:(cli|mcp)$/.test(w.source || '') ? 'Gói credit sớm hết hạn nhất' : t('reset')}: {fmtDate(w.resetsAt)} ({relTime(w.resetsAt, lang)})</div>}
      </div>
    );
  }
  const rem = w.usedPercent == null ? null : Math.max(0, Math.min(100, 100 - w.usedPercent));
  return (
    <div className="meter" title={`Nguồn: ${w.source} · cập nhật ${fmtDate(w.fetchedAt)}${w.stale ? ' · ' + t('stale') : ''}`} style={w.stale ? { opacity: 0.65 } : undefined}>
      <div className="l"><span>{w.label}</span><b>{/* plain Vietnamese: the DOM layer translates it via the 'còn {}%' template */}{rem == null ? '—' : `còn ${rem.toFixed(0)}%`}</b></div>
      <div className={`bar ${rem == null ? '' : cls(rem)}`}><i style={{ width: `${rem ?? 0}%` }} /></div>
      {!compact && <div className="muted small" style={{ display: 'flex', justifyContent: 'space-between', gap: 6, whiteSpace: 'nowrap', fontSize: 11 }}>
        <span>{w.usedPercent != null ? `đã dùng ${Number(w.usedPercent).toFixed(w.usedPercent % 1 ? 1 : 0)}%` : ''}</span>
        <span title={w.resetsAt ? `Làm mới ${resetWhen(w.resetsAt)} (${relTime(w.resetsAt, lang)})` : ''}>{w.resetsAt ? `↻ ${shortDur(w.resetsAt)}` : ''}</span>
      </div>}
      {compact && w.resetsAt && <div className="muted small">{t('reset')}: {resetWhen(w.resetsAt)}</div>}
    </div>
  );
}
const cls = (rem: number) => (rem < 15 ? 'err' : rem < 40 ? 'warn' : 'ok');

export function usageStatus(a: any): { label: string; tone: 'ok' | 'warn' | 'err' | '' } {
  if (a.auth_state === 'logged_out') return { label: 'Cần đăng nhập', tone: 'warn' };
  if (a.auth_state === 'expired') return { label: 'Hết hạn xác thực', tone: 'warn' };
  if (a.auth_state === 'not_installed') return { label: 'Chưa cài CLI', tone: 'err' };
  if (a.auth_state === 'error') return { label: 'Lỗi kiểm tra', tone: 'err' };
  if (a.auth_state === 'ok') return { label: 'Đã kết nối', tone: 'ok' };
  return { label: a.adapter === 'manual' ? 'Nhập thủ công' : 'Chưa kiểm tra', tone: '' };
}

/** Small ring next to the send button: what is LEFT of this chat's account (the tighter of the 5-hour and weekly
 *  limits). Hover shows both windows, remaining and used stated separately, plus reset times. */
export function UsageRing({ accountId }: { accountId: string }) {
  const acc = useStore(s => s.accounts.find(a => a.id === accountId)); const lang = useStore(s => s.ui.lang);
  const ws = (acc?.usage?.windows || []).filter((w: any) => ['five_hour', 'seven_day'].includes(w.metric) && w.usedPercent != null);
  if (!acc || !ws.length) return null;
  const rows = ws.map((w: any) => ({ w, rem: Math.max(0, Math.min(100, 100 - Number(w.usedPercent))) }));
  const tight = rows.reduce((a: any, b: any) => (b.rem < a.rem ? b : a));
  const r = 7, C = 2 * Math.PI * r; const tone = cls(tight.rem);
  const stale = ws.some((w: any) => w.stale);
  return (
    <span className={`uring ${tone}`} style={stale ? { opacity: 0.6 } : undefined}>
      <svg viewBox="0 0 20 20" width="20" height="20"><circle cx="10" cy="10" r={r} className="bg" /><circle cx="10" cy="10" r={r} className="fg" strokeDasharray={`${(tight.rem / 100) * C} ${C}`} transform="rotate(-90 10 10)" /></svg>
      <span className="uring-pop">
        <b>{acc.label}</b>
        {rows.map(({ w, rem }: any) => <span key={w.metric} className="ur-row"><span>{w.metric === 'five_hour' ? 'Phiên 5 giờ' : 'Hạn mức tuần'}</span><b className={cls(rem)}>Còn {rem.toFixed(0)}%</b><span className="muted">đã dùng {Number(w.usedPercent).toFixed(0)}%{w.resetsAt ? ` · làm mới ${resetWhen(w.resetsAt)} (${relTime(w.resetsAt, lang)})` : ''}</span></span>)}
        <span className="muted">Cập nhật {fmtDate(ws[0].fetchedAt)}{stale ? ' · số liệu cũ' : ''}</span>
      </span>
    </span>
  );
}
