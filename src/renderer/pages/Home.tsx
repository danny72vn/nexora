// Home: one screen that answers "how is everything right now?" — quotas, credits, activity, what needs
// attention. Every number comes from NEXORA's own data (usage snapshots, conversation index); nothing is guessed.
import { useEffect, useMemo, useRef, useState } from 'react';
import { HelpBtn } from '../components/Help';
import { call, onEvent } from '../api';
import { useStore, set, setUI, newConv, openConv, selectAccount } from '../state';
import { ProvBadge, Icon } from '../components/Icon';
import { QuotaBar } from '../components/Quota';
import { toastErr, fmtDate, shortDur, shortPath, resetWhen } from '../components/ui';
import { TokenCard } from './HomeMoney';
import { Yard } from '../components/Yard';
import { AccMenu, AccountActions, needConnect, AddAccountModal, dupOf, switchLogin } from './Monitor';
import { Community } from '../components/Community';
import { HomeBoard } from '../components/HomeBoard';

const CLI = new Set(['claude', 'codex']);
const remOf = (w: any) => (w.usedPercent != null ? Math.max(0, 100 - w.usedPercent) : null);
const tone = (r: number | null) => (r == null ? '' : r < 15 ? 'err' : r < 40 ? 'warn' : 'ok');
const fmtN = (n: number) => Math.round(n).toLocaleString('vi-VN');

// Plan badge on each AI account card: the CLI reports e.g. team / max / pro / plus
const PLAN_NAMES: Record<string, string> = { free: 'Free', pro: 'Pro', max: 'Max', team: 'Team', enterprise: 'Enterprise', plus: 'Plus', business: 'Business', edu: 'Edu' };
const planName = (p: string) => { const k = String(p).toLowerCase(); return PLAN_NAMES[k] || (/max/.test(k) ? 'Max' : k.replace(/(^|[_\s-])(\w)/g, (_m, a, b) => (a ? ' ' : '') + b.toUpperCase())); };
export function Home() {
  const accounts = useStore(s => s.accounts); const running = useStore(s => s.running); const providers = useStore(s => s.providers);
  const [adding, setAdding] = useState(false); const accRef = useRef<HTMLDivElement>(null);
  const toAcc = () => accRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const [st, setSt] = useState<any>(null);
  useEffect(() => {
    let alive = true; let tm: any = null;
    const load = () => call('home.stats').then(r => alive && setSt(r)).catch(() => {});
    load();
    const off = onEvent(ch => { if (ch === 'convs:changed' || ch === 'usage:changed') { clearTimeout(tm); tm = setTimeout(load, 800); } });
    return () => { alive = false; off?.(); clearTimeout(tm); };
  }, []);

  
  const ai = accounts.filter(a => CLI.has(a.provider));
  const media = accounts.filter(a => !CLI.has(a.provider));

  // Things worth a look: logins, low quota, stale data
  const alerts = useMemo(() => {
    const out: { tone: 'warn' | 'err'; text: string; sub?: string; act?: () => void }[] = [];
    for (const a of accounts) {
      if (a.auth_state === 'logged_out' || a.auth_state === 'expired') out.push({ tone: 'warn', text: `${a.label}: cần đăng nhập lại`, act: () => set({ page: 'settings' }) });
      else if (a.auth_state === 'error') out.push({ tone: 'err', text: `${a.label}: lỗi khi kiểm tra`, act: toAcc });
      { const d = dupOf(a, accounts); if (d && a.id > d.id) out.push({ tone: 'warn', text: `${d.label} và ${a.label} đang đăng nhập cùng một tài khoản`, sub: `${a.email}${a.plan ? ` · ${a.plan}` : ''} — không độc lập, bấm để đổi`, act: () => set({ page: 'settings' }) }); }
      for (const w of a.usage?.windows || []) {
        if (w.stale) continue;
        const r = remOf(w);
        if (r != null && r < 30) out.push({ tone: r < 10 ? 'err' : 'warn', text: `${a.label} · ${w.label}: còn ${r.toFixed(0)}%`, sub: w.resetsAt ? `làm mới ${resetWhen(w.resetsAt)} (sau ${shortDur(w.resetsAt)})` : undefined, act: toAcc });
      }
    }
    return out;
  }, [accounts]);

  // Best account to use next: most 5-hour quota left, then most weekly
  const pick = (p: 'claude' | 'codex') => {
    const c = ai.filter(a => a.provider === p && a.auth_state === 'ok').map(a => {
      const w5 = a.usage.windows.find((w: any) => w.metric === 'five_hour'); const w7 = a.usage.windows.find((w: any) => w.metric === 'seven_day');
      return { a, r5: w5 && !w5.stale ? remOf(w5) : null, r7: w7 && !w7.stale ? remOf(w7) : null };
    }).filter(x => x.r5 != null || x.r7 != null);
    c.sort((x, y) => Math.min(y.r5 ?? 100, y.r7 ?? 100) - Math.min(x.r5 ?? 100, x.r7 ?? 100));
    return c[0];
  };
  const best = (['claude', 'codex'] as const).map(p => ({ p, b: pick(p) })).filter(x => x.b);

  const t = st?.totals;
  const okAcc = accounts.filter(a => a.auth_state === 'ok').length;
  const perAcc = new Map<string, any>((st?.perAcc || []).map((r: any) => [r.account_id, r]));

  return (
    <div className="page home">
      <Yard right={<><HelpBtn id="home" /><button className="ghost sm" onClick={() => call('usage.refreshAll').catch(toastErr)}><Icon n="refresh" s={13} />Cập nhật số liệu</button></>} />

      <HomeBoard />

      <div className="kpis">
        <Kpi label="Tài khoản đang kết nối" value={`${okAcc}/${accounts.length}`} sub={alerts.length ? `${alerts.length} việc cần chú ý` : 'mọi thứ ổn'} tone={alerts.some(a => a.tone === 'err') ? 'err' : alerts.length ? 'warn' : 'ok'} />
        <Kpi label="Phiên đang chạy" value={String(running)} sub={t?.approvals ? `${t.approvals} chờ bạn duyệt` : 'không có yêu cầu duyệt'} tone={t?.approvals ? 'warn' : ''} onClick={() => set({ page: 'chat' })} />
        <Kpi label="Cuộc trò chuyện hôm nay" value={t ? fmtN(t.today) : '—'} sub={t ? `${fmtN(t.week)} trong 7 ngày · tổng ${fmtN(t.convs)}` : ''} />
        <Kpi label="File đã tạo (artifacts)" value={t ? fmtN(t.artifacts) : '—'} sub={t ? `+${fmtN(t.artifactsWeek)} trong 7 ngày` : ''} onClick={() => { set({ page: 'projects' }); window.dispatchEvent(new CustomEvent('nexora-project', { detail: '__artifacts' })); }} />
        <Kpi label="Thông báo chưa đọc" value={t ? fmtN(t.unread) : '—'} sub="chuông góc phải trên" tone={t?.unread ? 'warn' : ''} />
      </div>

      <div style={{ marginTop: 12 }}><TokenCard aside={<>
        <div className="hcard-h"><Icon n="info" s={14} />Cần chú ý{alerts.length > 0 && <span className="muted small" style={{ fontWeight: 400 }}>({alerts.length})</span>}</div>
        {alerts.length ? alerts.slice(0, 6).map((x, i) => (
          <div key={i} className="alert-row" onClick={x.act}><span className={`dot ${x.tone}`} /><span className="t">{x.text}</span>{x.sub && <span className="muted small">{x.sub}</span>}</div>
        )) : <div className="muted small" style={{ padding: '4px 2px' }}>Không có gì cần xử lý.</div>}
        {best.length > 0 && <>
          <div className="hcard-h" style={{ marginTop: 10 }}><Icon n="sparkle" s={14} />Nên dùng tiếp</div>
          {best.map(({ p, b }) => (
            <div key={p} className="alert-row" onClick={() => { selectAccount(p, b!.a.id); newConv(p).catch(toastErr); }} title="Mở phiên mới bằng tài khoản này">
              <ProvBadge p={p} s={16} /><span className="t">{b!.a.label}</span>
              <span className="muted small">5 giờ {b!.r5 != null ? `${b!.r5.toFixed(0)}%` : '—'} · tuần {b!.r7 != null ? `${b!.r7.toFixed(0)}%` : '—'}</span>
            </div>
          ))}
        </>}
      </>} /></div>

      <div className="section-h" ref={accRef}>Tài khoản AI<span className="spacer" /><button className="ghost sm" onClick={() => setAdding(true)}><Icon n="plus" s={12} />Thêm tài khoản</button></div>
      <div className="grid">
        {ai.map(a => {
          const r = perAcc.get(a.id);
          return (
            <div className="acard" key={a.id}>
              <div className="top"><ProvBadge p={a.provider} s={24} /><div style={{ flex: 1, minWidth: 0 }}><div className="name">{a.label}</div><div className="em">{a.email || ''}</div>{(() => { const d = dupOf(a, ai); return d ? <div className="acc-dup clickable" onClick={() => switchLogin(a)} title="Bấm để đăng nhập tài khoản khác cho hồ sơ này">⚠ Trùng tài khoản với {d.label}</div> : null; })()}</div>
                {a.plan && <span className={`plan-b ${String(a.plan).toLowerCase()}`} title={`Gói đang dùng: ${planName(a.plan)}`}>{planName(a.plan)}</span>}
                <AccMenu a={a} /></div>
              {a.usage.windows.filter((w: any) => ['five_hour', 'seven_day'].includes(w.metric)).map((w: any) => <QuotaBar key={w.metric} w={w} />)}
              {!a.usage.windows.length && <div className="muted small">{a.auth_state === 'ok' ? 'Chưa có số liệu hạn mức.' : 'Chưa đăng nhập.'}</div>}
              <div className="acc-foot"><span>{r ? `${fmtN(r.total)} cuộc trò chuyện · ${fmtN(r.week || 0)} trong 7 ngày` : 'Chưa có cuộc trò chuyện'}</span>{r?.last ? <span>{fmtDate(r.last)}</span> : null}</div>
            </div>
          );
        })}
      </div>

      {media.length > 0 && <>
        <div className="section-h">Credit nền tảng</div>
        <div className="credit-grid">
          {media.map(a => {
            const w = a.usage.windows.find((x: any) => x.total != null || x.used != null) || a.usage.windows[0];
            const left = w ? (w.total != null && w.used != null ? w.total - w.used : w.usedPercent == null ? w.total : null) : null;
            const r = w ? remOf(w) : null;
            return (
              <div key={a.id} className="ccard" title={w ? `Nguồn: ${w.source} · cập nhật ${fmtDate(w.fetchedAt)}` : ''}>
                <ProvBadge p={a.provider} s={22} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="cn" title={a.email || ''}>{a.label}{a.email && <span className="muted notr" style={{ fontWeight: 400 }}> · {a.email}</span>}</div>
                  <div className="cv">{a.auth_state === 'logged_out' || a.auth_state === 'expired' ? <span className="warn">Cần đăng nhập lại</span> : left != null ? <><b>{fmtN(left)}</b> {w.unit || ''}</> : r != null ? <b className={tone(r)}>còn {r.toFixed(0)}%</b> : <span className="muted">{a.auth_state === 'logged_out' ? 'Cần đăng nhập' : 'Chưa có số liệu'}</span>}</div>
                </div>
                {w?.stale && a.auth_state === 'ok' && <span className="muted small" title="Số liệu cũ, bấm ↻ để cập nhật">cũ</span>}
                {needConnect(a, providers.find((p: any) => p.id === a.provider)) && <span onClick={e => e.stopPropagation()}><AccountActions a={a} p={providers.find((p: any) => p.id === a.provider)} compact /></span>}
                <AccMenu a={a} />
              </div>
            );
          })}
        </div>
      </>}
      {adding && <AddAccountModal onClose={() => setAdding(false)} />}
    </div>
  );
}

function Kpi({ label, value, sub, tone, onClick }: { label: string; value: string; sub?: string; tone?: string; onClick?: () => void }) {
  return (
    <div className={`kpi ${onClick ? 'click' : ''}`} onClick={onClick}>
      <div className="kl">{label}</div>
      <div className={`kv ${tone || ''}`}>{value}</div>
      {sub && <div className="ks">{sub}</div>}
    </div>
  );
}
