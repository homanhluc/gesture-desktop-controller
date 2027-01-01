// Mở giao diện thật với tiến trình chính giả, và đo những lỗi mà mắt hay bỏ sót: chỗ bấm nhỏ, chữ bị cắt, phần tử đè nhau hay lòi ra ngoài.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { _electron } from 'playwright-core';
import { electronPath } from '../virtual-hand/launch.mjs';

/** Đặt GDC_APP để thử một bản sao khác của mã nguồn. */
const SOURCE = process.env.GDC_APP ?? join(import.meta.dirname, '../../app');
const BUILD = join(import.meta.dirname, '../.cache/ui');
export const SHOTS = join(BUILD, 'shots');

export function build() {
  // Ảnh của lần trước để lại thì dễ tưởng là ảnh mới.
  rmSync(SHOTS, { recursive: true, force: true });
  mkdirSync(SHOTS, { recursive: true });
  copyFileSync(join(SOURCE, 'package.json'), join(BUILD, 'package.json'));
  if (!existsSync(join(BUILD, 'node_modules'))) symlinkSync(join(SOURCE, 'node_modules'), join(BUILD, 'node_modules'));
  const steps = [
    ['electron-vite', 'build', '--outDir', join(BUILD, 'out'), '--logLevel', 'warn'],
    ['rolldown', join(import.meta.dirname, 'stub.ts'), '--format', 'esm', '--platform', 'node', '--external', 'electron', '--file', join(BUILD, 'out/main/stub.js')],
  ];
  for (const [tool, ...args] of steps) {
    const r = spawnSync(join(SOURCE, 'node_modules/.bin', tool), args, { cwd: SOURCE, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`build hỏng:\n${r.stdout}${r.stderr}`);
  }
}

export async function openWindow() {
  // Xoá ở đầu chứ không ở cuối: ca trước có chết giữa chừng thì ca sau vẫn bắt đầu bằng cấu hình mặc định, và không rơi rác lại trong /tmp.
  const data = join(BUILD, 'data');
  rmSync(data, { recursive: true, force: true });
  mkdirSync(data, { recursive: true });
  const app = await _electron.launch({
    executablePath: electronPath, env: { ...process.env, XDG_CONFIG_HOME: data, HOME: data },
    args: [join(BUILD, 'out/main/stub.js'), `--user-data-dir=${data}`, '--ozone-platform=x11', '--use-fake-device-for-media-stream', '--use-angle=vulkan'],
  });
  const ui = await app.firstWindow();
  const errors = [];
  // Cả lớp phủ nữa: CSP chặn một kiểu đặt sai thì trang vẫn chạy, chỉ có hình là sai chỗ.
  const listen = (page) => {
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', (error) => errors.push(String(error)));
  };
  listen(ui);
  app.on('window', (page) => { if (page !== ui) listen(page); });
  await ui.waitForSelector('.guide svg');
  await ui.evaluate(() => document.fonts.ready);
  const stub = (name, ...args) => app.evaluate((_, [method, rest]) => globalThis.stub[method](...rest), [name, args]);
  const saved = () => JSON.parse(readFileSync(join(data, 'config.json'), 'utf8'));
  return {
    ui, stub, errors, saved,
    config: (change) => ui.evaluate(async (part) => window.app.saveConfig({ ...(await window.app.getState()).config, ...part }), change),
    shot: (name, options) => ui.screenshot({ path: join(SHOTS, `${name}.png`), ...options }),
    async overlay(view, [width, height]) {
      await stub('overlay', view, width, height);
      return view && app.windows().find((w) => w.url().includes('/overlay/'));
    },
    close: () => app.close(),
  };
}

/** Người dùng bấm bằng con trỏ điều khiển bằng tay, có khi đang nằm, nên mọi chỗ bấm phải cao và rộng từ chừng này. */
const TAP = 44;
export const flaws = (page) => page.evaluate((tap) => {
  const found = new Set();
  const box = (e) => e.getBoundingClientRect();
  const isShown = (e) => box(e).width > 0 && getComputedStyle(e).visibility !== 'hidden';
  const name = (e) => `“${(e.getAttribute('aria-label') || e.textContent).slice(0, 40)}”`;
  for (const e of document.querySelectorAll('button, select, input[type=range], .segmented span')) {
    const { width, height } = box(e);
    if (isShown(e) && (width < tap || height < tap)) found.add(`nhỏ: ${name(e)} ${width.toFixed(0)}×${height.toFixed(0)}`);
  }
  for (const e of document.querySelectorAll('main *')) {
    const style = getComputedStyle(e);
    if (e.closest('svg, select, .segmented input') || ['VIDEO', 'CANVAS'].includes(e.tagName) || !isShown(e)) continue;
    const { left, top, right, bottom } = box(e);
    // Tay không cuộn được, nên thứ gì nằm ngoài cửa sổ là không với tới được.
    if (left < -1 || top < -1 || right > innerWidth + 1 || bottom > innerHeight + 1) found.add(`ra ngoài cửa sổ: ${name(e)}`);
    if (e.scrollWidth > e.clientWidth + 1 && style.display !== 'inline' && e.clientWidth > 0) found.add(`chữ tràn: ${name(e)}`);
    if (!['absolute', 'fixed'].includes(style.position) && right > box(e.parentElement).right + 2) found.add(`lòi ra ngoài: ${name(e)}`);
  }
  for (const e of document.querySelectorAll('.stage, .notice')) if (isShown(e) && e.scrollHeight > e.clientHeight + 1) found.add(`không đủ chỗ: ${name(e)}`);
  const notice = document.querySelector('.notice');
  if (notice && box(notice).top < box(notice.parentElement).top - 1) found.add('thông báo cao hơn khung hình');
  const blocks = [...document.querySelectorAll('.stage, .now, .command, .strip > *, .tabs button, .guide li, .guide li > *, .row, .row > *, .doing, .advice')].filter(isShown);
  blocks.forEach((a, i) => blocks.slice(i + 1).forEach((b) => {
    const [x, y] = [box(a), box(b)];
    const isApart = a.contains(b) || b.contains(a) || x.left >= y.right - 1 || y.left >= x.right - 1 || x.top >= y.bottom - 1 || y.top >= x.bottom - 1;
    if (!isApart) found.add(`đè nhau: ${name(a)} và ${name(b)}`);
  }));
  return [...found];
}, TAP);
