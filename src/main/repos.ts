// "Kho tool GitHub": curated GitHub repos by topic, straight from the public GitHub search API (no login, no token).
// Results are cached 6 h in settings. Star growth is computed only from our own earlier snapshots — never estimated.
import { getSetting, setSetting } from './db';

export type Repo = { full: string; name: string; owner: string; avatar: string; desc: string; url: string; home: string | null; lang: string | null; stars: number; forks: number; topics: string[]; pushed: number; created: number; license: string | null; delta: number | null; deltaHours: number | null };

export const CATS: Record<string, { q: string }> = {
  claude: { q: 'topic:claude-code' },
  mcp: { q: 'topic:mcp-server' },
  agents: { q: 'topic:ai-agents' },
  video: { q: 'topic:video-generation' },
  voice: { q: 'topic:text-to-speech' },
  image: { q: 'topic:image-generation' },
  auto: { q: 'topic:workflow-automation' },
  seo: { q: 'topic:seo' },
  ecom: { q: 'topic:ecommerce' },
  new: { q: 'topic:ai' },
};

const daysAgo = (d: number) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
const TTL = 6 * 3600e3;

async function search(q: string): Promise<any[]> {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=40`;
  const r = await fetch(url, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'NEXORA-desktop' }, signal: AbortSignal.timeout(20000) });
  if (r.status === 403 || r.status === 429) throw new Error('GitHub đang giới hạn lượt tra cứu (không đăng nhập: 10 lượt/phút). Thử lại sau 1 phút.');
  if (!r.ok) throw new Error(`GitHub trả lỗi ${r.status}`);
  return ((await r.json()) as any).items || [];
}

export async function fetchRepos(cat: string, mode: 'rising' | 'top', force = false): Promise<{ items: Repo[]; at: number; cached: boolean }> {
  const c = CATS[cat]; if (!c) throw new Error('Danh mục không có');
  const key = `repos.cache.${cat}.${mode}`;
  const hit = getSetting<{ at: number; items: Repo[] } | null>(key, null);
  if (hit && !force && Date.now() - hit.at < TTL) return { ...hit, cached: true };
  // rising = repos born in the last 60 days ranked by stars; top = all-time stars but still pushed in the last 90 days
  const q = mode === 'rising' ? `${c.q} created:>${daysAgo(cat === 'new' ? 30 : 60)} stars:>20` : `${c.q} pushed:>${daysAgo(90)} stars:>100`;
  const raw = await search(q);
  const snaps = getSetting<Record<string, [number, number][]>>('repos.stars', {});
  const now = Date.now();
  const items: Repo[] = raw.map(x => {
    const hist = snaps[x.full_name] || [];
    // compare with the newest snapshot at least 20 h old, so "+N" means growth over roughly a day or more
    const base = [...hist].reverse().find(([t]) => now - t >= 20 * 3600e3);
    return {
      full: x.full_name, name: x.name, owner: x.owner?.login || '', avatar: x.owner?.avatar_url || '', desc: x.description || '', url: x.html_url,
      home: x.homepage || null, lang: x.language || null, stars: x.stargazers_count, forks: x.forks_count, topics: (x.topics || []).slice(0, 6),
      pushed: Date.parse(x.pushed_at), created: Date.parse(x.created_at), license: x.license?.spdx_id && x.license.spdx_id !== 'NOASSERTION' ? x.license.spdx_id : null,
      delta: base ? x.stargazers_count - base[1] : null, deltaHours: base ? Math.round((now - base[0]) / 3600e3) : null,
    };
  });
  for (const it of items) {
    const h = snaps[it.full] || [];
    if (!h.length || now - h[h.length - 1][0] > 6 * 3600e3) h.push([now, it.stars]);
    snaps[it.full] = h.filter(([t]) => now - t < 14 * 864e5).slice(-20);
  }
  const keys = Object.keys(snaps); if (keys.length > 3000) for (const k of keys.slice(0, keys.length - 3000)) delete snaps[k];
  setSetting('repos.stars', snaps);
  setSetting(key, { at: now, items });
  return { items, at: now, cached: false };
}

export async function readme(full: string): Promise<string> {
  if (!/^[\w.-]+\/[\w.-]+$/.test(full)) throw new Error('Tên repo không hợp lệ');
  // raw.githubusercontent.com is not counted against the 60/h anonymous API limit, so try it first
  const base = `https://raw.githubusercontent.com/${full}/HEAD/`;
  for (const f of ['README.md', 'readme.md', 'Readme.md', 'README.MD', 'README_EN.md', 'README.markdown', 'README']) {
    const r = await fetch(base + f, { headers: { 'User-Agent': 'NEXORA-desktop' }, signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (r?.ok) return absolutize((await r.text()).slice(0, 60000), base);
  }
  const r = await fetch(`https://api.github.com/repos/${full}/readme`, { headers: { Accept: 'application/vnd.github.raw', 'User-Agent': 'NEXORA-desktop' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`Không đọc được README (${r.status})`);
  return absolutize((await r.text()).slice(0, 60000), base);
}
// README images/links are often relative ("docs/shot.png") — point them at the repo so they render here
function absolutize(md: string, base: string) {
  const fix = (u: string) => (/^(https?:|data:|#|mailto:)/i.test(u) ? u : base + u.replace(/^\.?\//, ''));
  const page = base.replace('https://raw.githubusercontent.com/', 'https://github.com/').replace(/\/HEAD\/$/, '/blob/HEAD/');
  const link = (u: string) => (/^(https?:|data:|#|mailto:)/i.test(u) ? u : page + u.replace(/^\.?\//, ''));
  return md.replace(/(!?\[[^\]]*\]\()([^)\s]+)/g, (_, a, u) => a + (a.startsWith('!') ? fix(u) : link(u))).replace(/(<img[^>]+src=["'])([^"']+)/gi, (_, a, u) => a + fix(u));
}
