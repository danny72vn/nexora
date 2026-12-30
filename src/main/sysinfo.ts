// Live machine stats for the Home "yard": CPU, RAM, battery, Wi-Fi, network throughput and how much of the machine
// the AI processes (Claude Code, Codex, NEXORA itself) are using. Everything is read from macOS tools on this machine.
// Wi-Fi name is hidden by macOS unless Location access is granted — we don't ask for it, we just show signal/band.
import os from 'node:os';
import fs from 'node:fs';
import { execFile } from 'node:child_process';

const sh = (cmd: string, args: string[], timeout = 4000) => new Promise<string>(res => execFile(cmd, args, { timeout, maxBuffer: 8 << 20 }, (_e, out) => res(String(out || ''))));

let prevCpu: { idle: number; total: number } | null = null;
function cpuPct() {
  const c = os.cpus(); let idle = 0, total = 0;
  for (const x of c) { idle += x.times.idle; total += x.times.user + x.times.nice + x.times.sys + x.times.idle + x.times.irq; }
  const p = prevCpu; prevCpu = { idle, total };
  if (!p || total === p.total) return null;
  return Math.max(0, Math.min(100, 100 * (1 - (idle - p.idle) / (total - p.total))));
}

async function mem() {
  const out = await sh('vm_stat', []);
  const ps = +(/page size of (\d+)/.exec(out)?.[1] || 16384);
  const pg = (k: string) => +(new RegExp(`${k}:\\s+(\\d+)`).exec(out)?.[1] || 0);
  // same "Memory Used" Activity Monitor shows: app (active+inactive-purgeable−file-backed ≈ anonymous) + wired + compressed
  const anon = pg('Anonymous pages'), wired = pg('Pages wired down'), comp = pg('Pages occupied by compressor');
  const used = (anon ? anon - pg('Pages purgeable') : pg('Pages active')) * ps + wired * ps + comp * ps;
  const total = os.totalmem();
  return { used: Math.min(used, total), total };
}

let prevNet: { t: number; rx: number; tx: number; iface: string } | null = null;
async function net() {
  const iface = /interface:\s*(\S+)/.exec(await sh('route', ['-n', 'get', 'default']))?.[1] || null;
  if (!iface) { prevNet = null; return { iface: null, rx: null, tx: null }; }
  const rows = (await sh('netstat', ['-ibn', '-I', iface])).split('\n').filter(l => l.includes('<Link#'));
  const f = rows[0]?.trim().split(/\s+/) || [];
  // Name Mtu Network Address Ipkts Ierrs Ibytes Opkts Oerrs Obytes — Address may be missing on some interfaces
  const nums = f.slice(3).filter(x => /^\d+$/.test(x)).map(Number);
  const rx = nums.length >= 6 ? nums[nums.length - 5] : NaN, tx = nums.length >= 6 ? nums[nums.length - 2] : NaN;
  const t = Date.now(); const p = prevNet; prevNet = { t, rx, tx, iface };
  if (!p || p.iface !== iface || !isFinite(rx) || t - p.t < 300) return { iface, rx: null, tx: null };
  const s = (t - p.t) / 1000;
  return { iface, rx: Math.max(0, (rx - p.rx) / s), tx: Math.max(0, (tx - p.tx) / s) };
}

let wifiCache: { at: number; v: any } | null = null;
async function wifi(iface: string | null) {
  if (wifiCache && Date.now() - wifiCache.at < 60e3) return wifiCache.v;
  let v: any = null;
  const sum = iface ? await sh('ipconfig', ['getsummary', iface]) : '';
  if (/InterfaceType\s*:\s*WiFi/i.test(sum)) {
    v = { on: true, ssid: null as string | null, rssi: null as number | null, band: null as string | null, phy: null as string | null, rate: null as number | null };
    const ssid = /\bSSID\s*:\s*(.+)/.exec(sum)?.[1]?.trim(); if (ssid && !/redacted/i.test(ssid)) v.ssid = ssid;
    try {
      const j = JSON.parse(await sh('system_profiler', ['SPAirPortDataType', '-json'], 8000));
      const it = (j.SPAirPortDataType?.[0]?.spairport_airport_interfaces || []).find((x: any) => x._name === iface) || {};
      const c = it.spairport_current_network_information || {};
      if (c._name && !/redacted/i.test(c._name)) v.ssid = c._name;
      v.rssi = +(/(-?\d+)\s*dBm/.exec(c.spairport_signal_noise || '')?.[1] ?? NaN) || null;
      v.band = /(\d+(?:\.\d+)?GHz)/.exec(c.spairport_network_channel || '')?.[1] || null;
      v.phy = c.spairport_network_phymode || null; v.rate = c.spairport_network_rate || null;
    } catch {}
  } else if (iface) v = { on: false, wired: true };
  wifiCache = { at: Date.now(), v };
  return v;
}

async function battery() {
  const out = await sh('pmset', ['-g', 'batt']);
  const m = /(\d+)%;\s*([^;]+);\s*([^\s]+)?/.exec(out);
  if (!m) return null;
  const rem = m[3] && /^\d+:\d+$/.test(m[3]) && m[3] !== '0:00' ? m[3] : null;
  return { pct: +m[1], state: m[2].trim(), ac: /AC Power/.test(out), remaining: rem };
}

const AI_RE = /(\/claude(\s|$)|claude-code|@anthropic-ai\/claude|\/codex(\s|$)|codex app-server|NEXORA\.app)/i;
async function aiProcs() {
  const out = await sh('ps', ['-Ao', 'pcpu=,rss=,command=']);
  let cpu = 0, rss = 0, n = 0, claude = 0, codex = 0;
  for (const l of out.split('\n')) {
    const m = /^\s*([\d.]+)\s+(\d+)\s+(.*)$/.exec(l); if (!m || !AI_RE.test(m[3])) continue;
    cpu += +m[1]; rss += +m[2] * 1024; n++;
    if (/claude/i.test(m[3]) && !/NEXORA\.app/.test(m[3])) claude++; if (/codex/i.test(m[3]) && !/NEXORA\.app/.test(m[3])) codex++;
  }
  return { cpu: cpu / os.cpus().length, rss, n, claude, codex };
}

// ---- Windows: the same numbers from built-in Windows tools (no admin rights, nothing installed) ----
const IS_WIN = process.platform === 'win32';
const ps = (script: string, timeout = 8000) => sh('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], timeout);
let winSlow: { at: number; battery: any; wifi: any } | null = null;
async function winSlowStats() {
  if (winSlow && Date.now() - winSlow.at < 60e3) return winSlow;
  let battery: any = null, wifi: any = null;
  try {
    const j = JSON.parse((await ps('Get-CimInstance Win32_Battery | Select-Object EstimatedChargeRemaining,BatteryStatus | ConvertTo-Json -Compress')) || 'null');
    const b = Array.isArray(j) ? j[0] : j;
    if (b && b.EstimatedChargeRemaining != null) { const ac = [2, 6, 7, 8, 9].includes(+b.BatteryStatus); battery = { pct: +b.EstimatedChargeRemaining, state: ac ? 'charging' : 'discharging', ac, remaining: null }; }
  } catch {}
  const w = await sh('netsh', ['wlan', 'show', 'interfaces']);
  if (/^\s*State\s*:\s*connected/im.test(w)) {
    const g = (k: string) => new RegExp(`^\\s*${k}\\s*:\\s*(.+)$`, 'im').exec(w)?.[1]?.trim() || null;
    const sig = +(g('Signal') || '').replace('%', '');
    const band = g('Band'); const ch = +(g('Channel') || 0);
    wifi = { on: true, ssid: null, rssi: isFinite(sig) && sig ? Math.round(sig / 2 - 100) : null, band: band ? band.replace(/\s+/g, '') : ch ? (ch > 14 ? '5GHz' : '2.4GHz') : null, phy: g('Radio type'), rate: +(g('Receive rate \\(Mbps\\)') || 0) || null };
  } else if (w) wifi = { on: false, wired: true };
  winSlow = { at: Date.now(), battery, wifi };
  return winSlow;
}
let prevNetW: { t: number; rx: number; tx: number } | null = null;
async function winNet() {
  const out = await sh('netstat', ['-e']);
  const m = /^\s*Bytes\s+(\d+)\s+(\d+)/im.exec(out);
  if (!m) return { iface: null, rx: null, tx: null };
  const rx = +m[1], tx = +m[2], t = Date.now(); const p = prevNetW; prevNetW = { t, rx, tx };
  if (!p || t - p.t < 300) return { iface: 'net', rx: null, tx: null };
  const s = (t - p.t) / 1000;
  return { iface: 'net', rx: Math.max(0, (rx - p.rx) / s), tx: Math.max(0, (tx - p.tx) / s) };
}
async function winAi() {
  const out = await sh('tasklist', ['/fo', 'csv', '/nh']);
  let rss = 0, n = 0, claude = 0, codex = 0;
  for (const l of out.split(/\r?\n/)) {
    const f = l.split('","').map(x => x.replace(/^"|"$/g, '')); const name = (f[0] || '').toLowerCase();
    if (!/^(claude|codex|nexora)/.test(name)) continue;
    rss += (+(f[4] || '').replace(/[^\d]/g, '') || 0) * 1024; n++;
    if (name.startsWith('claude')) claude++; if (name.startsWith('codex')) codex++;
  }
  return { cpu: null, rss, n, claude, codex };
}
async function winStats() {
  const [n, slow, ai] = await Promise.all([winNet(), winSlowStats(), winAi()]);
  const total = os.totalmem();
  let disk: { free: number; total: number } | null = null;
  try { const s = fs.statfsSync((process.env.SystemDrive || 'C:') + '\\'); disk = { free: s.bavail * s.bsize, total: s.blocks * s.bsize }; } catch {}
  return { at: Date.now(), cpu: cpuPct(), cores: os.cpus().length, model: os.cpus()[0]?.model || '', mem: { used: total - os.freemem(), total }, net: n, wifi: slow.wifi, battery: slow.battery, ai, disk, uptime: os.uptime() };
}

export async function sysStats() {
  if (IS_WIN) return winStats();
  const [m, n, b, ai] = await Promise.all([mem(), net(), battery(), aiProcs()]);
  const w = await wifi(n.iface);
  let disk: { free: number; total: number } | null = null;
  try { const s = fs.statfsSync('/System/Volumes/Data'); disk = { free: s.bavail * s.bsize, total: s.blocks * s.bsize }; } catch {}
  return { at: Date.now(), cpu: cpuPct(), cores: os.cpus().length, model: os.cpus()[0]?.model || '', mem: m, net: n, wifi: w, battery: b, ai, disk, uptime: os.uptime() };
}
