// Quay ảnh cho README: app thật, bàn tay ảo làm camera, trong desktop GNOME ảo. Chạy: npm --prefix tooling run demo
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { _electron } from 'playwright-core';
import { APP, buildApp, clickAt, prepareDesktop, shellEval, sleep, until } from '../e2e/desk.mjs';
import { electronPath, runJob } from '../virtual-hand/launch.mjs';

if (process.env.GDC_RIG !== 'wayland') throw new Error('Phải chạy trong tooling/rigs/wayland.sh để không điều khiển desktop thật của bạn.');
const DOCS = join(import.meta.dirname, '../../docs');
const CACHE = join(import.meta.dirname, '../.cache/demo');
const [VIDEO, CAST] = [join(CACHE, 'hand.mjpeg'), join(CACHE, 'cast.webm')];

const REST = 'point';
const touch = (pose, ...during) => [{ pose, ms: 130 }, ...during, { pose: REST, ms: 130 }];
const tap = touch('touchIndex', { ms: 130 });
const ENTER = [{ pose: null, ms: 1500 }, { pose: 'palm', x: 0.5, y: 1, ms: 33 }, { y: 0.8, ms: 400 }, { pose: REST, ms: 200 }, { ms: 900 }, { x: 0.512, y: 0.845, ms: 700 }, { ms: 900 }];
/** Chỗ bàn tay để con trỏ nằm trên chữ sẽ chọn, ở giữa văn bản, và trên hình thu nhỏ của cửa sổ văn bản. Đổi cách dẫn con trỏ thì chỉnh lại theo `lives.json`. */
const [WORD, PREVIEW] = [{ x: 0.525, y: 0.862 }, { x: 0.495, y: 0.862 }];
/** Phần được quay: dẫn con trỏ tới một chữ, bấm đúp chọn nó, sao chép bằng vòng chọn nhanh, cuộn trang, bung ba ngón để mở chỗ chọn ứng dụng, rồi bấm chọn cửa sổ. */
const SHOWN = [
  { ...WORD, ms: 1000 }, { ms: 400 },
  ...tap, { ms: 80 }, ...tap, { ms: 900 },
  // Ô Sao chép nằm phía dưới bên trái vòng: chỉ vào rồi bấm. Xong thì ngón về ngay, như tay thật: về muộn quá một giây là con trỏ coi như được đưa đi.
  { pose: 'victory', ms: 130 }, { ms: 600 }, { pose: REST, ms: 150 }, { ms: 450 }, { x: WORD.x - 0.025, y: WORD.y + 0.077, ms: 350 }, { ms: 700 }, ...tap, { ms: 150 }, { ...WORD, ms: 400 }, { ms: 600 },
  { pose: 'thumb', roll: -20, ms: 350 }, { ms: 1250 }, { roll: 20, ms: 300 }, { ms: 1100 }, { pose: 'fist', ms: 150 }, { ms: 200 }, { pose: REST, roll: 0, ms: 400 }, { ms: 500 },
  { pose: 'fist', ms: 200 }, { ms: 400 }, { pose: 'burst', ms: 130 }, { ms: 900 }, { pose: REST, ms: 200 }, { ms: 500 },
  { ...PREVIEW, ms: 700 }, { ms: 500 }, ...tap, { ms: 1200 },
];
const lengthOf = (steps) => steps.reduce((sum, { ms }) => sum + ms, 0);

const place = (title, x, y, width, height) => shellEval(`(() => { const w = global.get_window_actors().map((a) => a.meta_window).find((m) => m.get_title()?.includes('${title}')); if (!w) return null; w.unmaximize(3); w.move_resize_frame(true, ${x}, ${y}, ${width}, ${height}); w.activate(global.display.get_current_time_roundtrip()); return true; })()`);
const cast = (method, args) => shellEval(`(() => { const { Gio, GLib } = imports.gi; Gio.DBus.session.call('org.gnome.Shell.Screencast', '/org/gnome/Shell/Screencast', 'org.gnome.Shell.Screencast', '${method}', ${args}, null, 0, -1, null, (bus, r) => { try { global.cast = bus.call_finish(r).recursiveUnpack().toString(); } catch (e) { global.cast = 'hỏng: ' + e; } }); return 1; })()`);

/** Hình bàn tay trong phần hướng dẫn, chép kèm màu đang hiện vì file .svg đứng riêng không có CSS của app. */
const drawings = () => [...document.querySelectorAll('.guide li')].map((row) => {
  const [svg, copy] = [row.querySelector('svg'), row.querySelector('svg').cloneNode(true)];
  const [from, to] = [svg, copy].map((s) => [...s.querySelectorAll('path, circle')]);
  from.forEach((shape, i) => { const style = getComputedStyle(shape); to[i].removeAttribute('class'); for (const name of ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin']) to[i].setAttribute(name, style.getPropertyValue(name)); });
  return [row.classList[0], `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -3 58 54"><rect x="-4" y="-3" width="58" height="54" rx="8" fill="${getComputedStyle(document.body).backgroundColor}"/>${copy.innerHTML}</svg>\n`];
});
/** 12,5 hình mỗi giây đủ thấy con trỏ đi, và giữ file dưới 8 MB. */
const TO_GIF = `
import glob, sys
from PIL import Image
frames = [Image.open(f).convert('RGB').resize((900, 563), Image.LANCZOS) for f in sorted(glob.glob(sys.argv[1] + '/*.png'))]
palette = Image.new('RGB', (900, 563 * 6 + 200))
for i in range(6): palette.paste(frames[i * (len(frames) - 1) // 5], (0, 563 * i))
# Son chỉ có ở vài chấm nhỏ nên bảng màu tự chọn sẽ bỏ mất: thêm hẳn hai dải màu của tokens.css.
for i, red in enumerate(['#c22a18', '#ff5a3c']): palette.paste(red, (0, 563 * 6 + 100 * i, 900, 563 * 6 + 100 * (i + 1)))
palette = palette.quantize(255, method=Image.Quantize.MEDIANCUT)
frames = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in frames]
# optimize=True thì chỗ không đổi không phải ghi lại: 17 MB còn 5.
frames[0].save(sys.argv[2], save_all=True, append_images=frames[1:], duration=80, loop=0, optimize=True)
print(f'{len(frames) * 0.08:.1f} giây')
`;

mkdirSync(CACHE, { recursive: true });
mkdirSync(DOCS, { recursive: true });
buildApp();
runJob({ type: 'job-video', out: VIDEO, steps: [...ENTER, ...SHOWN, { ms: 15000 }] });
await prepareDesktop();
// Dịch vụ quay màn hình của GNOME do D-Bus bật, nên phải được cho biết màn hình nào.
spawnSync('dbus-update-activation-environment', ['WAYLAND_DISPLAY', 'DISPLAY', 'XAUTHORITY']);
const documents = join(homedir(), 'Documents');
mkdirSync(documents, { recursive: true });
copyFileSync(join(DOCS, '../README.md'), join(documents, 'README.md'));
for (const setting of [['org.gnome.TextEditor', 'spellcheck', 'false'], ['org.gnome.desktop.interface', 'cursor-size', '36']]) spawnSync('gsettings', ['set', ...setting]);
const editor = spawn('gnome-text-editor', [join(documents, 'README.md')], { stdio: 'ignore', env: { ...process.env, GTK_IM_MODULE: 'gtk-im-context-simple' } });
const app = await _electron.launch({ executablePath: electronPath, args: [APP, `--user-data-dir=${mkdtempSync(join(homedir(), 'app-'))}`, '--ozone-platform=x11', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${VIDEO}`] });
try {
  const ui = await until(() => app.windows().find((w) => w.url().includes('/ui/')));
  await ui.waitForFunction(() => window.app);
  await ui.evaluate(async () => { await window.app.saveConfig({ ...(await window.app.getState()).config, language: 'en' }); await window.app.setupShortcuts(); });
  const uiWindow = await app.browserWindow(ui);
  await uiWindow.evaluate((w) => { w.unmaximize(); w.setBounds({ x: 10, y: 92, width: 900, height: 660 }); });
  for (const [pose, svg] of await ui.evaluate(drawings)) writeFileSync(join(DOCS, `hand-${pose}.svg`), svg);
  const started = ui.evaluate(() => window.app.control('start'));
  await sleep(3000);
  // Hộp thoại xin quyền 660 × 500 nằm giữa màn 1280 × 800: bật Allow Remote Interaction rồi Share.
  for (const [x, y] of [[891, 323], [927, 189]]) { clickAt(x, y); await sleep(400); }
  await started;
  await until(async () => (await ui.evaluate(() => window.app.getState())).camera.status === 'running');
  const openedAt = Date.now();
  await ui.evaluate(() => { window.lives = []; window.app.onLive((l) => window.lives.push({ at: Date.now(), phase: l.phase, touch: l.touch, act: l.act, x: l.cursor?.x, y: l.cursor?.y })); });
  await until(() => place('README', 500, 92, 770, 660));
  await sleep(openedAt + lengthOf(ENTER) - 700 - Date.now());
  cast('Screencast', `new GLib.Variant('(sa{sv})', ['${CAST}', { 'framerate': new GLib.Variant('i', 30), 'draw-cursor': new GLib.Variant('b', true) }])`);
  await sleep(openedAt + lengthOf([...ENTER, ...SHOWN]) - Date.now());
  if (!shellEval('global.cast').startsWith('true')) throw new Error(`không quay được màn hình: ${shellEval('global.cast')}`);
  cast('StopScreencast', 'null');
  // Tay còn trong khung hình thêm một lúc: chụp cửa sổ app ở cả hai ngôn ngữ.
  await uiWindow.evaluate((w) => w.setBounds({ x: 10, y: 40, width: 1120, height: 740 }));
  for (const language of ['en', 'vi']) {
    await ui.evaluate(async (l) => window.app.saveConfig({ ...(await window.app.getState()).config, language: l }), language);
    await sleep(1200);
    await ui.screenshot({ path: join(DOCS, `app-${language}.png`) });
  }
  writeFileSync(join(CACHE, 'lives.json'), JSON.stringify({ openedAt, lives: await ui.evaluate(() => window.lives) }));
} finally {
  await app.close();
  editor.kill();
}
const FRAMES = join(CACHE, 'frames');
rmSync(FRAMES, { recursive: true, force: true });
mkdirSync(FRAMES);
const run = (command, ...args) => { const { status } = spawnSync(command, args, { stdio: 'inherit' }); if (status !== 0) throw new Error(`${command} hỏng (${status})`); };
run('gst-launch-1.0', '-q', 'filesrc', `location=${CAST}`, '!', 'matroskademux', '!', 'vp8dec', '!', 'videoconvert', '!', 'videorate', '!', 'video/x-raw,framerate=25/2', '!', 'pngenc', '!', 'multifilesink', `location=${FRAMES}/%04d.png`);
run('python3', '-c', TO_GIF, FRAMES, join(DOCS, 'demo.gif'));
