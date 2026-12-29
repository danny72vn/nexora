// Desktop Nexo: while you're in another app, a small Nexo floats on top of the screen (bottom-right by default).
// It's a little companion, not a shortcut icon: its eyes follow the mouse, it reacts to hover, a single click opens
// a speech bubble (what the AIs are doing right now, which chats wait for you, quick buttons), a DOUBLE click jumps
// into NEXORA. When an AI finishes while you're away it pops a bubble too. Drag to move (remembered), right-click
// for a menu. It stays silent (no voice / sound) like the rest of Nexo outside the app.
// The page has no preload: it reports back only by changing its title ("nx:<cmd>:<args>:<seq>"); main pushes data
// into it with executeJavaScript (rendered with textContent, never as HTML).
import { BrowserWindow, Menu, app, screen } from 'electron';
import { getSetting, setSetting, q } from './db';
import { emit, log } from './core';

const S = 92;              // the robot's own box
const BW = 270, BH = 230;  // window size while the bubble is open (robot stays anchored bottom-right)
let w: BrowserWindow | null = null;
let main: () => BrowserWindow | null = () => null;
let dragFrom: { x: number; y: number } | null = null;
let timer: NodeJS.Timeout | null = null;
let bubbleOpen = false;
let pos: { x: number; y: number } | null = null;   // top-left of the robot box

export const isBuddy = (x: BrowserWindow) => x === w;
export const buddyOn = () => getSetting<boolean>('nexoDesk', true) !== false;

function defaultPos() {
  const wa = screen.getPrimaryDisplay().workArea;
  return { x: wa.x + wa.width - S - 24, y: wa.y + wa.height - S - 120 };
}
function clampPos(p: { x: number; y: number }) {
  const d = screen.getDisplayNearestPoint(p).workArea;
  return { x: Math.min(Math.max(p.x, d.x), d.x + d.width - S), y: Math.min(Math.max(p.y, d.y), d.y + d.height - S) };
}
function place() {
  if (!w || w.isDestroyed() || !pos) return;
  w.setBounds(bubbleOpen ? { x: pos.x - (BW - S), y: pos.y - (BH - S), width: BW, height: BH } : { x: pos.x, y: pos.y, width: S, height: S });
}

const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
*{margin:0;box-sizing:border-box}html,body{background:transparent;height:100%;overflow:hidden;-webkit-user-select:none;font-family:-apple-system,BlinkMacSystemFont,sans-serif}
#n{position:absolute;right:0;bottom:0;width:${S}px;height:${S}px;display:flex;align-items:center;justify-content:center;touch-action:none;cursor:pointer}
svg{filter:drop-shadow(0 6px 10px rgba(0,0,0,.35));transition:transform .18s cubic-bezier(.3,1.6,.5,1);overflow:visible}
#n:hover svg{transform:scale(1.08) rotate(-4deg)}#n.press svg{transform:scale(.9)}
#n.hop svg{animation:hop .5s cubic-bezier(.3,1.6,.5,1)}@keyframes hop{30%{transform:translateY(-12px) scale(1.05)}60%{transform:translateY(0) scale(.95,1.05)}}
#n.wave .arm{animation:wave .5s ease-in-out 3}@keyframes wave{50%{transform:rotate(-35deg)}}
.arm{transform-origin:67px 44px}
.b{animation:f 3.2s ease-in-out infinite;transform-origin:40px 50px}@keyframes f{50%{transform:translateY(-4px)}}
.a{animation:a 1.4s ease-in-out infinite alternate;transform-origin:40px 6px}@keyframes a{to{transform:scale(1.25)}}
.lid{animation:k 4s infinite;transform-origin:40px 41px}@keyframes k{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
#n.happy .eye{ry:2.2}#n.happy .m{d:path("M32 58 Q40 67 48 58")}
.ch{opacity:0;transition:opacity .2s}#n:hover .ch,#n.happy .ch{opacity:.55}
#bub{position:absolute;right:14px;bottom:${S - 4}px;width:${BW - 22}px;background:rgba(28,29,36,.97);color:#eee;border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:11px 12px 10px;font-size:12.5px;line-height:1.4;box-shadow:0 10px 30px rgba(0,0,0,.4);display:none;transform-origin:90% 100%}
#bub.on{display:block;animation:pop .28s cubic-bezier(.3,1.6,.5,1)}@keyframes pop{from{transform:scale(.6);opacity:0}}
#bub:after{content:"";position:absolute;right:30px;bottom:-6px;width:12px;height:12px;background:rgba(28,29,36,.97);border-right:1px solid rgba(255,255,255,.1);border-bottom:1px solid rgba(255,255,255,.1);transform:rotate(45deg)}
#hi{font-weight:600;margin-bottom:4px}#tx{color:#c4c5cd;white-space:pre-line}
#li{margin-top:6px;display:flex;flex-direction:column;gap:3px}
.it{display:flex;gap:6px;align-items:center;padding:4px 6px;border-radius:7px;background:rgba(255,255,255,.05);cursor:pointer;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.it:hover{background:rgba(255,255,255,.12)}
.dot{flex:none;width:7px;height:7px;border-radius:50%}
#bt{display:flex;gap:6px;margin-top:9px}
#bt button{flex:1;border:0;border-radius:8px;padding:6px 0;font:600 12px -apple-system,sans-serif;cursor:pointer;background:rgba(255,255,255,.08);color:#ddd}
#bt button.p{background:linear-gradient(135deg,#8aa2ff,#7a4dff);color:#fff}#bt button:hover{filter:brightness(1.15)}
#hint{margin-top:7px;font-size:10.5px;color:#8b8c95;text-align:center}
#x{position:absolute;top:6px;right:8px;color:#888;cursor:pointer;font-size:13px}#x:hover{color:#fff}
</style></head><body>
<div id="bub"><div id="x">✕</div><div id="hi"></div><div id="tx"></div><div id="li"></div><div id="bt"></div><div id="hint">Bấm đúp vào mình để vào app nha ✨</div></div>
<div id="n"><svg viewBox="0 0 80 86" width="66" height="71">
<defs><linearGradient id="nb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8aa2ff"/><stop offset="1" stop-color="#7a4dff"/></linearGradient>
<radialGradient id="ng" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#bff3ff"/><stop offset="1" stop-color="#5ad7ff" stop-opacity="0"/></radialGradient></defs>
<g class="b"><line x1="40" y1="16" x2="40" y2="6" stroke="#8aa2ff" stroke-width="2.5" stroke-linecap="round"/>
<circle cx="40" cy="6" r="7" fill="url(#ng)" class="a"/><circle cx="40" cy="6" r="3.2" fill="#d6f7ff"/>
<rect x="8" y="16" width="64" height="52" rx="22" fill="url(#nb)"/><rect x="8" y="16" width="64" height="52" rx="22" fill="none" stroke="#c9d4ff" stroke-opacity=".5"/>
<rect x="16" y="28" width="48" height="27" rx="13" fill="#0d1030"/>
<g id="eyes"><g class="lid"><ellipse class="eye" cx="31" cy="41.5" rx="4.2" ry="5.2" fill="#7fe9ff"/><ellipse class="eye" cx="49" cy="41.5" rx="4.2" ry="5.2" fill="#7fe9ff"/></g></g>
<ellipse class="ch" cx="21" cy="52" rx="4" ry="2.4" fill="#ff8fc0"/><ellipse class="ch" cx="59" cy="52" rx="4" ry="2.4" fill="#ff8fc0"/>
<path class="m" d="M34 60 Q40 64 46 60" stroke="#e6ecff" stroke-width="2" fill="none" stroke-linecap="round" opacity=".8"/>
<circle cx="13" cy="44" r="4" fill="#6a5cff"/><circle class="arm" cx="67" cy="44" r="4" fill="#6a5cff"/></g></svg></div>
<script>
var n=document.getElementById('n'),bub=document.getElementById('bub'),eyes=document.getElementById('eyes'),sx=0,sy=0,moved=false,down=false,seq=0,ct=null,hideT=null,overB=false;
function say(s){document.title='nx:'+s+':'+(++seq)}
function fx(c,ms){n.classList.remove(c);void n.offsetWidth;n.classList.add(c);setTimeout(function(){n.classList.remove(c)},ms||600)}
// eyes follow the mouse (main sends the cursor position while you're away; inside the window we track it ourselves)
function look(dx,dy){var d=Math.max(1,Math.hypot(dx,dy)),k=Math.min(1,d/220);eyes.setAttribute('transform','translate('+(dx/d*3.2*k).toFixed(2)+' '+(dy/d*2.4*k).toFixed(2)+')')}
window.lookAt=function(dx,dy){if(!down)look(dx,dy)};
document.addEventListener('mousemove',function(e){var r=n.getBoundingClientRect();look(e.clientX-(r.left+r.width/2),e.clientY-(r.top+r.height/2))});
n.addEventListener('mouseenter',function(){n.classList.add('happy')});n.addEventListener('mouseleave',function(){n.classList.remove('happy')});
n.addEventListener('pointerdown',function(e){if(e.button!==0)return;down=true;moved=false;sx=e.screenX;sy=e.screenY;n.setPointerCapture(e.pointerId);n.classList.add('press')});
n.addEventListener('pointermove',function(e){if(!down)return;var dx=e.screenX-sx,dy=e.screenY-sy;if(!moved){if(Math.abs(dx)+Math.abs(dy)<5)return;moved=true;say('start')}say('mv:'+dx+':'+dy)});
n.addEventListener('pointerup',function(){if(!down)return;down=false;n.classList.remove('press');
  if(moved){say('end');return}
  if(ct){clearTimeout(ct);ct=null;fx('hop');say('open');return}   // double click: into the app
  ct=setTimeout(function(){ct=null;fx('hop');say('tap')},260)});
n.addEventListener('contextmenu',function(e){e.preventDefault();say('menu')});
bub.addEventListener('mouseenter',function(){overB=true});bub.addEventListener('mouseleave',function(){overB=false;arm()});
document.getElementById('x').onclick=function(){say('close')};
function arm(){clearTimeout(hideT);hideT=setTimeout(function(){if(overB){arm();return}say('close')},window._ttl||9000)}
function el(t,c,txt){var e=document.createElement(t);if(c)e.className=c;if(txt!=null)e.textContent=txt;return e}
window.showBubble=function(d){
  document.getElementById('hi').textContent=d.hi||'';document.getElementById('tx').textContent=d.text||'';
  var li=document.getElementById('li');li.textContent='';(d.items||[]).forEach(function(it){var r=el('div','it');var dt=el('span','dot');dt.style.background=it.color||'#3fb97b';r.appendChild(dt);r.appendChild(el('span','',it.label));r.onclick=function(){say('act:'+it.act)};li.appendChild(r)});
  var bt=document.getElementById('bt');bt.textContent='';(d.buttons||[]).forEach(function(b,i){var x=el('button',i===0?'p':'',b.label);x.onclick=function(){say('act:'+b.act)};bt.appendChild(x)});
  bub.classList.remove('on');void bub.offsetWidth;bub.classList.add('on');window._ttl=d.ttl||9000;arm();
  if(d.wave)fx('wave',1600);
};
window.hideBubble=function(){clearTimeout(hideT);bub.classList.remove('on')};
window.greet=function(){fx('wave',1600)};
</script></body></html>`;

function create() {
  pos = clampPos(getSetting<{ x: number; y: number } | null>('nexoDeskPos', null) || defaultPos());
  const b = new BrowserWindow({
    x: pos.x, y: pos.y, width: S, height: S, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, alwaysOnTop: true, focusable: false, show: false, hasShadow: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: true, spellcheck: false },
  });
  b.setAlwaysOnTop(true, 'floating'); b.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  b.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  b.webContents.on('will-navigate', e => e.preventDefault());
  b.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  b.webContents.on('render-process-gone', () => { if (!b.isDestroyed()) b.destroy(); });
  b.on('page-title-updated', (e, t) => { e.preventDefault(); try { onCmd(b, t); } catch (err) { log('warn', 'desktop nexo cmd', String(err)); } });
  b.on('closed', () => { if (w === b) { w = null; bubbleOpen = false; } });
  return b;
}

function js(code: string) { if (w && !w.isDestroyed()) w.webContents.executeJavaScript(code).catch(() => {}); }

function onCmd(b: BrowserWindow, t: string) {
  const parts = t.split(':'); const cmd = parts[1];
  if (cmd === 'start') { closeBubble(); dragFrom = { ...pos! }; }
  else if (cmd === 'mv' && dragFrom) { pos = { x: dragFrom.x + Number(parts[2]), y: dragFrom.y + Number(parts[3]) }; b.setBounds({ ...pos, width: S, height: S }); }
  else if (cmd === 'end') { if (pos) { pos = clampPos(pos); place(); setSetting('nexoDeskPos', pos); } dragFrom = null; }
  else if (cmd === 'open') { bringFront(); }
  else if (cmd === 'tap') { if (bubbleOpen) closeBubble(); else openBubble(statusBubble()); }
  else if (cmd === 'close') closeBubble();
  else if (cmd === 'act') act(parts.slice(2, -1).join(':'));
  else if (cmd === 'menu') {
    Menu.buildFromTemplate([
      { label: 'Mở NEXORA', click: () => bringFront() },
      { label: 'Về góc phải dưới', click: () => { pos = defaultPos(); setSetting('nexoDeskPos', pos); place(); } },
      { type: 'separator' },
      { label: 'Tắt Nexo ngoài màn hình', click: () => setBuddy(false) },
    ]).popup({ window: b });
  }
}

function act(a: string) {
  if (a === 'open') bringFront();
  else if (a === 'close') closeBubble();
  else if (a.startsWith('conv:')) bringFront(a.slice(5));
}

type Bubble = { hi: string; text?: string; items?: { label: string; act: string; color?: string }[]; buttons?: { label: string; act: string }[]; ttl?: number; wave?: boolean };

function hello() {
  const h = new Date().getHours();
  const ui = getSetting<any>('ui', {}) || {};
  const n = String(ui.userName || '').trim(), c = String(ui.userCall || 'bạn');
  const who = ' ' + (!n ? (c === 'ten' ? 'bạn' : c) : c === 'ten' ? n : `${c} ${n}`);
  if (h < 11) return `Chào buổi sáng${who}! ☀️`;
  if (h < 14) return `Trưa rồi${who}, ăn gì chưa? 🍱`;
  if (h < 18) return `Hello${who}! 👋`;
  if (h < 23) return `Tối vui vẻ${who}! 🌙`;
  return `Khuya rồi đó${who}, nhớ ngủ nha 😴`;
}

function statusBubble(): Bubble {
  const run = q.all<{ id: string; title: string | null }>("SELECT id,title FROM conversations WHERE state IN ('running','starting') ORDER BY updated_at DESC LIMIT 3");
  const wait = q.all<{ id: string; title: string | null }>("SELECT id,title FROM conversations WHERE state='waiting_approval' ORDER BY updated_at DESC LIMIT 3");
  const items = [
    ...wait.map(c => ({ label: `Chờ bạn duyệt · ${c.title || 'Cuộc trò chuyện'}`, act: `conv:${c.id}`, color: '#e3a23b' })),
    ...run.map(c => ({ label: `Đang làm · ${c.title || 'Cuộc trò chuyện'}`, act: `conv:${c.id}`, color: '#6c8cff' })),
  ];
  const text = wait.length ? `Có ${wait.length} việc đang chờ bạn duyệt nè.` : run.length ? `AI đang làm ${run.length} việc, xong mình báo liền.` : 'Không có việc nào đang chạy. Cần gì cứ vào app nhờ AI nha!';
  return { hi: hello(), text, items, buttons: [{ label: 'Vào NEXORA', act: 'open' }, { label: 'Để sau', act: 'close' }], wave: true };
}

function openBubble(d: Bubble) {
  if (!w || w.isDestroyed()) return;
  bubbleOpen = true; place();
  js(`window.showBubble(${JSON.stringify(d)})`);
}
function closeBubble() {
  if (!bubbleOpen) return;
  bubbleOpen = false; js('window.hideBubble()');
  setTimeout(() => { if (!bubbleOpen) place(); }, 120);
}

function bringFront(convId?: string) {
  const m = main();
  hide();
  if (!m || m.isDestroyed()) { app.emit('activate'); return; }
  if (m.isMinimized()) m.restore();
  m.show(); m.focus(); app.focus({ steal: true });
  if (convId) emit('navigate', { convId });
}

// eyes follow the cursor anywhere on screen while the robot is out
let lookT: NodeJS.Timeout | null = null;
function startLook() {
  if (lookT) return;
  lookT = setInterval(() => {
    if (!w || w.isDestroyed() || !w.isVisible() || !pos) return;
    const c = screen.getCursorScreenPoint();
    js(`window.lookAt(${c.x - (pos.x + S / 2)},${c.y - (pos.y + S / 2)})`);
  }, 120);
}
function stopLook() { if (lookT) { clearInterval(lookT); lookT = null; } }

function hide() {
  if (timer) { clearTimeout(timer); timer = null; }
  stopLook();
  if (w && !w.isDestroyed() && w.isVisible()) { bubbleOpen = false; js('window.hideBubble()'); place(); w.hide(); }
}
function showSoon(then?: () => void) {
  if (timer) clearTimeout(timer);
  // wait a moment: focus often hops between NEXORA's own windows (menus, dialogs, the splash)
  timer = setTimeout(() => {
    timer = null;
    if (!buddyOn() || BrowserWindow.getAllWindows().some(x => x.isFocused())) return;
    try {
      if (!w || w.isDestroyed()) w = create();
      if (!w.isVisible()) { w.showInactive(); setTimeout(() => js('window.greet()'), 400); }
      startLook(); then?.();
    } catch (e) { log('warn', 'desktop nexo', String(e)); }
  }, 600);
}

export function setBuddy(on: boolean) { setSetting('nexoDesk', on); if (!on) { hide(); if (w && !w.isDestroyed()) w.destroy(); w = null; } else showSoon(); }

/** An AI finished / needs approval while you're away: Nexo pops a bubble about it (no sound). */
export function buddyNotice(kind: 'done' | 'approval', title: string, body: string, ref: string | null) {
  if (!buddyOn() || BrowserWindow.getAllWindows().some(x => x.isFocused())) return;
  const d: Bubble = {
    hi: kind === 'approval' ? 'Ơ, cần bạn duyệt nè! ✋' : 'Xong rồi nè! 🎉',
    text: [title, body].filter(Boolean).join('\n'),
    buttons: [{ label: ref ? 'Xem ngay' : 'Vào NEXORA', act: ref ? `conv:${ref}` : 'open' }, { label: 'Để sau', act: 'close' }],
    ttl: kind === 'approval' ? 20000 : 12000, wave: true,
  };
  if (w && !w.isDestroyed() && w.isVisible()) openBubble(d); else showSoon(() => setTimeout(() => openBubble(d), 450));
}

/** Wire the desktop Nexo to the main window: shown while NEXORA is in the background, hidden when it's in front. */
export function initBuddy(getMain: () => BrowserWindow | null) {
  main = getMain;
  app.on('browser-window-focus', (_e, x) => { if (x !== w) hide(); });
  app.on('browser-window-blur', () => showSoon());
  app.on('did-become-active', () => { const m = main(); if (m && !m.isDestroyed() && m.isVisible()) hide(); });
}
