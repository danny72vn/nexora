// Logo for a platform the user adds: the site's own icon (apple-touch-icon / largest <link rel=icon>), else the favicon
// Google serves for that domain. Stored as a small data: URL in settings, shown only to label the service.
import { getSetting, setSetting } from './db';
import { log } from './core';

const MAX = 300_000;
async function grab(u: string): Promise<{ b: Buffer; type: string } | null> {
  try {
    const r = await fetch(u, { signal: AbortSignal.timeout(12000), redirect: 'follow' });
    if (!r.ok) return null;
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length < 200 || b.length > MAX) return null;
    let type = (r.headers.get('content-type') || '').split(';')[0].trim();
    if (/<svg/i.test(b.subarray(0, 400).toString('utf8'))) type = 'image/svg+xml';
    if (!/^image\//.test(type)) type = b[0] === 0x89 ? 'image/png' : b[0] === 0 ? 'image/x-icon' : '';
    return type ? { b, type } : null;
  } catch { return null; }
}
export async function fetchSiteLogo(website: string): Promise<string | null> {
  let site: URL; try { site = new URL(website); } catch { return null; }
  const cands: [number, string][] = [];
  try {
    const r = await fetch(site.toString(), { signal: AbortSignal.timeout(12000) });
    const html = (await r.text()).slice(0, 400_000);
    for (const m of html.matchAll(/<link[^>]+>/gi)) {
      const tag = m[0]; if (!/rel=["'][^"']*(apple-touch-icon|icon)/i.test(tag)) continue;
      const h = /href=["']([^"']+)/i.exec(tag)?.[1]; if (!h) continue;
      const sz = Number(/sizes=["'](\d+)/i.exec(tag)?.[1] || 0);
      const score = sz || (/apple/i.test(tag) ? 180 : /\.svg/i.test(h) ? 150 : 32);
      try { cands.push([score, new URL(h.replace(/&amp;/g, '&'), r.url || site).toString()]); } catch {}
    }
  } catch {}
  cands.sort((a, b) => b[0] - a[0]);
  cands.push([0, `https://www.google.com/s2/favicons?domain=${site.hostname}&sz=128`]);
  for (const [, u] of cands) { const g = await grab(u); if (g) return `data:${g.type};base64,${g.b.toString('base64')}`; }
  return null;
}
export const providerLogo = (id: string) => getSetting<string | null>(`providerLogo.${id}`, null);
export async function ensureProviderLogo(id: string, website: string, force = false) {
  if (!website || (!force && providerLogo(id))) return false;
  const d = await fetchSiteLogo(website);
  if (d) { setSetting(`providerLogo.${id}`, d); return true; }
  log('info', 'no logo found', id);
  return false;
}
