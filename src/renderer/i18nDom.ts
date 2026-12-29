// Whole-UI translation. The app's source strings are Vietnamese; locales/src.json + tpl.json list every UI string
// (extracted from the code) and locales/<lang>.json holds the translations aligned by index. A MutationObserver
// translates text nodes and a few attributes as React renders them, keeping the original so switching back to
// Vietnamese restores it. User/AI content (markdown, user bubbles, file previews, code, inputs) is never touched.
import SRC from './locales/src.json';
import TPL from './locales/tpl.json';

export type Lang = 'vi' | 'en' | 'zh' | 'ko' | 'ja';
export const LANGS: { v: Lang; l: string; bcp: string; name: string }[] = [
  { v: 'vi', l: 'Tiếng Việt', bcp: 'vi-VN', name: 'tiếng Việt' },
  { v: 'en', l: 'English', bcp: 'en-US', name: 'English' },
  { v: 'zh', l: '中文', bcp: 'zh-CN', name: '简体中文' },
  { v: 'ko', l: '한국어', bcp: 'ko-KR', name: '한국어' },
  { v: 'ja', l: '日本語', bcp: 'ja-JP', name: '日本語' },
];
const loaders = import.meta.glob<{ s: string[]; t: string[] }>('./locales/{en,zh,ko,ja}.json', { import: 'default' });

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SKIP = '.md, .bubble-user, .fp-body, .fp-doc, .ft-list, pre, code, textarea, [contenteditable="true"], .notr, .nx-msg.me, .xterm, .term-out';
const ATTRS = ['title', 'placeholder', 'aria-label', 'data-tip', 'alt'];

let lang: Lang = 'vi';
const SEP: Record<string, string> = { zh: '，', ja: '、' };
const VIC = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
let exact = new Map<string, string>();
let tpls: { re: RegExp; out: string }[] = [];
const cache = new Map<string, string | null>();
const textOrig = new WeakMap<Text, { o: string; a: string }>();
const attrOrig = new WeakMap<Element, Map<string, { o: string; a: string }>>();
let obs: MutationObserver | null = null;
let busy = false;

function lookup(s: string, depth = 0): string | null {
  const k = norm(s); if (!k) return null;
  if (cache.has(k)) return cache.get(k)!;
  let r: string | null = exact.get(k) ?? null;
  if (r == null && depth < 3) {
    for (const t of tpls) {
      const m = t.re.exec(k); if (!m) continue;
      r = t.out.replace(/\{(\d+)\}/g, (_, i) => { const v = m[+i + 1] ?? ''; return lookup(v, depth + 1) ?? v; });
      break;
    }
  }
  for (const sep of [', ', ' · ']) { // lists built by joining translatable pieces ("Chạy 2 lệnh, sửa 1 file", "3 lệnh · 2 đọc/tìm")
    if (r != null || depth >= 3 || !k.includes(sep)) continue;
    const parts = k.split(sep).map(p => (VIC.test(p) ? lookup(p, depth + 1) : p));
    if (parts.every(x => x != null) && parts.some((x, i) => x !== k.split(sep)[i])) r = parts.join(sep === ', ' ? SEP[lang] || ', ' : sep);
  }
  if (depth === 0) { if (cache.size > 20000) cache.clear(); cache.set(k, r); }
  return r;
}
/** Translate a Vietnamese UI string to the current language (returns it unchanged for vi or when unknown). */
export function tr(s: string): string {
  if (lang === 'vi' || !s) return s;
  const r = lookup(s); if (r == null) return s;
  const lead = /^\s*/.exec(s)![0], tail = /\s*$/.exec(s)![0];
  return lead + r + tail;
}
export const curLang = () => lang;
export const langInfo = (l: Lang = lang) => LANGS.find(x => x.v === l) || LANGS[0];

const skipped = (el: Element | null) => !el || !!el.closest(SKIP);
function doText(n: Text) {
  const rec = textOrig.get(n);
  if (rec && n.data === rec.a) { n.data = rec.o; textOrig.delete(n); if (lang === 'vi') return; } // re-translate from the original
  const o = n.data; // fresh text from React (or first visit)
  if (lang === 'vi') { textOrig.delete(n); return; }
  if (!/[^\s\d.,:;%·—–\-+/()[\]|#@!?'"“”…↻×✓]/.test(o)) return;
  if (skipped(n.parentElement)) return;
  const a = tr(o);
  if (a !== o) { textOrig.set(n, { o, a }); n.data = a; } else textOrig.delete(n);
}
function doAttr(el: Element, at: string) {
  let m = attrOrig.get(el); const cur = el.getAttribute(at);
  const rec = m?.get(at);
  if (cur == null) { m?.delete(at); return; }
  let src = cur;
  if (rec && cur === rec.a) { src = rec.o; m!.delete(at); if (lang === 'vi') { el.setAttribute(at, src); return; } }
  if (lang === 'vi') { m?.delete(at); return; }
  if (el.closest('.md, .notr, .fp-body')) { if (src !== cur) el.setAttribute(at, src); return; }
  const a = tr(src);
  if (a !== cur) { if (!m) attrOrig.set(el, m = new Map()); m.set(at, { o: src, a }); el.setAttribute(at, a); }
}
function walk(root: Node) {
  if (root.nodeType === 3) return doText(root as Text);
  if (root.nodeType !== 1) return;
  const el = root as Element;
  for (const at of ATTRS) if (el.hasAttribute(at)) doAttr(el, at);
  if (el.matches(SKIP)) return;
  const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: n => { if (n.nodeType === 1 && (n as Element).matches(SKIP)) { for (const at of ATTRS) if ((n as Element).hasAttribute(at)) doAttr(n as Element, at); return NodeFilter.FILTER_REJECT; } return NodeFilter.FILTER_ACCEPT; },
  });
  let n: Node | null = tw.nextNode();
  while (n) {
    if (n.nodeType === 3) doText(n as Text);
    else for (const at of ATTRS) if ((n as Element).hasAttribute(at)) doAttr(n as Element, at);
    n = tw.nextNode();
  }
}
function run(fn: () => void) { if (busy) return; busy = true; try { fn(); } finally { busy = false; obs?.takeRecords(); } }
function ensureObserver() {
  if (obs) return;
  obs = new MutationObserver(recs => run(() => {
    for (const r of recs) {
      if (r.type === 'characterData') doText(r.target as Text);
      else if (r.type === 'attributes') doAttr(r.target as Element, r.attributeName!);
      else r.addedNodes.forEach(walk);
    }
  }));
  obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

const nativeConfirm = window.confirm.bind(window), nativeAlert = window.alert.bind(window), nativePrompt = window.prompt.bind(window);
window.confirm = (m?: string) => nativeConfirm(m == null ? m : tr(String(m)));
window.alert = (m?: any) => nativeAlert(m == null ? m : tr(String(m)));
window.prompt = (m?: string, d?: string) => nativePrompt(m == null ? m : tr(String(m)), d);

/** Switch the whole UI language. Loads the locale lazily and re-translates everything on screen. */
export async function setLang(l: Lang) {
  if (!LANGS.some(x => x.v === l)) l = 'vi';
  if (l !== 'vi') {
    const load = loaders[`./locales/${l}.json`]; if (!load) l = 'vi';
    else {
      const d = await load();
      exact = new Map(); (SRC as string[]).forEach((s, i) => { const t = d.s[i]; if (t) exact.set(norm(s), t); });
      tpls = (TPL as string[]).map((s, i) => {
        const k = norm(s);
        const re = new RegExp('^' + k.split('{}').map(esc).join('(.+?)').replace(/\(\.\+\?\)$/, '(.+)') + '$');
        return { re, out: d.t[i] ? norm(d.t[i]) : '', n: k.length };
      }).filter(x => x.out).sort((a, b) => b.n - a.n);
    }
  }
  lang = l; cache.clear();
  document.documentElement.lang = l;
  ensureObserver();
  run(() => walk(document.body));
}
