import { useEffect, useState } from 'react';
import { call } from '../api';
import { HelpBtn } from '../components/Help';
import { useStore, set, loadAccounts, PERMS, can, setPerms, isAI, accountById } from '../state';
import { Icon, ProvBadge } from '../components/Icon';
import { usageStatus } from '../components/Quota';
import { Modal, fmtDate, relTime, shortDur, resetWhen, toast, toastErr, showMenu, askText } from '../components/ui';

const KIND_LABEL: Record<string, string> = { agent: 'AI Chat & Coding — Agent', chat: 'AI Chat', media: 'AI Video & Image', voice: 'AI Voice & Music' };

export function MonitorPage() {
  const accounts = useStore(s => s.accounts); const providers = useStore(s => s.providers);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [adding, setAdding] = useState(false); const [hist, setHist] = useState<any>(null);
  const refresh = async (id: string) => {
    setBusy(b => ({ ...b, [id]: true }));
    try { const r = await call('usage.refresh', id); if (r && !r.ok) toast(r.reason === 'need_key' ? 'Cần nhập API key (Keychain) để đồng bộ.' : r.reason === 'manual' ? 'Nền tảng này chưa có nguồn số liệu tự động.' : r.reason === 'need_connect' ? 'Chưa kết nối — bấm Kết nối.' : r.reason === 'not_installed' ? 'Chưa cài CLI của nền tảng này.' : r.reason === 'auth' ? 'Cần xác thực lại.' : `Không lấy được dữ liệu: ${r.error || r.reason}`, r.reason !== 'manual'); }
    catch (e) { toastErr(e); } finally { setBusy(b => ({ ...b, [id]: false })); }
  };
  const groups = ['agent', 'chat', 'media', 'voice'];
  return (
    <div className="page">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ flex: 1 }}><h2>AI Monitor <HelpBtn id="monitor" /></h2><div className="sub">Hạn mức và credit lấy từ nguồn chính thức (CLI/API). NEXORA không tự tạo số liệu.</div></div>
        <button className="ghost" onClick={() => setAdding(true)}><Icon n="plus" s={14} />Thêm tài khoản</button>
        <button className="ghost" onClick={async () => { toast('Đang làm mới tất cả…'); await call('usage.refreshAll').catch(toastErr); toast('Đã làm mới'); }}><Icon n="refresh" s={14} />Làm mới tất cả</button>
      </div>
      {groups.map(g => {
        const list = accounts.filter(a => providers.find((p: any) => p.id === a.provider)?.kind === g);
        if (!list.length) return null;
        return (
          <div key={g}>
            <div className="section-h">{KIND_LABEL[g]} <span className="muted small">({list.length})</span></div>
            <div className="mgrid2">
              {list.map(a => {
                const p = providers.find((x: any) => x.id === a.provider); const st = usageStatus(a); const ws = a.usage.windows;
                const nc = needConnect(a, p); const last = ws.length ? Math.max(...ws.map((w: any) => w.fetchedAt)) : null;
                return (
                  <div className="mc" key={a.id}>
                    <div className="mc-top">
                      <ProvBadge p={a.provider} s={22} />
                      <div className="mc-id">
                        <div className="mc-name"><span className={`mc-dot ${st.tone}`} title={st.label} />{a.label}{a.is_default ? <span className="mc-tag">mặc định</span> : null}{a.grp === 'work' ? <span className="mc-tag work">công ty</span> : null}</div>
                        <div className="mc-sub" title={a.email || ''}>{[a.email, a.plan].filter(Boolean).join(' · ') || p?.name}</div>
                      </div>
                      {!nc && p?.adapter !== 'manual' && <button className="iconbtn mc-ib" title="Làm mới" disabled={busy[a.id]} onClick={() => refresh(a.id)}>{busy[a.id] ? <span className="spin-s" /> : <Icon n="refresh" s={13} />}</button>}
                      <button className="iconbtn mc-ib" title="Quản lý tài khoản" onClick={e => showMenu(e, [...accountMenu(a, p), { sep: true, label: '' }, ...ws.filter((w: any) => w.usedPercent != null).map((w: any) => ({ label: `Lịch sử ${w.label} (7 ngày)`, icon: 'monitor', onClick: () => call('usage.history', a.id, w.metric).then(h => setHist({ a, w, h })) }))])}><Icon n="dots" s={14} /></button>
                    </div>
                    {ws.length ? <div className="mc-bars">{ws.map((w: any) => <MiniBar key={w.metric} w={w} />)}</div>
                      : <div className="mc-empty">{p?.adapter === 'connector' && a.auth_state !== 'ok' ? (a.auth_state === 'not_installed' ? 'Chưa cài CLI của nền tảng này.' : 'Chưa kết nối.') : a.auth_state === 'logged_out' ? 'Cần đăng nhập để đọc hạn mức.' : p?.adapter === 'manual' ? 'Nền tảng này chưa có nguồn số liệu tự động.' : p?.adapter === 'elevenlabs-api' && !a.hasApiKey ? 'Chưa có API key.' : 'Chưa có dữ liệu — bấm ↻.'}</div>}
                    {nc && <div className="mc-act"><AccountActions a={a} p={p} compact /></div>}
                    {last && <div className="mc-foot">Đồng bộ {relTime(last)}</div>}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      {adding && <AddAccountModal onClose={() => setAdding(false)} />}
      {hist && <Modal title={`${hist.a.label} — ${hist.w.label} (7 ngày)`} onClose={() => setHist(null)} width={640}><Spark rows={hist.h} /><div className="muted small">Mỗi điểm là một lần đồng bộ (% đã dùng). Nguồn: {hist.w.source}.</div></Modal>}
    </div>
  );
}

/** Sign in / connect one account's credit source. Shared by AI Monitor cards and Cài đặt → Tài khoản. */
export async function connectAccount(a: any, p: any, opts: { external?: boolean } = {}) {
  // MCP platforms: OAuth in the default browser (Chrome) unless the user picks NEXORA's own window for a second account.
  if (p?.connectorType === 'mcp' && opts.external === undefined) opts = { external: true };
  if (p?.web) { await call('accounts.web', a.id, 'login'); toast(`Đã mở cửa sổ đăng nhập riêng cho "${a.label}" — đăng nhập xong NEXORA tự nhận.`); return; }
  if (p?.connectorType === 'mcp') toast(opts.external ? `Đã mở Chrome/trình duyệt mặc định — xác nhận kết nối ${p.name} (bấm Cho phép), rồi quay lại NEXORA. Muốn dùng tài khoản khác thì đổi tài khoản trên trang đó trước.` : `Đã mở cửa sổ đăng nhập riêng cho "${a.label}" — đăng nhập đúng tài khoản này rồi bấm Cho phép.`);
  const r = await call('accounts.connect', a.id, opts);
  if (r?.terminal) {
    toast(`Terminal đã mở lệnh đăng nhập (profile ${a.cliProfile}). Đăng nhập xong NEXORA tự nhận — hoặc bấm nút ↻ cạnh Đăng nhập.`);
    // Check every 5 s for 3 minutes; stops as soon as the CLI reports the account signed in.
    for (let i = 0; i < 36; i++) {
      await new Promise(res => setTimeout(res, 5000));
      const x = await call('usage.refresh', a.id).catch(() => null);
      if (x?.ok) { toast(`${a.label}: đã đăng nhập`); break; }
    }
  }
  else if (r?.warn) toast(r.warn, true);
  else if (r?.ok) toast(`${a.label}: đã kết nối`); else if (r) toast(`Không lấy được credit: ${r.error || r.reason}`, true);
}
export function AccountActions({ a, p, compact }: { a: any; p: any; compact?: boolean }) {
  const [busy, setBusy] = useState(false); const [manual, setManual] = useState(false);
  const run = async (f: () => Promise<any>) => { setBusy(true); try { await f(); } catch (e) { toastErr(e); } finally { setBusy(false); } };
  const refresh = () => run(async () => { const r = await call('usage.refresh', a.id); if (r && !r.ok) toast(r.reason === 'need_key' ? 'Cần nhập API key.' : r.reason === 'manual' ? 'Nền tảng này chưa có nguồn số liệu tự động.' : r.reason === 'need_connect' ? 'Chưa kết nối — bấm Kết nối.' : r.reason === 'not_installed' ? 'Chưa cài CLI của nền tảng này.' : r.reason === 'auth' ? 'Cần đăng nhập lại.' : `Không lấy được dữ liệu: ${r.error || r.reason}`, r.reason !== 'manual'); });
  const nc = needConnect(a, p);
  return <>
    {nc && <button className="btn-primary sm" disabled={busy} onClick={() => p?.adapter === 'elevenlabs-api' ? setManual(true) : run(() => p?.connectorType === 'cli' ? (connectAccount(a, p).catch(toastErr), new Promise(r => setTimeout(r, 1500))) : connectAccount(a, p))}><Icon n="plug" s={12} />{busy ? 'Đang chờ…' : p?.adapter === 'elevenlabs-api' ? 'Nhập API key' : p?.connectorType === 'cli' || p?.web ? 'Đăng nhập' : 'Kết nối'}</button>}
    {nc && p?.adapter === 'connector' && <button className="iconbtn" style={{ width: 26, height: 26 }} title="Kiểm tra lại đăng nhập" disabled={busy} onClick={() => run(async () => { const r = await call('usage.refresh', a.id); toast(r?.ok ? `${a.label}: đã kết nối` : r?.reason === 'not_installed' ? 'Chưa cài CLI của nền tảng này.' : 'Vẫn chưa đăng nhập — đăng nhập xong rồi bấm lại.', !r?.ok); })}><Icon n="refresh" s={13} /></button>}
    {p?.web && !nc && <button className="ghost sm" onClick={() => call('accounts.web', a.id, 'home').catch(toastErr)}><Icon n="ext" s={12} />Mở</button>}
    {p?.adapter !== 'manual' && !nc && <button className="ghost sm" disabled={busy} onClick={refresh}><Icon n="refresh" s={12} />{busy ? 'Đang đồng bộ…' : 'Refresh'}</button>}
    {p?.connectorType === 'mcp' && a.hasOauth && !compact && <button className="ghost sm" onClick={() => call('accounts.disconnect', a.id)}>Ngắt kết nối</button>}
    {manual && <ManualModal a={a} onClose={() => setManual(false)} />}
  </>;
}

export const needConnect = (a: any, p: any) => p?.web ? a.auth_state !== 'ok' : p?.adapter === 'elevenlabs-api' ? !a.hasApiKey : p?.adapter === 'connector' ? (p.connectorType === 'mcp' ? !a.hasOauth || a.auth_state === 'logged_out' || a.auth_state === 'expired' : a.auth_state === 'logged_out' || a.auth_state === 'expired') : false;

function Spark({ rows }: { rows: any[] }) {
  if (rows.length < 2) return <div className="muted">Chưa đủ dữ liệu lịch sử.</div>;
  const W = 580, H = 140; const t0 = rows[0].fetched_at, t1 = rows[rows.length - 1].fetched_at;
  const pts = rows.map(r => `${((r.fetched_at - t0) / Math.max(1, t1 - t0)) * W},${H - (r.used_percent / 100) * H}`).join(' ');
  return <svg width={W} height={H + 10} style={{ display: 'block', margin: '8px 0' }}><line x1="0" x2={W} y1={H} y2={H} stroke="var(--border2)" /><polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth="1.8" /></svg>;
}

function ManualModal({ a, onClose }: { a: any; onClose: () => void }) {
  // Only used for platforms whose official source needs an API key (ElevenLabs). Kept in macOS Keychain.
  const [key, setKey] = useState('');
  const save = async () => { if (key) await call('accounts.setApiKey', a.id, key).catch(toastErr); onClose(); };
  return (
    <Modal title={`API key — ${a.label}`} onClose={onClose}>
      <div className="field"><label>API key (lưu trong macOS Keychain, không ghi plaintext) {a.hasApiKey ? '— đã có' : ''}</label><input className="input" type="password" value={key} onChange={e => setKey(e.target.value)} placeholder={a.hasApiKey ? '•••••••• (để trống = giữ nguyên)' : 'xi-…'} /></div>
      <div className="acts"><button className="ghost" onClick={onClose}>Huỷ</button><button className="btn-primary" style={{ padding: '0 16px' }} onClick={save}>Lưu</button></div>
    </Modal>
  );
}

export function AddAccountModal({ onClose, provider }: { onClose: () => void; provider?: string }) {
  const providers = useStore(s => s.providers);
  const nameOf = (id: string) => providers.find((p: any) => p.id === id)?.name || '';
  const [perms, setP] = useState<string[]>(['nexo']);
  const [f, setF] = useState(() => ({ provider: provider || 'claude', label: nameOf(provider || 'claude') ? `${nameOf(provider || 'claude')} ` : '', grp: 'personal', color: '' }));
  const def = providers.find((p: any) => p.id === f.provider); const [newProv, setNewProv] = useState(false);
  // platform name is pre-filled; switching platform swaps just that prefix and keeps whatever was typed after it
  const pickProv = (id: string) => setF(x => { const o = nameOf(x.provider), n = nameOf(id); const rest = o && x.label.startsWith(o) ? x.label.slice(o.length) : x.label.trim() ? ` ${x.label.trim()}` : ' '; return { ...x, provider: id, label: n + rest }; });
  const create = async () => {
    try {
      const a = await call('accounts.create', { ...f, label: f.label.trim() && f.label.trim() !== def?.name ? f.label.trim() : `${def?.name} — ${f.grp === 'work' ? 'Công ty' : 'Cá nhân'}`, color: f.color || undefined });
      if (isAI(a)) setPerms(a.id, perms);
      onClose();
      // Platforms with an official source: start the sign-in right away (own window per account).
      if (def?.web) connectAccount(a, def).catch(toastErr);
      if (def?.adapter === 'connector') { const list = await call('accounts.list'); const na = list.find((x: any) => x.id === a.id) || a; connectAccount(na, def).catch(toastErr); }
      if (def?.adapter === 'claude-cli' || def?.adapter === 'codex-cli') {
        if (await call('dialog.confirm', 'Đăng nhập tài khoản mới?', `NEXORA tạo hồ sơ riêng tại:\n${a.config_dir}\nTerminal sẽ mở lệnh đăng nhập chính thức (${def.id === 'claude' ? 'claude auth login' : 'codex login'}) cho hồ sơ này. Tài khoản đang dùng không bị đăng xuất.`, 'Mở Terminal')) await call('accounts.openLogin', a.id);
      }
      if (def?.adapter === 'claude-cli' || def?.adapter === 'codex-cli') set({ page: 'settings' }); else set({ page: 'monitor' });
    } catch (e) { toastErr(e); }
  };
  return (
    <Modal title="Thêm tài khoản" onClose={onClose}>
      <div className="field"><label>Nền tảng</label><div style={{ display: 'flex', gap: 6 }}><select className="input" style={{ flex: 1 }} value={f.provider} onChange={e => pickProv(e.target.value)}>{providers.map((p: any) => <option key={p.id} value={p.id}>{p.name}{p.custom ? ' (tự thêm)' : ''}{p.dev ? ' — đang phát triển' : ''}</option>)}</select><button className="ghost sm" onClick={() => setNewProv(true)}><Icon n="plus" s={12} />Nền tảng mới</button></div></div>
      {newProv && <ProviderModal onClose={(id) => { setNewProv(false); if (id) pickProv(id); }} />}
      <div className="field"><label>Tên hiển thị</label><input className="input" autoFocus onFocus={e => { const el = e.currentTarget; requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length)); }} placeholder={`${def?.name} — Cá nhân`} value={f.label} onChange={e => setF({ ...f, label: e.target.value })} /></div>
      <div style={{ display: 'flex', gap: 10 }}>
        <div className="field" style={{ flex: 1 }}><label>Nhóm</label><div className="seg"><button className={f.grp === 'personal' ? 'on' : ''} onClick={() => setF({ ...f, grp: 'personal' })}>Cá nhân</button><button className={f.grp === 'work' ? 'on' : ''} onClick={() => setF({ ...f, grp: 'work' })}>Công ty</button></div></div>
        <div className="field"><label>Màu nhận diện</label><input type="color" value={f.color || def?.color || '#6b8cff'} onChange={e => setF({ ...f, color: e.target.value })} style={{ width: 60, height: 30, border: 0, background: 'none' }} /></div>
      </div>
      {(def?.adapter === 'claude-cli' || def?.adapter === 'codex-cli') && <div className="muted small">Hồ sơ CLI mới được cách ly bằng {def.id === 'claude' ? 'CLAUDE_CONFIG_DIR' : 'CODEX_HOME'} riêng (đăng nhập, lịch sử, MCP, plugin riêng). Kiểm tra cách ly ở Cài đặt → Tài khoản.</div>}
      {(def?.adapter === 'claude-cli' || def?.adapter === 'codex-cli') && <div className="field"><label>Cho phép NEXORA dùng tài khoản này để</label><PermList a={{}} value={perms} onChange={setP} /></div>}
      {def?.web && <div className="muted small">Bấm Thêm là mở cửa sổ đăng nhập riêng của tài khoản này (cookie riêng, không dùng chung với tài khoản khác hay trình duyệt). Bạn tự đăng nhập trên trang chính thức — NEXORA không thấy mật khẩu. Lưu ý: nút “Tiếp tục với Google” bị Google chặn trong cửa sổ ứng dụng — dùng email, Microsoft, Apple hoặc Discord. Credit vẫn nhập tay vì nền tảng chưa có API công khai.</div>}
      {def?.dev && <div className="cx-np-mail" style={{ borderColor: 'rgba(255,170,60,.35)', background: 'rgba(255,170,60,.08)' }}><b>Đang phát triển.</b> {def.dev}</div>}
      {def?.adapter === 'manual' && !def?.web && !def?.dev && <div className="muted small">Nền tảng này không có API/CLI chính thức để đọc credit — bạn nhập thủ công và mở nhanh website.</div>}
      {(def?.adapter === 'connector' || def?.adapter === 'elevenlabs-api') && <div className="muted small">Credit đọc tự động từ nguồn chính thức. {def.howto} {def?.connectorType === 'mcp' ? 'Bấm Thêm là Chrome/trình duyệt mặc định mở trang xác nhận của nền tảng — bạn chỉ cần bấm Cho phép (đăng nhập trên trang đó nếu chưa).' : 'Bấm Thêm là cửa sổ đăng nhập mở ngay. Mỗi tài khoản đăng nhập riêng, không dùng chung.'}</div>}
      <div className="acts"><button className="ghost" onClick={onClose}>Huỷ</button><button className="btn-primary" style={{ padding: '0 16px' }} onClick={create}>Thêm</button></div>
    </Modal>
  );
}

/** Add or edit a platform NEXORA doesn't know yet. Credits come from its official MCP server, or are typed in by hand. */
export function ProviderModal({ init, onClose }: { init?: any; onClose: (id?: string) => void }) {
  const [f, setF] = useState<any>(init || { name: '', kind: 'media', website: '', manage: '', type: 'manual', url: '', tool: '', leftPath: '', totalPath: '', planPath: '', unit: '', scope: '', color: '#9CA3AF' });
  const [adv, setAdv] = useState(!!(init?.tool || init?.leftPath)); const [test, setTest] = useState<string | null>(null);
  const inp = (k: string, label: string, ph = '') => <div className="field" style={{ flex: 1 }}><label>{label}</label><input className="input" placeholder={ph} value={f[k] || ''} onChange={e => setF({ ...f, [k]: e.target.value })} /></div>;
  const save = async () => { try { const r = await call('providers.saveCustom', f); await loadAccounts(); toast(`Đã lưu nền tảng ${r.name}`); onClose(r.id); } catch (e) { toastErr(e); } };
  const check = async () => { setTest('Đang kiểm tra…'); try { const r = await call('providers.testMcp', f.url); setTest(r.dcr ? `OK — đăng nhập qua ${r.issuer}. NEXORA kết nối được.` : `Máy chủ ${r.issuer} có OAuth nhưng không cho đăng ký ứng dụng tự động — NEXORA chưa kết nối được, hãy dùng Nhập thủ công.`); } catch (e: any) { setTest(`Không kết nối được: ${e.message}`); } };
  return (
    <Modal title={init ? `Sửa nền tảng — ${init.name}` : 'Thêm nền tảng mới'} onClose={() => onClose()} width={560}>
      <div style={{ display: 'flex', gap: 8 }}>{inp('name', 'Tên nền tảng', 'vd. Runway, HeyGen, Pika…')}
        <div className="field"><label>Loại</label><select className="input" value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}><option value="media">Video & Ảnh</option><option value="voice">Giọng & Nhạc</option><option value="chat">AI Chat</option></select></div>
        <div className="field"><label>Màu</label><input type="color" value={f.color || '#9CA3AF'} onChange={e => setF({ ...f, color: e.target.value })} style={{ width: 50, height: 30, border: 0, background: 'none' }} /></div></div>
      <div style={{ display: 'flex', gap: 8 }}>{inp('website', 'Website', 'https://…')}{inp('manage', 'Trang gói / credit (tuỳ chọn)', 'https://…/billing')}</div>
      <div className="field"><label>Lấy số credit bằng cách</label><div className="seg"><button className={f.type === 'manual' ? 'on' : ''} onClick={() => setF({ ...f, type: 'manual' })}>Nhập thủ công</button><button className={f.type === 'mcp' ? 'on' : ''} onClick={() => setF({ ...f, type: 'mcp' })}>MCP chính thức (đăng nhập)</button></div></div>
      {f.type === 'manual' && <div className="muted small">Nền tảng chưa có nguồn chính thức: bạn tự nhập credit còn lại, ngày gia hạn trên thẻ ở Trang chủ. NEXORA không tự đoán số.</div>}
      {f.type === 'mcp' && <>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>{inp('url', 'Địa chỉ MCP của nền tảng', 'https://…/mcp')}<button className="ghost sm" style={{ marginBottom: 10 }} disabled={!f.url} onClick={check}>Kiểm tra</button></div>
        {test && <div className="muted small" style={{ marginBottom: 8 }}>{test}</div>}
        <div className="muted small" style={{ marginBottom: 8 }}>Địa chỉ này thường có trong trang hướng dẫn "MCP" / "Connect to Claude" của nền tảng. NEXORA tự tìm công cụ đọc credit và ô số liệu; chỉ gọi công cụ chỉ-đọc, không tạo ảnh/video.</div>
        <div className="row muted small" style={{ cursor: 'pointer', padding: 0 }} onClick={() => setAdv(!adv)}><Icon n={adv ? 'chevD' : 'chevR'} s={12} />Nâng cao (khi tự tìm không đúng)</div>
        {adv && <>
          <div style={{ display: 'flex', gap: 8 }}>{inp('tool', 'Tên công cụ đọc credit', 'vd. get_credits')}{inp('scope', 'Scope OAuth', 'để trống = mặc định')}</div>
          <div style={{ display: 'flex', gap: 8 }}>{inp('leftPath', 'Ô credit còn lại', 'vd. data.remaining')}{inp('totalPath', 'Ô tổng credit', 'vd. data.total')}</div>
          <div style={{ display: 'flex', gap: 8 }}>{inp('planPath', 'Ô tên gói', 'vd. plan.name')}{inp('unit', 'Đơn vị', 'credit')}</div>
        </>}
      </>}
      <div className="acts">{init && <button className="ghost danger" onClick={() => call('providers.removeCustom', init.id).then(() => loadAccounts()).then(() => onClose()).catch(toastErr)}>Xoá nền tảng</button>}<button className="ghost" onClick={() => onClose()}>Huỷ</button><button className="btn-primary" style={{ padding: '0 16px' }} onClick={save}>Lưu</button></div>
    </Modal>
  );
}

/** One thin row per limit: label · bar of what is LEFT · "còn X%" · time to reset. Hover shows used % and the source. */
function MiniBar({ w }: { w: any }) {
  if (w.usedPercent == null) {
    const left = w.total != null ? (w.used != null ? w.total - w.used : w.total) : null; const pct = left != null && w.total ? (left / w.total) * 100 : null;
    return <div className="mb" title={`Nguồn: ${w.source} · cập nhật ${fmtDate(w.fetchedAt)}`}><span className="mb-l">{w.label}</span><span className="mb-bar">{pct != null && <i className={tone(pct)} style={{ width: `${pct}%` }} />}</span><b className="mb-v">{left != null ? Math.round(left).toLocaleString('vi-VN') : '—'}</b><span className="mb-r">{w.unit || ''}</span></div>;
  }
  const rem = Math.max(0, Math.min(100, 100 - Number(w.usedPercent)));
  const short = (w.label || '').replace('Phiên ', '').replace('Hạn mức ', '');
  return (
    <div className="mb" style={w.stale ? { opacity: .6 } : undefined} title={`Còn ${rem.toFixed(0)}% · đã dùng ${Number(w.usedPercent).toFixed(1)}%${w.resetsAt ? ` · làm mới ${resetWhen(w.resetsAt)}` : ''} · nguồn ${w.source}${w.stale ? ' · số liệu cũ' : ''}`}>
      <span className="mb-l">{short}</span>
      <span className="mb-bar"><i className={tone(rem)} style={{ width: `${rem}%` }} /></span>
      <b className={`mb-v ${tone(rem)}`}>{rem.toFixed(0)}%</b>
      <span className="mb-r">{w.resetsAt ? `↻ ${shortDur(w.resetsAt)}` : ''}</span>
    </div>
  );
}
const tone = (rem: number) => (rem < 15 ? 'err' : rem < 40 ? 'warn' : 'ok');

/** In-app account management (Monitor cards and Settings → Tài khoản). */
/** Another Claude/Codex profile signed in to the same login (same email + same plan) — not an independent account. */
export function dupOf(a: any, all: any[]): any | null {
  if ((a.provider !== 'claude' && a.provider !== 'codex') || a.auth_state !== 'ok' || !a.email) return null;
  const k = `${String(a.email).toLowerCase()}|${String(a.plan || '').toLowerCase()}`;
  return all.find(b => b.id !== a.id && b.provider === a.provider && b.auth_state === 'ok' && b.email && `${String(b.email).toLowerCase()}|${String(b.plan || '').toLowerCase()}` === k) || null;
}
/** Re-run the official login for this profile so the user can sign in to a different account (done by the user in Terminal). */
export function switchLogin(a: any) {
  const shared = a.is_system || !a.config_dir;
  const msg = `Đổi tài khoản cho "${a.label}"?\n\nNEXORA mở Terminal chạy lệnh đăng nhập chính thức của ${a.provider === 'claude' ? 'Claude Code' : 'Codex'} cho riêng hồ sơ này. Bạn tự chọn đúng tài khoản trên trình duyệt; đăng nhập mới sẽ thay đăng nhập cũ của hồ sơ này.`
    + (shared ? `\n\nLưu ý: đây là hồ sơ mặc định (${a.provider === 'claude' ? '~/.claude' : '~/.codex'}), dùng chung với ${a.provider === 'claude' ? 'Claude Code' : 'Codex'} bạn chạy ngoài Terminal — đổi ở đây thì bên đó cũng đổi theo.` : '')
    + `\n\nXong bấm "Kiểm tra" để NEXORA đọc lại email / gói.`;
  if (confirm(msg)) call('accounts.openLogin', a.id).catch(toastErr);
}
export function accountMenu(a: any, p: any, o: { editProvider?: () => void } = {}): any[] {
  return [
    { label: 'Quản lý tài khoản', header: true },
    { label: 'Đổi tên', icon: 'edit', onClick: async () => { const v = await askText('Tên tài khoản', a.label); if (v) call('accounts.update', a.id, { label: v }).catch(toastErr); } },
    { label: a.grp === 'work' ? 'Chuyển sang Cá nhân' : 'Chuyển sang Công ty', icon: 'user', onClick: () => call('accounts.update', a.id, { grp: a.grp === 'work' ? 'personal' : 'work' }).catch(toastErr) },
    ...(a.is_default ? [] : [{ label: 'Đặt làm mặc định', icon: 'check', onClick: () => call('accounts.setDefault', a.id).catch(toastErr) }]),
    ...(isAI(a) ? [{ label: 'Quyền sử dụng…', icon: 'check', onClick: () => openPerms(a.id) }] : []),
    { label: 'Đổi màu…', onClick: async () => { const v = await askText('Màu (hex)', a.color || '#6b8cff'); if (v) call('accounts.update', a.id, { color: v }).catch(toastErr); } },
    ...((a.provider === 'claude' || a.provider === 'codex') ? [
      { label: 'Kiểm tra đăng nhập', icon: 'refresh', onClick: () => call('accounts.checkAuth', a.id).then((r: any) => toast(`${r.label}: ${r.auth_state === 'ok' ? 'đã đăng nhập' : r.auth_state}`)).catch(toastErr) },
      ...(a.auth_state === 'not_installed' ? [] : a.auth_state === 'ok' ? [{ label: 'Đổi tài khoản (đăng nhập tài khoản khác)…', icon: 'user', onClick: () => switchLogin(a) }] : [{ label: 'Đăng nhập lại', icon: 'user', onClick: () => call('accounts.openLogin', a.id).catch(toastErr) }]),
    ] : []),
    ...(p?.web ? [
      { label: `Mở ${p.name} bằng tài khoản này`, icon: 'ext', onClick: () => call('accounts.web', a.id, 'home').catch(toastErr) },
      { label: 'Kiểm tra đăng nhập', icon: 'refresh', onClick: () => call('accounts.checkAuth', a.id).then((r: any) => toast(`${r.label}: ${r.auth_state === 'ok' ? `đã đăng nhập${r.email ? ` (${r.email})` : ''}` : 'chưa đăng nhập'}`)).catch(toastErr) },
      ...(a.auth_state === 'ok' ? [{ label: 'Đăng xuất tài khoản này (chỉ trong NEXORA)', onClick: () => call('accounts.webLogout', a.id).then(() => toast('Đã đăng xuất')).catch(toastErr) }] : []),
    ] : []),
    ...(p?.dev ? [{ label: `Mở ${p.name} trên trình duyệt`, icon: 'ext', onClick: () => call('shell.openExternal', p.website) }] : []),
    ...(p?.connectorType === 'mcp' ? [
      { label: `Mở ${p.name} trên trình duyệt`, icon: 'ext', onClick: () => call('shell.openExternal', p.website) },
      { label: a.hasOauth ? 'Kết nối lại qua Chrome' : 'Kết nối qua Chrome', icon: 'plug', onClick: () => connectAccount(a, p, { external: true }).catch(toastErr) },
      { label: 'Kết nối trong cửa sổ riêng của NEXORA (khi cần tài khoản khác với Chrome)', icon: 'user', onClick: () => connectAccount(a, p, { external: false }).catch(toastErr) },
    ] : []),
    ...(p?.connectorType === 'mcp' && a.hasOauth ? [{ label: 'Ngắt kết nối (xoá đăng nhập của tài khoản này)', onClick: () => call('accounts.disconnect', a.id) }] : []),
    ...(p?.adapter === 'elevenlabs-api' && a.hasApiKey ? [{ label: 'Thu hồi API key', onClick: () => call('accounts.setApiKey', a.id, null) }] : []),
    ...(p?.custom && o.editProvider ? [{ label: `Sửa nền tảng ${p.name}…`, icon: 'edit', onClick: o.editProvider }] : []),
    ...(a.config_dir_effective ? [{ label: 'Chép đường dẫn hồ sơ', icon: 'copy', onClick: () => call('clipboard.write', a.config_dir_effective) }] : []),
    ...(a.is_system ? [] : [{ sep: true, label: '' }, { label: 'Xoá khỏi NEXORA', icon: 'trash', danger: true, onClick: async () => {
      if (!(await call('dialog.confirm', `Xoá "${a.label}" khỏi NEXORA?`, 'Lịch sử và số liệu hạn mức của tài khoản này trong NEXORA sẽ bị xoá. Thông tin đăng nhập của CLI và thư mục hồ sơ vẫn giữ nguyên.', 'Xoá'))) return;
      call('accounts.remove', a.id, false).then(() => toast('Đã xoá')).catch(toastErr);
    } }]),
  ];
}

/** ↻ + ··· for one account card on Home (replaces the old AI Monitor page): refresh, manage, 7-day history. */
export function AccMenu({ a }: { a: any }) {
  const providers = useStore(s => s.providers); const p = providers.find((x: any) => x.id === a.provider);
  const [busy, setBusy] = useState(false); const [hist, setHist] = useState<any>(null);
  const nc = needConnect(a, p); const ws = a.usage?.windows || [];
  const refresh = async () => {
    setBusy(true);
    try { const r = await call('usage.refresh', a.id); if (r && !r.ok) toast(r.reason === 'need_key' ? 'Cần nhập API key (Keychain) để đồng bộ.' : r.reason === 'manual' ? 'Nền tảng này chưa có nguồn số liệu tự động.' : r.reason === 'need_connect' ? 'Chưa kết nối — bấm Kết nối.' : r.reason === 'not_installed' ? 'Chưa cài CLI của nền tảng này.' : r.reason === 'auth' ? 'Cần xác thực lại.' : `Không lấy được dữ liệu: ${r.error || r.reason}`, r.reason !== 'manual'); }
    catch (e) { toastErr(e); } finally { setBusy(false); }
  };
  return <span className="accmenu" onClick={e => e.stopPropagation()}>
    {!nc && p?.adapter !== 'manual' && <button className="iconbtn sm" title="Làm mới" disabled={busy} onClick={refresh}>{busy ? <span className="spin-s" /> : <Icon n="refresh" s={13} />}</button>}
    <button className="iconbtn sm" title="Tuỳ chỉnh theo dõi" onClick={e => showMenu(e, [
      ...(nc ? [{ label: p?.adapter === 'elevenlabs-api' ? 'Nhập API key' : p?.connectorType === 'cli' || p?.web ? 'Đăng nhập' : 'Kết nối', icon: 'plug', onClick: () => connectAccount(a, p).catch(toastErr) }] : []),
      ...ws.filter((w: any) => w.usedPercent != null).map((w: any) => ({ label: `Lịch sử ${w.label} (7 ngày)`, icon: 'monitor', onClick: () => call('usage.history', a.id, w.metric).then(h => setHist({ w, h })) })),
      ...(ws.length ? [{ sep: true, label: '' }] : []),
      ...accountMenu(a, p),
    ])}><Icon n="dots" s={14} /></button>
    {hist && <Modal title={`${a.label} — ${hist.w.label} (7 ngày)`} onClose={() => setHist(null)} width={640}><Spark rows={hist.h} /><div className="muted small">Mỗi điểm là một lần đồng bộ (% đã dùng). Nguồn: {hist.w.source}.</div></Modal>}
  </span>;
}

// ---------- per-account permissions ----------
let permsFn: ((id: string) => void) | null = null;
export const openPerms = (id: string) => permsFn?.(id);
export function PermList({ a, value, onChange }: { a: any; value: string[]; onChange: (v: string[]) => void }) {
  const all = !!a?.is_default;
  return <div className="perm-list">
    {PERMS.map(p => <label key={p.id} className={`perm-i ${all ? 'dis' : ''}`}><input type="checkbox" disabled={all} checked={all || value.includes(p.id)} onChange={e => onChange(e.target.checked ? [...value, p.id] : value.filter(x => x !== p.id))} />
      <span><b>{p.label}</b><small>{p.hint}</small></span></label>)}
    {all && <div className="muted small">Đây là tài khoản <b>mặc định</b> — tự có mọi quyền.</div>}
  </div>;
}
export function PermsHost() {
  const [id, setId] = useState<string | null>(null); permsFn = setId;
  const accs = useStore(s => s.accounts); const ui = useStore(s => s.ui);
  const a = id ? accs.find((x: any) => x.id === id) : null; void accountById;
  const [v, setV] = useState<string[]>([]);
  useEffect(() => { if (a) setV(PERMS.map(p => p.id).filter(p => can(a, p as any))); }, [id]);
  if (!a) return null; void ui;
  return <Modal title={`Quyền sử dụng — ${a.label}`} onClose={() => setId(null)} width={460}>
    <div className="muted small" style={{ marginBottom: 10, lineHeight: 1.5 }}>Chọn NEXORA được dùng tài khoản này vào việc gì. Bỏ tích thì tài khoản không xuất hiện ở việc đó (vẫn dùng chat bình thường).</div>
    <PermList a={a} value={v} onChange={setV} />
    <div className="acts"><button className="ghost" onClick={() => setId(null)}>Huỷ</button><button className="btn-primary" style={{ padding: '0 16px' }} disabled={!!a.is_default} onClick={() => { setPerms(a.id, v); toast(`Đã lưu quyền cho “${a.label}”`); setId(null); }}>Lưu</button></div>
  </Modal>;
}
