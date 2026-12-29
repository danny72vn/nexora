// Builds the app icon (build/icon.png, 1024) and the in-app mark (src/renderer/assets/logo.png)
// from the brand artwork in build/brand/nexora-logo-source.webp. Run: npx electron scripts/make-icon.cjs
const { app, BrowserWindow } = require('electron'); const fs = require('fs'); const path = require('path');
const SRC = path.join(__dirname, '../build/brand/nexora-logo-source.webp');
const CROP = { x: 268, y: 262, w: 700, h: 470 }; // the N mark + orbit, without the wordmark
const html = (src) => `<body style="margin:0;background:transparent"><canvas id=c></canvas><script>
const img = new Image(); img.onload = () => {
  const out = {};
  const draw = (size, pad, rounded) => {
    const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
    if (rounded) { // macOS icon grid: 824/1024 rounded square
      const m = size * 100 / 1024, s = size - 2 * m, r = s * 0.225;
      x.beginPath(); x.roundRect(m, m, s, s, r); x.clip();
      const g = x.createRadialGradient(size / 2, size * 0.42, 0, size / 2, size / 2, size * 0.62);
      g.addColorStop(0, '#0b1240'); g.addColorStop(1, '#04051a'); x.fillStyle = g; x.fillRect(0, 0, size, size);
    }
    const box = size - 2 * pad, k = Math.min(box / ${CROP.w}, box / ${CROP.h});
    const w = ${CROP.w} * k, h = ${CROP.h} * k;
    if (!rounded) { // transparent mark: drop the dark backdrop by drawing with 'lighter'
      x.globalCompositeOperation = 'source-over';
    }
    if (rounded) { // feather the crop so it melts into the backdrop
      const t = document.createElement('canvas'); t.width = Math.ceil(w); t.height = Math.ceil(h); const tx = t.getContext('2d');
      tx.drawImage(img, ${CROP.x}, ${CROP.y}, ${CROP.w}, ${CROP.h}, 0, 0, w, h);
      tx.globalCompositeOperation = 'destination-in';
      const f = Math.min(w, h) * 0.14;
      for (const [x0, y0, x1, y1] of [[0, 0, f, 0], [w, 0, w - f, 0], [0, 0, 0, f], [0, h, 0, h - f]]) { const g = tx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)'); tx.fillStyle = g; tx.fillRect(0, 0, w, h); }
      x.drawImage(t, (size - w) / 2, (size - h) / 2);
    } else x.drawImage(img, ${CROP.x}, ${CROP.y}, ${CROP.w}, ${CROP.h}, (size - w) / 2, (size - h) / 2, w, h);
    if (!rounded) { // knock out the near-black background so the mark sits on any theme
      const d = x.getImageData(0, 0, size, size); const p = d.data;
      for (let i = 0; i < p.length; i += 4) { const l = Math.max(p[i], p[i + 1], p[i + 2]); const a = Math.max(0, Math.min(1, (l - 40) / 70)); p[i + 3] = Math.round(a * 255); }
      x.putImageData(d, 0, 0);
    }
    return c.toDataURL('image/png');
  };
  out.icon = draw(1024, 150, true); out.mark = draw(128, 4, false);
  document.title = 'done'; window.__out = out;
}; img.src = ${JSON.stringify(src)};
</script></body>`;
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  const src = 'data:image/webp;base64,' + fs.readFileSync(SRC).toString('base64');
  await w.loadURL('data:text/html;base64,' + Buffer.from(html(src)).toString('base64'));
  for (let i = 0; i < 50 && w.getTitle() !== 'done'; i++) await new Promise(r => setTimeout(r, 100));
  const out = await w.webContents.executeJavaScript('window.__out');
  const save = (u, f) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); };
  save(out.icon, path.join(__dirname, '../build/icon.png'));
  save(out.mark, path.join(__dirname, '../src/renderer/assets/logo.png'));
  app.quit();
});
