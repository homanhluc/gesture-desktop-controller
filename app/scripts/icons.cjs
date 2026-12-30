// Vẽ icon app và icon khay từ một hình duy nhất. Chạy lại khi đổi hình: npx electron scripts/icons.cjs
const { app, BrowserWindow } = require('electron');
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const HAND = {
  bones: ['256,424 180,352 150,290 176,238', '256,424 214,284 210,212 208,150 206,92', '214,284 270,276 288,232 292,276', '270,276 320,292 336,250 338,292', '320,292 366,318 380,282 380,320', '256,424 366,318'],
  joints: ['256,424', '180,352', '150,290', '176,238', '214,284', '210,212', '208,150', '270,276', '320,292', '366,318'],
  tip: '206,92',
};
const svg = (ink, tip, background, zoom = 1) => {
  const dot = (p, r, fill) => `<circle cx="${p.split(',')[0]}" cy="${p.split(',')[1]}" r="${r}" fill="${fill}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${background ? `<rect width="512" height="512" rx="112" fill="${background}"/>` : ''}
    <g transform="translate(256 258) scale(${zoom}) translate(-262 -258)">${HAND.bones.map((b) => `<polyline points="${b}" fill="none" stroke="${ink}" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}
    ${HAND.joints.map((p) => dot(p, 20, ink)).join('')}${dot(HAND.tip, 40, tip)}</g></svg>`;
};
const JOBS = [
  ['build/icon.png', 512, svg('#eef2ea', '#ff7a45', '#12302a', 0.94)],
  ['resources/icons/app.png', 128, svg('#eef2ea', '#ff7a45', '#12302a', 0.94)],
  ...[['off', '#9aa5a0', '#9aa5a0'], ['on', '#ffffff', '#ff7a45'], ['paused', '#ffffff', '#f2c14e']].flatMap(([name, ink, tip]) => [[`resources/icons/tray-${name}.png`, 32, svg(ink, tip, null, 1.35)], [`resources/icons/tray-${name}@2x.png`, 64, svg(ink, tip, null, 1.35)]]),
];

app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false });
  await window.loadURL('data:text/html,<p>');
  for (const [file, size, source] of JOBS) {
    const url = await window.webContents.executeJavaScript(`new Promise((resolve, reject) => { const i = new Image(); i.onerror = reject; i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = ${size}; c.getContext('2d').drawImage(i, 0, 0, ${size}, ${size}); resolve(c.toDataURL('image/png')); }; i.src = 'data:image/svg+xml;base64,${Buffer.from(source).toString('base64')}'; })`);
    const target = join(__dirname, '..', file);
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, Buffer.from(url.split(',')[1], 'base64'));
    console.log(file);
  }
  app.quit();
});
