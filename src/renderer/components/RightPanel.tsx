import { useEffect, useState } from 'react';
import { call } from '../api';
import { useStore, set, setUI, activeAccountId, accountById } from '../state';
import { useT } from '../i18n';
import { Icon, ProvBadge } from './Icon';
import { QuotaBar, usageStatus } from './Quota';
import { fmtDate, shortPath, toastErr, resetWhen } from './ui';
import { loadExt } from './Chat';
import { Resizer } from './Sidebar';

function Card({ id, title, icon, extra, children }: { id: string; title: string; icon: string; extra?: React.ReactNode; children: React.ReactNode }) {
  const collapsed = useStore(s => s.ui.collapsed[`r:${id}`]); const ui = useStore(s => s.ui);
  return (
    <div className="card">
      <div className="card-h" onClick={() => setUI({ collapsed: { ...ui.collapsed, [`r:${id}`]: !collapsed } })}><Icon n={icon} s={15} c="var(--accent)" /><span className="grow">{title}</span>{extra}<Icon n={collapsed ? 'chevD' : 'chevU'} s={13} /></div>
      {!collapsed && <div className="card-b">{children}</div>}
    </div>
  );
}

export function RightPanel() {
  const t = useT();
  const ui = useStore(s => s.ui); const activeId = useStore(s => s.activeId); const d = useStore(s => (s.activeId ? s.data[s.activeId] : null)); const accounts = useStore(s => s.accounts);
  const conv = d?.conv;
  const accId = conv?.account_id || activeAccountId(ui.providerFilter === 'codex' ? 'codex' : 'claude');
  const acc = accId ? accountById(accId) : null;
  const [ext, setExt] = useState<any>(null); const [extErr, setExtErr] = useState<string | null>(null);
  const mcpOpen = !ui.collapsed['r:mcp'];
  useEffect(() => { let live = true; setExt(null); setExtErr(null); if (acc && mcpOpen && (acc.provider === 'claude' || acc.provider === 'codex')) loadExt(acc.id).then(x => live && setExt(x)).catch(e => live && setExtErr(e.message)); return () => { live = false; }; }, [acc?.id, mcpOpen]);
  const windows = acc?.usage?.windows || [];
  const main = windows.filter((w: any) => ['five_hour', 'seven_day'].includes(w.metric));
  const cliAccounts = accounts.filter(a => a.provider === 'claude' || a.provider === 'codex');
  return (
    <div className="right" style={{ width: ui.rightW }}>
      <Card id="usage" title={t('usage')} icon="monitor" extra={acc && <button className="iconbtn" style={{ width: 22, height: 22 }} title={t('refresh')} onClick={e => { e.stopPropagation(); call('usage.refresh', acc.id).catch(toastErr); }}><Icon n="refresh" s={13} /></button>}>
        {acc ? <>
          <div className="muted small" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><ProvBadge p={acc.provider} s={13} />{acc.label}</div>
          {main.length ? main.map((w: any) => <QuotaBar key={w.metric} w={w} />) : <div className="muted small">{acc.auth_state === 'logged_out' ? t('needAuth') : t('noData')}</div>}
          {windows.filter((w: any) => !['five_hour', 'seven_day'].includes(w.metric)).map((w: any) => <QuotaBar key={w.metric} w={w} compact />)}
          {main[0] && <div className="muted small" style={{ display: 'flex', alignItems: 'center', gap: 5 }}><Icon n="cal" s={12} />{t('reset')}: {resetWhen(main.find((w: any) => w.metric === 'seven_day')?.resetsAt || main[0].resetsAt)}</div>}
        </> : <div className="muted small">{t('noData')}</div>}
      </Card>
      <Card id="session" title={t('sessionInfo')} icon="info">
        {conv ? <div className="kv selectable">
          <span className="k">{t('account')}</span><span className="v" title={acc?.email || ''}>{acc?.label}</span>
          <span className="k">Email</span><span className="v">{acc?.email || '—'}</span>
          <span className="k">{t('model')}</span><span className="v">{(d as any).liveModel || conv.model || 'mặc định'}</span>
          <span className="k">Effort</span><span className="v">{conv.effort || 'mặc định'}</span>
          <span className="k">{t('workspace')}</span><span className="v" title={conv.cwd || ''}>{shortPath(conv.cwd)}</span>
          <span className="k">Session</span><span className="v mono" title={conv.session_id || ''}>{conv.session_id ? conv.session_id.slice(0, 13) + '…' : 'chưa bắt đầu'}</span>
          <span className="k">Nguồn</span><span className="v">{conv.source === 'nexora' ? 'NEXORA' : conv.source === 'claude-local' ? 'Claude Code (local)' : 'Codex (local)'}</span>
          <span className="k">{t('status')}</span><span className="v">{d?.state}</span>
        </div> : <div className="muted small">Chưa mở cuộc trò chuyện.</div>}
      </Card>
      <Card id="mcp" title={t('pluginsMcp')} icon="plug" extra={ext && <span className="chip" style={{ height: 18 }}>{ext.mcp.length + ext.plugins.length}</span>}>
        {!acc || !(acc.provider === 'claude' || acc.provider === 'codex') ? <div className="muted small">—</div>
          : extErr ? <div className="small" style={{ color: 'var(--err)' }}>{extErr}</div>
            : !ext ? <div className="muted small">Đang kiểm tra kết nối thực tế…</div>
              : <>
                {ext.mcp.slice(0, 8).map((m: any) => (
                  <div key={m.name} style={{ display: 'flex', alignItems: 'center', gap: 7 }} title={m.error || `${m.tools?.length || 0} tools`}>
                    <span className={`dot ${m.status === 'connected' || m.status === 'ready' ? 'ok' : m.status === 'failed' ? 'err' : m.status === 'needs-auth' ? 'warn' : ''}`} />
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</span><span className="muted small">{m.status}</span>
                  </div>
                ))}
                {!ext.mcp.length && <div className="muted small">Không có MCP server.</div>}
                <div className="muted small">{ext.plugins.length} plugin · {ext.skills.length} skill</div>
                <button className="ghost sm" onClick={() => set({ page: 'extensions' })}>Quản lý<Icon n="chevR" s={12} /></button>
              </>}
      </Card>
      <Card id="mon" title={t('monitorSummary')} icon="monitor">
        {cliAccounts.map(a => {
          const w = a.usage.windows.find((x: any) => x.metric === 'five_hour'); const wk = a.usage.windows.find((x: any) => x.metric === 'seven_day');
          const st = usageStatus(a);
          return (
            <div key={a.id} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><ProvBadge p={a.provider} s={13} /><span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.label}</span>
                {w ? <b className="small">{(100 - w.usedPercent).toFixed(0)}%</b> : <span className={`small`} style={{ color: st.tone ? `var(--${st.tone})` : 'var(--text3)' }}>{st.tone === 'ok' ? t('noData') : st.label}</span>}</div>
              {w && <div className={`bar ${100 - w.usedPercent < 15 ? 'err' : 100 - w.usedPercent < 40 ? 'warn' : 'ok'}`} title={`5 giờ: còn ${(100 - w.usedPercent).toFixed(0)}% · Tuần: ${wk ? `còn ${(100 - wk.usedPercent).toFixed(0)}%` : '—'}`}><i style={{ width: `${100 - w.usedPercent}%` }} /></div>}
            </div>
          );
        })}
        <button className="ghost sm" style={{ alignSelf: 'flex-end' }} onClick={() => set({ page: 'home' })}>{t('viewDetail')}<Icon n="chevR" s={12} /></button>
      </Card>
      <Resizer side="right" />
    </div>
  );
}
