// Live run map beside the chat: every turn the agent takes is drawn as a flow of the apps it actually called
// (Kling, ElevenLabs, browser, terminal…), built only from the real tool events of the conversation. The node
// that is working glows, finished ones turn green, an approval gate shows in amber with Allow / Deny.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { HelpBtn } from './Help';
import type { ChatItem, ApprovalRequest } from '../../shared/types';
import { call, fileUrl } from '../api';
import { useStore, type ConvData } from '../state';
import { Icon, ProvBadge } from './Icon';
import { askText, toast, toastErr } from './ui';
import { openFile, closeFile } from './FilePane';
import { saveWorkflow } from '../pages/Workflows';

// ---- open/closed per conversation (same pattern as the file pane) ----
const open: Record<string, boolean> = {};
const subs = new Set<() => void>(); let ver = 0;
const bump = () => { ver++; subs.forEach(f => f()); };
export const useFlowOpen = (cid: string | null) => { useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => ver); return !!(cid && open[cid]); };
export const hasFlow = (cid: string) => !!open[cid];
export const flowAuto = () => localStorage.getItem('flowAuto') !== '0';
export function openFlow(cid: string) { if (open[cid]) return; open[cid] = true; closeFile(cid); bump(); }
export function closeFlow(cid: string) { if (!open[cid]) return; open[cid] = false; bump(); }
export const toggleFlow = (cid: string) => (open[cid] ? closeFlow(cid) : openFlow(cid));

// ---- which app a tool call belongs to ----
export type AppKey = { app: string; name: string; action: string; icon: string; logo?: string; mcp: boolean };
const SERVERS: Record<string, [string, string?, string?]> = { // id → [display, logo, icon]
  kling: ['Kling', 'kling'], elevenlabs: ['ElevenLabs', 'elevenlabs'], dreamina: ['Dreamina', 'dreamina'], 'dreamina-canvas': ['Dreamina', 'dreamina'],
  gemini: ['Gemini', 'gemini'], suno: ['Suno', 'suno'], 'epidemic-sound': ['Epidemic Sound', undefined, 'speaker'], 'editornghiepdu-sfx': ['Kho SFX', undefined, 'speaker'],
  'h3-studio': ['H3 Studio', undefined, 'play'], 'claude-in-chrome': ['Chrome', undefined, 'ext'], Claude_Browser: ['Trình duyệt', undefined, 'ext'],
  'computer-use': ['Điều khiển máy', undefined, 'monitor'], 'claude-artifacts': ['Artifacts', undefined, 'layers'], visualize: ['Biểu đồ', undefined, 'grid'],
  terminal: ['Terminal', undefined, 'terminal'], nexora: ['NEXORA', undefined, 'sparkle'],
};
const INTERNAL = /^(mcp__ccd_|mcp__nexora__|ToolSearch$|TodoWrite$|TaskCreate$|TaskUpdate$|TaskList$|TaskGet$|update_plan$|todo_list$|ExitPlanMode$|EnterPlanMode$)/;
function actionOf(tool: string): string {
  const t = tool.toLowerCase();
  if (/video|motion|omni_ref/.test(t)) return 'Gen video';
  if (/image|photo|picture|frame/.test(t)) return 'Tạo ảnh';
  if (/voice|speech|tts|speak/.test(t)) return 'Giọng đọc';
  if (/music|song|sound|sfx|audio|recording/.test(t)) return 'Âm thanh';
  if (/upload/.test(t)) return 'Tải lên';
  if (/download/.test(t)) return 'Tải về';
  if (/screenshot|zoom|read_page|get_page|find/.test(t)) return 'Xem màn hình';
  if (/click|type|key|navigate|scroll|drag|form|batch/.test(t)) return 'Thao tác';
  if (/^(query|get|list|search|who|status|describe|read)/.test(t) || /credit|usage|membership/.test(t)) return 'Tra cứu';
  return tool.replace(/[_-]+/g, ' ').replace(/^\w/, c => c.toUpperCase());
}
export function appOf(it: ChatItem, provider: string): AppKey | null {
  const tl = it.tool; if (!tl) return null;
  const n = tl.name || '';
  if (INTERNAL.test(n)) return null;
  let server = '', tool = '';
  const m = /^mcp__(.+?)__(.+)$/.exec(n);
  if (m) { server = m[1]; tool = m[2]; } else if (tl.server) { server = tl.server; tool = n; }
  if (server) {
    const id = server.replace(/^plugin_[^_]+_/, '');
    const s = SERVERS[id] || SERVERS[id.toLowerCase()] || [id.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())];
    const action = actionOf(tool);
    return { app: id, name: s[0], action, icon: s[2] || 'plug', logo: s[1], mcp: true };
  }
  // built-in agent tools are folded into one "agent at work" node per stretch
  return { app: provider, name: provider === 'codex' ? 'Codex' : 'Claude Code', action: 'Xử lý', icon: 'code', logo: provider, mcp: false };
}
const KIND: [RegExp, string][] = [[/^(Bash|commandExecution|run_in_terminal|BashOutput|KillShell)$/, 'lệnh'], [/^(Read|Grep|Glob|LS|view_image)$/, 'đọc/tìm'], [/^(Write|Edit|MultiEdit|NotebookEdit|fileChange|Sửa file)$/, 'sửa file'], [/^(WebSearch|WebFetch|webSearch|web_search)$/, 'web'], [/^(Task|Agent)$/, 'agent phụ'], [/^Skill$/, 'skill']];
const kindOf = (n: string) => KIND.find(([r]) => r.test(n))?.[1] || 'công cụ';

// ---- turn → layers of steps ----
export type Step = { key: string; k: AppKey; items: ChatItem[]; status: 'running' | 'done' | 'error'; t0: number; t1: number; credits: number | null; media: string[]; files: string[]; kinds: Record<string, number> };
const MEDIA = /(?:https?:\/\/[^\s"'<>)\]]+|\/(?:Users|private|tmp|var)\/[^\s"'<>)\]]+)\.(?:png|jpe?g|webp|gif|mp4|mov|webm|mp3|wav|m4a)(?:\?[^\s"'<>)\]]*)?/gi;
const COST = /"?(?:cost|consum\w*|deduct\w*|spent|charged|used_?credits?|credits?_?used|credits?_?cost)"?\s*[:=]\s*"?(\d+(?:\.\d+)?)/i;
function stepOf(k: AppKey, items: ChatItem[], tEnd: number): Step {
  const running = items.some(i => i.tool?.status === 'running');
  const lastSt = items[items.length - 1].tool?.status; const err = !running && (lastSt === 'error' || lastSt === 'denied'); // a retried failure isn't a failed step
  let credits: number | null = null; const media = new Set<string>(); const files = new Set<string>(); const kinds: Record<string, number> = {};
  for (const i of items) {
    const out = i.tool?.output || '';
    const c = COST.exec(out); if (c) credits = (credits || 0) + Number(c[1]);
    for (const u of out.match(MEDIA) || []) media.add(u);
    for (const f of i.tool?.files || []) if (f.kind !== 'delete') files.add(f.path);
    const kk = kindOf(i.tool!.name); kinds[kk] = (kinds[kk] || 0) + 1;
  }
  return { key: k.app + '|' + k.action, k, items, status: running ? 'running' : err ? 'error' : 'done', t0: items[0].ts, t1: running ? Date.now() : tEnd, credits, media: [...media].slice(0, 6), files: [...files], kinds };
}
export function buildLayers(items: ChatItem[], provider: string, busy: boolean): Step[][] {
  const tools = items.filter(i => i.kind === 'tool' && i.tool);
  type L = { k: AppKey; items: ChatItem[] }[];
  const layers: L[] = [];
  for (const it of tools) {
    const k = appOf(it, provider); if (!k) continue;
    const key = k.app + '|' + k.action; const last = layers[layers.length - 1];
    const same = last?.find(s => s.k.app + '|' + s.k.action === key);
    if (same && (last.length === 1 || it.ts - last[0].items[0].ts < 2500)) { same.items.push(it); continue; }
    if (last && k.mcp && last.every(s => s.k.mcp) && it.ts - last[0].items[0].ts < 2500 && last.length < 4) { last.push({ k, items: [it] }); continue; } // fired together → parallel
    layers.push([{ k, items: [it] }]);
  }
  const lastTs = items.length ? items[items.length - 1].ts : Date.now();
  return layers.map((l, i) => { const next = layers[i + 1]?.[0]?.items[0]?.ts; return l.map(s => stepOf(s.k, s.items, next || (busy ? Date.now() : lastTs))); });
}
export const fmtDur = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s}s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const isVid = (u: string) => /\.(mp4|mov|webm)(\?|$)/i.test(u);
const isAud = (u: string) => /\.(mp3|wav|m4a)(\?|$)/i.test(u);
const kindText = (k: Record<string, number>) => Object.entries(k).map(([a, n]) => `${n} ${a}`).join(' · ');

// ---- node ----
export function AppMark({ k, s = 26 }: { k: AppKey; s?: number }) {
  return k.logo ? <ProvBadge p={k.logo} s={s} /> : <span className="fl-ico" style={{ width: s, height: s }}><Icon n={k.icon} s={Math.round(s * 0.6)} /></span>;
}
function Node({ st, cid, sel, onSel }: { st: Step; cid: string; sel: boolean; onSel: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => { if (st.status !== 'running') return; const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, [st.status]);
  const dur = (st.status === 'running' ? Date.now() : st.t1) - st.t0;
  return (
    <div className={`fl-node ${st.status} ${st.k.mcp ? 'app' : 'agent'} ${sel ? 'sel' : ''}`} onClick={onSel}>
      <div className="fl-nh">
        <AppMark k={st.k} />
        <div className="fl-nt"><b>{st.k.name}</b><span>{st.k.action}{st.items.length > 1 ? ` ×${st.items.length}` : ''}</span></div>
        <span className={`fl-st ${st.status}`}>{st.status === 'running' ? <i className="fl-spin" /> : st.status === 'error' ? <Icon n="x" s={12} /> : <Icon n="check" s={12} />}</span>
      </div>
      {!st.k.mcp && <div className="fl-kinds">{kindText(st.kinds)}</div>}
      {st.media.length > 0 && <div className="fl-media">{st.media.slice(0, 3).map(u => isVid(u) || isAud(u) ? <span key={u} className="fl-mfile" title={u}><Icon n={isVid(u) ? 'play' : 'speaker'} s={14} /></span> : <img key={u} src={u.startsWith('/') ? fileUrl(u) : u} alt="" onError={e => ((e.target as HTMLElement).style.display = 'none')} />)}</div>}
      <div className="fl-meta">
        {dur > 900 && <span><Icon n="clock" s={11} />{fmtDur(dur)}</span>}
        {st.credits != null && <span className="cr"><Icon n="db" s={11} />{+st.credits.toFixed(2)} credit</span>}
        {st.files.length > 0 && <span><Icon n="file" s={11} />{st.files.length} file</span>}
      </div>
      {sel && <div className="fl-detail" onClick={e => e.stopPropagation()}>
        {st.items.slice(-8).map(i => <div key={i.id} className={`fl-call ${i.tool!.status}`}><code>{i.tool!.name.replace(/^mcp__[^_]+(?:_[^_]+)*?__/, '')}</code><span>{brief(i.tool!.input)}</span></div>)}
        {st.files.slice(0, 6).map(f => <button key={f} className="fl-file" onClick={() => openFile(cid, f)}><Icon n="file" s={12} />{f.split('/').pop()}</button>)}
        {st.media.filter(u => u.startsWith('http')).slice(0, 3).map(u => <button key={u} className="fl-file" onClick={() => call('shell.openExternal', u)}><Icon n="ext" s={12} />{decodeURIComponent(u.split('?')[0].split('/').pop() || u).slice(0, 40)}</button>)}
      </div>}
    </div>
  );
}
const brief = (v: unknown) => { if (v == null) return ''; if (typeof v === 'string') return v.slice(0, 90); try { const o = v as any; const s = o.prompt || o.command || o.file_path || o.path || o.url || o.query || o.text || JSON.stringify(o); return String(s).replace(/\s+/g, ' ').slice(0, 90); } catch { return ''; } };

/** Ask for a name and keep this turn (its command + the apps it went through) as a reusable workflow. */
export async function saveTurnAsWorkflow(d: ConvData, user: ChatItem, items: ChatItem[]) {
  if (!user.text) { toast('Lượt này không có lệnh để lưu.'); return false; }
  const prov = d.conv.provider; const layers = buildLayers(items, prov, false);
  const name = await askText('Tên quy trình', user.text.split('\n')[0].slice(0, 48)); if (!name) return false;
  await saveWorkflow({ name, prompt: user.text, provider: prov, accountId: d.conv.account_id, cwd: d.conv.cwd || '', steps: layers.map(l => l.map(s => ({ app: s.k.app, name: s.k.name, action: s.k.action, icon: s.k.icon, logo: s.k.logo, mcp: s.k.mcp, n: s.items.length }))) });
  toast('Đã lưu thành Bảng ý tưởng — mở ở tab Bảng ý tưởng để sửa, góp ý và chạy lại.'); return true;
}

// ---- the pane ----
export function FlowPane({ cid }: { cid: string }) {
  const isOpen = useFlowOpen(cid);
  const d = useStore(s => s.data[cid]) as ConvData | undefined;
  const [w, setW] = useState(() => +(localStorage.getItem('flowPaneW') || 0) || Math.round(window.innerWidth * 0.42));
  const [turn, setTurn] = useState<number | null>(null); // index into user turns; null = latest
  const [sel, setSel] = useState<string | null>(null);
  const turns = useMemo(() => (d?.items || []).map((x, i) => (x.role === 'user' ? i : -1)).filter(i => i >= 0), [d?.items]);
  if (!isOpen || !d) return null;
  const ti = turn == null ? turns.length - 1 : Math.min(turn, turns.length - 1);
  const start = turns[ti] ?? -1; const end = turns[ti + 1] ?? d.items.length;
  const user = start >= 0 ? d.items[start] : null;
  const its = d.items.slice(start + 1, end);
  const busy = ti === turns.length - 1 && ['running', 'starting', 'waiting_approval'].includes(d.state);
  const drag = (e: React.MouseEvent) => {
    e.preventDefault(); const x0 = e.clientX, w0 = w; let last = w0;
    const mv = (ev: MouseEvent) => { last = Math.max(380, Math.min(window.innerWidth - 420, w0 + x0 - ev.clientX)); setW(last); };
    const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); localStorage.setItem('flowPaneW', String(last)); };
    window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
  };
  return (
    <div className="fpane flpane" style={{ width: w }}>
      <div className="fp-grip" onMouseDown={drag} />
      <div className="fl-wrap">
        <div className="fp-head">
          <Icon n="branch" s={15} /><b className="fl-title">Sơ đồ chạy</b><HelpBtn id="flow" />
          <span className="spacer" />
          {turns.length > 1 && <>
            <button className="iconbtn sm" title="Lượt trước" disabled={ti <= 0} onClick={() => { setTurn(ti - 1); setSel(null); }}><Icon n="chevD" s={14} style={{ transform: 'rotate(90deg)' }} /></button>
            <span className="muted small notr">{ti + 1}/{turns.length}</span>
            <button className="iconbtn sm" title="Lượt sau" disabled={ti >= turns.length - 1} onClick={() => { setTurn(ti + 1 >= turns.length - 1 ? null : ti + 1); setSel(null); }}><Icon n="chevR" s={14} /></button>
          </>}
          <button className={`iconbtn sm ${flowAuto() ? 'on' : ''}`} title={flowAuto() ? 'Tự mở sơ đồ khi AI gọi app khác: đang bật' : 'Tự mở sơ đồ khi AI gọi app khác: đang tắt'} onClick={() => { localStorage.setItem('flowAuto', flowAuto() ? '0' : '1'); bump(); }}><Icon n="sparkle" s={14} /></button>
          <button className="iconbtn sm" title="Đóng" onClick={() => closeFlow(cid)}><Icon n="x" s={14} /></button>
        </div>
        <Canvas d={d} cid={cid} user={user} items={its} busy={busy} approvals={busy ? d.approvals : []} sel={sel} setSel={setSel} />
      </div>
    </div>
  );
}

function Canvas({ d, cid, user, items, busy, approvals, sel, setSel }: { d: ConvData; cid: string; user: ChatItem | null; items: ChatItem[]; busy: boolean; approvals: ApprovalRequest[]; sel: string | null; setSel: (s: string | null) => void }) {
  const prov = d.conv.provider;
  const layers = useMemo(() => buildLayers(items, prov, busy), [items, prov, busy]);
  const box = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState<{ d: string; cls: string }[]>([]);
  const [, tick] = useState(0);
  useEffect(() => { if (!busy) return; const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, [busy]);
  const outFiles = useMemo(() => { const s = new Set<string>(); for (const l of layers) for (const st of l) { st.files.forEach(f => s.add(f)); st.media.forEach(m => s.add(m)); } return [...s]; }, [layers]);
  const outMedia = outFiles.filter(f => /\.(png|jpe?g|webp|gif)(\?|$)/i.test(f)).slice(0, 4);
  const t0 = user?.ts || items[0]?.ts || Date.now();
  const tEnd = busy ? Date.now() : (items[items.length - 1]?.ts || t0);
  const credits = layers.flat().reduce((a, s) => (s.credits != null ? (a || 0) + s.credits : a), null as number | null);
  const nSteps = layers.flat().length;
  // draw connectors between consecutive rows after layout
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const measure = () => {
      const rb = el.getBoundingClientRect(); const rows = [...el.querySelectorAll<HTMLElement>('.fl-row')];
      const out: { d: string; cls: string }[] = [];
      for (let r = 0; r + 1 < rows.length; r++) {
        const a = [...rows[r].querySelectorAll<HTMLElement>('.fl-node')], b = [...rows[r + 1].querySelectorAll<HTMLElement>('.fl-node')];
        for (const x of a) for (const y of b) {
          const p = x.getBoundingClientRect(), q = y.getBoundingClientRect();
          const x1 = p.left + p.width / 2 - rb.left + el.scrollLeft, y1 = p.bottom - rb.top + el.scrollTop, x2 = q.left + q.width / 2 - rb.left + el.scrollLeft, y2 = q.top - rb.top + el.scrollTop;
          const my = (y1 + y2) / 2;
          const cls = y.classList.contains('running') || y.classList.contains('gate') ? 'live' : y.classList.contains('pending') ? 'pend' : y.classList.contains('error') ? 'err' : 'done';
          out.push({ d: `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`, cls });
        }
      }
      setEdges(e => (JSON.stringify(e) === JSON.stringify(out) ? e : out));
    };
    measure(); const ro = new ResizeObserver(measure); ro.observe(el); return () => ro.disconnect();
  });
  const save = () => (user ? saveTurnAsWorkflow(d, user, items) : toast('Lượt này không có lệnh để lưu.'));
  const decide = (a: ApprovalRequest, decision: 'allow' | 'deny') => call('approvals.decide', { id: a.id, decision }).catch(toastErr);
  return (
    <>
      <div className="fl-canvas" ref={box} onClick={() => setSel(null)}>
        <svg className="fl-edges">{edges.map((e, i) => <path key={i} d={e.d} className={e.cls} />)}</svg>
        <div className="fl-row"><div className={`fl-node start done ${busy && !layers.length ? 'running' : ''}`}>
          <div className="fl-nh"><ProvBadge p={prov} s={26} /><div className="fl-nt"><b>{prov === 'codex' ? 'Codex' : 'Claude Code'}</b><span>Nhận lệnh</span></div><span className="fl-st done"><Icon n="check" s={12} /></span></div>
          {user?.text && <div className="fl-prompt">{user.text.slice(0, 160)}</div>}
        </div></div>
        {layers.map((l, i) => <div className="fl-row" key={i}>{l.map(st => { const id = `${i}:${st.key}`; return <Node key={id} st={st} cid={cid} sel={sel === id} onSel={() => setSel(sel === id ? null : id)} />; })}</div>)}
        {approvals.length > 0 && <div className="fl-row"><div className="fl-node gate">
          <div className="fl-nh"><span className="fl-ico gate"><Icon n="shield" s={15} /></span><div className="fl-nt"><b>Chờ bạn duyệt</b><span className="notr-soft">{approvals[0].title}</span></div></div>
          <div className="fl-gate-b"><button className="btn-primary sm" onClick={e => { e.stopPropagation(); decide(approvals[0], 'allow'); }}><Icon n="check" s={13} /> Cho phép</button><button className="ghost sm" onClick={e => { e.stopPropagation(); decide(approvals[0], 'deny'); }}><Icon n="x" s={13} /> Từ chối</button>{approvals.length > 1 && <span className="muted small">+{approvals.length - 1}</span>}</div>
        </div></div>}
        <div className="fl-row"><div className={`fl-node end ${busy ? 'pending' : 'done'}`}>
          <div className="fl-nh"><span className="fl-ico"><Icon n="layers" s={15} /></span><div className="fl-nt"><b>Thành phẩm</b><span>{busy ? 'Đang chờ' : outFiles.length ? `${outFiles.length} file` : 'Xong'}</span></div>{!busy && <span className="fl-st done"><Icon n="check" s={12} /></span>}</div>
          {outMedia.length > 0 && <div className="fl-media">{outMedia.map(u => <img key={u} src={u.startsWith('/') ? fileUrl(u) : u} alt="" onError={e => ((e.target as HTMLElement).style.display = 'none')} />)}</div>}
          {!busy && outFiles.length > 0 && <div className="fl-detail">{outFiles.slice(0, 6).map(f => <button key={f} className="fl-file" onClick={e => { e.stopPropagation(); f.startsWith('http') ? call('shell.openExternal', f) : openFile(cid, f); }}><Icon n={f.startsWith('http') ? 'ext' : 'file'} s={12} />{decodeURIComponent(f.split('?')[0].split('/').pop() || f).slice(0, 42)}</button>)}</div>}
        </div></div>
      </div>
      <div className="fl-foot">
        <span><Icon n="clock" s={12} />{fmtDur(tEnd - t0)}</span>
        <span>{nSteps} bước</span>
        {credits != null && <span><Icon n="db" s={12} />{+credits.toFixed(2)} credit</span>}
        <span className="spacer" />
        <button className="ghost sm" disabled={!user?.text} onClick={save}><Icon n="save" s={13} /> Lưu thành quy trình</button>
        {busy && <button className="ghost sm danger" onClick={() => call('convs.stop', cid).catch(toastErr)}><Icon n="stop" s={13} /> Dừng</button>}
      </div>
    </>
  );
}
