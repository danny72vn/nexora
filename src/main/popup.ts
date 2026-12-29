// Zalo-style pop-up in the bottom-right corner of the screen, shown when NEXORA is not in front and an AI
// finished (or needs approval). Click it to open that chat; it hides by itself after a while (not while hovered).
// The card is a tiny sandboxed window with no preload: it talks back only by changing its URL hash.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BrowserWindow, screen } from 'electron';
import { log } from './core';

const here = path.dirname(fileURLToPath(import.meta.url));
const W = 360, H = 92, GAP = 10;
const open: BrowserWindow[] = [];
export const isPopup = (w: BrowserWindow) => open.includes(w);
let logo = '';
function logoData() {
  if (logo) return logo;
  try {
    const dir = path.join(here, 'renderer', 'assets');
    const f = fs.readdirSync(dir).find(n => /^logo.*\.png$/i.test(n));
    if (f) logo = 'data:image/png;base64,' + fs.readFileSync(path.join(dir, f)).toString('base64');
  } catch { /* no logo: the card still works */ }
  return logo;
}
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function layout() {
  const wa = screen.getPrimaryDisplay().workArea;
  open.forEach((w, i) => { if (!w.isDestroyed()) w.setBounds({ x: wa.x + wa.width - W - 16, y: wa.y + wa.height - (H + GAP) * (i + 1) - 6, width: W, height: H }); });
}

export function showPopup(o: { title: string; body: string; kind?: 'done' | 'approval' | 'info'; onClick?: () => void }) {
  while (open.length >= 3) { const old = open.shift(); if (old && !old.isDestroyed()) old.close(); }
  const w = new BrowserWindow({
    width: W, height: H, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, alwaysOnTop: true, focusable: false, show: false, hasShadow: true, roundedCorners: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: true, spellcheck: false },
  });
  w.setAlwaysOnTop(true, 'floating'); w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  const color = o.kind === 'approval' ? '#e3a23b' : o.kind === 'info' ? '#6c8cff' : '#3fb97b';
  const tag = o.kind === 'approval' ? 'Cần bạn duyệt' : o.kind === 'info' ? 'Thông báo' : 'Đã xong';
  const ms = o.kind === 'approval' ? 20000 : 9000;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
*{box-sizing:border-box;margin:0}html,body{background:transparent;height:100%;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;-webkit-user-select:none;cursor:pointer}
.c{position:absolute;inset:4px;border-radius:14px;background:rgba(30,31,36,.97);border:1px solid rgba(255,255,255,.09);display:flex;gap:12px;align-items:center;padding:12px 34px 12px 12px;color:#eee;animation:in .28s cubic-bezier(.2,.9,.3,1.2);box-shadow:0 8px 28px rgba(0,0,0,.35)}
.c:hover{background:rgba(38,39,46,.98)}
@keyframes in{from{transform:translateX(40px);opacity:0}to{transform:none;opacity:1}}
.out{animation:out .22s ease-in forwards}@keyframes out{to{transform:translateX(50px);opacity:0}}
.lg{position:relative;flex:none;width:44px;height:44px;border-radius:11px;background:#14151a;display:flex;align-items:center;justify-content:center}
.lg img{width:34px;height:34px;border-radius:8px}.lg i{position:absolute;right:-3px;bottom:-3px;width:14px;height:14px;border-radius:50%;background:${color};border:2px solid #1e1f24}
.tx{min-width:0;flex:1}.h{display:flex;gap:6px;align-items:center;font-size:11px;color:#9a9ba3}.h b{color:${color};font-weight:600}
.t{font-size:13.5px;font-weight:600;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.b{font-size:12px;color:#b9bac2;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.x{position:absolute;top:7px;right:8px;width:20px;height:20px;border-radius:6px;display:flex;align-items:center;justify-content:center;color:#888;font-size:14px}.x:hover{background:rgba(255,255,255,.1);color:#fff}
</style></head><body><div class="c" id="c"><div class="lg">${logoData() ? `<img src="${logoData()}">` : ''}<i></i></div>
<div class="tx"><div class="h">NEXORA · <b>${tag}</b></div><div class="t">${esc(o.title)}</div><div class="b">${esc(o.body || 'Bấm để mở')}</div></div><div class="x" id="x">✕</div></div>
<script>
var c=document.getElementById('c'),hover=false,left=${ms};
var done=false;function go(h){if(done)return;done=true;c.classList.add('out');setTimeout(function(){document.title='nx:'+h},200)}
c.onmouseenter=function(){hover=true};c.onmouseleave=function(){hover=false};
document.getElementById('x').onclick=function(e){e.stopPropagation();go('close')};
c.onclick=function(){go('open')};
setInterval(function(){if(!hover){left-=250;if(left<=0)go('close')}},250);
</script></body></html>`;
  w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  // The card reports back by changing its title ("nx:open" / "nx:close"). A transparent always-on-top window that
  // outlives its card would block clicks in that corner of the screen, so main also closes it on its own:
  // after the card's time (+ a margin for hover) at the latest, and the window never takes clicks once it fades out.
  let closed = false;
  const finish = (h: 'open' | 'close') => {
    if (closed) return; closed = true; clearTimeout(hard);
    // never destroy a window from inside its own webContents event: hide now, destroy on the next tick
    if (!w.isDestroyed()) { w.setIgnoreMouseEvents(true); w.hide(); setTimeout(() => { if (!w.isDestroyed()) w.destroy(); }, 50); }
    if (h === 'open') { try { o.onClick?.(); } catch (e) { log('warn', 'popup click failed', String(e)); } }
  };
  const hard = setTimeout(() => finish('close'), ms + 60000);
  w.on('page-title-updated', (e, t) => { e.preventDefault(); if (t === 'nx:open' || t === 'nx:close') finish(t.slice(3) as any); });
  w.webContents.on('render-process-gone', () => finish('close'));
  w.webContents.on('did-fail-load', () => finish('close'));
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.on('closed', () => { const i = open.indexOf(w); if (i >= 0) open.splice(i, 1); layout(); });
  open.push(w); layout();
  let shown = false; const show = () => { if (!shown && !w.isDestroyed()) { shown = true; w.showInactive(); } };
  w.once('ready-to-show', show); w.webContents.once('did-finish-load', show);
  w.webContents.on('did-fail-load', (_e, code, desc) => log('warn', 'popup load failed', code, desc));
  setTimeout(() => { if (!shown) finish('close'); }, 5000);
}
