// Mở app thật bằng camera giả trong desktop ảo và quan sát desktop từ bên ngoài app.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright-core';
import { electronPath } from '../virtual-hand/launch.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
/** Đặt GDC_APP để kiểm thử một bản sao khác của mã nguồn. */
const SOURCE = process.env.GDC_APP ?? join(HERE, '../../app');
/** Bản build riêng cho kiểm thử, để không ghi đè app/out trong lúc bạn đang mở app bằng run.sh. */
export const APP = join(HERE, '../.cache/app');
export function buildApp() {
  mkdirSync(APP, { recursive: true });
  copyFileSync(join(SOURCE, 'package.json'), join(APP, 'package.json'));
  if (!existsSync(join(APP, 'node_modules'))) symlinkSync(join(SOURCE, 'node_modules'), join(APP, 'node_modules'));
  const r = spawnSync(join(SOURCE, 'node_modules/.bin/electron-vite'), ['build', '--outDir', join(APP, 'out'), '--logLevel', 'warn'], { cwd: SOURCE, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`build hỏng:\n${r.stdout}${r.stderr}`);
}
/** Rig không có GLX/DRI3: đi qua Vulkan để MediaPipe vẫn chạy trên GPU thật như trên máy người dùng. */
const RIG_ARGS = ['--use-angle=vulkan'];

export const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
export async function until(check, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await sleep(30);
  }
  return null;
}

const IS_WAYLAND = process.env.GDC_RIG === 'wayland';
function shellEval(js) {
  const { stdout } = spawnSync('gdbus', ['call', '--session', '--dest', 'org.gnome.Shell', '--object-path', '/org/gnome/Shell', '--method', 'org.gnome.Shell.Eval', js], { encoding: 'utf8' });
  const [, isOk, value] = stdout.match(/^\((true|false), '([\s\S]*)'\)\s*$/) ?? [];
  if (isOk !== 'true') throw new Error(`GNOME Shell không chạy được lệnh: ${stdout}`);
  return value ? JSON.parse(value) : null;
}
/** Con trỏ thật đang ở đâu, hỏi thẳng hệ điều hành. */
export function pointer() {
  if (IS_WAYLAND) { const [x, y] = shellEval('global.get_pointer()'); return { x, y }; }
  const [, x, y] = spawnSync('xdotool', ['getmouselocation'], { encoding: 'utf8' }).stdout.match(/x:(-?\d+) y:(-?\d+)/);
  return { x: Number(x), y: Number(y) };
}

const clickAt = (x, y) => shellEval(`(() => { const { Clutter, GLib } = imports.gi; global.rigMouse ??= Clutter.get_default_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
  const now = () => GLib.get_monotonic_time(); global.rigMouse.notify_absolute_motion(now(), ${x}, ${y}); global.rigMouse.notify_button(now(), 1, Clutter.ButtonState.PRESSED); global.rigMouse.notify_button(now(), 1, Clutter.ButtonState.RELEASED); return 1; })()`);
/** Vị trí các nút trong hộp thoại xin quyền 660×500 của GNOME 46. */
const DIALOG = { size: [660, 500], monitors: [[176, 324], [373, 314], [527, 414]], allow: [581, 157], share: [617, 23] };
/** Trên Wayland người dùng phải đồng ý trong hộp thoại của hệ thống: bấm hộ đúng như họ sẽ bấm. */
export async function consent() {
  if (!IS_WAYLAND) return;
  // Cửa sổ ứng dụng đích phủ kín màn có thể che hộp thoại, nên đưa nó lên trước.
  const find = () => shellEval(`(() => { const w = global.get_window_actors().map((a) => a.meta_window).find((m) => m.get_frame_rect().width === ${DIALOG.size[0]} && m.get_frame_rect().height === ${DIALOG.size[1]}); w?.activate(global.get_current_time()); const r = w?.get_frame_rect(); return r ? [r.x, r.y] : null; })()`);
  const at = await until(find);
  if (!at) throw new Error('không thấy hộp thoại xin quyền');
  await sleep(1200);
  for (const [x, y] of [...DIALOG.monitors, DIALOG.allow, DIALOG.share]) { clickAt(at[0] + x, at[1] + y); await sleep(350); }
  if (!(await until(() => !find(), 3000))) throw new Error('hộp thoại xin quyền chưa đóng');
}
export function screenshot(file) {
  if (IS_WAYLAND) spawnSync('gdbus', ['call', '--session', '--dest', 'org.gnome.Shell.Screenshot', '--object-path', '/org/gnome/Shell/Screenshot', '--method', 'org.gnome.Shell.Screenshot.Screenshot', 'true', 'false', file]);
  else spawnSync('python3', ['-c', 'import sys; from PIL import ImageGrab; ImageGrab.grab(xdisplay=sys.argv[1]).save(sys.argv[2])', process.env.DISPLAY, file]);
}

/** Ứng dụng GTK phủ kín mọi màn, đóng vai phần mềm mà người dùng đang điều khiển. */
export async function openTarget() {
  const events = [];
  const child = spawn('python3', [join(HERE, 'target.py')], { stdio: ['ignore', 'pipe', 'inherit'] });
  createInterface({ input: child.stdout }).on('line', (line) => events.push(JSON.parse(line)));
  if (!(await until(() => events.some((e) => e.type === 'ready')))) throw new Error('cửa sổ đích không mở được');
  return {
    events,
    of: (...types) => events.filter((e) => types.includes(e.type)),
    clear: () => { events.length = 0; },
    stop: () => child.kill(),
  };
}

export const RECORDINGS = join(HERE, '../.cache/recordings');
export async function launchApp({ video, config, args = [] }) {
  const data = mkdtempSync(join(tmpdir(), 'gdc-e2e-'));
  const app = await _electron.launch({
    executablePath: electronPath,
    args: [APP, `--user-data-dir=${data}`, '--ozone-platform=x11', '--use-fake-device-for-media-stream', `--record=${RECORDINGS}`, ...RIG_ARGS, ...(video ? [`--use-file-for-fake-video-capture=${video}`] : []), ...args],
    env: { ...process.env, XDG_CONFIG_HOME: data, HOME: data },
  });
  const child = app.process();
  const output = [];
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => output.push(String(d)));
  const page = (name) => until(() => app.windows().find((w) => w.url().includes(`/${name}/`)));
  const ui = await page('ui');
  await ui.waitForFunction(() => window.app);
  await ui.evaluate(() => { window.lives = []; window.app.onLive((l) => { window.lives.push({ ...l, hand: null, at: Date.now() }); }); });
  if (config) {
    const saved = await ui.evaluate(async (change) => {
      const { config } = await window.app.getState();
      const { profile, ...rest } = change;
      const profiles = config.profiles.map((p) => (p.id === (rest.profileId ?? config.profileId) ? { ...p, ...profile } : p));
      return window.app.saveConfig({ ...config, ...rest, profiles });
    }, config);
    if (!saved.ok) throw new Error(JSON.stringify(saved));
  }
  // Thu cửa sổ app vào góc để không che ứng dụng đích.
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('/ui/')); w.setMinimumSize(100, 60); w.setBounds({ x: 0, y: 0, width: 100, height: 60 }); });
  return {
    app, ui, page, data, output, pid: child.pid,
    control: (action) => ui.evaluate((a) => window.app.control(a), action),
    state: () => ui.evaluate(() => window.app.getState()),
    lives: () => ui.evaluate(() => window.lives),
    /** Các lớp phủ đang hiện trên màn hình: vòng ngắm (vuông), thanh trạng thái, báo đổi màn. */
    overlays: () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('/overlay/') && w.isVisible()).map((w) => w.getBounds())),
    phase: (phase, ms = 20000) => until(async () => (await ui.evaluate(() => window.lives.at(-1)?.phase)) === phase, ms),
    async close() {
      await Promise.race([app.close().catch(() => undefined), sleep(5000)]);
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      rmSync(data, { recursive: true, force: true });
    },
  };
}
