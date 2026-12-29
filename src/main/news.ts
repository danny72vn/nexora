// AI news & lessons: public RSS/Atom feeds fetched straight from each publisher (no account, no key), cached for 30 min.
// Also: link previews (title + image) for "Khoe thành phẩm" posts.
import { log } from './core';

type Feed = { id: string; name: string; url: string; cats: string[]; lang: 'vi' | 'en'; yt?: boolean; only?: RegExp; tg?: boolean };
const AI_WORDS = /\b(AI|A\.I\.|GPT|ChatGPT|Claude|Gemini|Copilot|Grok|LLM|chatbot|Sora|Veo|Midjourney|DeepSeek|Qwen|Nvidia|OpenAI|Anthropic)\b|trí tuệ nhân tạo|học máy|robot/i;
const YT = (id: string) => `https://www.youtube.com/feeds/videos.xml?channel_id=${id}`;
export const FEEDS: Feed[] = [
  // Tin AI
  { id: 'rundown', name: 'The Rundown AI', url: 'https://www.therundown.ai/feed', cats: ['ai'], lang: 'en' },
  { id: 'cuongme', name: 'Cường Mê AI (Telegram)', url: 'https://t.me/s/CuongMeAI_Channel', cats: ['ai', 'learn'], lang: 'vi', tg: true },
  { id: 'genk', name: 'Genk · AI', url: 'https://genk.vn/rss/ai.rss', cats: ['ai'], lang: 'vi' },
  { id: 'vnex', name: 'VnExpress Số hoá', url: 'https://vnexpress.net/rss/so-hoa.rss', cats: ['ai'], lang: 'vi', only: AI_WORDS },
  { id: 'openai', name: 'OpenAI', url: 'https://openai.com/news/rss.xml', cats: ['ai'], lang: 'en' },
  { id: 'google', name: 'Google AI', url: 'https://blog.google/technology/ai/rss/', cats: ['ai'], lang: 'en' },
  { id: 'tc', name: 'TechCrunch AI', url: 'https://techcrunch.com/category/artificial-intelligence/feed/', cats: ['ai'], lang: 'en' },
  { id: 'verge', name: 'The Verge AI', url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml', cats: ['ai'], lang: 'en' },
  { id: 'wolfe', name: 'Matt Wolfe (YouTube)', url: YT('UChpleBmo18P08aKCIgti38g'), cats: ['ai', 'video'], lang: 'en', yt: true },
  { id: 'aiexp', name: 'AI Explained (YouTube)', url: YT('UCNJ1Ymd5yFuUPtn21xtRbbw'), cats: ['ai'], lang: 'en', yt: true },
  // Bài học & cách dùng AI
  { id: 'mollick', name: 'One Useful Thing', url: 'https://www.oneusefulthing.org/feed', cats: ['learn'], lang: 'en' },
  { id: 'simon', name: 'Simon Willison', url: 'https://simonwillison.net/atom/everything/', cats: ['learn', 'code'], lang: 'en' },
  { id: 'latent', name: 'Latent Space', url: 'https://www.latent.space/feed', cats: ['learn', 'code'], lang: 'en' },
  { id: 'hf', name: 'Hugging Face', url: 'https://huggingface.co/blog/feed.xml', cats: ['learn', 'code'], lang: 'en' },
  { id: 'lenny', name: "Lenny's Newsletter", url: 'https://www.lennysnewsletter.com/feed', cats: ['learn', 'mmo'], lang: 'en' },
  { id: '2mp', name: 'Two Minute Papers (YouTube)', url: YT('UCbfYPyITQ-7l4upoX8nvctg'), cats: ['learn'], lang: 'en', yt: true },
  // Marketing & content
  { id: 'maii', name: 'Marketing AI Institute', url: 'https://www.marketingaiinstitute.com/blog/rss.xml', cats: ['mkt'], lang: 'en' },
  { id: 'hubspot', name: 'HubSpot Marketing', url: 'https://blog.hubspot.com/marketing/rss.xml', cats: ['mkt'], lang: 'en' },
  { id: 'sme', name: 'Social Media Examiner', url: 'https://www.socialmediaexaminer.com/feed/', cats: ['mkt', 'video'], lang: 'en' },
  { id: 'neil', name: 'Neil Patel', url: 'https://neilpatel.com/blog/feed/', cats: ['mkt', 'mmo'], lang: 'en' },
  { id: 'ahrefs', name: 'Ahrefs', url: 'https://ahrefs.com/blog/feed/', cats: ['mkt'], lang: 'en' },
  { id: 'sej', name: 'Search Engine Journal', url: 'https://www.searchenginejournal.com/feed/', cats: ['mkt'], lang: 'en' },
  // Video · YouTube · TikTok, creator & MMO
  { id: 'tubefilter', name: 'Tubefilter', url: 'https://www.tubefilter.com/feed/', cats: ['video', 'mmo'], lang: 'en' },
  { id: 'creatorhb', name: 'Creator Handbook', url: 'https://www.creatorhandbook.net/feed', cats: ['video', 'mmo'], lang: 'en' },
  // Code
  { id: 'github', name: 'GitHub Blog', url: 'https://github.blog/feed/', cats: ['code'], lang: 'en' },
  { id: 'fireship', name: 'Fireship (YouTube)', url: YT('UCsBjURrPoezykLs9EqgamOA'), cats: ['code'], lang: 'en', yt: true },
  { id: 'hn', name: 'Hacker News', url: 'https://news.ycombinator.com/rss', cats: ['code'], lang: 'en' },
];
// items from general feeds that are clearly about video / making money land in those tabs too
const TOPIC: Record<string, RegExp> = {
  video: /\b(video|youtube|tiktok|reels?|shorts|capcut|sora|veo|kling|runway|creator|vlog)\b|clip|dựng phim/i,
  mmo: /\b(monetiz\w*|affiliate|side hustle|passive income|creator economy|revenue|ecommerce|e-commerce|dropship\w*|sell(ing)?|income|startup)\b|kiếm tiền|bán hàng|thu nhập/i,
  code: /\b(code|coding|codex|claude code|cursor|copilot|developer|api|github|agent(s|ic)?|vibe cod\w*|open[- ]source)\b|lập trình/i,
};

export type NewsItem = { id: string; title: string; tag: string | null; body: string; full: boolean; link: string; date: number; summary: string; image: string | null; source: string; feed: string; lang: string; video: boolean };
const cache = new Map<string, { at: number; items: NewsItem[] }>();
const TTL = 30 * 60_000;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) NEXORA/1 Safari/537.36';

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m);
const cdata = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
const untag = (h: string) => h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
// feeds often entity-escape their HTML (&lt;p&gt;…): strip tags, decode, strip again
const strip = (h: string) => decode(untag(decode(untag(cdata(h))))).replace(/\s+/g, ' ').trim();
const tag = (x: string, names: string[]) => { for (const n of names) { const m = new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i').exec(x); if (m) return cdata(m[1]).trim(); } return ''; };
const attr = (x: string, re: RegExp) => { const m = re.exec(x); return m ? decode(m[1]) : ''; };
const https = (u: string) => (u && /^https:\/\//i.test(u) ? u : u && /^http:\/\//i.test(u) ? u.replace(/^http:/i, 'https:') : null);

// Titles: pull a leading "[TIN TỨC AI]" out as a tag, and turn SHOUTING titles into sentence case (brand names kept)
const KEEP = new Map(['AI', 'GPT', 'API', 'MMO', 'SEO', 'UI', 'UX', 'CEO', 'VIP', 'PDF', 'USB', 'GPU', 'CPU', 'LLM', 'SaaS', 'iPhone', 'iOS', 'ChatGPT', 'OpenAI', 'Claude', 'Gemini', 'Grok', 'CapCut', 'TikTok', 'YouTube', 'Instagram', 'Facebook', 'Google', 'Apple', 'Anthropic', 'Sora', 'Veo', 'Kling', 'Higgsfield', 'Midjourney', 'Nvidia', 'Microsoft', 'Meta', 'Elon', 'Musk', 'Sam', 'Altman', 'Codex', 'Copilot', 'Cursor', 'Telegram', 'Zalo', 'Windows', 'Mac', 'MacBook', 'DeepSeek', 'Qwen', 'Black', 'Friday', 'Watch', 'Canva', 'Figma', 'Notion', 'Runway', 'Pika', 'Suno', 'ElevenLabs', 'Perplexity', 'Mistral', 'Llama', 'Shopee', 'Lazada', 'Amazon', 'Tesla', 'SpaceX', 'Sand.ai', 'Hugging', 'Face', 'GitHub', 'Vercel', 'Seedance', 'Dreamina', 'Hailuo', 'Wan', 'Flux', 'Adobe', 'Firefly', 'Photoshop', 'Premiere', 'Gmail', 'Drive', 'Desktop', 'Code', 'Chrome', 'Android', 'Samsung', 'Xiaomi', 'Pro', 'Max', 'Plus', 'Ultra'].map(w => [w.toUpperCase(), w] as [string, string]));
function caseFix(t: string) {
  const letters = t.replace(/[^\p{L}]/gu, ''); const up = letters.replace(/[^\p{Lu}]/gu, '').length;
  if (letters.length < 6 || up / letters.length < 0.7) return t;
  t = t.toLowerCase().replace(/[\p{L}\d][\p{L}\d.+-]*/gu, w => { const U = w.toUpperCase(); return KEEP.get(U) ?? KEEP.get(U.replace(/[.+-]+$/, '')) ?? (/\d/.test(w) ? (/^\d+p$/i.test(w) ? w : U) : w); });
  return t.replace(/^([^\p{L}\d]*)([\p{L}])/u, (_, a, b) => a + b.toUpperCase());
}
function tidy(raw: string) {
  let tag: string | null = null;
  const t = raw.replace(/^\s*\[([^\]]{2,30})\]\s*/, (_, x) => { tag = caseFix(x.trim()); return ''; }).trim();
  return { title: caseFix(t), tag };
}

// public Telegram channel → its web preview page t.me/s/<name> (no login, no bot)
function parseTg(html: string, f: Feed): NewsItem[] {
  return html.split('tgme_widget_message_wrap').slice(1).map(b => {
    const post = attr(b, /data-post="([^"]+)"/); if (!post) return null;
    const tm = /<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(b);
    const text = tm ? decode(cdata(tm[1]).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/[ \t]+/g, ' ').trim() : '';
    const lines = text.split('\n').map(x => x.trim()).filter(Boolean);
    let head = (lines[0] || '').slice(0, 200); let body = lines.slice(1);
    if (!head) return null;
    if (head.length < 25 && body.length) { head = `${head} ${body[0]}`.slice(0, 200); body = body.slice(1); }
    const { title, tag } = tidy(head); const rest = body.join(' ');
    const image = https(attr(b, /tgme_widget_message_photo_wrap[^>]*background-image:url\('([^']+)'/) || attr(b, /tgme_widget_message_video_thumb"[^>]*background-image:url\('([^']+)'/) || attr(b, /link_preview_image"[^>]*background-image:url\('([^']+)'/));
    const date = Date.parse(attr(b, /<time[^>]*datetime="([^"]+)"/)) || 0;
    return { id: `${f.id}:${post}`, title, tag, body: body.join('\n').slice(0, 5000), full: true, link: `https://t.me/${post}`, date, summary: rest.slice(0, 260), image, source: f.name, feed: f.id, lang: f.lang, video: /video_player/.test(b) };
  }).filter(Boolean).reverse() as NewsItem[];
}

function parse(xml: string, f: Feed): NewsItem[] {
  if (f.tg) return parseTg(xml, f);
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) || [];
  return blocks.slice(0, 40).map(b => {
    const { title, tag: tg } = tidy(strip(tag(b, ['title'])));
    let link = attr(b, /<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)/i) || attr(b, /<link[^>]*href=["']([^"']+)/i) || strip(tag(b, ['link'])) || strip(tag(b, ['guid']));
    const dateS = tag(b, ['pubDate', 'published', 'updated', 'dc:date']);
    const raw = tag(b, ['description', 'summary', 'media:description', 'content:encoded', 'content']);
    const image = https(attr(b, /<media:thumbnail[^>]*url=["']([^"']+)/i) || attr(b, /<media:content[^>]*url=["']([^"']+\.(?:jpe?g|png|webp|gif)[^"']*)/i)
      || attr(b, /<enclosure[^>]*url=["']([^"']+)["'][^>]*type=["']image/i) || attr(b, /<enclosure[^>]*type=["']image[^"']*["'][^>]*url=["']([^"']+)/i)
      || attr(decode(raw), /<img[^>]*src=["']([^"']+)/i));
    const desc = strip(raw);
    const summary = strip(raw).slice(0, 260);
    return { id: `${f.id}:${link || title}`, title, tag: tg, body: desc.slice(0, 600), full: false, link: link.trim(), date: Date.parse(dateS) || 0, summary, image, source: f.name, feed: f.id, lang: f.lang, video: !!f.yt };
  }).filter(i => i.title && /^https?:\/\//.test(i.link));
}

async function fetchFeed(f: Feed): Promise<NewsItem[]> {
  const c = cache.get(f.id); if (c && Date.now() - c.at < TTL) return c.items;
  try {
    const r = await fetch(f.url, { headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5' }, signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const items = parse((await r.text()).slice(0, 4_000_000), f).filter(i => !f.only || f.only.test(`${i.title} ${i.summary}`));
    cache.set(f.id, { at: Date.now(), items });
    return items;
  } catch (e) {
    log('warn', 'news', `${f.id} failed`, String(e).slice(0, 100));
    if (c) return c.items; throw e;
  }
}

// "Hot": the same story is covered by several different sources within 3 days (shared key words in titles).
const STOP = new Set('the and for with from that this what your into about after over will says have more than just their they them been were when which while how why who are not new its out you can now get all one two our but has had was also into vừa được những trong cho của với các một này khi đến không người đang theo nhưng như hơn sau trước thể nhiều làm tại mới anh em bạn mình cùng trên dưới năm ngày tháng openai anthropic claude google chatgpt gemini model models code launches launch update updates version'.split(' '));
const words = (t: string) => new Set((t.toLowerCase().match(/[\p{L}\d][\p{L}\d.+-]{2,}/gu) || []).map(w => w.replace(/[.+-]+$/, '')).filter(w => w.length >= 3 && !STOP.has(w)));
function markHot(items: NewsItem[]) {
  const cut = Date.now() - 3 * 86400_000;
  const recent = items.filter(i => i.date > cut).map(i => ({ i, w: words(i.title) }));
  const df = new Map<string, number>(); for (const r of recent) for (const w of r.w) df.set(w, (df.get(w) || 0) + 1);
  const weight = (w: string) => (w.length >= 7 && (df.get(w) || 0) <= 5 ? 2 : 1); // a rare, specific word counts double
  const hot = new Set<string>();
  for (const a of recent) {
    const srcs = new Set<string>();
    for (const b of recent) { if (b.i.feed === a.i.feed) continue; let n = 0; for (const w of a.w) if (b.w.has(w)) n += weight(w); if (n >= 2) srcs.add(b.i.feed); }
    if (srcs.size >= 2) hot.add(a.i.id);
  }
  return hot;
}

export async function list(cat: string, opts: { force?: boolean; lang?: string } = {}) {
  if (opts.force) cache.clear();
  // always read every feed (30-min cache) so "Hot" can see the whole picture; then keep what this tab wants
  const res = await Promise.allSettled(FEEDS.map(fetchFeed));
  const failed: string[] = []; const every: NewsItem[] = []; let items: NewsItem[] = [];
  const mine = (f: Feed) => cat === 'all' || cat === 'foryou' || f.cats.includes(cat);
  const related = (f: Feed) => !!TOPIC[cat] && f.cats.some(c => c === 'ai' || c === 'learn' || c === 'mkt');
  res.forEach((r, i) => {
    const f = FEEDS[i];
    if (r.status === 'rejected') { if (mine(f) || related(f)) failed.push(f.name); return; }
    every.push(...r.value);
    if (mine(f)) items.push(...r.value); else if (related(f)) items.push(...r.value.filter(x => TOPIC[cat]?.test(`${x.title} ${x.summary}`)));
  });
  const hot = markHot(every);
  if (opts.lang === 'vi') items = items.filter(i => i.lang === 'vi');
  const seen = new Set<string>(); const cut = Date.now() - 45 * 86400_000;
  items = items.filter(i => { const k = i.link.replace(/[?#].*$/, ''); if (seen.has(k)) return false; seen.add(k); return !i.date || i.date > cut; })
    .sort((a, b) => b.date - a.date).slice(0, cat === 'foryou' ? 400 : 200);
  return { items: items.map(i => ({ ...i, hot: hot.has(i.id) })), failed, sources: FEEDS.filter(f => mine(f) || related(f)).map(f => f.name) };
}

// ---------- link preview for "Khoe thành phẩm" ----------
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?$|.*\.local$|.*\.internal$)/i;
export async function preview(url: string): Promise<{ url: string; title: string; image: string | null; site: string }> {
  let u: URL; try { u = new URL(String(url).trim()); } catch { throw new Error('Link không hợp lệ.'); }
  if (!/^https?:$/.test(u.protocol) || PRIVATE.test(u.hostname)) throw new Error('Chỉ dùng link web công khai (https://…).');
  const host = u.hostname.replace(/^www\./, '');
  const site = /youtu\.?be/.test(host) ? 'YouTube' : /tiktok/.test(host) ? 'TikTok' : /behance/.test(host) ? 'Behance' : /drive\.google|docs\.google/.test(host) ? 'Google Drive' : /^t\.me$|telegram/.test(host) ? 'Telegram' : /facebook|fb\.watch/.test(host) ? 'Facebook' : /instagram/.test(host) ? 'Instagram' : /dribbble/.test(host) ? 'Dribbble' : /github/.test(host) ? 'GitHub' : /figma/.test(host) ? 'Figma' : host;
  const yt = /youtu\.be\/([\w-]{11})|[?&]v=([\w-]{11})|\/shorts\/([\w-]{11})|\/embed\/([\w-]{11})/.exec(u.href);
  let title = ''; let image: string | null = yt ? `https://i.ytimg.com/vi/${yt.slice(1).find(Boolean)}/hqdefault.jpg` : null;
  try {
    const r = await fetch(u.href, { headers: { 'User-Agent': UA, Accept: 'text/html,*/*;q=0.5', 'Accept-Language': 'vi,en;q=0.8' }, redirect: 'follow', signal: AbortSignal.timeout(10000) });
    if (r.ok && /html/i.test(r.headers.get('content-type') || '')) {
      const html = (await r.text()).slice(0, 1_500_000);
      const meta = (k: string) => attr(html, new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']+)`, 'i')) || attr(html, new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${k}["']`, 'i'));
      title = meta('og:title') || meta('twitter:title') || strip(tag(html, ['title']));
      if (!image) { const im = meta('og:image') || meta('og:image:url') || meta('twitter:image'); if (im) { try { image = https(new URL(im, r.url).href); } catch { /* bad url */ } } }
    }
  } catch (e) { log('info', 'news', 'preview fetch failed', host, String(e).slice(0, 80)); }
  return { url: u.href, title: title.slice(0, 200), image: image && image.length <= 1200 ? image : null, site: site.slice(0, 120) };
}
