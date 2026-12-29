import { tr } from '../i18nDom';
import logoUrl from '../assets/logo.png';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { HelpBtn } from './Help';
import { call, fileUrl } from '../api';
import { useStore, set, closeTab, setActive, accountById, newConv, tabVisible, getState, sendMsg, queueMsg, unqueue, holdQueue, drainQueue, type ConvData } from '../state';
import { saveToNotes, PromptPicker, addPrompt } from '../pages/Notes';
import { useT } from '../i18n';
import { Icon, ProvBadge } from './Icon';
import { Markdown } from './Markdown';
import { showMenu, menuAt, toast, toastErr, askText, shortPath, fmtDate, Boundary } from './ui';
import type { ApprovalRequest, ChatItem } from '../../shared/types';
import { cleanUserText } from '../../shared/clean';
import { convMenu } from './Sidebar';
import { UsageRing } from './Quota';
import { MicButton } from './Voice';
import { FilePane, openFile, togglePane, hasPane, paneAuto } from './FilePane';
import { FlowPane, toggleFlow, hasFlow, openFlow, flowAuto, useFlowOpen, appOf, saveTurnAsWorkflow } from './FlowPane';

const modelCache: Record<string, Promise<any[]>> = {};
// Claude Code and Codex update themselves and add models; ask again after 30 minutes instead of keeping the first list for the whole run.
const modelAt: Record<string, number> = {};
const loadModels = (accountId: string) => {
  if (Date.now() - (modelAt[accountId] || 0) > 30 * 60e3) { delete modelCache[accountId]; modelAt[accountId] = Date.now(); }
  return (modelCache[accountId] ||= call('accounts.models', accountId).catch(e => { delete modelCache[accountId]; delete modelAt[accountId]; throw e; }));
};
const extCache: Record<string, Promise<any>> = {};
export const loadExt = (accountId: string, force = false) => { if (force) delete extCache[accountId]; return (extCache[accountId] ||= call('ext.get', accountId, force).catch(e => { delete extCache[accountId]; throw e; })); };

export const PERM_MODES: Record<string, { v: string; l: string }[]> = {
  claude: [{ v: 'default', l: 'Hỏi trước khi làm' }, { v: 'auto', l: 'Tự động · AI duyệt, chỉ hỏi khi rủi ro' }, { v: 'acceptEdits', l: 'Tự chấp nhận sửa file' }, { v: 'plan', l: 'Chỉ lập kế hoạch' }, { v: 'bypassPermissions', l: 'Cho phép tất cả · không hỏi' }],
  codex: [{ v: 'config', l: 'Theo config.toml' }, { v: 'on-request|workspace-write', l: 'Hỏi khi cần · ghi workspace' }, { v: 'untrusted|workspace-write', l: 'Hỏi mọi lệnh' }, { v: 'on-request|read-only', l: 'Chỉ đọc' }, { v: 'never|workspace-write', l: 'Không hỏi · chỉ ghi trong workspace' }],
};
const stateChip = (s: string, t: ReturnType<typeof useT>) => ({ running: ['run', t('running')], starting: ['run', t('starting')], waiting_approval: ['warn', t('waiting')], error: ['err', t('error')], stopped: ['', t('stopped')], interrupted: ['warn', t('interrupted')] } as any)[s] || ['ok', t('idle')];

export function ChatArea() {
  const tabs = useStore(s => s.tabs); const activeId = useStore(s => s.activeId); const data = useStore(s => s.data); const convs = useStore(s => s.convs); const tabConvs = useStore(s => s.tabConvs); const bgAll = useStore(s => s.bg); const fresh = useStore(s => s.fresh);
  const t = useT(); const strip = useRef<HTMLDivElement>(null);
  useEffect(() => { strip.current?.querySelector(`[data-tab="${activeId}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [activeId]);
  return (
    <>
    <div className="main">
      <div className="tabsbar">
      <div className="tabs" ref={strip} onWheel={e => { if (e.deltaY && strip.current) strip.current.scrollLeft += e.deltaY; }}>
        {tabs.map(id => {
          const d = data[id]; const c = d?.conv || convs.find(x => x.id === id) || tabConvs[id]; if (!c || !tabVisible(id)) return null;
          const busy = (d && ['running', 'starting', 'waiting_approval'].includes(d.state)) || !!bgAll[id]?.length;
          return (
            <div key={id} data-tab={id} title={c.title || ''} className={`tab ${id === activeId ? 'on' : ''} ${fresh[id] ? 'fresh' : ''}`} onClick={() => setActive(id)} onAuxClick={e => e.button === 1 && closeTab(id)}>
              {busy ? <span className={`dot ${d?.state === 'waiting_approval' ? 'warn' : 'run'}`} /> : fresh[id] ? <span className="dot fresh" title="AI vừa làm xong" /> : <ProvBadge p={c.provider} s={14} />}
              <span className="t">{c.title || 'Cuộc trò chuyện mới'}</span>
              <span className="x" onClick={e => { e.stopPropagation(); closeTab(id); }}><Icon n="x" s={14} /></span>
            </div>
          );
        })}
      </div>
        <button className="iconbtn" title={t('newChat')} onClick={e => menuAt(e.currentTarget, [
          { label: 'Claude Code', icon: 'sparkle', onClick: () => newConv('claude').catch(toastErr) },
          { label: 'Codex', icon: 'code', onClick: () => newConv('codex').catch(toastErr) },
        ])}><Icon n="plus" /></button>
        <button className="iconbtn" title="Tất cả tab đang mở" onClick={e => { const open = tabs.filter(id => tabVisible(id)); menuAt(e.currentTarget, [
          { label: `Tab đang mở (${open.length})`, header: true },
          ...open.map(id => { const d = data[id]; const c = d?.conv || convs.find(x => x.id === id) || tabConvs[id]; const st = d ? stateChip(d.state, t)[1] : ''; return { label: (c?.title || 'Cuộc trò chuyện mới').slice(0, 60), hint: `${c?.provider === 'codex' ? 'Codex' : 'Claude'}${st ? ' · ' + st : ''}`, checked: id === activeId, onClick: () => setActive(id) }; }),
          { sep: true, label: '' },
          ...(open.length > 1 ? [{ label: 'Đóng các tab khác', onClick: () => open.filter(id => id !== activeId).forEach(id => closeTab(id)) }] : []),
          { label: 'Đóng tất cả tab', onClick: () => open.forEach(id => closeTab(id)) },
        ]); }}><Icon n="dots" /></button>
      </div>
      {activeId && data[activeId] ? <Boundary key={activeId} label="Cuộc trò chuyện này gặp lỗi hiển thị"><Conversation id={activeId} d={data[activeId]} /></Boundary> : activeId ? <div className="empty"><div className="muted">Đang mở cuộc trò chuyện…</div></div> : <Welcome />}
    </div>
    {activeId && data[activeId] && <Boundary key={'fp' + activeId} label="Khung xem file gặp lỗi"><FilePane cid={activeId} /></Boundary>}
    {activeId && data[activeId] && <Boundary key={'fl' + activeId} label="Sơ đồ chạy gặp lỗi"><FlowPane cid={activeId} /></Boundary>}
    </>
  );
}

function Welcome() {
  const accounts = useStore(s => s.accounts);
  const has = (p: string) => accounts.some(a => a.provider === p);
  return (
    <div className="empty"><div className="hero">
      <img src={logoUrl} width={84} height={84} alt="" draggable={false} style={{ filter: 'drop-shadow(0 0 18px rgba(90,110,255,.5))' }} /><h1>NEXORA</h1><p>Làm việc với Claude Code và Codex đã cài trên máy — lịch sử, tài khoản và hạn mức ở một nơi.</p>
      <div className="starter">
        <button disabled={!has('claude')} onClick={() => newConv('claude').catch(toastErr)}><ProvBadge p="claude" s={28} /><div><b>Claude Code</b><div className="muted small">Phiên mới trong workspace mặc định</div></div></button>
        <button disabled={!has('codex')} onClick={() => newConv('codex').catch(toastErr)}><ProvBadge p="codex" s={28} /><div><b>Codex</b><div className="muted small">Thread mới qua codex app-server</div></div></button>
      </div>
      <div className="muted small">⌘N mới · ⌘K tìm kiếm · ⌘1/2/3 đổi chế độ hiển thị · ⌘B ẩn sidebar</div>
    </div></div>
  );
}

function Conversation({ id, d }: { id: string; d: ConvData }) {
  const t = useT(); const c = d.conv; const acc = accountById(c.account_id);
  const [models, setModels] = useState<any[] | null>(null);
  useEffect(() => { let live = true; if (acc && acc.auth_state !== 'logged_out') loadModels(acc.id).then(m => live && setModels(m)).catch(() => live && setModels([])); return () => { live = false; }; }, [acc?.id]);
  const model = models?.find(m => m.id === c.model);
  const efforts: string[] = model?.efforts?.length ? model.efforts : (models?.find(m => m.isDefault || m.id === 'default')?.efforts || []);
  const [chipCls, chipLabel] = d.state === 'idle' && d.bg?.length ? ['run', 'Đang chạy ngầm'] : stateChip(d.state, t);
  const busy = ['running', 'starting', 'waiting_approval'].includes(d.state);
  const setOpts = (o: any) => { call('convs.setOpts', id, o).then(conv => set(s => ({ data: { ...s.data, [id]: { ...s.data[id], conv } } }))).catch(toastErr); if (o.model !== undefined || o.effort !== undefined) call('settings.set', `lastModel.${c.account_id}`, { model: o.model ?? c.model, effort: o.effort ?? c.effort }); };
  return (
    <>
      <div className="chathead">
        <ProvBadge p={c.provider} s={20} />
        <span className="title" title={c.title || ''} onDoubleClick={async () => { const v = await askText('Đổi tên', c.title || ''); if (v) call('convs.rename', id, v); }}>{c.title || 'Cuộc trò chuyện mới'}</span>
        <select className="select" value={c.permission_mode || (c.provider === 'claude' ? 'default' : 'config')} onChange={e => { const v = e.target.value; if (v === 'bypassPermissions' && !confirm('Cho phép tất cả: Claude sẽ chạy mọi lệnh, sửa/xoá file, truy cập mạng… mà KHÔNG hỏi bạn.\n\nChỉ nên dùng cho thư mục làm việc bạn tin tưởng. Muốn ít bị hỏi nhưng vẫn an toàn hơn, chọn "Tự động · AI duyệt".\n\nBật chế độ này cho cuộc trò chuyện này?')) return; setOpts({ permissionMode: v }); call('settings.set', `lastPerm.${c.provider}`, v); }} title="Quyền thực thi — chế độ bạn chọn được nhớ cho chat mới">
          {PERM_MODES[c.provider].map(p => <option key={p.v} value={p.v}>{p.l}</option>)}
        </select>
        <span className="chip" title={acc?.email || ''} style={{ borderColor: acc?.color || undefined }}>{acc?.label || 'Tài khoản đã xoá'}</span>
        <span className={`chip ${chipCls}`}><span className={`dot ${chipCls === 'run' ? 'run' : chipCls}`} />{chipLabel}</span>
        <span className="spacer" />
        <button className="ghost sm" title="Workspace" disabled={busy} onClick={async () => { const p = await call('dialog.pickFolder', 'Chọn workspace'); if (p) call('convs.setCwd', id, p).then(conv => set(s => ({ data: { ...s.data, [id]: { ...s.data[id], conv } } }))).catch(toastErr); }}>
          <Icon n="folder" s={13} />{shortPath(c.cwd).split('/').slice(-2).join('/') || '~'}
        </button>
        <HelpBtn id="chat" /><FlowBtn id={id} /><PaneBtn id={id} />
        <button className="iconbtn" title="Thêm" onClick={e => menuAt(e.currentTarget, convMenu(c))}><Icon n="dots" /></button>
      </div>
      <Messages d={d} id={id} />
      <Composer id={id} d={d} busy={busy} models={models} efforts={efforts} setOpts={setOpts} />
    </>
  );
}

function PaneBtn({ id }: { id: string }) {
  const [, re] = useState(0);
  return <button className={`iconbtn ${hasPane(id) ? 'on' : ''}`} title="Khung xem file (preview / code + cây thư mục)" onClick={() => { togglePane(id); re(x => x + 1); }}><Icon n="sidebarR" /></button>;
}
// After a turn that called other apps (Kling, ElevenLabs…), offer to keep it as a reusable workflow.
function WfSuggest({ d, id, start }: { d: ConvData; id: string; start: number }) {
  const user = start >= 0 ? d.items[start] : null;
  const key = user ? `${id}:${user.id}` : '';
  const [off, setOff] = useState(() => { try { return (JSON.parse(localStorage.getItem('wfSuggestOff') || '[]') as string[]).includes(key); } catch { return false; } });
  const apps = useMemo(() => { const m = new Map<string, string>(); for (const it of d.items.slice(start + 1)) { const k = appOf(it, d.conv.provider); if (k?.mcp) m.set(k.app, k.name); } return [...m.values()]; }, [d.items, start]);
  if (!user?.text || off || !apps.length || localStorage.getItem('wfSuggest') === '0') return null;
  const hide = () => { try { const l = JSON.parse(localStorage.getItem('wfSuggestOff') || '[]'); localStorage.setItem('wfSuggestOff', JSON.stringify([...l, key].slice(-300))); } catch { /* */ } setOff(true); };
  return (
    <div className="wf-suggest">
      <Icon n="branch" s={16} c="var(--accent)" />
      <div className="wfs-t"><b>Lượt này dùng {apps.join(' → ')}.</b><span>Lưu thành quy trình để lần sau chỉ đổi sản phẩm rồi bấm Chạy lại.</span></div>
      <button className="btn-primary sm" onClick={async () => { if (await saveTurnAsWorkflow(d, user, d.items.slice(start + 1))) hide(); }}><Icon n="save" s={13} /> Lưu thành quy trình</button>
      <button className="ghost sm" onClick={() => openFlow(id)}>Xem sơ đồ</button>
      <button className="iconbtn sm" title="Ẩn gợi ý này" onClick={hide}><Icon n="x" s={13} /></button>
    </div>
  );
}
function FlowBtn({ id }: { id: string }) {
  const on = useFlowOpen(id);
  const [seen, setSeen] = useState(() => localStorage.getItem('seenNew.flow') === '1');
  return <button className={`iconbtn ${on ? 'on' : ''} ${seen ? '' : 'has-new'}`} title="Sơ đồ chạy — xem AI đang gọi app nào" onClick={() => { toggleFlow(id); if (!seen) { localStorage.setItem('seenNew.flow', '1'); setSeen(true); } }}><Icon n="branch" /></button>;
}
const EDIT_TOOLS = /^(Write|Edit|MultiEdit|NotebookEdit|Sửa file)$/;
const Messages = memo(function Messages({ d, id }: { d: ConvData; id: string }) {
  const ref = useRef<HTMLDivElement>(null); const stick = useRef(true);
  // pop the file pane open on the file the agent just wrote (only for new edits, not history)
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (d.loading) return;
    if (!seen.current) { seen.current = new Set([...d.items.filter(i => i.tool?.status === 'done').map(i => i.id), ...d.items.filter(i => i.tool).map(i => 'a' + i.id)]); return; }
    let pick = ''; let app = false;
    for (const it of d.items) if (it.tool && !seen.current.has('a' + it.id)) { seen.current.add('a' + it.id); if (appOf(it, d.conv.provider)?.mcp) app = true; }
    if (app && flowAuto() && getState().activeId === id) openFlow(id);
    for (const it of d.items) if (it.tool?.status === 'done' && !seen.current.has(it.id)) { seen.current.add(it.id); const f = it.tool.files?.find(f => f.kind !== 'delete'); if (f && EDIT_TOOLS.test(it.tool.name)) pick = f.path; }
    if (pick && paneAuto() && !hasFlow(id) && getState().activeId === id) openFile(id, pick);
  }, [d.items, d.loading]);
  const [limit, setLimit] = useState(160);
  const items = d.items;
  const shown = items.length > limit ? items.slice(items.length - limit) : items;
  useLayoutEffect(() => { const el = ref.current; if (el && stick.current) el.scrollTop = el.scrollHeight; });
  const prov = d.conv.provider;
  const lastUserIdx = useMemo(() => { for (let i = items.length - 1; i >= 0; i--) if (items[i].role === 'user') return i; return -1; }, [items]);
  const changed = useMemo(() => {
    const m = new Map<string, string>();
    for (const it of items.slice(lastUserIdx + 1)) for (const f of it.tool?.files || []) if (it.tool?.status === 'done') m.set(f.path, f.diff || '');
    return [...m.entries()];
  }, [items, lastUserIdx]);
  const bgN = d.bg?.length || 0;
  const done = d.state === 'idle' && d.lastResult && !d.lastResult.isError && !bgN;
  const busyNow = ['running', 'starting', 'waiting_approval'].includes(d.state);
  const lastBotId = useMemo(() => { for (let i = items.length - 1; i >= 0; i--) if (items[i].role === 'assistant' && items[i].kind === 'text' && items[i].text) return items[i].id; return ''; }, [items]);
  const blocks = useMemo(() => groupSteps(shown, d.state === 'running' || d.state === 'starting' || d.state === 'waiting_approval'), [shown, d.state]);
  if (d.loading) return <div className="empty">Đang tải lịch sử…</div>;
  return (
    <div className="msgwrap">
    <ScrollBtns target={ref} />
    <div className="messages selectable" ref={ref} onScroll={e => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
      <div className="msgcol">
        {d.hydrateError && <div className="notice err">Không đọc được lịch sử gốc: {d.hydrateError}</div>}
        {(items.length > limit || d.hasMore) && <button className="ghost sm" style={{ alignSelf: 'center' }} onClick={async () => {
          if (items.length > limit) return setLimit(limit + 200);
          const first = (items[0] as any).seq; const r = await call('convs.more', id, first);
          set(s => ({ data: { ...s.data, [id]: { ...s.data[id], items: [...r.items, ...s.data[id].items], hasMore: r.hasMore } } })); setLimit(limit + r.items.length);
        }}>Hiển thị tin nhắn cũ hơn</button>}
        {items.length === 0 && <div className="muted" style={{ textAlign: 'center', padding: 40 }}>Bắt đầu bằng một yêu cầu — {prov === 'claude' ? 'Claude Code' : 'Codex'} sẽ làm việc trong <span className="mono">{shortPath(d.conv.cwd)}</span>.</div>}
        {blocks.map(b => b.kind === 'group'
          ? <Boundary key={b.key} label="Không hiển thị được nhóm thao tác này"><StepGroup items={b.items} live={b.live} cid={id} /></Boundary>
          : <Boundary key={b.key} label="Không hiển thị được mục này"><Item it={b.it} prev={b.prev} prov={prov} cid={id} last={b.it.id === lastBotId && !busyNow} /></Boundary>)}
        {d.approvals.map(a => <Approval key={a.id} a={a} />)}
        <PlanCard d={d} busy={busyNow || bgN > 0} />
        {bgN > 0 && <BgRows d={d} />}
        {busyNow && <Working d={d} />}
        {!busyNow && <WfSuggest d={d} id={id} start={lastUserIdx} />}
        {done && changed.length > 0 && (
          <div className="files-card">
            <div className="h"><Icon n="check" s={15} c="var(--ok)" />Kết quả ({changed.length} file)</div>
            {changed.map(([p, diff]) => {
              const add = (diff.match(/^\+/gm) || []).length, del = (diff.match(/^-/gm) || []).length;
              return <div className="f" key={p} title={p} onClick={() => openFile(id, p)} onContextMenu={e => showMenu(e, [{ label: 'Mở', onClick: () => call('file.open', p) }, { label: 'Hiện trong Finder', onClick: () => call('file.reveal', p) }, { label: 'Chép đường dẫn', onClick: () => call('clipboard.write', p) }])}>
                <Icon n="file" s={14} /><span className="f-name"><b>{p.split('/').pop()}</b><span className="muted">{shortPath(p.slice(0, p.lastIndexOf('/')))}</span></span><button className="iconbtn sm" title="Hiện trong Finder" onClick={e => { e.stopPropagation(); call('file.reveal', p).catch(toastErr); }}><Icon n="folder" s={13} /></button>{diff && <><span style={{ color: 'var(--ok)' }}>+{add}</span><span style={{ color: 'var(--err)' }}>−{del}</span></>}
              </div>;
            })}
          </div>
        )}
        {done && <div className="done-banner"><Icon n="check" s={15} />Đã hoàn tất{d.lastResult?.durationMs ? ` · ${(d.lastResult.durationMs / 1000).toFixed(0)}s` : ''}{d.lastResult?.costUsd ? ` · chi phí ước tính theo giá API $${d.lastResult.costUsd.toFixed(3)} (gói đăng ký không bị tính thêm)` : ''}</div>}
      </div>
    </div>
    </div>
  );
});

const fmtDur = (sec: number) => (sec >= 3600 ? `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m` : sec >= 60 ? `${Math.floor(sec / 60)}m ${sec % 60}s` : `${sec}s`);
type PlanStep = { id: string; text: string; status: 'pending' | 'in_progress' | 'completed' };
/** The agent's to-do list (Claude TodoWrite / TaskCreate+TaskUpdate, Codex update_plan), as it stands now. */
function planOf(items: ChatItem[]): PlanStep[] {
  let steps: PlanStep[] = []; let n = 0;
  const st = (v: any): PlanStep['status'] => (v === 'completed' || v === 'done' ? 'completed' : v === 'in_progress' || v === 'inProgress' || v === 'active' ? 'in_progress' : 'pending');
  for (const it of items) {
    const tl = it.tool; if (!tl) continue; const nm = tl.name; const inp: any = tl.input || {};
    if (nm === 'TodoWrite' && Array.isArray(inp.todos)) steps = inp.todos.map((x: any, i: number) => ({ id: String(i), text: String((x.status === 'in_progress' && x.activeForm) || x.content || ''), status: st(x.status) }));
    else if (/update_plan$|^todo_list$/.test(nm) && Array.isArray(inp.plan || inp.items)) steps = (inp.plan || inp.items).map((x: any, i: number) => ({ id: String(i), text: String(x.step || x.content || x.text || ''), status: st(x.status) }));
    else if (nm === 'TaskCreate') { const m = /#(\d+)/.exec(tl.output || ''); const id = m ? m[1] : String(++n + 1000); steps = [...steps.filter(x => x.id !== id), { id, text: String(inp.subject || inp.description || ''), status: 'pending' }]; }
    else if (nm === 'TaskUpdate' && inp.taskId != null) {
      const id = String(inp.taskId);
      if (inp.status === 'deleted') steps = steps.filter(x => x.id !== id);
      else steps = steps.map(x => (x.id === id ? { ...x, status: inp.status ? st(inp.status) : x.status, text: inp.subject || x.text } : x));
    }
  }
  return steps.filter(x => x.text);
}
/** Claude-style checklist under the chat: each step with a circle that spins while it runs and ticks when done. */
function PlanCard({ d, busy }: { d: ConvData; busy: boolean }) {
  const steps = useMemo(() => planOf(d.items), [d.items]);
  const [open, setOpen] = useState(true);
  const left = steps.filter(x => x.status !== 'completed').length;
  if (!steps.length || (!busy && !left)) return null;
  const doneN = steps.length - left;
  return (
    <div className="plan-card">
      <button className="pc-h" onClick={() => setOpen(!open)}>
        <span>Danh sách việc</span><span className="pc-n">{doneN}/{steps.length}</span>
        <span className="pc-bar"><i style={{ width: `${(doneN / steps.length) * 100}%` }} /></span>
        <Icon n={open ? 'chevU' : 'chevD'} s={13} />
      </button>
      {open && steps.map(x => (
        <div key={x.id} className={`pc-row ${x.status}`}>
          <span className={`pc-ic ${x.status}`}>{x.status === 'completed' ? <Icon n="check" s={10} /> : null}</span>
          <span className="pc-t">{x.text}</span>
        </div>
      ))}
    </div>
  );
}
/** Jobs the agent left running in the background: the turn is over, the work is not. */
function BgRows({ d }: { d: ConvData }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, []);
  const busy = ['running', 'starting', 'waiting_approval'].includes(d.state);
  return (
    <div className="bg-rows">
      {(d.bg || []).map(b => (
        <div key={b.id} className="bg-row" title={b.desc}>
          <span className="pc-ic in_progress" />
          <span className="bg-k">{b.kind === 'local_agent' ? 'Trợ lý phụ' : b.kind === 'local_bash' ? 'Lệnh' : 'Chạy ngầm'}</span>
          <span className="bg-t">{b.summary || b.desc}</span>
          <span className="wk-s">{fmtDur(Math.max(0, Math.round((Date.now() - b.start) / 1000)))}</span>
        </div>
      ))}
      {!busy && <div className="bg-hint">AI đang đợi việc chạy ngầm xong rồi sẽ tự làm tiếp — chưa xong đâu, bạn cứ để đó.</div>}
    </div>
  );
}

/** Live line under the chat while the agent works (Claude-style): what it is doing + elapsed time. Shows the moment you press Enter. */
function Working({ d }: { d: ConvData }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, []);
  let start = d.sentAt || d.runSince || 0;
  if (!start) for (let i = d.items.length - 1; i >= 0; i--) if (d.items[i].role === 'user') { start = d.items[i].ts; break; }
  const sec = start ? Math.max(0, Math.round((Date.now() - start) / 1000)) : 0;
  const lastIt = d.items[d.items.length - 1];
  const tool = [...d.items].reverse().slice(0, 30).find(i => i.kind === 'tool' && i.tool?.status === 'running');
  const label = d.state === 'waiting_approval' ? 'Đang chờ bạn duyệt'
    : d.state === 'starting' ? 'Đang khởi động phiên…'
    : tool ? `Đang chạy ${tool.tool!.name} ${toolArg(tool.tool!.name, tool.tool!.input)}`.trim()
    : lastIt?.streaming && lastIt.kind === 'thinking' ? 'Đang suy luận…'
    : lastIt?.streaming && lastIt.kind === 'text' ? 'Đang viết…'
    : 'Đang suy nghĩ…';
  return (
    <div className={`working ${d.state === 'waiting_approval' ? 'warn' : ''}`}>
      <span className="wk-orb"><i /><i /><i /></span>
      <span className="wk-t">{label}</span>
      {sec > 0 && <span className="wk-s">{fmtDur(sec)}</span>}
    </div>
  );
}

/** Mini up/down buttons on the right edge — for remote desktop / touch where there is no scroll wheel. */
function ScrollBtns({ target }: { target: { current: HTMLDivElement | null } }) {
  const [pos, setPos] = useState({ top: true, bottom: true });
  useEffect(() => {
    const el = target.current; if (!el) return;
    const upd = () => setPos({ top: el.scrollTop < 8, bottom: el.scrollHeight - el.scrollTop - el.clientHeight < 8 });
    upd(); el.addEventListener('scroll', upd, { passive: true });
    const ro = new ResizeObserver(upd); ro.observe(el); if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => { el.removeEventListener('scroll', upd); ro.disconnect(); };
  }, [target]);
  const go = (dir: number, end = false) => { const el = target.current; if (!el) return; el.scrollTo({ top: end ? (dir > 0 ? el.scrollHeight : 0) : el.scrollTop + dir * el.clientHeight * 0.8, behavior: 'smooth' }); };
  return (
    <div className="scrollbtns">
      <button title="Lên đầu" disabled={pos.top} onClick={() => go(-1, true)}><Icon n="chevU" s={12} /><Icon n="chevU" s={12} /></button>
      <button title="Lên" disabled={pos.top} onClick={() => go(-1)}><Icon n="chevU" s={15} /></button>
      <button title="Xuống" disabled={pos.bottom} onClick={() => go(1)}><Icon n="chevD" s={15} /></button>
      <button title="Xuống cuối" disabled={pos.bottom} onClick={() => go(1, true)}><Icon n="chevD" s={12} /><Icon n="chevD" s={12} /></button>
    </div>
  );
}

const Item = memo(function Item({ it, prev, prov, nested, cid, last }: { it: ChatItem; prev?: ChatItem; prov: string; nested?: boolean; cid?: string; last?: boolean }) {
  const [open, setOpen] = useState(false);
  if (it.role === 'user') {
    const cu = cleanUserText(it.text || '');
    if (cu.auto) return (
      <div className="auto-msg"><span className="linkbtn" onClick={() => setOpen(!open)}><Icon n={open ? 'chevD' : 'chevR'} s={12} />{cu.auto.label}</span>{open && <pre className="thinking">{cu.auto.body}</pre>}</div>
    );
    const files = [...(it.attachments || []), ...cu.files.filter(f => !it.attachments?.some(a => a.path === f.path))];
    if (!cu.text && !files.length) return null;
    return (
      <div className="msg user">
        <div className="bubble-user">
          {files.length ? <div className="ufiles">{files.map(a => IMG_RE.test(a.name) || IMG_RE.test(a.path) ? <UImg key={a.path} a={a} cid={cid} /> : <span key={a.path} className="attach" title={a.path} onClick={() => call('file.open', a.path).catch(() => toast('File tạm này không còn trên máy.'))}><Icon n={/\.(png|jpe?g|gif|webp|heic)$/i.test(a.name) ? 'image' : 'clip'} s={12} />{/^codex-clipboard-/.test(a.name) ? 'Ảnh dán' : a.name}</span>)}</div> : null}
          {cu.text && <LongText text={cu.text} />}
        </div>
        <MsgBar it={it} cid={cid} text={cu.text} user />
      </div>
    );
  }
  if (it.kind === 'notice') return <div className={`notice ${it.role === 'error' ? 'err' : ''}`}>{it.text}</div>;
  if (it.kind === 'thinking') return it.text ? (
    <div><div className="muted small" style={{ cursor: 'pointer' }} onClick={() => setOpen(!open)}><Icon n={open ? 'chevD' : 'chevR'} s={12} /> Suy luận{it.streaming ? '…' : ''}</div>{open && <div className="thinking">{it.text}</div>}</div>
  ) : null;
  if (it.kind === 'plan') return <div className="tool"><div className="tool-h"><Icon n="list" s={14} /><span className="name">Kế hoạch</span></div><div className="tool-b"><pre>{it.text}</pre></div></div>;
  if (it.kind === 'tool' && it.tool) {
    const tl = it.tool; const arg = toolArg(tl.name, tl.input);
    const icon = tl.status === 'running' ? <span className="dot run" /> : tl.status === 'error' ? <span className="dot err" /> : tl.status === 'denied' ? <span className="dot warn" /> : <Icon n="check" s={13} c="var(--ok)" />;
    return (
      <div className={`tool ${nested ? 'nested' : ''}`}>
        <div className="tool-h" onClick={() => setOpen(!open)}>{icon}<span className="name">{tl.name}</span><span className="arg">{arg}</span><Icon n={open ? 'chevU' : 'chevD'} s={13} /></div>
        {open && <div className="tool-b">
          {tl.files?.map(f => <div key={f.path} style={{ marginBottom: 6 }}><div className="mono muted fp-link" title="Xem trong khung file" onClick={() => cid && openFile(cid, f.path)}>{f.path}</div>{f.diff && <pre className="diff">{f.diff.split('\n').slice(0, 400).map((l, i) => <span key={i} className={l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : ''}>{l + '\n'}</span>)}</pre>}</div>)}
          {tl.input != null && !tl.files?.some(f => f.diff) && <pre>{typeof tl.input === 'string' ? tl.input : JSON.stringify(tl.input, null, 2)}</pre>}
          {tl.output && <><div className="muted small" style={{ margin: '6px 0 3px' }}>Kết quả</div><pre>{tl.output.slice(0, 12000)}</pre></>}
        </div>}
      </div>
    );
  }
  return (
    <div className="msg bot" title={fmtDate(it.ts)} onContextMenu={e => { const sel = window.getSelection()?.toString().trim(); if (!it.text || it.streaming) return; e.preventDefault(); showMenu(e, [
        ...(sel ? [{ label: 'Lưu đoạn đã chọn vào Sổ tay', icon: 'save', onClick: () => noteFrom(sel, cid) }] : []),
        { label: 'Lưu cả câu trả lời vào Sổ tay', icon: 'save', onClick: () => noteFrom(it.text!, cid) },
        { label: 'Lưu làm mẫu prompt', icon: 'list', onClick: () => addPrompt({ name: (sel || it.text!).split('\n')[0].replace(/[#*`>]/g, '').trim().slice(0, 50), body: sel || it.text!, tags: [] }).then(() => toast('Đã lưu mẫu prompt')) },
        { label: 'Chép', icon: 'copy', onClick: () => call('clipboard.write', sel || it.text) },
      ]); }}>
      <div className="msg-body"><Markdown text={it.text || ''} streaming={it.streaming} />{cid && !it.streaming && <FileOutputs cid={cid} text={it.text || ''} />}
        {!it.streaming && it.text && <MsgBar it={it} cid={cid} text={it.text} last={last} />}</div>
    </div>
  );
});
// ---- Claude-style step grouping: consecutive tool / reasoning items collapse into one summary line ----
type Block = { kind: 'item'; key: string; it: ChatItem; prev?: ChatItem } | { kind: 'group'; key: string; items: ChatItem[]; live: boolean };
const isStep = (it: ChatItem) => it.role !== 'user' && (it.kind === 'tool' || it.kind === 'thinking');
function groupSteps(items: ChatItem[], running: boolean): Block[] {
  const out: Block[] = []; let run: ChatItem[] = []; let head = false;
  const flush = (last: boolean) => { if (run.length) out.push({ kind: 'group', key: 'g:' + run[0].id, items: run, live: last && running }); run = []; };
  for (const it of items) {
    if (isStep(it)) { if (it.kind === 'thinking' && !it.text) continue; run.push(it); continue; }
    flush(false);
    if (it.role === 'user') { head = false; out.push({ kind: 'item', key: it.id, it }); continue; }
    // the assistant name/avatar shows once per turn, like Claude
    out.push({ kind: 'item', key: it.id, it, prev: head ? it : undefined }); if (it.kind !== 'notice') head = true;
  }
  flush(true);
  return out;
}
function stepKind(it: ChatItem): string {
  if (it.kind === 'thinking') return 'think';
  const n = (it.tool?.name || '').toLowerCase();
  if (it.tool?.files?.length || /^(write|edit|multiedit|notebookedit)$|sửa file/.test(n)) return 'edit';
  if (/bash|shell|command/.test(n)) return 'cmd';
  if (/^read$|xem ảnh|view/.test(n)) return 'read';
  if (/grep|glob|search(?!.*web)|^ls$/.test(n) && !/web/.test(n)) return 'find';
  if (/web/.test(n)) return 'web';
  if (/^mcp|mcp/.test(n)) return 'mcp';
  if (/todo|plan/.test(n)) return 'plan';
  if (/task|agent/.test(n)) return 'agent';
  return 'other';
}
const STEP_LABEL: Record<string, (n: number) => string> = {
  cmd: n => `chạy ${n} lệnh`, edit: n => `sửa ${n} file`, read: n => `đọc ${n} file`, find: n => `tìm ${n} lần`, web: n => `tra web ${n} lần`,
  mcp: n => `dùng ${n} công cụ MCP`, plan: n => `cập nhật kế hoạch`, agent: n => `giao ${n} việc cho agent phụ`, think: () => 'suy luận', other: n => `dùng ${n} công cụ`,
};
function summarize(items: ChatItem[]) {
  const c = new Map<string, number>();
  for (const it of items) { const k = stepKind(it); c.set(k, (c.get(k) || 0) + 1); }
  const order = ['cmd', 'edit', 'read', 'find', 'web', 'mcp', 'agent', 'plan', 'other', 'think'];
  const parts = order.filter(k => c.has(k)).map(k => tr(STEP_LABEL[k](c.get(k)!))); // each piece alone, so the dictionary can match it
  const s = parts.join(', '); return s.charAt(0).toUpperCase() + s.slice(1);
}
function StepGroup({ items, live, cid }: { items: ChatItem[]; live: boolean; cid: string }) {
  const [open, setOpen] = useState(false);
  const tools = items.filter(i => i.kind === 'tool');
  const err = tools.some(i => i.tool?.status === 'error'); const denied = tools.some(i => i.tool?.status === 'denied');
  const current = live ? [...items].reverse().find(i => i.kind === 'tool' && i.tool?.status === 'running') || items[items.length - 1] : null;
  return (
    <div className={`steps ${open ? 'open' : ''}`}>
      <div className="steps-h" onClick={() => setOpen(!open)}>
        {live ? <span className="dot run" /> : err ? <span className="dot err" /> : denied ? <span className="dot warn" /> : <Icon n="check" s={13} c="var(--text3)" />}
        <span className="steps-t">{live && current ? (current.kind === 'tool' ? `${current.tool!.name} ${toolArg(current.tool!.name, current.tool!.input)}` : 'Đang suy luận…') : summarize(items)}</span>
        <Icon n={open ? 'chevD' : 'chevR'} s={13} />
      </div>
      {open && <div className="steps-b">{items.map(it => <Item key={it.id} it={it} prov="" nested cid={cid} />)}</div>}
    </div>
  );
}
const URL_RE = /(https?:\/\/[^\s<>"'`]+[^\s<>"'`.,;:!?)\]}])/gi;
/** Plain text with web links shown blue and clickable (opens in the browser). */
function Linked({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return <>{parts.map((p, i) => i % 2 ? <a key={i} className="ulink" href={p} onClick={e => { e.preventDefault(); e.stopPropagation(); call('shell.openExternal', p); }}>{p}</a> : p)}</>;
}
/** Same text as the textarea, drawn behind it, so links in the box can be blue while you type. */
function TaMirror({ text, mref }: { text: string; mref: React.RefObject<HTMLDivElement | null> }) {
  const parts = text.split(URL_RE);
  return <div className="ta-hl" ref={mref} aria-hidden>{parts.map((p, i) => i % 2 ? <span key={i} className="ulink">{p}</span> : p)}{'\n'}</div>;
}
function LongText({ text, max = 700 }: { text: string; max?: number }) {
  const [more, setMore] = useState(false);
  const long = text.length > max || text.split('\n').length > 12;
  if (!long || more) return <><Linked text={text} />{long && <div><button className="linkbtn" onClick={() => setMore(false)}>Thu gọn</button></div>}</>;
  return <div className="clamp"><div className="clamp-t"><Linked text={text} /></div><button className="linkbtn" onClick={() => setMore(true)}>Xem thêm</button></div>;
}
function toolArg(name: string, input: any): string {
  if (!input || typeof input !== 'object') return typeof input === 'string' ? input : '';
  for (const k of ['command', 'file_path', 'path', 'pattern', 'url', 'query', 'description', 'prompt']) {
    const v = input[k];
    if (typeof v === 'string' && v) return v.slice(0, 160);
    if (Array.isArray(v) && v.every(x => typeof x === 'string')) return v.join(' ').slice(0, 160);
  }
  try { return JSON.stringify(input).slice(0, 140); } catch { return ''; }
}

function Approval({ a }: { a: ApprovalRequest }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const decide = (decision: 'allow' | 'allow_session' | 'deny') => call('approvals.decide', { id: a.id, decision, answers }).catch(toastErr);
  if (a.kind === 'question') return (
    <div className="approval">
      <div className="h"><Icon n="info" s={15} c="var(--warn)" />{a.title}</div>
      {a.questions?.map(q => (
        <div key={q.id}><div style={{ fontWeight: 600, marginBottom: 4 }}>{q.header ? `${q.header}: ` : ''}{q.question}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{q.options.map(o => <button key={o.label} className={`ghost sm ${answers[q.id] === o.label ? 'on' : ''}`} style={answers[q.id] === o.label ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined} title={o.description} onClick={() => setAnswers({ ...answers, [q.id]: o.label })}>{o.label}</button>)}</div>
          <input className="input" style={{ width: '100%', marginTop: 6 }} placeholder="Hoặc nhập câu trả lời…" value={answers[q.id] && !q.options.some(o => o.label === answers[q.id]) ? answers[q.id] : ''} onChange={e => setAnswers({ ...answers, [q.id]: e.target.value })} />
        </div>
      ))}
      <div className="acts"><button className="btn-ok" onClick={() => decide('allow')}>Gửi trả lời</button><button className="btn-no" onClick={() => decide('deny')}>Bỏ qua</button></div>
    </div>
  );
  return (
    <div className="approval">
      <div className="h"><Icon n="shield" s={15} c="var(--warn)" />{a.title}</div>
      {a.detail && <div className="muted small" style={{ whiteSpace: 'pre-wrap' }}>{a.detail}</div>}
      {a.input != null && <pre>{JSON.stringify(a.input, null, 2).slice(0, 6000)}</pre>}
      <div className="acts">
        <button className="btn-ok" onClick={() => decide('allow')}>Cho phép</button>
        {a.canAlwaysAllow && <button className="btn-no" onClick={() => decide('allow_session')}>Luôn cho phép trong phiên này</button>}
        <button className="btn-no" style={{ color: 'var(--err)' }} onClick={() => decide('deny')}>Từ chối</button>
      </div>
    </div>
  );
}

function Composer({ id, d, busy, models, efforts, setOpts }: { id: string; d: ConvData; busy: boolean; models: any[] | null; efforts: string[]; setOpts: (o: any) => void }) {
  const [picker, setPicker] = useState<any[] | null>(null); const [pp, setPp] = useState(false);
  const t = useT(); const c = d.conv;
  const [text, setText] = useState(() => localStorage.getItem(`draft:${id}`) || '');
  // attachments + chosen skill are part of the draft too: kept per chat so leaving the page doesn't lose pasted images
  const [atts, setAtts] = useState<{ path: string; name: string }[]>(() => { try { return JSON.parse(localStorage.getItem(`draftAtts:${id}`) || '[]'); } catch { return []; } });
  const [skill, setSkill] = useState<{ name: string; path: string } | null>(() => { try { return JSON.parse(localStorage.getItem(`draftSkill:${id}`) || 'null'); } catch { return null; } });
  useEffect(() => { if (atts.length) localStorage.setItem(`draftAtts:${id}`, JSON.stringify(atts)); else localStorage.removeItem(`draftAtts:${id}`); }, [atts, id]);
  useEffect(() => { if (skill) localStorage.setItem(`draftSkill:${id}`, JSON.stringify(skill)); else localStorage.removeItem(`draftSkill:${id}`); }, [skill, id]);
  const ta = useRef<HTMLTextAreaElement>(null); const hl = useRef<HTMLDivElement>(null);
  const hasLink = /https?:\/\//i.test(text);
  useEffect(() => { const el = ta.current; if (el) { el.style.height = 'auto'; el.style.height = Math.min(260, el.scrollHeight) + 'px'; if (hl.current) hl.current.scrollTop = el.scrollTop; } localStorage.setItem(`draft:${id}`, text); }, [text, id]);
  useEffect(() => { ta.current?.focus(); }, [id]);
  useEffect(() => { const h = (e: any) => { if (e.detail?.id === id) { setText(e.detail.text); setTimeout(() => { ta.current?.focus(); const n = e.detail.text.length; ta.current?.setSelectionRange(n, n); }, 0); } }; window.addEventListener('nexora-insert', h); return () => window.removeEventListener('nexora-insert', h); }, [id]);
  const send = async () => {
    let v = text.trim(); if (!v && !atts.length) return;
    if (!v) v = atts.length > 1 ? 'Xem các ảnh/file đính kèm.' : 'Xem ảnh/file đính kèm.';
    setText(''); const a = atts; setAtts([]); const sk = skill; setSkill(null);
    // a run is going: the message joins it right away. Slash commands run on their own, so they wait for the turn to end.
    const cmd = c.provider === 'claude' && /^\/[\w:-]+(\s|$)/.test(v);
    const st = getState().data[id]?.state; const running = st === 'running' || st === 'waiting_approval';
    if (st === 'starting' || (running && cmd) || (!running && d.queue?.length)) { queueMsg(id, { text: v, atts: a, skill: sk, wait: cmd }); return; }
    try { await sendMsg(id, v, a, sk); }
    catch (e) { if (running) { queueMsg(id, { text: v, atts: a, skill: sk, wait: true }); drainQueue(id); } else { toastErr(e); setText(v); setAtts(a); } }
  };
  const openTools = async () => {
    if (picker) return setPicker(null);
    try {
      const ext = await loadExt(c.account_id);
      const list = ext.skills.map((s: any) => ({ kind: 'skill', name: s.name, description: s.description, path: s.path, group: s.group }));
      if (c.provider === 'claude') for (const cm of (ext.commands || []).filter((x: any) => !ext.skills.some((s: any) => s.name === x.name))) list.push({ kind: 'cmd', name: cm.name, description: cm.description });
      setPicker(list);
    } catch (e) { toastErr(e); }
  };
  const pick = (s: any) => { setPicker(null); if (s.kind === 'skill' && c.provider === 'codex') setSkill({ name: s.name, path: s.path }); else setText(`/${s.name} ${text}`); ta.current?.focus(); };
  const modelLabel = (() => { const m = models?.find(x => x.id === c.model); const n = m?.name || c.model || (models === null ? 'Model…' : 'Model mặc định'); return c.effort ? `${n} · ${c.effort}` : n; })();
  const openModel = (el: HTMLElement) => {
    setPicker(null);
    const items: any[] = [{ label: 'Model', header: true }, { label: 'Mặc định', checked: !c.model, onClick: () => setOpts({ model: null }) }];
    for (const m of models || []) if (m.id !== 'default') items.push({ label: m.name || m.id, hint: m.description, checked: c.model === m.id, onClick: () => setOpts({ model: m.id }) });
    if (c.model && models && !models.some(m => m.id === c.model)) items.push({ label: c.model, checked: true, onClick: () => {} });
    if (efforts.length) { items.push({ sep: true }, { label: 'Mức suy luận', header: true }, { label: 'Mặc định', checked: !c.effort, onClick: () => setOpts({ effort: null }) }); for (const e of efforts) items.push({ label: EFFORT_VI[e] ? `${EFFORT_VI[e]} (${e})` : e, checked: c.effort === e, onClick: () => setOpts({ effort: e }) }); }
    menuAt(el, items);
  };
  return (
    <div className="composer-wrap" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const fs = [...e.dataTransfer.files].map(f => ({ path: window.nexora.pathForFile(f), name: f.name })).filter(f => f.path); setAtts([...atts, ...fs]); }}>
      {picker && <SkillPicker list={picker} onPick={pick} onClose={() => setPicker(null)} />}
      {pp && <PromptPicker current={text} onClose={() => setPp(false)} onPick={v => { setPp(false); setText(text.trim() ? `${text.trimEnd()}\n\n${v}` : v); setTimeout(() => ta.current?.focus(), 0); }} />}
      {!!d.queue?.length && <div className="queue">
        {d.queue.map((q, i) => <div key={q.id} className="q-item">
          <Icon n="clock" s={13} /><span className="q-t" title={q.text}>{q.atts.length ? `📎${q.atts.length} · ` : ''}{q.text}</span>
          <span className="muted small">{i === 0 ? (d.hold ? 'đang tạm giữ' : busy ? (q.wait ? 'gửi khi xong lượt này' : 'đang gửi…') : 'đang gửi…') : `thứ ${i + 1}`}</span>
          {i === 0 && (d.hold || !busy) && <button className="linkbtn" onClick={() => { holdQueue(id, false); drainQueue(id); }}>Gửi ngay</button>}
          <button className="iconbtn sm" title="Sửa (đưa lại vào ô chat)" onClick={() => { unqueue(id, q.id); setText(text.trim() ? `${q.text}\n${text}` : q.text); setAtts(x => [...q.atts, ...x]); ta.current?.focus(); }}><Icon n="edit" s={13} /></button>
          <button className="iconbtn sm" title="Bỏ" onClick={() => unqueue(id, q.id)}><Icon n="x" s={13} /></button>
        </div>)}
      </div>}
      <div className="composer">
        {(atts.length > 0 || skill) && <div>{skill && <span className="attach"><Icon n="sparkle" s={12} />skill: {skill.name}<span onClick={() => setSkill(null)} style={{ cursor: 'pointer' }}><Icon n="x" s={11} /></span></span>}{atts.map(a => /\.(png|jpe?g|gif|webp)$/i.test(a.path)
          ? <span key={a.path} className="att-thumb" title={a.name}><img src={fileUrl(a.path)} alt={a.name} /><button title="Bỏ ảnh" onClick={() => setAtts(atts.filter(x => x.path !== a.path))}><Icon n="x" s={11} /></button></span>
          : <span key={a.path} className="attach" title={a.path}><Icon n="clip" s={12} />{a.name}<span onClick={() => setAtts(atts.filter(x => x.path !== a.path))} style={{ cursor: 'pointer' }}><Icon n="x" s={11} /></span></span>)}</div>}
        <div className={`ta-wrap ${hasLink ? 'links' : ''}`}>{hasLink && <TaMirror text={text} mref={hl} />}
        <textarea ref={ta} rows={1} value={text} onScroll={e => { if (hl.current) { hl.current.scrollTop = e.currentTarget.scrollTop; hl.current.scrollLeft = e.currentTarget.scrollLeft; } }} onSelect={e => { const el = e.currentTarget; requestAnimationFrame(() => { if (hl.current) hl.current.scrollTop = el.scrollTop; }); }} onPaste={async e => {
            // screenshots / copied images: save as files and attach; copied Finder files: attach by path
            let files = [...e.clipboardData.files];
            if (!files.length) files = [...e.clipboardData.items].filter(i => i.kind === 'file').map(i => i.getAsFile()).filter(Boolean) as File[];
            if (!files.length) {
              // no file in the web clipboard: maybe a bare image (copied from Preview/Slack/a browser) — only when there's no text to paste
              if (e.clipboardData.getData('text/plain')) return;
              e.preventDefault();
              const r = await call('clipboard.pasteImage').catch(() => null);
              if (r) setAtts(prev => [...prev, r]);
              return;
            }
            e.preventDefault();
            const add: { path: string; name: string }[] = [];
            for (const f of files) {
              const p = window.nexora.pathForFile(f);
              if (p) add.push({ path: p, name: f.name });
              else if (f.type.startsWith('image/')) { try { add.push(await call('file.savePaste', new Uint8Array(await f.arrayBuffer()), f.type)); } catch (err) { toastErr(err); } }
            }
            if (add.length) setAtts(prev => [...prev, ...add.filter(a => !prev.some(x => x.path === a.path))]);
          }} placeholder={busy ? 'Nhập tiếp — Enter là gửi luôn, AI đọc ngay trong lượt đang chạy…' : t('placeholder', { p: c.provider === 'claude' ? 'Claude Code' : 'Codex' })} onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
            // Esc = stop the run (like Claude Code); ↑ in an empty box = bring back the last thing you asked
            else if (e.key === 'Escape' && busy) { e.preventDefault(); if (d.queue?.length) holdQueue(id, true); call('convs.stop', id).then(() => toast('Đã dừng (Esc)')).catch(toastErr); }
            else if (e.key === 'ArrowUp' && !text) { const q = d.queue?.[d.queue.length - 1]; if (q) { e.preventDefault(); unqueue(id, q.id); setText(q.text); setAtts(q.atts); return; } const u = [...d.items].reverse().find(i => i.role === 'user' && !cleanUserText(i.text || '').auto); if (u) { e.preventDefault(); setText(cleanUserText(u.text || '').text || ''); } }
          }} /></div>
        <div className="cbar">
          <button className="iconbtn" title="Đính kèm file" onClick={async () => setAtts([...atts, ...(await call('dialog.pickFiles'))])}><Icon n="clip" /></button>
          <button className={`iconbtn ${picker ? 'on' : ''}`} title="Skills & lệnh" onClick={openTools}><Icon n="grid" /></button>
          <button className={`iconbtn ${pp ? 'on' : ''}`} title="Mẫu prompt (thư viện)" onClick={() => { setPicker(null); setPp(!pp); }}><Icon n="list" /></button>
          <span className="spacer" />
          <MicButton onText={v => { setText(text.trim() ? `${text.trimEnd()} ${v}` : v); setTimeout(() => ta.current?.focus(), 0); }} />
          <UsageRing accountId={c.account_id} />
          <button className="ghost sm modelbtn" title="Model và mức suy luận" onClick={e => openModel(e.currentTarget)}>{modelLabel}<Icon n="chevD" s={12} /></button>
          {d.state === 'interrupted' && <span className="muted small">Phiên trước bị gián đoạn — gửi tin nhắn để resume.</span>}
          {busy && (text.trim() || atts.length) ? <button className="sendbtn" onClick={send} title="Gửi luôn vào lượt đang chạy (Enter)"><Icon n="send" /></button> : null}
          {busy ? <button className="stopbtn" onClick={() => { if (d.queue?.length) holdQueue(id, true); call('convs.stop', id).then(() => toast(d.queue?.length ? 'Đã dừng · tin nhắn đang chờ được giữ lại' : 'Đã gửi lệnh dừng')).catch(toastErr); }}><Icon n="stop" s={13} />{t('stop')}</button>
            : <button className="sendbtn" disabled={!text.trim() && !atts.length} onClick={send} title="Gửi (Enter)"><Icon n="send" /></button>}
        </div>
      </div>
    </div>
  );
}

const IMG_RE = /\.(png|jpe?g|gif|webp|heic)$/i;
function UImg({ a, cid }: { a: { path: string; name: string }; cid?: string }) {
  const [bad, setBad] = useState(false);
  if (bad) return <span className="attach" title={a.path} onClick={() => call('file.open', a.path).catch(() => toast('File tạm này không còn trên máy.'))}><Icon n="image" s={12} />{/^(codex-clipboard-|Ảnh dán)/.test(a.name) ? 'Ảnh dán' : a.name}</span>;
  return <img className="u-img" src={fileUrl(a.path)} alt={a.name} title={a.name} onError={() => setBad(true)} onClick={() => cid ? openFile(cid, a.path) : call('file.open', a.path)} />;
}
const hhmm = (ts?: number) => ts ? new Date(ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '';
/** Hover bar under a message, like Claude / Codex: time, copy, edit or retry, read aloud, save to notebook. */
function MsgBar({ it, cid, text, user, last }: { it: ChatItem; cid?: string; text: string; user?: boolean; last?: boolean }) {
  const [ok, setOk] = useState(false);
  const copy = () => call('clipboard.write', text).then(() => { setOk(true); setTimeout(() => setOk(false), 1200); });
  const put = (v: string) => cid && window.dispatchEvent(new CustomEvent('nexora-insert', { detail: { id: cid, text: v } }));
  const retry = () => {
    if (!cid) return; const d = getState().data[cid]; if (!d) return;
    const i = d.items.findIndex(x => x.id === it.id); let u: ChatItem | undefined;
    for (let j = i; j >= 0; j--) if (d.items[j].role === 'user' && !cleanUserText(d.items[j].text || '').auto) { u = d.items[j]; break; }
    if (!u) return toast('Không tìm thấy câu hỏi để chạy lại.');
    const v = cleanUserText(u.text || '').text || u.text || '';
    const busy = ['running', 'starting', 'waiting_approval'].includes(d.state);
    if (busy) { queueMsg(cid, { text: v, atts: u.attachments || [], wait: true }); toast('Đã xếp hàng chạy lại khi xong lượt này'); }
    else sendMsg(cid, v, u.attachments || []).catch(toastErr);
  };
  return (
    <div className={`msgbar ${user ? 'u' : ''} ${last ? 'show' : ''}`}>
      <span className="mb-time" title={fmtDate(it.ts)}>{hhmm(it.ts)}</span>
      {user && <button title="Sửa — đưa lại vào ô chat" onClick={() => put(text)}><Icon n="edit" s={14} /></button>}
      {!user && <button title="Chạy lại câu hỏi này" onClick={retry}><Icon n="retry" s={14} /></button>}
      <button title={ok ? 'Đã chép' : 'Chép'} onClick={copy}><Icon n={ok ? 'check' : 'copy'} s={14} /></button>
      {!user && <button title="Lưu vào Sổ tay (bôi đen để lưu một đoạn)" onClick={() => noteFrom(window.getSelection()?.toString().trim() || text, cid)}><Icon n="save" s={14} /></button>}
    </div>
  );
}

/** Save text from a chat to the notebook, with the chat title as source. */
function noteFrom(text: string, cid?: string) {
  const conv = cid ? getState().data[cid]?.conv : null;
  const first = text.split('\n').find(l => l.trim())?.replace(/[#*`>_\-]/g, '').trim() || 'Ghi chú';
  saveToNotes({ title: first.slice(0, 70), tags: [], body: text, source: conv?.title || null, convId: cid || null });
}

const EFFORT_VI: Record<string, string> = { minimal: 'Tối thiểu', low: 'Thấp', medium: 'Vừa', high: 'Cao', xhigh: 'Rất cao', max: 'Tối đa', ultra: 'Siêu cao, tự chia việc', persistent: 'Bền bỉ, cho việc chạy lâu' };

/** Skills & commands with their descriptions, searchable — so you can see what a skill does before using it. */
function SkillPicker({ list, onPick, onClose }: { list: any[]; onPick: (s: any) => void; onClose: () => void }) {
  const [q, setQ] = useState(''); const [sel, setSel] = useState<any>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest('.cbar')) onClose(); }; window.addEventListener('mousedown', h); return () => window.removeEventListener('mousedown', h); }, []);
  const n = q.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const f = list.filter(s => !n || `${s.name} ${s.description || ''}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(n));
  const cur = sel && f.includes(sel) ? sel : f[0];
  return (
    <div className="skillpick" ref={ref} onKeyDown={e => { if (e.key === 'Escape') onClose(); if (e.key === 'Enter' && cur) onPick(cur); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const i = f.indexOf(cur) + (e.key === 'ArrowDown' ? 1 : -1); if (f[i]) setSel(f[i]); } }}>
      <input className="input" autoFocus placeholder={`Tìm trong ${list.length} skill & lệnh (tên hoặc mô tả)…`} value={q} onChange={e => setQ(e.target.value)} />
      <div className="sp-body">
        <div className="sp-list">
          {f.length === 0 && <div className="muted small" style={{ padding: 10 }}>Không có kết quả.</div>}
          {f.slice(0, 200).map(s => <div key={s.kind + s.name} className={`sp-it ${s === cur ? 'on' : ''}`} onMouseEnter={() => setSel(s)} onClick={() => onPick(s)}>
            <div className="sp-n">{s.kind === 'cmd' ? '/' : ''}{s.name}</div>
            <div className="sp-d">{s.description || 'Không có mô tả.'}</div>
          </div>)}
        </div>
        {cur && <div className="sp-detail">
          <div className="sp-n">{cur.kind === 'cmd' ? 'Lệnh /' : 'Skill '}{cur.name}</div>
          <div className="sp-full">{cur.description || 'Skill này không có mô tả. Có thể hỏi trong chat: "skill ' + cur.name + ' dùng để làm gì?"'}</div>
          {cur.group && <div className="muted small">Nguồn: {cur.group}</div>}
          <div className="muted small" style={{ marginTop: 'auto' }}>Enter hoặc bấm để dùng · Esc để đóng</div>
        </div>}
      </div>
    </div>
  );
}

// ---- Files the agent produced/mentioned: play videos, show images, one click to the folder ----
const PATH_RE = /\]\(((?:\/|~\/|file:\/\/)[^)\s]+)\)|`((?:\/|~\/)[^`\n]+|[\w.\-]+(?:\/[\w.\- ]+)*\.[a-z0-9]{2,5}|[\w.\-]+(?:\/[\w.\- ]+)+\/?)`|(?:^|[\s(])((?:\/Users|\/Volumes|~)\/[^\s`'"()<>\]]+)/gim;
function mentionedPaths(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(PATH_RE)) {
    let p = (m[1] || m[2] || m[3] || '').replace(/^file:\/\//, '').replace(/[.,;:!?]+$/, '');
    try { p = decodeURIComponent(p); } catch {}
    if (p && !/^https?:/.test(p) && p.length < 400 && !out.includes(p)) out.push(p);
  }
  return out;
}
function FileOutputs({ cid, text }: { cid: string; text: string }) {
  const cands = useMemo(() => mentionedPaths(text), [text]);
  const [files, setFiles] = useState<any[]>([]);
  useEffect(() => { let live = true; if (cands.length) call('file.probe', cid, cands).then(r => live && setFiles(r || [])).catch(() => {}); return () => { live = false; }; }, [cid, cands.join('|')]);
  if (!files.length) return null;
  const media = files.filter(f => f.kind === 'video' || f.kind === 'image' || f.kind === 'audio').slice(0, 4);
  return (
    <div className="outputs">
      {media.map(f => <div key={f.path} className={`out-media ${f.kind}`}>
        {f.kind === 'video' ? <video src={fileUrl(f.path)} controls preload="metadata" playsInline /> : f.kind === 'image' ? <img src={fileUrl(f.path)} alt={f.name} onClick={() => call('file.open', f.path)} /> : <audio src={fileUrl(f.path)} controls preload="metadata" />}
      </div>)}
      <div className="out-chips">
        {files.map(f => <span key={f.path} className="out-chip" title={f.path}>
          <span className="out-name" onClick={() => f.kind === 'file' ? openFile(cid, f.path) : call('file.open', f.path).catch(toastErr)}><Icon n={f.kind === 'dir' ? 'folder' : f.kind === 'image' ? 'image' : f.kind === 'video' ? 'play' : 'file'} s={13} />{f.name}</span>
          <button className="out-dir" title="Mở thư mục chứa trong Finder" onClick={() => (f.kind === 'dir' ? call('file.open', f.path) : call('file.reveal', f.path)).catch(toastErr)}><Icon n="folder" s={13} /></button>
        </span>)}
      </div>
    </div>
  );
}
