// NEXORA Gate — a local control port so the user's own agents (Nexo on this Mac) can open and drive chats that show
// up in NEXORA like any other. It listens on 127.0.0.1 only, needs the key in gate.json (0600, in NEXORA's data folder),
// and refuses browser requests (any Origin header), so web pages cannot reach it. It can create chats, send messages,
// read results and stop a run. It cannot approve tool calls (those stay as cards in the app for the user), cannot use
// bypass-permission modes, and never returns tokens, keys or secrets.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { dataDir, log, emit } from './core';
import { getSetting } from './db';
import * as acc from './accounts';
import * as store from './store';
import { live, pendingApprovals } from './sessions';

type Api = Record<string, (...a: any[]) => any>;
const PORT = 47811;
const AGENT_PROVIDERS = new Set(['claude', 'codex']);
const SAFE_MODES = new Set(['default', 'acceptEdits', 'plan', 'config']);
let server: http.Server | null = null;

export const gateFile = () => path.join(dataDir(), 'gate.json');

function key(): string {
  try { const j = JSON.parse(fs.readFileSync(gateFile(), 'utf8')); if (typeof j.key === 'string' && j.key.length >= 32) return j.key; } catch { /* new */ }
  const k = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(gateFile(), JSON.stringify({ url: `http://127.0.0.1:${PORT}`, key: k }, null, 2), { mode: 0o600 });
  return k;
}

const accountView = (a: acc.Account) => ({ id: a.id, provider: a.provider, label: a.label, group: a.grp, auth: a.auth_state, default: !!a.is_default });

function convView(id: string, last = 20) {
  const c = store.getConv(id); if (!c) return null;
  const s = live.get(id);
  const items = store.loadItems(id, last).items.filter(i => i.kind === 'text' || i.role === 'error')
    .map(i => ({ role: i.role, text: (i.text || '').slice(0, 8000), ts: i.ts }));
  return { id: c.id, title: c.title, provider: c.provider, accountId: c.account_id, cwd: c.cwd, state: c.state,
    busy: s?.busy() ?? false, waitingApproval: pendingApprovals(id).length, items };
}

async function body(req: http.IncomingMessage): Promise<any> {
  let raw = ''; for await (const ch of req) { raw += ch; if (raw.length > 200_000) throw new Error('body too large'); }
  return raw ? JSON.parse(raw) : {};
}

export function startGate(api: Api) {
  if (server || !getSetting<boolean>('gate.enabled', true)) return;
  const k = key(); const kb = Buffer.from(k);
  server = http.createServer(async (req, res) => {
    const send = (code: number, v: unknown) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(v)); };
    try {
      const host = String(req.headers.host || '');
      if (req.headers.origin || !/^(127\.0\.0\.1|localhost):\d+$/.test(host)) return send(403, { error: 'forbidden' });
      const got = Buffer.from(String(req.headers.authorization || '').replace(/^Bearer /, ''));
      if (got.length !== kb.length || !crypto.timingSafeEqual(got, kb)) return send(401, { error: 'bad key' });
      const u = new URL(req.url || '/', 'http://127.0.0.1'); const p = u.pathname.split('/').filter(Boolean); const m = req.method;

      if (m === 'GET' && u.pathname === '/v1/health') return send(200, { ok: true, app: 'NEXORA' });
      if (m === 'GET' && u.pathname === '/v1/accounts')
        return send(200, acc.listAccounts().filter(a => AGENT_PROVIDERS.has(a.provider)).map(accountView));
      if (m === 'GET' && u.pathname === '/v1/convs') {
        const rows = await api['convs.list']({ limit: Math.min(Number(u.searchParams.get('limit')) || 20, 100) });
        return send(200, rows.map((r: any) => ({ id: r.id, title: r.title, provider: r.provider, accountId: r.account_id, cwd: r.cwd, state: r.state, updatedAt: r.updated_at })));
      }
      if (m === 'POST' && u.pathname === '/v1/convs') {
        const b = await body(req);
        const a = acc.getAccount(String(b.accountId || ''));
        if (!a || !AGENT_PROVIDERS.has(a.provider)) return send(400, { error: 'accountId must be a Claude Code or Codex account (GET /v1/accounts)' });
        if (b.cwd && !fs.existsSync(b.cwd)) return send(400, { error: 'cwd does not exist' });
        const mode = b.permissionMode && SAFE_MODES.has(b.permissionMode) ? b.permissionMode : undefined;
        if (b.permissionMode && !mode) return send(400, { error: 'permissionMode not allowed through the gate' });
        const c = await api['convs.create']({ provider: a.provider, accountId: a.id, cwd: b.cwd, model: b.model, effort: b.effort, permissionMode: mode });
        if (b.title) store.patchConv(c.id, { title: String(b.title).slice(0, 120), title_auto: 0 } as any);
        emit('convs:changed', { id: c.id });
        if (b.prompt) await api['convs.send'](c.id, String(b.prompt));
        log('info', `gate: new chat ${c.id} on ${a.label}`);
        return send(200, convView(c.id));
      }
      if (p[0] === 'v1' && p[1] === 'convs' && p[2]) {
        const id = p[2]; if (!store.getConv(id)) return send(404, { error: 'no such chat' });
        if (m === 'GET' && !p[3]) return send(200, convView(id, Math.min(Number(u.searchParams.get('last')) || 20, 200)));
        if (m === 'POST' && p[3] === 'send') {
          const b = await body(req); if (!b.text) return send(400, { error: 'text required' });
          await api['convs.send'](id, String(b.text)); return send(200, convView(id));
        }
        if (m === 'POST' && p[3] === 'stop') { await api['convs.stop'](id); return send(200, { ok: true }); }
      }
      return send(404, { error: 'not found' });
    } catch (e: any) { log('warn', 'gate', e?.message); send(500, { error: e?.message || String(e) }); }
  });
  server.on('error', e => { log('warn', 'gate listen failed', String(e)); server = null; });
  server.listen(PORT, '127.0.0.1', () => log('info', `gate on 127.0.0.1:${PORT}`));
}

export function stopGate() { try { server?.close(); } catch { /* ignore */ } server = null; }
