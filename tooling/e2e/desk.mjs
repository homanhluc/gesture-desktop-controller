// Mở app thật bằng camera giả trong desktop ảo và quan sát desktop từ bên ngoài app.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright-core';
import { electronPath, GPU_ARGS } from '../virtual-hand/launch.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
/** Đặt GDC_APP để kiểm thử một bản sao khác của mã nguồn. */
const SOURCE = process.env.GDC_APP ?? join(HERE, '../../app');
/** Bản build riêng cho kiểm thử, để không ghi đè app/out trong lúc bạn đang mở app bằng run.sh. */
export const APP = join(HERE, '../.cache/app');
/** Đặt GDC_PACKAGED tới file chạy của bản đã đóng gói để kiểm đúng bản đó, không build từ mã nguồn. */
const PACKAGED = process.env.GDC_PACKAGED;
export function buildApp() {
  if (PACKAGED) return;
  mkdirSync(APP, { recursive: true });
  copyFileSync(join(SOURCE, 'package.json'), join(APP, 'package.json'));
  if (!existsSync(join(APP, 'node_modules'))) symlinkSync(join(SOURCE, 'node_modules'), join(APP, 'node_modules'));
  const r = spawnSync(join(SOURCE, 'node_modules/.bin/electron-vite'), ['build', '--outDir', join(APP, 'out'), '--logLevel', 'warn'], { cwd: SOURCE, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`build hỏng:\n${r.stdout}${r.stderr}`);
}

/** Lời văn trên giao diện, để tìm nút theo đúng chữ người dùng thấy. */
export const words = JSON.parse(readFileSync(join(SOURCE, 'src/shared/locales/en.json'), 'utf8'));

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
export function shellEval(js) {
  const { stdout } = spawnSync('gdbus', ['call', '--session', '--dest', 'org.gnome.Shell', '--object-path', '/org/gnome/Shell', '--method', 'org.gnome.Shell.Eval', js], { encoding: 'utf8' });
  const [, isOk, value] = stdout.match(/^\((true|false), '([\s\S]*)'\)\s*$/) ?? [];
  if (isOk !== 'true') throw new Error(`GNOME Shell không chạy được lệnh: ${stdout}`);
  return value ? JSON.parse(value) : null;
}

const LOCKS = 0x12;
/** Hệ điều hành có đang coi phím nào là bị giữ không, bỏ qua Caps Lock và Num Lock. */
export function isKeyHeld() {
  if (IS_WAYLAND) return (shellEval('global.get_pointer()[2]') & ~LOCKS) !== 0;
  const { stdout, stderr } = spawnSync('xinput', ['query-state', 'Virtual core XTEST keyboard'], { encoding: 'utf8' });
  if (!stdout?.includes('key[')) throw new Error(`không đọc được trạng thái bàn phím: ${stderr}`);
  return stdout.includes('=down');
}
/** Ứng dụng đích nào đang được dùng (chỉ hỏi được GNOME). */
export const focused = () => shellEval('global.display.focus_window?.get_title() ?? null')?.split('-')[0];
/** Chuyển sang một ứng dụng đích, như khi người dùng bấm vào nó. Rig X11 không có trình quản lý cửa sổ nên phải đặt focus trực tiếp. */
export const focus = (name) => (IS_WAYLAND
  ? shellEval(`global.get_window_actors().map((a) => a.meta_window).find((w) => w.get_title() === '${name}-0').activate(global.display.get_current_time_roundtrip()); 1`)
  : spawnSync('xdotool', ['search', '--name', `^${name}-0$`, 'windowfocus']));

/** Chuột cắm sẵn của desktop ảo, không đi qua app. */
function useMouse(x, y, isClick) {
  if (!IS_WAYLAND) return spawnSync('xdotool', ['mousemove', '--sync', `${x}`, `${y}`, ...(isClick ? ['click', '1'] : [])]);
  return shellEval(`(() => { const { Clutter, GLib } = imports.gi; global.rigMouse ??= Clutter.get_default_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const now = () => GLib.get_monotonic_time(); global.rigMouse.notify_absolute_motion(now(), ${x}, ${y});
    if (${isClick}) for (const state of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED]) global.rigMouse.notify_button(now(), 1, state); return 1; })()`);
}
export const clickAt = (x, y) => useMouse(x, y, true);
/** Bàn phím cắm sẵn của desktop ảo, gõ vào cửa sổ đang được dùng. `name` là tên keysym của X11. */
export const typeKey = (name) => (IS_WAYLAND
  ? shellEval(`for (const state of [imports.gi.Clutter.KeyState.PRESSED, imports.gi.Clutter.KeyState.RELEASED]) global.rigKeyboard.notify_keyval(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.KEY_${name}, state); 1`)
  : spawnSync('xdotool', ['key', name]));
/**
 * Gọi một lần trước khi mở cửa sổ nào. GNOME tự mở màn Activities lúc khởi động, che mất hộp thoại xin quyền;
 * cú bấm đầu tiên của chuột ảo vừa tạo thì bị mất, nên bấm thử một cái ra nền. Desktop ảo cũng cần có sẵn bàn phím
 * như máy thật, nếu không ứng dụng chưa kịp gắn vào bàn phím thì phím đầu tiên đã trôi qua.
 */
export async function prepareDesktop() {
  if (!IS_WAYLAND) return;
  await until(() => !shellEval('Main.overview.hide(); Main.overview.visible'), 5000);
  clickAt(1900, 1190);
  shellEval(`(() => { const { Clutter, GLib } = imports.gi; global.rigKeyboard = Clutter.get_default_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    for (const state of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED]) global.rigKeyboard.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Shift_L, state); return 1; })()`);
  await sleep(300);
}
/** Vị trí các nút trong hộp thoại xin quyền 660×500 của GNOME 46. */
const DIALOG = { size: [660, 500], monitors: [[176, 324], [373, 314], [527, 414]], allow: [581, 157], share: [617, 23] };
/** Trên Wayland người dùng phải đồng ý trong hộp thoại của hệ thống: bấm hộ đúng như họ sẽ bấm. */
export async function consent(monitors = DIALOG.monitors.length) {
  if (!IS_WAYLAND) return;
  // Cửa sổ ứng dụng đích phủ kín màn có thể che hộp thoại, nên đưa nó lên trước.
  const find = () => shellEval(`(() => { const w = global.get_window_actors().map((a) => a.meta_window).find((m) => m.get_frame_rect().width === ${DIALOG.size[0]} && m.get_frame_rect().height === ${DIALOG.size[1]}); w?.activate(global.get_current_time()); const r = w?.get_frame_rect(); return r ? [r.x, r.y] : null; })()`);
  const at = await until(find);
  if (!at) throw new Error('không thấy hộp thoại xin quyền');
  await sleep(1200);
  for (const [x, y] of [...DIALOG.monitors.slice(0, monitors), DIALOG.allow, DIALOG.share]) { clickAt(at[0] + x, at[1] + y); await sleep(350); }
  if (!(await until(() => !find(), 3000))) throw new Error('hộp thoại xin quyền chưa đóng');
}
export function screenshot(file) {
  if (IS_WAYLAND) spawnSync('gdbus', ['call', '--session', '--dest', 'org.gnome.Shell.Screenshot', '--object-path', '/org/gnome/Shell/Screenshot', '--method', 'org.gnome.Shell.Screenshot.Screenshot', 'true', 'false', file]);
  else spawnSync('python3', ['-c', 'import sys; from PIL import ImageGrab; ImageGrab.grab(xdisplay=sys.argv[1]).save(sys.argv[2])', process.env.DISPLAY, file]);
}

/** Ứng dụng GTK phủ kín mọi màn, đóng vai phần mềm mà người dùng đang điều khiển. */
export async function openTarget(name = 'target') {
  const events = [];
  const child = spawn('python3', [join(HERE, 'target.py'), name], { stdio: ['pipe', 'pipe', 'inherit'] });
  createInterface({ input: child.stdout }).on('line', (line) => events.push(JSON.parse(line)));
  if (!(await until(() => events.some((e) => e.type === 'ready')))) throw new Error('cửa sổ đích không mở được');
  return {
    events,
    of: (...types) => events.filter((e) => types.includes(e.type)),
    clear: () => { events.length = 0; },
    /** Vẽ thêm một nút, theo toạ độ của cả desktop. */
    draw: ({ x, y, width, height }) => child.stdin.write(`${x} ${y} ${width} ${height}\n`),
    stop: () => child.kill(),
  };
}

export const RECORDINGS = join(HERE, '../.cache/recordings');
export async function launchApp({ video }) {
  const data = mkdtempSync(join(tmpdir(), 'gdc-e2e-'));
  const app = await _electron.launch({
    executablePath: PACKAGED ?? electronPath,
    args: [...(PACKAGED ? [] : [APP]), `--user-data-dir=${data}`, '--ozone-platform=x11', '--use-fake-device-for-media-stream', `--record=${RECORDINGS}`, ...GPU_ARGS, ...(video ? [`--use-file-for-fake-video-capture=${video}`] : [])],
  });
  const child = app.process();
  const output = [];
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => output.push(String(d)));
  const page = (name) => until(() => app.windows().find((w) => w.url().includes(`/${name}/`)));
  const ui = await page('ui');
  await ui.waitForFunction(() => window.app);
  await ui.evaluate(() => { window.lives = []; window.app.onLive((l) => { window.lives.push({ ...l, hand: null, at: Date.now() }); }); });
  // Thu cửa sổ app vào góc màn laptop để không che ứng dụng đích, rồi đưa con trỏ lên đó như người dùng sắp bấm nút Bắt đầu:
  // trên Wayland app chỉ biết con trỏ ở đâu khi nó đi qua cửa sổ của app.
  const corner = await ui.evaluate(async () => (await window.app.getState()).displays[0].bounds);
  const uiWindow = await app.browserWindow(ui);
  const resizeUi = async (width, height) => {
    await uiWindow.evaluate((w, bounds) => { w.setMinimumSize(100, 60); w.setBounds(bounds); }, { x: corner.x, y: corner.y, width, height });
    await sleep(300);
  };
  const contentBox = () => uiWindow.evaluate((w) => w.getContentBounds());
  await resizeUi(100, 60);
  const box = await contentBox();
  useMouse(box.x + Math.round(box.width / 2), box.y + Math.round(box.height / 2), false);
  return {
    app, ui, page, data, output, contentBox, pid: child.pid,
    control: (action) => ui.evaluate((a) => window.app.control(a), action),
    state: () => ui.evaluate(() => window.app.getState()),
    /** Đổi vài mục cài đặt như khi người dùng chỉnh trong giao diện. */
    async configure(change) {
      const saved = await ui.evaluate(async (c) => window.app.saveConfig({ ...(await window.app.getState()).config, ...c }), change);
      if (!saved.ok) throw new Error(JSON.stringify(saved));
    },
    lives: () => ui.evaluate(() => window.lives),
    /** Các lớp phủ đang hiện trên màn hình: thanh trạng thái, hướng dẫn hiệu chỉnh. */
    overlays: () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('/overlay/') && w.isVisible()).map((w) => w.getBounds())),
    /** Bấm trong giao diện ở cỡ cửa sổ bình thường, xong thì thu lại cho khỏi che ứng dụng đích. */
    async inUi(work) { await resizeUi(1120, 760); await work(ui); await resizeUi(100, 60); },
    /** Bấm một nút trong giao diện bằng chuột của desktop: GNOME chỉ đưa bàn phím cho cửa sổ mở ra từ một cú bấm thật. */
    async clickButton(name) {
      const button = ui.getByRole('button', { name, exact: true });
      await button.scrollIntoViewIfNeeded();
      const [at, content] = [await button.boundingBox(), await contentBox()];
      clickAt(Math.round(content.x + at.x + at.width / 2), Math.round(content.y + at.y + at.height / 2));
    },
    phase: (phase, ms = 20000) => until(async () => (await ui.evaluate(() => window.lives.at(-1)?.phase)) === phase, ms),
    async close() {
      await Promise.race([app.close().catch(() => undefined), sleep(5000)]);
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      // App vừa bị giết còn tiến trình con đang ghi vào thư mục, nên phải xoá lại vài lần.
      rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}
