// AI Monitor: quota/credit snapshots from official sources only. Never fabricates numbers.
// Claude Code: SDK `get_usage` control request (claude.ai usage endpoint the CLI itself uses) + live rate_limit_event.
// Codex: app-server `account/rateLimits/read` + `account/rateLimits/updated`.
// ElevenLabs: official REST API with the user's API key (stored in Keychain).
// Kling / Dreamina / future platforms: connectors.ts (official remote MCP with OAuth, or the platform's CLI).
// Everything else: manual entry, clearly labelled as such.
import { q, getSetting, setSetting } from './db';
import { emit, now, log } from './core';
import { listAccounts, getAccount, getSecret, providerDef, type Account } from './accounts';
import { notify } from './store';

export type Metric = 'five_hour' | 'seven_day' | 'seven_day_opus' | 'seven_day_sonnet' | 'credits' | 'characters';
const LABEL: Record<string, string> = { five_hour: '5 giờ', seven_day: 'Tuần', seven_day_opus: 'Tuần · Opus', seven_day_sonnet: 'Tuần · Sonnet', credits: 'Credit', characters: 'Ký tự' };

function save(accountId: string, metric: string, s: { usedPercent?: number | null; used?: number | null; total?: number | null; unit?: string; resetsAt?: number | null; source: string; raw?: unknown }) {
  const prev = latest(accountId, metric);
  q.run('INSERT INTO usage_snapshots(account_id,metric,used_percent,used,total,unit,resets_at,source,raw,fetched_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
    accountId, metric, s.usedPercent ?? null, s.used ?? null, s.total ?? null, s.unit ?? null, s.resetsAt ?? null, s.source, s.raw ? JSON.stringify(s.raw).slice(0, 4000) : null, now());
  // keep history compact: one row per 10 minutes per metric older than a day
  q.run(`DELETE FROM usage_snapshots WHERE account_id=? AND metric=? AND fetched_at < ? AND id NOT IN (
           SELECT MAX(id) FROM usage_snapshots WHERE account_id=? AND metric=? GROUP BY fetched_at/600000)`, accountId, metric, now() - 86400_000, accountId, metric);
  const acc = getAccount(accountId);
  if (acc && s.usedPercent != null) {
    const remaining = 100 - s.usedPercent;
    const prevRem = prev?.used_percent != null ? 100 - prev.used_percent : null;
    if (remaining <= 15 && (prevRem == null || prevRem > 15)) notify('quota_low', `${acc.label}: hạn mức ${LABEL[metric] || metric} sắp hết`, `Còn ${remaining.toFixed(0)}%`, null);
    if (prev?.resets_at && prev.resets_at < now() && prevRem != null && remaining > prevRem + 20) notify('quota_reset', `${acc.label}: hạn mức ${LABEL[metric] || metric} đã reset`, `Còn ${remaining.toFixed(0)}%`, null);
  }
  emit('usage:changed', { accountId });
}
const latest = (accountId: string, metric: string) => q.get<any>('SELECT * FROM usage_snapshots WHERE account_id=? AND metric=? ORDER BY id DESC LIMIT 1', accountId, metric);

export function ingestClaudeRateLimit(accountId: string, info: any) {
  if (!info?.rateLimitType || info.utilization == null) return;
  // utilization from rate_limit_event is a 0–1 fraction in some versions, 0–100 in others
  const pct = info.utilization <= 1 ? info.utilization * 100 : info.utilization;
  save(accountId, info.rateLimitType, { usedPercent: pct, resetsAt: info.resetsAt ? info.resetsAt * 1000 : null, source: 'claude-code:rate_limit_event', raw: info });
}
export function ingestClaudeUsage(accountId: string, u: any) {
  if (!u || u.error) return;
  const rl = u.rate_limits || {};
  for (const k of ['five_hour', 'seven_day', 'seven_day_opus', 'seven_day_sonnet']) {
    const w = rl[k]; if (!w || w.utilization == null) continue;
    save(accountId, k, { usedPercent: w.utilization_precise ?? w.utilization, resetsAt: w.resets_at ? Date.parse(w.resets_at) : null, source: 'claude-code:get_usage', raw: w });
  }
  if (u.subscription_type) q.run('UPDATE accounts SET plan=? WHERE id=? AND (plan IS NULL OR plan<>?)', u.subscription_type, accountId, u.subscription_type);
}
export function ingestCodexRateLimits(accountId: string, r: any) {
  const snap = r?.rateLimits ?? r; if (!snap) return;
  const map: [string, any][] = [];
  if (snap.primary) map.push([snap.primary.windowDurationMins === 300 || !snap.secondary ? 'five_hour' : 'primary', snap.primary]);
  if (snap.secondary) map.push([snap.secondary.windowDurationMins === 10080 ? 'seven_day' : 'secondary', snap.secondary]);
  for (const [metric, w] of map) save(accountId, metric, { usedPercent: w.usedPercent, resetsAt: w.resetsAt ? w.resetsAt * 1000 : null, source: 'codex:app-server', raw: w });
  if (snap.credits && (snap.credits.hasCredits || Number(snap.credits.balance) > 0)) save(accountId, 'credits', { used: null, total: Number(snap.credits.balance), unit: 'credits', source: 'codex:app-server', raw: snap.credits });
  if (snap.planType) q.run('UPDATE accounts SET plan=? WHERE id=?', snap.planType, accountId);
  // per-model limits published by the provider
  for (const [id, s] of Object.entries<any>(r?.rateLimitsByLimitId || {})) if (id !== 'codex' && s?.primary) save(accountId, `limit:${id}`, { usedPercent: s.primary.usedPercent, resetsAt: s.primary.resetsAt ? s.primary.resetsAt * 1000 : null, source: 'codex:app-server', raw: s });
}

// ---- refresh per adapter ----
const inflight = new Map<string, Promise<any>>();
export function refreshAccount(accountId: string): Promise<any> {
  if (inflight.has(accountId)) return inflight.get(accountId)!;
  const p = (async () => {
    const a = getAccount(accountId); if (!a) return;
    const def = providerDef(a.provider);
    try {
      if (def?.adapter === 'claude-cli') {
        const { claudeControlProbe } = await import('./claude');
        const r = await claudeControlProbe(a, { usage: true });
        if (r.account?.email) q.run("UPDATE accounts SET email=?, plan=COALESCE(?,plan), auth_state='ok', auth_checked_at=? WHERE id=?", r.account.email, r.account.subscriptionType ?? null, now(), a.id);
        ingestClaudeUsage(a.id, r.usage);
        return { ok: true, models: r.models };
      }
      if (def?.adapter === 'codex-cli') {
        const { codexServer } = await import('./codex');
        const s = await codexServer(a.id);
        const r = await s.request('account/rateLimits/read', undefined);
        ingestCodexRateLimits(a.id, r);
        return { ok: true };
      }
      if (def?.adapter === 'elevenlabs-api') {
        const key = getSecret(`${a.id}:apiKey`);
        if (!key) return { ok: false, reason: 'need_key' };
        const res = await fetch('https://api.elevenlabs.io/v1/user/subscription', { headers: { 'xi-api-key': key } });
        if (res.status === 401) { q.run("UPDATE accounts SET auth_state='expired' WHERE id=?", a.id); return { ok: false, reason: 'auth' }; }
        const j: any = await res.json();
        save(a.id, 'characters', { used: j.character_count, total: j.character_limit, usedPercent: j.character_limit ? (j.character_count / j.character_limit) * 100 : null, unit: 'ký tự', resetsAt: j.next_character_count_reset_unix ? j.next_character_count_reset_unix * 1000 : null, source: 'elevenlabs:api', raw: { tier: j.tier, status: j.status } });
        q.run("UPDATE accounts SET plan=?, auth_state='ok', auth_checked_at=? WHERE id=?", j.tier ?? null, now(), a.id);
        return { ok: true };
      }
      if (def?.adapter === 'connector' && def.connector) {
        const C = await import('./connectors');
        const r = def.connector.type === 'mcp' ? await C.mcpReadCredits(def.connector, a) : await C.cliReadCredits(def.connector, a);
        if ('reason' in r) {
          // Signed out on the platform's side (token expired or revoked): say so once, instead of quietly showing old numbers.
          if (a.auth_state === 'ok' && r.reason !== 'not_installed') notify('disconnected', `${a.label}: đã bị đăng xuất`, 'Phiên đăng nhập trên nền tảng đã hết. Vào Cài đặt → Tài khoản, bấm Kết nối để đăng nhập lại.', a.id);
          q.run('UPDATE accounts SET auth_state=?, auth_checked_at=? WHERE id=?', r.reason === 'not_installed' ? 'not_installed' : r.reason === 'expired' ? 'expired' : 'logged_out', now(), a.id);
          return { ok: false, reason: r.reason === 'not_installed' ? 'not_installed' : r.reason === 'expired' ? 'auth' : 'need_connect' };
        }
        save(a.id, 'credits', { used: r.total != null && r.left != null ? r.total - r.left : null, total: r.total ?? r.left, unit: r.unit, resetsAt: r.resetsAt ?? null, source: def.connector.type === 'mcp' ? `${def.id}:mcp` : `${def.id}:cli`, raw: { plan: r.plan, planEndsAt: r.planEndsAt, ...r.extra } });
        q.run("UPDATE accounts SET plan=COALESCE(?,plan), auth_state='ok', auth_checked_at=? WHERE id=?", r.plan ?? null, now(), a.id);
        if (def.connector.type === 'mcp' && (!a.email || a.auth_state !== 'ok')) await syncMcpIdentity(a.id).catch(() => null);
        if (r.planEndsAt) q.run(`INSERT INTO manual_usage(account_id,renews_at,updated_at) VALUES(?,?,?) ON CONFLICT(account_id) DO UPDATE SET renews_at=excluded.renews_at, updated_at=excluded.updated_at`, a.id, r.planEndsAt, now());
        return { ok: true };
      }
      return { ok: false, reason: 'manual' };
    } catch (e: any) {
      log('warn', 'usage refresh failed', accountId, e?.message);
      return { ok: false, reason: 'error', error: e?.message };
    } finally { emit('usage:changed', { accountId }); emit('accounts:changed', null); }
  })();
  inflight.set(accountId, p); p.finally(() => inflight.delete(accountId));
  return p;
}
export async function refreshAll(onlyCli = false) {
  for (const a of listAccounts()) {
    const ad = providerDef(a.provider)?.adapter;
    if (ad === 'manual' || (onlyCli && ad === 'elevenlabs-api')) continue;
    if (a.auth_state === 'logged_out' || a.auth_state === 'not_installed') continue;
    await refreshAccount(a.id);
  }
}

// ---- read model for UI ----
export function usageFor(a: Account) {
  const rows = q.all<any>(`SELECT * FROM usage_snapshots WHERE id IN (SELECT MAX(id) FROM usage_snapshots WHERE account_id=? GROUP BY metric)`, a.id);
  const manual = q.get<any>('SELECT * FROM manual_usage WHERE account_id=?', a.id);
  const order = ['five_hour', 'seven_day', 'seven_day_opus', 'seven_day_sonnet', 'characters', 'credits'];
  const windows = rows.map(r => ({
    metric: r.metric, label: LABEL[r.metric] || r.metric.replace(/^limit:/, 'Model: '), usedPercent: r.used_percent, used: r.used, total: r.total, unit: r.unit,
    resetsAt: r.resets_at, source: r.source, fetchedAt: r.fetched_at,
    // a window whose reset time has passed is no longer accurate until refreshed
    stale: (r.resets_at && r.resets_at < now()) || now() - r.fetched_at > 6 * 3600_000,
  })).sort((x, y) => (order.indexOf(x.metric) + 99 * +(order.indexOf(x.metric) < 0)) - (order.indexOf(y.metric) + 99 * +(order.indexOf(y.metric) < 0)));
  return { windows, manual };
}
export function usageHistory(accountId: string, metric: string, sinceMs = 7 * 86400_000) {
  return q.all('SELECT used_percent, used, total, fetched_at FROM usage_snapshots WHERE account_id=? AND metric=? AND fetched_at>? ORDER BY fetched_at', accountId, metric, now() - sinceMs);
}
export function saveManual(accountId: string, m: { plan?: string; credits_left?: number | null; credits_total?: number | null; unit?: string; resets_at?: number | null; renews_at?: number | null; cost?: string; note?: string }) {
  q.run(`INSERT INTO manual_usage(account_id,plan,credits_left,credits_total,unit,resets_at,renews_at,cost,note,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(account_id) DO UPDATE SET plan=excluded.plan, credits_left=excluded.credits_left, credits_total=excluded.credits_total, unit=excluded.unit,
         resets_at=excluded.resets_at, renews_at=excluded.renews_at, cost=excluded.cost, note=excluded.note, updated_at=excluded.updated_at`,
    accountId, m.plan ?? null, m.credits_left ?? null, m.credits_total ?? null, m.unit ?? null, m.resets_at ?? null, m.renews_at ?? null, m.cost ?? null, m.note ?? null, now());
  if (m.plan) q.run('UPDATE accounts SET plan=? WHERE id=?', m.plan, accountId);
  if (m.credits_left != null) save(accountId, 'credits', { used: m.credits_total != null ? m.credits_total - m.credits_left : null, total: m.credits_total ?? null, usedPercent: m.credits_total ? ((m.credits_total - m.credits_left) / m.credits_total) * 100 : null, unit: m.unit || 'credits', resetsAt: m.resets_at ?? null, source: 'manual' });
  emit('usage:changed', { accountId }); emit('accounts:changed', null);
}
/** Renewal reminders for manually entered plans (3 days ahead). */
export function checkRenewals() {
  for (const m of q.all<any>('SELECT m.*, a.label FROM manual_usage m JOIN accounts a ON a.id=m.account_id WHERE renews_at IS NOT NULL')) {
    const left = m.renews_at - now();
    if (left > 0 && left < 3 * 86400_000) {
      const key = `renew:${m.account_id}:${m.renews_at}`;
      if (!q.get('SELECT 1 FROM settings WHERE key=?', key)) { q.run('INSERT INTO settings(key,value) VALUES(?,?)', key, '1'); notify('renewal', `${m.label}: sắp gia hạn`, new Date(m.renews_at).toLocaleDateString('vi-VN'), null); }
    }
  }
}

/** Which platform account an MCP sign-in belongs to: shown under the account name, and a warning when two NEXORA
 *  accounts are signed in to the same platform account (easy to do when Chrome holds several logins). */
export async function syncMcpIdentity(id: string): Promise<string | null> {
  const a = getAccount(id); const c = a ? providerDef(a.provider)?.connector : null;
  if (!a || !c || c.type !== 'mcp') return null;
  const { mcpIdentity } = await import('./connectors');
  const who = await mcpIdentity(c, a);
  if (!who || !(who.email || who.name || who.id)) return null;
  const key = who.id || who.email || who.name!;
  setSetting(`connector.identity.${id}`, key);
  q.run('UPDATE accounts SET email=? WHERE id=?', who.email || who.name || (who.id ? `ID ${who.id}` : null), id);
  emit('accounts:changed', null);
  const dup = listAccounts().find(x => x.id !== id && x.provider === a.provider && getSetting<string | null>(`connector.identity.${x.id}`, null) === key);
  if (!dup) return null;
  const msg = `"${a.label}" và "${dup.label}" đang đăng nhập cùng một tài khoản ${providerDef(a.provider)?.name}${who.email ? ` (${who.email})` : ''}. Bấm Ngắt kết nối ở một bên, rồi Kết nối lại bằng tài khoản kia.`;
  notify('disconnected', 'Hai tài khoản trùng một đăng nhập', msg, id);
  return msg;
}
