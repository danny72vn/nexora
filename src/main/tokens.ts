// Token usage, read from the CLIs' own session logs (read-only), per account and per local day.
// Claude Code: every assistant message carries message.usage (a message spread over several lines repeats
// the same usage, so it is counted once per message id). Codex: token_count events carry a running total;
// we add up the increases. Normalised to: input (not cached), cache_write, cache_read, output.
import fs from 'node:fs';
import path from 'node:path';
import { q } from './db';
import { log, emit } from './core';
import { Tail } from './tail';
import { costOf, PRICES_CHECKED } from './pricing';

type Row = { input: number; output: number; cache_read: number; cache_write: number; cache_write_1h: number };
const dayOf = (ts: string | number) => { const d = new Date(ts); if (isNaN(+d)) return null; return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

type Days = Map<string, Row>;
const claudeLog = new Tail<{ out: Days; seen: Set<string> }>(() => ({ out: new Map(), seen: new Set() }), ({ out, seen }, l) => {
  if (!l.includes('"usage"') || !l.includes('"assistant"')) return;
  let d: any; try { d = JSON.parse(l.toString('utf8')); } catch { return; }
  const m = d.message; const u = m?.usage; if (d.type !== 'assistant' || !u) return;
  const key = m.id || d.requestId || d.uuid; if (key) { if (seen.has(key)) return; seen.add(key); }
  if (m.model === '<synthetic>') return;
  const day = dayOf(d.timestamp); if (!day) return;
  const k = `${day}\u0000${m.model || ''}`; const r = out.get(k) || { input: 0, output: 0, cache_read: 0, cache_write: 0, cache_write_1h: 0 };
  r.input += u.input_tokens || 0; r.output += u.output_tokens || 0; r.cache_read += u.cache_read_input_tokens || 0; r.cache_write += u.cache_creation_input_tokens || 0; r.cache_write_1h += u.cache_creation?.ephemeral_1h_input_tokens || 0;
  out.set(k, r);
});

const codexLog = new Tail<{ out: Days; prev: any; model: string }>(() => ({ out: new Map(), prev: null, model: '' }), (s, l) => {
  const { out, prev } = s;
  if (l.includes('"turn_context"')) { try { const d = JSON.parse(l.toString('utf8')); s.model = d.payload?.model || s.model; } catch { /* */ } return; }
  if (!l.includes('"token_count"')) return;
  let d: any; try { d = JSON.parse(l.toString('utf8')); } catch { return; }
  const info = d.payload?.info; const tot = info?.total_token_usage; if (!tot) return;
  // increase since the previous event; a smaller total means the counter restarted → use this turn's own usage
  let u: any;
  if (prev && tot.total_tokens >= prev.total_tokens) {
    if (tot.total_tokens === prev.total_tokens) return;
    u = { input_tokens: tot.input_tokens - prev.input_tokens, cached_input_tokens: (tot.cached_input_tokens || 0) - (prev.cached_input_tokens || 0), cache_write_input_tokens: (tot.cache_write_input_tokens || 0) - (prev.cache_write_input_tokens || 0), output_tokens: tot.output_tokens - prev.output_tokens };
  } else u = prev ? info.last_token_usage || tot : tot;
  s.prev = tot;
  const day = dayOf(d.timestamp); if (!day) return;
  const k = `${day}\u0000${s.model}`; const r = out.get(k) || { input: 0, output: 0, cache_read: 0, cache_write: 0, cache_write_1h: 0 };
  const cached = Math.max(0, u.cached_input_tokens || 0);
  r.input += Math.max(0, (u.input_tokens || 0) - cached); r.cache_read += cached; r.cache_write += Math.max(0, u.cache_write_input_tokens || 0); r.output += Math.max(0, u.output_tokens || 0);
  out.set(k, r);
});

let busy = false;
/** Reads only the session files that changed since the last scan, and of those only the new lines. */
export async function scanTokens() {
  if (busy) return; busy = true;
  try {
    const convs = q.all<{ account_id: string; provider: string; native_path: string | null; session_id: string | null }>("SELECT account_id, provider, native_path, session_id FROM conversations WHERE provider IN ('claude','codex') AND native_path IS NOT NULL");
    const want = new Map<string, { acc: string; prov: string }>();
    for (const c of convs) {
      want.set(c.native_path!, { acc: c.account_id, prov: c.provider });
      if (c.provider === 'claude' && c.session_id) { // subagent transcripts of this session
        const dir = path.join(path.dirname(c.native_path!), c.session_id, 'subagents');
        try { for (const f of fs.readdirSync(dir)) if (f.endsWith('.jsonl')) want.set(path.join(dir, f), { acc: c.account_id, prov: 'claude' }); } catch { /* none */ }
      }
    }
    const known = new Map(q.all<{ file: string; mtime: number; size: number }>('SELECT * FROM token_files').map(r => [r.file, r]));
    let changed = 0;
    for (const [file, o] of want) {
      let st: fs.Stats; try { st = fs.statSync(file); } catch { continue; }
      const k = known.get(file); const mt = Math.floor(st.mtimeMs);
      const owner = q.get<{ account_id: string }>('SELECT account_id FROM token_daily WHERE file=? LIMIT 1', file)?.account_id;
      if (k && k.mtime === mt && k.size === st.size && (!owner || owner === o.acc)) continue;
      try {
        const rows = (await (o.prov === 'claude' ? claudeLog : codexLog).read(file)).out;
        q.tx(() => {
          q.run('DELETE FROM token_daily WHERE file=?', file);
          for (const [key, r] of rows) { const [day, model] = key.split('\u0000'); q.run('INSERT INTO token_daily(file,account_id,provider,day,model,input,output,cache_read,cache_write,cache_write_1h) VALUES(?,?,?,?,?,?,?,?,?,?)', file, o.acc, o.prov, day, model, r.input, r.output, r.cache_read, r.cache_write, r.cache_write_1h); }
          q.run('INSERT INTO token_files(file,mtime,size) VALUES(?,?,?) ON CONFLICT(file) DO UPDATE SET mtime=excluded.mtime, size=excluded.size', file, mt, st.size);
        });
        changed++;
      } catch (e) { log('warn', 'token scan', file, String(e)); }
    }
    // sessions no longer in the index (e.g. made by an account not added to NEXORA)
    for (const f of known.keys()) if (!want.has(f)) { q.run('DELETE FROM token_daily WHERE file=?', f); q.run('DELETE FROM token_files WHERE file=?', f); changed++; }
    if (changed) { log('info', `token usage updated from ${changed} files`); emit('usage:changed', {}); }
  } finally { busy = false; }
}

export function tokenStats() {
  const today = dayOf(Date.now())!;
  const back = (n: number) => { const x = new Date(); x.setDate(x.getDate() - n); return dayOf(+x)!; };
  const rows = q.all<Row & { day: string; provider: string; model: string; account_id: string }>('SELECT day, provider, model, account_id, SUM(input) input, SUM(output) output, SUM(cache_read) cache_read, SUM(cache_write) cache_write, SUM(cache_write_1h) cache_write_1h FROM token_daily GROUP BY day, provider, model, account_id');
  type Agg = { input: number; output: number; cache_read: number; cache_write: number; cost: number; unpriced: number };
  const z = (): Agg => ({ input: 0, output: 0, cache_read: 0, cache_write: 0, cost: 0, unpriced: 0 });
  const add = (a: Agg, r: any) => { a.input += r.input; a.output += r.output; a.cache_read += r.cache_read; a.cache_write += r.cache_write; const c = costOf(r.model, r); if (c == null) a.unpriced += r.input + r.output + r.cache_read + r.cache_write; else a.cost += c; };
  const spans: Record<string, string | null> = { today, week: back(6), month: today.slice(0, 7) + '-01', year: today.slice(0, 4) + '-01-01', all: null };
  const out: any = {}; for (const k in spans) out[k] = z();
  const daily = new Map<string, Agg>(); const monthly = new Map<string, Agg>(); const perAccount = new Map<string, Agg>(); const perAccountAll = new Map<string, Agg>();
  const d30 = back(29); const m12 = back(365).slice(0, 7);
  const unknown = new Set<string>();
  for (const r of rows) {
    for (const k in spans) if (!spans[k] || r.day >= spans[k]!) add(out[k], r);
    if (costOf(r.model, r) == null) unknown.add(r.model || '(không rõ)');
    const g = (m: Map<string, Agg>, k: string) => { let a = m.get(k); if (!a) m.set(k, a = z()); return a; };
    if (r.day >= d30) add(g(daily, `${r.day}|${r.provider}`), r);
    if (r.day.slice(0, 7) >= m12) add(g(monthly, `${r.day.slice(0, 7)}|${r.provider}`), r);
    if (r.day >= spans.month!) add(g(perAccount, r.account_id), r);
    add(g(perAccountAll, r.account_id), r);
  }
  const flat = (m: Map<string, Agg>, key: string) => [...m].map(([k, v]) => { const [a, b] = k.split('|'); return { [key]: a, ...(b ? { provider: b } : {}), ...v }; });
  return {
    ...out,
    daily: flat(daily, 'day'), monthly: flat(monthly, 'month'), perAccount: flat(perAccount, 'account_id'), perAccountAll: flat(perAccountAll, 'account_id'),
    since: q.get<{ d: string }>('SELECT MIN(day) d FROM token_daily')?.d || null,
    pricesChecked: PRICES_CHECKED, unknownModels: [...unknown],
  };
}
