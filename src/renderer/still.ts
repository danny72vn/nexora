// Decorative motion costs GPU even when nobody looks at it. `still` is on while NEXORA is not the active window (or is
// hidden), and after a minute without mouse/keyboard; styles.css then ends every endless animation. Entry animations keep working.
const IDLE = 60e3;
let last = Date.now();
export let still = false;
function update() {
  const away = document.hidden || !document.hasFocus();
  still = away || Date.now() - last > IDLE;
  const c = document.documentElement.classList;
  c.toggle('still', still); c.toggle('away', away);
}
export function startStill() {
  const act = () => { last = Date.now(); if (still) update(); };
  for (const e of ['mousemove', 'mousedown', 'keydown', 'wheel']) window.addEventListener(e, act, { passive: true, capture: true });
  window.addEventListener('focus', () => { last = Date.now(); update(); });
  window.addEventListener('blur', () => setTimeout(update, 50)); // focus moving into an embedded frame is not leaving the app
  document.addEventListener('visibilitychange', update);
  setInterval(update, 5e3);
  update();
}
