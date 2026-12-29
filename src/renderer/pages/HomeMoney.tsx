// Home: tokens burned (from the CLIs' session logs) and money spent (from the user's own payment records).
import { useEffect, useState } from 'react';
import { call, onEvent } from '../api';
import { useStore } from '../state';
import { Icon, ProvBadge } from '../components/Icon';
import { Modal, toastErr } from '../components/ui';

type R = { input: number; output: number; cache_read: number; cache_write: number; cost?: number; unpriced?: number };
const tot = (r?: R | null) => (r ? (r.input || 0) + (r.output || 0) + (r.cache_read || 0) + (r.cache_write || 0) : 0);
export const fmtTok = (n: number) => n >= 1e9 ? (n / 1e9).toFixed(2) + ' tỷ' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' triệu' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(Math.round(n));
const usd2 = (n: number) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd = (n: number) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });

function useLive<T>(method: string) {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => {
    let alive = true; let tm: any;
    const load = () => call(method).then(r => alive && setV(r)).catch(() => {});
    load();
    const off = onEvent(ch => { if (ch === 'usage:changed' || ch === 'convs:changed') { clearTimeout(tm); tm = setTimeout(load, 800); } });
    return () => { alive = false; off?.(); clearTimeout(tm); };
  }, [method]);
  return v;
}

export function TokenCard({ aside }: { aside?: React.ReactNode } = {}) {
  const s = useLive<any>('tokens.stats'); const accounts = useStore(x => x.accounts);
  const [span, setSpan] = useState<'today' | 'week' | 'month' | 'year' | 'all'>('month');
  const [view, setView] = useState<'day' | 'month'>('day');
  const [unit, setUnit] = useState<'tok' | 'usd'>('tok');
  const val = (r: any) => (r ? (unit === 'usd' ? r.cost || 0 : tot(r)) : 0);
  const show = (n: number) => (unit === 'usd' ? usd(n) : fmtTok(n));
  const r: R | null = s?.[span] || null;
  // chart: last 30 days or last 12 months, stacked Claude/Codex
  const keys: string[] = [];
  const now = new Date();
  if (view === 'day') for (let i = 29; i >= 0; i--) { const d = new Date(now); d.setDate(d.getDate() - i); keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); }
  else for (let i = 11; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); }
  const src = view === 'day' ? s?.daily || [] : s?.monthly || [];
  const cols = keys.map(k => { const rows = src.filter((x: any) => (view === 'day' ? x.day : x.month) === k); return { k, claude: val(rows.find((x: any) => x.provider === 'claude')), codex: val(rows.find((x: any) => x.provider === 'codex')) }; });
  const max = Math.max(1, ...cols.map(c => c.claude + c.codex));
  const per = (s?.[span === 'month' ? 'perAccount' : 'perAccountAll'] || []).map((x: any) => ({ a: accounts.find(a => a.id === x.account_id), n: tot(x), c: x.cost || 0 })).filter((x: any) => x.n > 0).sort((a: any, b: any) => b.n - a.n);
  return (
    <div className={`hcard ${aside ? 'tok-with-aside' : ''}`}>
      <div className="tok-main">
      <div className="hcard-h"><Icon n="cpu" s={14} />Token đã dùng<span className="spacer" />
        <div className="seg mini">{([['today', 'Hôm nay'], ['week', '7 ngày'], ['month', 'Tháng này'], ['year', 'Năm nay'], ['all', 'Tất cả']] as const).map(([k, l]) => <button key={k} className={span === k ? 'on' : ''} onClick={() => setSpan(k)}>{l}</button>)}</div>
      </div>
      <div className="tok-big">{s ? fmtTok(tot(r)) : '—'}<span> token</span></div>
      {r && <div className="api-cost" title={`Nếu số token này đi qua API trả theo lượt (giá niêm yết của Anthropic/OpenAI, kiểm tra ${s?.pricesChecked}). Gói thuê bao tính tiền khác — đây chỉ để so sánh.`}>
        ≈ <b>{usd2(r.cost || 0)}</b> nếu trả theo giá API{(r.unpriced || 0) > 0 ? <span className="muted small"> · {fmtTok(r.unpriced || 0)} token chưa có giá ({(s?.unknownModels || []).join(', ')})</span> : null}
      </div>}
      {r && <div className="tok-split">
        <span title="Token đầu vào không lấy từ cache">Đầu vào <b>{fmtTok(r.input)}</b></span>
        <span title="Token mô hình viết ra (gồm cả suy nghĩ)">Đầu ra <b>{fmtTok(r.output)}</b></span>
        <span title="Ghi vào cache prompt">Ghi cache <b>{fmtTok(r.cache_write)}</b></span>
        <span title="Đọc lại từ cache prompt (rẻ hơn nhiều)">Đọc cache <b>{fmtTok(r.cache_read)}</b></span>
      </div>}
      <div className="hcard-h" style={{ marginTop: 10 }}><span className="muted small" style={{ fontWeight: 400 }}>{view === 'day' ? '30 ngày qua' : '12 tháng qua'}</span><span className="spacer" />
        <span className="legend"><i className="lc" />Claude<i className="lx" />Codex</span>
        <div className="seg mini" style={{ marginLeft: 8 }}><button className={unit === 'tok' ? 'on' : ''} onClick={() => setUnit('tok')}>Token</button><button className={unit === 'usd' ? 'on' : ''} onClick={() => setUnit('usd')}>$ API</button></div>
        <div className="seg mini" style={{ marginLeft: 6 }}><button className={view === 'day' ? 'on' : ''} onClick={() => setView('day')}>Ngày</button><button className={view === 'month' ? 'on' : ''} onClick={() => setView('month')}>Tháng</button></div>
      </div>
      <div className="bars" style={{ height: 100, gap: view === 'day' ? 2 : 5 }}>
        {cols.map((c, i) => (
          <div key={c.k} className="bcol" title={`${c.k}: Claude ${show(c.claude)} · Codex ${show(c.codex)}`}>
            <div className="bstack" style={{ height: `${((c.claude + c.codex) / max) * 100}%` }}>{c.codex > 0 && <i className="lx" style={{ flex: c.codex }} />}{c.claude > 0 && <i className="lc" style={{ flex: c.claude }} />}</div>
            <span className="bl">{view === 'day' ? (i % 5 === 4 || i === 29 ? Number(c.k.slice(8)) : '') : Number(c.k.slice(5))}</span>
          </div>
        ))}
      </div>
      {per.length > 0 && <div style={{ marginTop: 8 }}>
        {per.slice(0, 6).map((x: any, i: number) => (
          <div key={i} className="alert-row" style={{ cursor: 'default' }}><ProvBadge p={x.a?.provider || 'claude'} s={15} /><span className="t">{x.a?.label || 'Tài khoản đã xoá'}</span><span className="muted small">{fmtTok(x.n)}</span><b className="small" title="Quy đổi theo giá API">{usd2(x.c)}</b></div>
        ))}
        <div className="muted small" style={{ padding: '2px 6px' }}>{span === 'month' ? 'Theo tài khoản, tháng này.' : 'Theo tài khoản, toàn bộ lịch sử.'} Đọc từ log phiên Claude Code và Codex trên máy{s?.since ? `, từ ${s.since.split('-').reverse().join('/')}` : ''}. Số $ là quy đổi theo giá API, không phải tiền bị trừ.</div>
      </div>}
      </div>
      {aside && <div className="tok-aside">{aside}</div>}
    </div>
  );
}

export function SpendCard() {
  const s = useLive<any>('payments.stats'); const tk = useLive<any>('tokens.stats'); const accounts = useStore(x => x.accounts);
  const [list, setList] = useState<any[] | null>(null); const [edit, setEdit] = useState<any | null>(null);
  const reloadList = () => call('payments.list').then(setList);
  useEffect(() => { if (list) reloadList(); }, [s]);
  const max = Math.max(1, ...(s?.months || []).map((m: any) => m.amount));
  const name = (k: string) => accounts.find(a => a.id === k)?.label || k;
  return (
    <div className="hcard">
      <div className="hcard-h"><span style={{ fontSize: 14 }}>$</span>Chi phí đã nạp (USD)<span className="spacer" />
        <button className="ghost sm" onClick={() => setEdit({ label: '', amount: '', date: new Date().toISOString().slice(0, 10), monthly: true, account_id: '' })}><Icon n="plus" s={12} />Thêm khoản</button>
      </div>
      {s && s.count === 0 ? <div className="muted small" style={{ padding: '6px 2px 10px' }}>
        NEXORA không xem được hoá đơn của Anthropic, OpenAI hay các nền tảng khác, nên chưa có số liệu. Bấm <b>Thêm khoản</b> để ghi gói bạn đang trả (vd. Claude Pro $20/tháng, chọn "lặp hằng tháng"); các tháng sau tự cộng.
      </div> : <>
        <div className="kpis mini">
          <div><div className="kl">Tháng này</div><div className="kv">{s ? usd(s.thisMonth) : '—'}</div></div>
          <div><div className="kl">Năm nay</div><div className="kv">{s ? usd(s.thisYear) : '—'}</div></div>
          <div><div className="kl">Năm trước</div><div className="kv">{s ? usd(s.lastYear) : '—'}</div></div>
          <div><div className="kl">Tổng cộng</div><div className="kv">{s ? usd(s.total) : '—'}</div></div>
        </div>
        {tk && s && s.thisMonth > 0 && <div className="muted small" style={{ padding: '4px 2px' }}>Tháng này đã trả <b>{usd(s.thisMonth)}</b>, lượng dùng tương đương <b>{usd2(tk.month.cost || 0)}</b> theo giá API{tk.month.cost > s.thisMonth ? ` — gói đang lời ≈ ${(tk.month.cost / s.thisMonth).toFixed(1)} lần` : ''}.</div>}
        {s?.monthlyNow > 0 && <div className="muted small" style={{ padding: '4px 2px' }}>Đang trả cố định: <b>{usd(s.monthlyNow)}/tháng</b> (≈ {usd(s.monthlyNow * 12)}/năm)</div>}
        <div className="bars" style={{ height: 90, marginTop: 6 }}>
          {(s?.months || []).map((m: any) => (
            <div key={m.month} className="bcol" title={`${m.month}: ${usd(m.amount)}`}>
              <div className="bstack" style={{ height: `${(m.amount / max) * 100}%` }}>{m.amount > 0 && <i className="lm" style={{ flex: 1 }} />}</div>
              <span className="bl">{Number(m.month.slice(5))}</span>
            </div>
          ))}
        </div>
        {s?.byAccount?.length > 0 && s.byAccount.slice(0, 5).map((x: any) => <div key={x.key} className="alert-row" style={{ cursor: 'default' }}><span className="t">{name(x.key)}</span><b className="small">{usd(x.amount)}</b></div>)}
        <div className="alert-row muted small" onClick={() => (list ? setList(null) : reloadList())}><Icon n={list ? 'chevD' : 'chevR'} s={12} />Các khoản đã ghi ({s?.count || 0})</div>
        {list?.map(p => (
          <div key={p.id} className="alert-row" onClick={() => setEdit({ ...p, date: new Date(p.date).toISOString().slice(0, 10), monthly: !!p.monthly, end_date: p.end_date ? new Date(p.end_date).toISOString().slice(0, 10) : '' })}>
            <span className="t">{p.label}{p.monthly ? ' · hằng tháng' : ''}</span><span className="muted small">{new Date(p.date).toLocaleDateString('vi-VN')}{p.end_date ? ` → ${new Date(p.end_date).toLocaleDateString('vi-VN')}` : ''}</span><b className="small">{usd(p.amount)}</b>
          </div>
        ))}
      </>}
      {edit && <PayModal p={edit} accounts={accounts} onClose={() => setEdit(null)} />}
    </div>
  );
}

function PayModal({ p, accounts, onClose }: { p: any; accounts: any[]; onClose: () => void }) {
  const [f, setF] = useState(p);
  const up = (k: string, v: any) => setF((o: any) => ({ ...o, [k]: v }));
  const save = async () => {
    try {
      const acc = accounts.find(a => a.id === f.account_id);
      await call('payments.save', { id: f.id, account_id: f.account_id || null, label: f.label || acc?.label || '', amount: Number(f.amount), date: new Date(f.date + 'T12:00').getTime(), monthly: !!f.monthly, end_date: f.end_date ? new Date(f.end_date + 'T12:00').getTime() : null, note: f.note || '' });
      onClose();
    } catch (e) { toastErr(e); }
  };
  return (
    <Modal title={p.id ? 'Sửa khoản chi' : 'Thêm khoản chi'} onClose={onClose}>
      <div className="muted small" style={{ marginBottom: 10 }}>Ghi lại tiền bạn đã trả (gói tháng, nạp credit…). Chỉ lưu trên máy này.</div>
      <div className="field"><label>Tài khoản (không bắt buộc)</label>
        <select className="input" value={f.account_id || ''} onChange={e => { const a = accounts.find(x => x.id === e.target.value); setF((o: any) => ({ ...o, account_id: e.target.value, label: o.label || a?.label || '' })); }}>
          <option value="">— Không gắn tài khoản —</option>
          {accounts.map(a => <option key={a.id} value={a.id}>{a.label}{a.email ? ` · ${a.email}` : ''}</option>)}
        </select></div>
      <div className="field"><label>Tên khoản</label><input className="input" value={f.label} placeholder="vd. Claude Max, nạp credit Kling" onChange={e => up('label', e.target.value)} /></div>
      <div style={{ display: 'flex', gap: 8 }}>
        <div className="field" style={{ flex: 1 }}><label>Số tiền (USD)</label><input className="input" type="number" min={0} step="0.01" value={f.amount} onChange={e => up('amount', e.target.value)} /></div>
        <div className="field" style={{ flex: 1 }}><label>{f.monthly ? 'Bắt đầu từ ngày' : 'Ngày trả'}</label><input className="input" type="date" value={f.date} onChange={e => up('date', e.target.value)} /></div>
      </div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '4px 0 8px' }}><input type="checkbox" checked={!!f.monthly} onChange={e => up('monthly', e.target.checked)} />Lặp hằng tháng (gói thuê bao)</label>
      {f.monthly && <div className="field"><label>Ngừng từ ngày (để trống nếu vẫn đang trả)</label><input className="input" type="date" value={f.end_date || ''} onChange={e => up('end_date', e.target.value)} /></div>}
      <div className="field"><label>Ghi chú</label><input className="input" value={f.note || ''} onChange={e => up('note', e.target.value)} /></div>
      <div className="acts">{p.id && <button className="ghost danger" onClick={() => call('payments.remove', p.id).then(onClose)}>Xoá khoản này</button>}<button className="ghost" onClick={onClose}>Huỷ</button><button className="btn-primary" style={{ padding: '0 16px' }} onClick={save}>Lưu</button></div>
    </Modal>
  );
}
