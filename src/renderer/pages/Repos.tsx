// "Kho tool GitHub": hand-picked GitHub topics (Claude Code, MCP, agents, video, voice, SEO…) pulled live from the
// GitHub API. Each repo can be read in place (README), saved, asked about, or installed by the AI — installing
// always opens a chat in "ask before acting" mode, so nothing runs without the user's OK.
import { useEffect, useMemo, useRef, useState } from 'react';
import { call } from '../api';
import { useStore, set, loadConvs, openConv, sendMsg, activeAccountId } from '../state';
import { Icon, ProvBadge } from '../components/Icon';
import { toast, toastErr, relTime, Modal } from '../components/ui';
import { Markdown } from '../components/Markdown';

type Repo = { full: string; name: string; owner: string; avatar: string; desc: string; url: string; home: string | null; lang: string | null; stars: number; forks: number; topics: string[]; pushed: number; created: number; license: string | null; delta: number | null; deltaHours: number | null };

const CATS: { id: string; label: string; icon: string; hint: string; install?: boolean }[] = [
  { id: 'claude', label: 'Claude Code & Skills', icon: 'claude', hint: 'Skill, plugin, công cụ chạy kèm Claude Code', install: true },
  { id: 'mcp', label: 'MCP server', icon: 'plug', hint: 'Cổng nối để AI dùng app khác (Figma, Notion, trình duyệt…)', install: true },
  { id: 'agents', label: 'Agent AI', icon: 'cpu', hint: 'Khung chạy nhiều agent làm việc tự động' },
  { id: 'video', label: 'Tạo video', icon: 'play', hint: 'Gen video, chỉnh video bằng AI' },
  { id: 'voice', label: 'Giọng nói', icon: 'mic', hint: 'Đọc văn bản, clone giọng, lồng tiếng' },
  { id: 'image', label: 'Tạo ảnh', icon: 'image', hint: 'Gen ảnh, sửa ảnh, xoá nền' },
  { id: 'auto', label: 'Tự động hoá', icon: 'branch', hint: 'Workflow, n8n, nối các app với nhau' },
  { id: 'seo', label: 'SEO', icon: 'search', hint: 'Nghiên cứu từ khoá, audit web, viết bài' },
  { id: 'ecom', label: 'Bán hàng', icon: 'layers', hint: 'Shop, thương mại điện tử' },
  { id: 'new', label: 'AI mới nổi (30 ngày)', icon: 'sparkle', hint: 'Repo AI mới tạo trong 30 ngày, nhiều sao nhất' },
];
const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : String(n));

function useSaved() {
  const [saved, setSaved] = useState<Repo[]>([]);
  useEffect(() => { call('settings.get', 'repos.saved', []).then(v => setSaved(v || [])); }, []);
  const toggle = async (r: Repo) => {
    const next = saved.some(x => x.full === r.full) ? saved.filter(x => x.full !== r.full) : [r, ...saved];
    setSaved(next); await call('settings.set', 'repos.saved', next);
  };
  return { saved, toggle, has: (r: Repo) => saved.some(x => x.full === r.full) };
}

async function openChatWith(acc: any, title: string, text: string) {
  const c = await call('convs.create', { provider: acc.provider, accountId: acc.id, permissionMode: acc.provider === 'claude' ? 'default' : undefined });
  await call('convs.rename', c.id, title).catch(() => {});
  await loadConvs(); await openConv(c.id); set({ page: 'chat' });
  await sendMsg(c.id, text);
}
const left = (a: any, m: string) => { const w = (a.usage?.windows || []).find((x: any) => x.metric === m && !x.stale); return w?.usedPercent != null ? Math.max(0, 100 - w.usedPercent) : null; };

/** Pick which account runs it — personal and work accounts never mix, so this is always asked. */
function AccountPick({ r, kind, onClose }: { r: Repo; kind: 'ask' | 'install'; onClose: () => void }) {
  const accounts: any[] = useStore(s => s.accounts).filter((a: any) => a.provider === 'claude' || a.provider === 'codex');
  // preselect: the active Claude account if it still has quota, else whichever signed-in account has the most left
  const room = (a: any) => Math.min(left(a, 'five_hour') ?? 100, left(a, 'seven_day') ?? 100);
  const [id, setId] = useState<string>(() => {
    const ok = accounts.filter(a => a.auth_state === 'ok');
    const act = ok.find(a => a.id === activeAccountId('claude'));
    if (act && room(act) >= 10) return act.id;
    return [...ok].sort((x, y) => room(y) - room(x))[0]?.id || accounts[0]?.id || '';
  });
  const [busy, setBusy] = useState(false);
  const acc = accounts.find(a => a.id === id);
  const go = async () => {
    if (!acc) return; setBusy(true);
    const cli = acc.provider === 'codex' ? 'Codex' : 'Claude Code';
    const how = acc.provider === 'codex' ? 'MCP thì "codex mcp add …"; skill thì đặt vào thư mục skills của hồ sơ Codex này' : 'MCP thì "claude mcp add …", skill thì đặt vào thư mục skills của tài khoản này, plugin thì "claude plugin install …"';
    try {
      if (kind === 'ask') await openChatWith(acc, `🔎 ${r.name}`, `Đọc repo GitHub ${r.url} (README, cách cài, yêu cầu hệ thống). Tóm tắt ngắn bằng tiếng Việt: nó làm được gì, có hợp với việc của tôi (làm video, content, bán hàng, SEO) không, ưu nhược điểm, rủi ro bảo mật/chi phí, và cách cài trên macOS. CHƯA cài hay chạy gì cả.`);
      else await openChatWith(acc, `⬇ Cài ${r.name}`, `Cài ${r.url} để tôi dùng được trong ${cli} trên máy này, chỉ cho tài khoản/hồ sơ đang dùng ở cuộc trò chuyện này.\n1. Đọc README trước, nói rõ nó là MCP server, skill, plugin hay app độc lập, cần gì (Node/Python/API key…).\n2. Dùng đúng cách chính thức: ${how}. Không sửa tay file cấu hình, không đụng tài khoản khác.\n3. Nếu cần API key hay đăng nhập, dừng lại và hướng dẫn tôi tự làm — không tự điền.\n4. Cài xong kiểm tra nó chạy, rồi cho tôi một ví dụ câu lệnh để dùng thử.`);
      onClose();
    } catch (e) { toastErr(e); setBusy(false); }
  };
  return (
    <Modal title={kind === 'ask' ? 'Hỏi AI bằng tài khoản nào?' : 'Cài cho tài khoản nào?'} onClose={onClose} width={520}>
      <div className="muted small" style={{ marginBottom: 10 }}>{kind === 'install' ? <>Tool chỉ được cài vào <b>hồ sơ của tài khoản bạn chọn</b> — tài khoản khác không bị đụng. Claude sẽ xin phép bạn trước mỗi lệnh; gặp API key thì dừng để bạn tự nhập.</> : 'AI chỉ đọc repo và tóm tắt, chưa cài gì. Có tốn một ít hạn mức của tài khoản được chọn.'}</div>
      <div className="ap-list">
        {accounts.map(a => { const r5 = left(a, 'five_hour'), r7 = left(a, 'seven_day'); const off = a.auth_state !== 'ok'; return (
          <label key={a.id} className={`ap-row ${id === a.id ? 'on' : ''} ${off ? 'off' : ''}`}>
            <input type="radio" checked={id === a.id} disabled={off} onChange={() => setId(a.id)} />
            <ProvBadge p={a.provider} s={20} />
            <span className="ap-id"><b className="notr">{a.label}</b><small className="notr">{a.email || ''}</small></span>
            <span className={`ap-tag ${a.grp === 'work' ? 'work' : ''}`}>{a.grp === 'work' ? 'Công ty' : 'Cá nhân'}</span>
            <span className="ap-q">{off ? 'Chưa đăng nhập' : <>5 giờ <b className={r5 != null && r5 < 15 ? 'err' : ''}>{r5 != null ? `${r5.toFixed(0)}%` : '—'}</b> · tuần <b className={r7 != null && r7 < 15 ? 'err' : ''}>{r7 != null ? `${r7.toFixed(0)}%` : '—'}</b></>}</span>
          </label>); })}
        {!accounts.length && <div className="muted">Chưa có tài khoản Claude/Codex — thêm ở Cài đặt → Tài khoản.</div>}
      </div>
      <div className="acts"><button className="ghost" onClick={onClose}>Huỷ</button><button className="btn-primary" style={{ padding: '0 16px' }} disabled={!acc || busy} onClick={go}>{busy ? 'Đang mở…' : kind === 'ask' ? 'Mở chat hỏi AI' : 'Mở chat cài đặt'}</button></div>
    </Modal>
  );
}

export function ReposPage() {
  const [cat, setCat] = useState('claude');
  const [mode, setMode] = useState<'rising' | 'top'>('rising');
  const [items, setItems] = useState<Repo[]>([]);
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [term, setTerm] = useState('');
  const [sel, setSel] = useState<Repo | null>(null);
  const [md, setMd] = useState<{ full: string; text: string } | null>(null);
  const { saved, toggle, has } = useSaved();
  const showSaved = cat === 'saved';

  // Remember each list we already showed so switching Đang lên/Nổi bật or categories is instant; ignore answers to
  // requests the user has already clicked away from.
  const memo = useRef(new Map<string, { items: Repo[]; at: number }>()); const reqId = useRef(0);
  const load = async (force = false) => {
    if (showSaved) return;
    const key = `${cat}.${mode}`; const my = ++reqId.current; const m = memo.current.get(key);
    if (!force) { setItems(m?.items || []); setAt(m?.at || 0); }
    setBusy(true); setErr('');
    try { const r = await call('repos.fetch', cat, mode, force); if (my !== reqId.current) return; memo.current.set(key, { items: r.items, at: r.at }); setItems(r.items); setAt(r.at); }
    catch (e: any) { if (my === reqId.current) setErr(String(e?.message || e).replace(/^Error.*?: /, '')); }
    finally { if (my === reqId.current) setBusy(false); }
  };
  useEffect(() => { setSel(null); load(); }, [cat, mode]);
  // keep the list current while the page stays open (main caches 6 h, so this only refetches when that expires)
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) load(); }, 31 * 60_000); return () => clearInterval(t); }, [cat, mode, showSaved]);
  useEffect(() => {
    if (!sel || md?.full === sel.full) return;
    setMd(null);
    call('repos.readme', sel.full).then(t => setMd({ full: sel.full, text: t })).catch(() => setMd({ full: sel.full, text: '_Không đọc được README._' }));
  }, [sel?.full]);

  const list = useMemo(() => {
    const src = showSaved ? saved : items;
    const t = term.trim().toLowerCase();
    return t ? src.filter(r => `${r.full} ${r.desc} ${r.topics.join(' ')}`.toLowerCase().includes(t)) : src;
  }, [items, saved, term, showSaved]);
  const c = CATS.find(x => x.id === cat);
  const canInstall = (r: Repo) => !!(c?.install || r.topics.some(t => /mcp|claude|skill/.test(t)));

  const [pick, setPick] = useState<{ r: Repo; kind: 'ask' | 'install' } | null>(null);
  const ask = (r: Repo) => setPick({ r, kind: 'ask' });
  const install = (r: Repo) => setPick({ r, kind: 'install' });

  return (
    <div className="rp-page">
      <aside className="rp-cats">
        <div className="rp-lh"><b>Kho tool GitHub</b></div>
        {CATS.map(x => <button key={x.id} className={`rp-cat ${cat === x.id ? 'on' : ''}`} title={x.hint} onClick={() => setCat(x.id)}><Icon n={x.icon} s={14} /><span>{x.label}</span></button>)}
        <div className="rp-sep" />
        <button className={`rp-cat ${showSaved ? 'on' : ''}`} onClick={() => setCat('saved')}><Icon n="star" s={14} /><span>Đã lưu</span>{saved.length > 0 && <small className="rp-n">{saved.length}</small>}</button>
        <span className="spacer" />
        <div className="muted small rp-src">Lấy trực tiếp từ GitHub, không cần đăng nhập. "+sao" chỉ hiện khi app đã ghi nhận số sao từ hôm trước.</div>
      </aside>
      <section className="rp-main">
        <div className="rp-head">
          <div><h2>{showSaved ? 'Repo đã lưu' : c?.label}</h2><span className="muted small">{showSaved ? 'Bấm ★ ở repo bất kỳ để lưu vào đây.' : c?.hint}</span></div>
          <span className="spacer" />
          {!showSaved && <div className="seg">{([['rising', 'Đang lên'], ['top', 'Nổi bật']] as const).map(([k, l]) => <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{l}</button>)}</div>}
          {!showSaved && <button className="iconbtn" title={busy ? 'Đang tải…' : 'Tải lại từ GitHub'} disabled={busy} onClick={() => load(true)}><Icon n="refresh" s={14} style={busy ? { animation: 'spin .9s linear infinite' } : undefined} /></button>}
        </div>
        <div className="rp-bar"><Icon n="search" s={14} /><input className="input" placeholder="Lọc theo tên, mô tả, topic…" value={term} onChange={e => setTerm(e.target.value)} />{!showSaved && (busy ? <span className="rp-busy"><i className="rp-spin" />Đang tải từ GitHub…</span> : at > 0 && <span className="muted small">cập nhật {relTime(at)}</span>)}</div>
        {busy && !showSaved && <div className="rp-progress"><i /></div>}
        {err && <div className="rp-err"><Icon n="info" s={14} /> {err}</div>}
        {busy && !items.length && !showSaved && <div className="rp-skel">{Array.from({ length: 7 }).map((_, i) => <div key={i} className="rp-skel-row"><i className="a" /><div><i className="b" /><i className="c" /><i className="d" /></div><i className="e" /></div>)}</div>}
        {!busy && !err && list.length === 0 && <div className="muted rp-load">{showSaved ? 'Chưa lưu repo nào.' : 'Không có repo phù hợp.'}</div>}
        <div className={`rp-list ${busy && items.length ? 'rp-dim' : ''}`}>
          {list.map((r, i) => <div key={r.full} className={`rp-row ${sel?.full === r.full ? 'on' : ''}`} onClick={() => setSel(r)}>
            <span className="rp-rank">{i + 1}</span>
            <img className="rp-av" src={r.avatar + (r.avatar.includes('?') ? '&' : '?') + 's=64'} alt="" />
            <div className="rp-body notr">
              <div className="rp-t"><span className="muted">{r.owner}/</span><b>{r.name}</b>{r.lang && <span className="rp-lang">{r.lang}</span>}</div>
              <div className="rp-d">{r.desc || '—'}</div>
              {r.topics.length > 0 && <div className="rp-tags">{r.topics.slice(0, 4).map(t => <span key={t}>{t}</span>)}</div>}
            </div>
            <div className="rp-stat">
              <b><Icon n="star" s={12} /> {fmt(r.stars)}</b>
              {r.delta != null && r.delta > 0 ? <span className="rp-up" title={`Tăng trong ${r.deltaHours} giờ qua`}>+{fmt(r.delta)}</span> : <span className="muted small">{relTime(r.pushed)}</span>}
            </div>
            <button className={`iconbtn sm ${has(r) ? 'on' : ''}`} title={has(r) ? 'Bỏ lưu' : 'Lưu'} onClick={e => { e.stopPropagation(); toggle(r); }}><Icon n="star" s={14} c={has(r) ? 'var(--warn, #f5b301)' : undefined} /></button>
          </div>)}
        </div>
      </section>
      {sel && <aside className="rp-detail">
        <div className="rp-dh">
          <img className="rp-av lg" src={sel.avatar + (sel.avatar.includes('?') ? '&' : '?') + 's=96'} alt="" />
          <div className="notr" style={{ flex: 1, minWidth: 0 }}><div className="muted small">{sel.owner}</div><b className="rp-dn">{sel.name}</b></div>
          <button className="iconbtn sm" onClick={() => setSel(null)}><Icon n="x" s={13} /></button>
        </div>
        <div className="rp-meta"><span><Icon n="star" s={12} /> {sel.stars.toLocaleString()}</span><span>⑂ {sel.forks.toLocaleString()}</span>{sel.license && <span>{sel.license}</span>}<span>cập nhật {relTime(sel.pushed)}</span></div>
        <div className="rp-acts">
          <button className="btn-primary" onClick={() => ask(sel)}><Icon n="chat" s={14} /> Hỏi AI repo này</button>
          {canInstall(sel) && <button className="ghost" onClick={() => install(sel)}><Icon n="plug" s={14} /> Cài cho AI</button>}
          <button className="ghost" onClick={() => call('shell.openExternal', sel.url)}><Icon n="ext" s={14} /> GitHub</button>
          <button className="ghost" onClick={() => { call('clipboard.write', `git clone ${sel.url}.git`); toast('Đã chép lệnh git clone'); }}><Icon n="copy" s={14} /></button>
        </div>
        <div className="muted small rp-why">{canInstall(sel) ? '"Cài cho AI" mở chat ở chế độ hỏi trước: AI đọc README, xin phép từng lệnh, gặp API key thì dừng để bạn tự nhập.' : '"Hỏi AI" mở chat để AI đọc repo và nói nó có hợp việc của bạn không — chưa cài gì.'}</div>
        <div className="rp-readme">{md?.full === sel.full ? <Markdown text={md.text} /> : <div className="muted small">Đang tải README…</div>}</div>
      </aside>}
      {pick && <AccountPick r={pick.r} kind={pick.kind} onClose={() => setPick(null)} />}
    </div>
  );
}
