// Danh sách ca kiểm thử đầu-cuối. Mỗi ca chạy một video tay trong scenarios.mjs; chạy bằng run.mjs.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readEntries } from '../score/replay.mjs';
import { clickAt, consent, focus, isKeyHeld, RECORDINGS, shellEval, sleep, typeKey, until, words } from './desk.mjs';
import { lengthOf } from './scenarios.mjs';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const relayout = (spec) => spawnSync(join(dirname(fileURLToPath(import.meta.url)), '../rigs/x11-layout.sh'), [spec], { stdio: 'inherit' });
const clicks = (target) => target.of('press', 'release').map((e) => `${e.type}${e.button}`).join(' ');
const keys = (target) => target.of('key', 'keyUp').map((e) => `${e.name}${e.type === 'key' ? '↓' : '↑'}`).join(' ');
/** Kịch bản basics: click, double click, kéo thả, chuột phải. */
const BASIC_CLICKS = 'press1 release1 press1 release1 press1 release1 press1 release1 press3 release3';
/** Chờ thêm sau khi tay rời khung hình, để thao tác cuối kịp tới ứng dụng. */
const TAIL_MS = 800;
/** Từ lúc ngón bắt đầu động tới lúc ứng dụng nhận cú nhấn (bấm nhanh gửi lúc ngón mở ra), tính dư. Trước đó là chỗ người dùng đang ngắm. */
const PRESSING_MS = 500;
/** Lệch ít hơn nửa một nút nhỏ thì ngắm vào giữa nút vẫn trúng. */
const HALF_BUTTON_PX = 12;
const inside = (e, r) => e.x >= r.x && e.y >= r.y && e.x <= r.x + r.width && e.y <= r.y + r.height;
const turnOn = async (desk) => {
  const isStarted = desk.control('start');
  isStarted.catch(() => undefined);
  await consent();
  await isStarted;
  const { missingDisplays } = (await desk.state()).input;
  if (missingDisplays.length > 0) throw new Error(`hộp thoại xin quyền chưa chọn đủ màn, còn thiếu ${missingDisplays}`);
  return until(async () => (await desk.state()).camera.status === 'running');
};
/** Bật rồi quay lại ứng dụng đích, vì cửa sổ app vừa mở đang giữ bàn phím. */
const start = async (desk) => {
  const isRunning = await turnOn(desk);
  focus('target');
  return isRunning;
};
/**
 * Hướng dẫn hiệu chỉnh: lớp phủ duy nhất to bằng cả một màn. Chromium tự bớt 1 px để cửa sổ không bị coi là toàn màn hình,
 * còn GNOME đẩy nó xuống dưới thanh trên cùng, nên không so vị trí.
 */
const guideOf = async (desk) => {
  const [{ displays }, overlays] = [await desk.state(), await desk.overlays()];
  return overlays.find((w) => displays.some(({ bounds: d }) => Math.abs(w.width - d.width) <= 1 && Math.abs(w.height - d.height) <= 1));
};
/** Như CLOSE_SHOWN_MS trong app/src/shared/gestures.ts. */
const CLOSE_SHOWN_MS = 1600;
/** Các quãng app thấy ba ngón đang chụm, theo đồng hồ chung với ứng dụng đích. */
async function pinches(desk) {
  const spans = [];
  let isOpen = false;
  for (const { touch, at } of await desk.lives()) {
    if (touch === 'both') {
      if (isOpen) spans.at(-1).to = at;
      else spans.push({ from: at, to: at });
    }
    isOpen = touch === 'both';
  }
  return spans;
}
/** Con trỏ đi được tới lúc này thì cú chụm mới được nhận; từ đó tới lúc mở ra không được nhúc nhích. Trừ hao nhịp nội suy còn dở. */
async function checkPinched({ desk, target, check }) {
  const spans = await pinches(desk);
  const moved = target.of('motion').filter((e) => spans.some(({ from, to }) => e.at > from + 100 && e.at < to));
  check('app có thấy cú chụm ba ngón', spans.length > 0, `${spans.length} lần`);
  check('con trỏ đứng yên suốt lúc chụm', moved.length === 0, `${moved.length} lần đi`);
}
const LIST = 'org.gnome.settings-daemon.plugins.media-keys';
const gsettings = (...args) => spawnSync('gsettings', ['get', ...args], { encoding: 'utf8' }).stdout.trim();
/**
 * Bấm phím tắt toàn hệ thống. X11: gõ phím thật. Rig GNOME không cho gõ tới đó, nên chạy thẳng lệnh mà GNOME sẽ chạy;
 * app trong rig dùng thư mục dữ liệu riêng.
 */
function pressShortcut(desk, name) {
  if (process.env.GDC_RIG === 'x11') return typeKey(`ctrl+alt+${name === 'stop' ? 'x' : 'g'}`);
  const path = (gsettings(LIST, 'custom-keybindings').match(/\/[^']+/g) ?? []).find((p) => p.includes(name));
  return path && spawnSync('sh', ['-c', `${JSON.parse(gsettings(`${LIST}.custom-keybinding:${path}`, 'command'))} --user-data-dir='${desk.data}'`]);
}
/** Phần chung của các ca "đang kéo thì có chuyện": nhả đúng một lần, không nhấn lại. */
const releasedOnce = async ({ target, check }) => {
  await sleep(1500);
  check('đúng một lần nhấn và một lần nhả', clicks(target) === 'press1 release1', clicks(target));
};

export const CASES = [
  {
    name: 'basics', title: '[A1][B1][B2][B4][B5] tay dẫn con trỏ; click, double click, kéo thả, chuột phải', video: 'basics',
    async run({ desk, target, check }) {
      check('camera chạy', await start(desk));
      await sleep(lengthOf('basics') + TAIL_MS);
      const [press, release, first, , second, , dragPress, dragRelease] = target.of('press', 'release');
      check('đúng thứ tự: click, double click, kéo thả, chuột phải', clicks(target) === BASIC_CLICKS, clicks(target));
      const gap = first && second && second.at - first.at;
      check('ứng dụng nhận ra đúng một double click: hai lần nhấn cùng chỗ trong 400 ms', target.of('double').length === 1 && gap < 400 && distance(first, second) < 3,
        `${target.of('double').length} lần, cách ${gap} ms, lệch ${first && second && distance(first, second).toFixed(1)} px`);
      check('không gửi phím nào', keys(target) === '', keys(target));
      check('có di chuyển thật', target.of('motion').length > 20, `${target.of('motion').length} sự kiện`);
      const aimed = press && target.of('motion').filter((e) => e.at < press.at - PRESSING_MS).at(-1);
      check('click trúng chỗ đang ngắm trước khi động ngón', aimed && distance(aimed, press) < HALF_BUTTON_PX, aimed && `lệch ${distance(aimed, press).toFixed(1)} px`);
      check('click không lệch khi nhả', press && distance(press, release) < 3, press && `${distance(press, release).toFixed(1)} px`);
      check('kéo đi xa rồi thả', dragPress && distance(dragPress, dragRelease) > 100, dragPress && `${distance(dragPress, dragRelease).toFixed(0)} px`);
      const { metrics } = (await desk.lives()).at(-1);
      const engines = Object.entries(metrics.engines).map(([name, { ms }]) => `${name} ${ms.toFixed(1)}`).join(', ');
      check('nhịp khung hình 20–30 fps', metrics.fps >= 20, `${metrics.fps.toFixed(1)} fps, trễ xử lý p95 ${metrics.latencyP95.toFixed(0)} ms, từng engine (ms): ${engines}`);
    },
  },
  {
    name: 'scroll', title: 'giơ ngón cái rồi lắc cổ tay lên, xuống: cuộn đúng chiều, đưa về thì trang không lùi, không bấm không gõ', video: 'scroll',
    async run({ desk, target, check }) {
      await start(desk);
      await sleep(lengthOf('scroll') + TAIL_MS);
      const scrolls = target.of('scroll');
      // Vuốt lên, đưa về, vuốt xuống, đưa về: trang chỉ được đổi chiều một lần, vì đưa ngón về không phải là vuốt.
      const turns = scrolls.map((e) => Math.sign(e.dy)).filter((sign, i, all) => sign !== 0 && sign !== all[i - 1]);
      check('ngón cái lên thì trang cuộn xuống, xuống thì cuộn lên, đưa về thì không cuộn', turns.join() === '1,-1', turns.join());
      check('không cuộn ngang', scrolls.every((e) => e.dx === 0));
      check('không bấm chuột, không gõ phím', clicks(target) === '' && keys(target) === '', `${clicks(target)} ${keys(target)}`);
    },
  },
  {
    name: 'scrollFist', title: 'đang cuộn mà nắm tay lại rồi đưa đi thì trang đứng yên', video: 'scrollFist',
    async run({ desk, target, check }) {
      await start(desk);
      await sleep(lengthOf('scrollFist') + TAIL_MS);
      const scrolls = target.of('scroll');
      // Ngón cái vuốt lên, rồi nắm tay lại và đưa xuống: có cuộn ngược lại là nắm tay vẫn đẩy trang.
      check('có cuộn, và nắm tay đưa về thì không cuộn ngược', scrolls.length > 0 && scrolls.every((e) => e.dy >= 0), `${scrolls.length} lần cuộn, ${scrolls.filter((e) => e.dy < 0).length} lần ngược`);
      check('không bấm chuột, không gõ phím', clicks(target) === '' && keys(target) === '', `${clicks(target)} ${keys(target)}`);
    },
  },
  {
    name: 'threeQuick', title: 'chụm ba ngón, thả ngay hay giữ lâu: không ra lệnh nào', video: 'threeQuick',
    async run({ desk, target, check }) {
      await start(desk);
      await sleep(lengthOf('threeQuick') + TAIL_MS);
      await checkPinched({ desk, target, check });
      check('không bấm, không gõ, không cuộn', clicks(target) === '' && keys(target) === '' && target.of('scroll').length === 0, `${clicks(target)} ${keys(target)} ${target.of('scroll').length}`);
      if (process.env.GDC_RIG === 'wayland') check('Activities không mở', !shellEval('Main.overview.visible'));
    },
  },
  {
    name: 'apps', rig: 'x11', title: 'đang nắm nghỉ thì bung ba ngón: phím Super nhấn rồi nhả ngay, không phím nào bị giữ', video: 'apps',
    async run({ desk, target, check }) {
      await start(desk);
      await sleep(lengthOf('apps') + TAIL_MS);
      check('mỗi lần bung là một lần nhấn và nhả Super', keys(target) === 'Super_L↓ Super_L↑ Super_L↓ Super_L↑', keys(target));
      check('không còn phím nào bị giữ', !isKeyHeld());
      check('không bấm chuột', clicks(target) === '', clicks(target));
    },
  },
  {
    // Bị che thì XWayland giữ mỗi lần vẽ qua GPU 1 giây, từng kéo phần nhận tay còn chưa tới 1 khung hình mỗi giây.
    name: 'covered', rig: 'wayland', title: 'cửa sổ app bị che kín hay ở không gian làm việc khác: vẫn nhận tay đủ nhịp', video: 'holdDrag',
    async run({ desk, check }) {
      const fps = async () => { const from = (await desk.lives()).length; await sleep(5000); return ((await desk.lives()).length - from) / 5; };
      await start(desk);
      await (await desk.app.browserWindow(desk.ui)).evaluate((w) => w.setBounds({ width: 1120, height: 760 }));
      focus('target');
      const covered = await fps();
      check('bị ứng dụng khác che kín', covered >= 25, `${covered.toFixed(1)} fps`);
      const goTo = (index) => shellEval(`global.workspace_manager.get_workspace_by_index(${index}).activate(global.display.get_current_time_roundtrip()); 1`);
      shellEval('global.workspace_manager.append_new_workspace(false, global.get_current_time()); 1');
      goTo(1);
      const away = await fps();
      goTo(0);
      check('ở không gian làm việc khác', away >= 25, `${away.toFixed(1)} fps`);
    },
  },
  {
    name: 'apps', rig: 'wayland', title: 'đang nắm nghỉ thì bung ba ngón: màn Activities của GNOME mở ra, bung lần nữa thì đóng', video: 'apps',
    async run({ desk, target, check }) {
      const isOpen = () => shellEval('Main.overview.visible');
      try {
        await start(desk);
        check('Activities mở', await until(isOpen, lengthOf('apps')));
        check('bung lần nữa thì đóng', await until(() => !isOpen(), lengthOf('apps')));
        await sleep(1000);
        check('không còn phím nào bị giữ', !isKeyHeld());
        check('không bấm chuột', clicks(target) === '', clicks(target));
      } finally {
        shellEval('Main.overview.hide(); 1');
      }
    },
  },
  {
    name: 'close', rig: 'x11', title: 'giơ chữ V giữ yên hai giây: Alt+F4 đúng một lần lúc tay còn giơ, không phím nào bị giữ', video: 'close',
    async run({ desk, target, check }) {
      await start(desk);
      await sleep(lengthOf('close') + TAIL_MS);
      check('một lần Alt+F4', keys(target) === 'Alt_L↓ F4↓ F4↑ Alt_L↑', keys(target));
      // Vạch chờ hiện lên CLOSE_SHOWN_MS trước khi đóng.
      const shown = (await desk.lives()).find((l) => l.phase === 'closing');
      const [key] = target.of('key');
      const waited = shown && key && key.at - shown.at;
      check('vạch chờ hiện trước, chạy hết mới gửi', Math.abs(waited - CLOSE_SHOWN_MS) < 200, `${waited} ms sau lúc hiện vạch chờ`);
      check('không còn phím nào bị giữ', !isKeyHeld());
      check('không bấm chuột', clicks(target) === '', clicks(target));
    },
  },
  {
    name: 'close', rig: 'wayland', title: 'giơ chữ V giữ yên hai giây: GNOME đóng đúng cửa sổ đang dùng', video: 'close',
    async run({ desk, check }) {
      const count = () => shellEval("global.get_window_actors().filter((a) => a.meta_window.get_title()?.startsWith('target-')).length");
      await start(desk);
      focus('target');
      const before = count();
      check('cửa sổ đang dùng bị đóng', await until(() => count() < before, lengthOf('close')), `${before} cửa sổ trước đó`);
      await sleep(2500);
      check('chỉ đóng một cửa sổ', count() === before - 1, `còn ${count()}`);
      check('app vẫn chạy', (await desk.state()).mode === 'on');
      check('không còn phím nào bị giữ', !isKeyHeld());
    },
  },
  {
    name: 'sign', title: 'tự ghi một cử chỉ ba lần rồi dùng ngay: ra đúng một lần Ctrl+C, trong lúc ghi không gửi gì', video: 'sign',
    async run({ desk, target, check }) {
      await start(desk);
      await desk.ui.evaluate(() => window.app.recordSign({ preset: 'copy' }, null));
      check('vào chế độ ghi mẫu', await until(async () => (await desk.state()).mode === 'sampling', 2000));
      const isSaved = await until(async () => (await desk.state()).config.signs.length === 1, lengthOf('sign'));
      const { mode, lesson, config } = await desk.state();
      check('đủ ba lần thì tự lưu và về chế độ điều khiển', isSaved && mode === 'on' && lesson === null, JSON.stringify({ mode, lesson, takes: config.signs[0]?.takes.length }));
      check('lúc ghi không gửi gì', clicks(target) === '' && keys(target) === '', `${clicks(target)} ${keys(target)}`);
      check('giơ lại thì ra Ctrl+C đúng một lần', await until(() => keys(target) !== '', lengthOf('sign')) && (await sleep(2500), keys(target) === 'Control_L↓ c↓ c↑ Control_L↑'), keys(target));
      check('không bấm chuột, không phím nào bị giữ', clicks(target) === '' && !isKeyHeld(), clicks(target));
    },
  },
  {
    name: 'drill', title: 'ra đề: tay chạm mà không bấm gì, bản ghi có đề và có kết quả dò mặt, thôi thì về chế độ cũ', video: 'basics',
    async run({ desk, target, check }) {
      await start(desk);
      await desk.control('drill');
      check('đang ra đề', await until(async () => (await desk.state()).lesson?.n > 0, 10_000));
      await sleep(8000);
      check('tay ảo chạm nhiều lần mà không bấm gì', clicks(target) === '' && keys(target) === '', clicks(target));
      await desk.control('cancelLesson');
      check('thôi thì về lại chế độ điều khiển', (await desk.state()).mode === 'on');
      await sleep(1500);
      const entries = await readEntries(join(RECORDINGS, readdirSync(RECORDINGS).filter((f) => f.endsWith('.jsonl.gz')).sort().at(-1)));
      const cues = entries.filter((e) => e.type === 'cue');
      const frames = entries.filter((e) => e.type === 'frame');
      check('bản ghi có đề, cùng đồng hồ với khung hình', cues.length >= 3 && cues.every((c) => frames.some((f) => Math.abs(f.t - c.t) < 200)), `${cues.length} đề`);
      const looked = frames.filter((f) => f.head !== undefined);
      check('bộ dò mặt có chạy, thưa hơn khung hình', looked.length > 5 && looked.length < frames.length / 3, `${looked.length} trên ${frames.length} khung hình`);
    },
  },
  {
    name: 'rest', title: 'nắm tay, đưa nắm tay đi, rồi hạ tay: không sinh thao tác nào', video: 'rest',
    async run({ desk, target, check }) {
      await start(desk);
      await sleep(lengthOf('rest') + TAIL_MS);
      check('tay có dẫn con trỏ trước đó', target.of('motion').length > 0, `${target.of('motion').length} sự kiện`);
      check('không bấm, không gõ gì', clicks(target) === '' && keys(target) === '', `${clicks(target)} ${keys(target)}`);
    },
  },
  {
    name: 'openStill', title: 'bàn tay thả lỏng đưa qua lại: con trỏ không nhúc nhích', video: 'openStill',
    async run({ desk, target, check }) {
      await start(desk);
      // Bàn tay xoè lúc vào khung hình cũng duỗi thẳng ngón trỏ nên dẫn được con trỏ: chỉ xét từ lúc tay đã thả lỏng.
      await desk.phase('tracking');
      await sleep(800);
      target.clear();
      await sleep(lengthOf('openStill'));
      const seen = (await desk.lives()).filter((l) => l.control).length;
      check('app có thấy tay', seen > 30, `${seen} khung`);
      check('con trỏ không nhúc nhích, không thao tác nào', target.events.length === 0, target.events.map((e) => e.type).slice(0, 8).join(' '));
    },
  },
  {
    name: 'fistStop', title: 'đang dẫn con trỏ mà nắm tay lại: con trỏ dừng tại chỗ', video: 'fistStop',
    async run({ desk, target, check }) {
      await start(desk);
      // Bàn tay xoè lúc vào khung hình cũng duỗi thẳng ngón trỏ nên dẫn được con trỏ: chỉ xét từ lúc tay đã thả lỏng.
      await desk.phase('tracking');
      await sleep(800);
      target.clear();
      await sleep(lengthOf('fistStop'));
      const motions = target.of('motion');
      const lasted = motions.length > 0 && motions.at(-1).at - motions[0].at;
      // Ngón trỏ dẫn 0,7 giây rồi mới nắm; nắm tay còn đi thêm 2 giây, con trỏ mà theo thì quãng này dài gấp ba.
      check('con trỏ đi rồi dừng lúc nắm tay', lasted && lasted < 1400, `${motions.length} lần đi trong ${lasted} ms`);
      check('không bấm, không gõ', clicks(target) === '' && keys(target) === '', `${clicks(target)} ${keys(target)}`);
    },
  },
  {
    name: 'hud', title: '[U2] dấu trạng thái đi cạnh con trỏ, không chặn cú bấm, và biến mất khi dừng',
    async run({ desk, target, check }) {
      await start(desk);
      const bar = await until(async () => (await desk.overlays())[0]);
      check('dấu hiện', bar, JSON.stringify(bar));
      const [x, y] = [bar.x + bar.width / 2, bar.y + bar.height / 2];
      clickAt(x, y);
      check('bấm vào giữa dấu thì ứng dụng bên dưới nhận được', await until(() => target.of('press').length === 1, 2000), clicks(target));
      await desk.configure({ showHud: false });
      check('ẩn trong Cài đặt thì biến mất ngay dù đang điều khiển', await until(async () => (await desk.overlays()).length === 0, 1500));
      await desk.configure({ showHud: true });
      check('hiện lại được', await until(async () => (await desk.overlays()).length === 1, 1500));
      await desk.control('stop');
      check('dừng thì không còn lớp phủ nào', await until(async () => (await desk.overlays()).length === 0, 1500), JSON.stringify(await desk.overlays()));
    },
  },
  {
    name: 'badge', title: 'dấu trạng thái chạy sát theo con trỏ suốt lúc tay dẫn và kéo', video: 'basics',
    async run({ desk, target, check }) {
      await start(desk);
      await until(() => target.of('motion').length > 0, lengthOf('basics'));
      const gaps = [];
      const end = Date.now() + lengthOf('basics');
      while (Date.now() < end) {
        const [badge] = await desk.overlays();
        const at = target.of('motion').at(-1);
        // Khoảng hở từ con trỏ tới cạnh gần nhất của dấu; đứng yên là 20 px mỗi chiều.
        if (badge) gaps.push(Math.round(Math.hypot(Math.max(badge.x - at.x, at.x - badge.x - badge.width, 0), Math.max(badge.y - at.y, at.y - badge.y - badge.height, 0))));
        await sleep(40);
      }
      gaps.sort((a, b) => a - b);
      const share = (k) => gaps[Math.floor(gaps.length * k)];
      check('phần lớn thời gian nằm ngay cạnh con trỏ', gaps.length > 50 && share(0.5) < 40 && share(0.9) < 90, `giữa ${share(0.5)}, p90 ${share(0.9)}, xa nhất ${gaps.at(-1)} px, ${gaps.length} lần đo`);
    },
  },
  {
    name: 'calibrate', title: 'hiệu chỉnh: đủ năm bước rồi tự đóng, và từ đó tay chỉ đi trong quãng đã đo là con trỏ tới cả bốn mép màn', video: 'calibrate',
    async run({ desk, target, check }) {
      const steps = [];
      await desk.control('calibrate');
      const guide = await until(() => guideOf(desk), 4000);
      check('hướng dẫn hiện to bằng cả màn', guide, JSON.stringify(guide));
      const page = await desk.page('overlay');
      await page.exposeFunction('seen', (step) => { if (steps.at(-1) !== step) steps.push(step); });
      await page.evaluate(() => window.overlay.onView((view) => window.seen(view.step ?? 'done')));
      target.clear();
      await until(async () => (await desk.overlays()).length === 0, lengthOf('calibrate') + 5000);
      check('đủ năm bước theo thứ tự rồi tự đóng', steps.join(' ') === 'rest left right up down done' && (await desk.overlays()).length === 0, steps.join(' '));
      const { config, mode } = await desk.state();
      check('lưu tầm tay', config.range !== null, JSON.stringify(config.range));
      check('về như trước khi đo: app tắt, camera tắt', mode === 'off' && (await until(async () => (await desk.state()).camera.status === 'off', 2000)));
      check('lúc đo chuột không nhúc nhích', target.events.length === 0, target.events.map((e) => e.type).join(' '));
      // Diễn lại đúng các động tác vừa đo, lần này để dẫn con trỏ thật. Chọn hẳn một màn để nó dừng ở mép chứ không sang màn khác.
      const { displays: [screen] } = await desk.state();
      await desk.configure({ displayId: screen.id });
      await start(desk);
      await sleep(lengthOf('calibrate') + TAIL_MS);
      const { x, y, width, height } = screen.pixels;
      // Cửa sổ đích không phủ kín màn nên có mép nó không thấy: hỏi thẳng app con trỏ đã ở đâu.
      const cursors = (await desk.lives()).flatMap((l) => (l.phase === 'move' && l.cursor ? [l.cursor] : []));
      const [xs, ys] = ['x', 'y'].map((axis) => cursors.map((c) => c[axis]));
      const reached = [Math.min(...xs) - x, x + width - 1 - Math.max(...xs), Math.min(...ys) - y, y + height - 1 - Math.max(...ys)];
      check('con trỏ tới mép trái, phải, trên, dưới', reached.every((gap) => Math.abs(gap) <= 1), `còn cách ${reached.map((gap) => gap.toFixed(0)).join(', ')} px`);
    },
  },
  {
    name: 'roam', title: '[C3] dùng mọi màn: đang kéo mà đẩy qua mép thì mang sang màn bên cạnh, tới đó mới nhả', video: 'roam',
    async run({ desk, target, check }) {
      await start(desk);
      await sleep(lengthOf('roam') + TAIL_MS);
      const { displays, config } = await desk.state();
      check('mặc định là mọi màn', config.displayId === null, config.displayId);
      const cursors = (await desk.lives()).flatMap((l) => (l.cursor ? [l.cursor] : []));
      const on = (p) => displays.find(({ pixels: d }) => p.x >= d.x && p.y >= d.y && p.x < d.x + d.width && p.y < d.y + d.height);
      const visited = cursors.map((p) => on(p)?.id).filter((id, i, all) => id !== all[i - 1]);
      check('con trỏ đi từ màn này sang màn khác', new Set(visited).size > 1 && !visited.includes(undefined), visited.join(' → '));
      check('nhấn một lần và nhả một lần', clicks(target) === 'press1 release1', clicks(target));
      // Wayland chỉ cho ứng dụng biết toạ độ trong cửa sổ của nó.
      if (process.env.GDC_RIG === 'x11') check('hệ điều hành nhả chuột ở màn khác màn đã nhấn', on(target.of('press')[0])?.id !== on(target.of('release')[0])?.id, JSON.stringify(target.of('press', 'release').map((e) => [e.x, e.y])));
    },
  },
  {
    name: 'partial', rig: 'wayland', title: '[C3] lần trước chỉ cho phép một màn: bật lại thì hệ thống hỏi lại, chọn đủ là hết báo thiếu', video: 'basics',
    async run({ desk, check }) {
      const grant = async (monitors) => {
        const isStarted = desk.control('start');
        isStarted.catch(() => undefined);
        await consent(monitors);
        await isStarted;
        return (await desk.state()).input.missingDisplays.length;
      };
      check('lần đầu chọn một màn thì báo thiếu hai màn', (await grant(1)) === 2);
      await desk.control('stop');
      check('bật lại có hộp thoại, chọn đủ thì không thiếu màn nào', (await grant()) === 0);
      await desk.control('stop');
      await desk.control('start');
      check('từ đó bật lại không bị hỏi nữa', (await desk.state()).input.missingDisplays.length === 0);
    },
  },
  {
    name: 'calibrateCancel', title: 'thôi hiệu chỉnh bằng chụm ba ngón hoặc Esc: đóng ngay, không lưu gì, về đúng chế độ trước đó', video: 'cancel',
    async run({ desk, target, check }) {
      const isClosed = (mode) => until(async () => (await desk.state()).mode === mode && !(await guideOf(desk)), 10000);
      target.clear();
      await desk.control('calibrate');
      check('hướng dẫn hiện', await until(() => guideOf(desk), 4000));
      check('chụm ba ngón thì đóng, app tắt như trước', await isClosed('off'));
      check('cú chụm đó không mở chỗ chọn ứng dụng, chuột cũng không nhúc nhích', target.events.length === 0, target.events.map((e) => e.type).join(' '));
      await turnOn(desk);
      // Bấm nút thật: GNOME chỉ đưa bàn phím cho cửa sổ mở ra từ một cú bấm thật, không có bàn phím thì Esc không tới.
      let guide = null;
      await desk.inUi(async (ui) => {
        await ui.getByRole('button', { name: words['tab.settings'], exact: true }).click();
        await desk.clickButton(words['calibration.start']);
        guide = await until(() => guideOf(desk), 4000);
      });
      check('đang điều khiển vẫn mở được', guide);
      target.clear();
      typeKey('Escape');
      check('Esc thì đóng, điều khiển tiếp', await isClosed('on'));
      check('Esc không lọt sang ứng dụng khác', target.of('key').length === 0, keys(target));
      check('con trỏ lại theo tay', await until(() => target.of('motion').length > 0, 8000));
      check('không lưu gì', (await desk.state()).config.range === null);
    },
  },
  {
    name: 'shortcuts', rig: 'wayland', title: 'cài phím tắt vào GNOME: lệnh mà GNOME sẽ chạy điều khiển được đúng app đang mở',
    async run({ desk, check }) {
      const { ok, detail } = await desk.ui.evaluate(() => window.app.setupShortcuts());
      check('cài được', ok, detail ?? '');
      const { shortcuts } = await desk.state();
      check('app biết là đã cài', shortcuts.toggle === 'registered' && shortcuts.stop === 'registered', JSON.stringify(shortcuts));
      await start(desk);
      const mode = (wanted) => until(async () => (await desk.state()).mode === wanted, 5000);
      pressShortcut(desk, 'toggle');
      check('phím bật tắt: tạm dừng', await mode('paused'));
      pressShortcut(desk, 'toggle');
      check('bấm lại: tiếp tục', await mode('on'));
      pressShortcut(desk, 'stop');
      check('phím dừng: tắt hẳn', await mode('off'));
    },
  },
  {
    name: 'loseHand', title: '[S1] đang kéo mà tay biến mất thì nhả chuột', video: 'loseHand',
    async run({ desk, target, check }) {
      await start(desk);
      check('đang kéo', await desk.phase('dragging'));
      check('đã nhả', await until(() => target.of('release').length === 1, 4000));
      await releasedOnce({ target, check });
    },
  },
  {
    name: 'emergency', title: '[S7] phím tắt dừng khi đang kéo: nhả chuột và tắt camera', video: 'holdDrag',
    async run({ desk, target, check }) {
      if (process.env.GDC_RIG === 'wayland') await desk.ui.evaluate(() => window.app.setupShortcuts());
      await start(desk);
      const { shortcuts } = await desk.state();
      check('phím tắt đã đăng ký', shortcuts.stop === 'registered', shortcuts.stop);
      check('đang kéo', await desk.phase('dragging'));
      const before = Date.now();
      pressShortcut(desk, 'stop');
      const release = await until(() => target.of('release')[0], 3000);
      // Trên GNOME phím tắt chạy một tiến trình app thứ hai để báo, nên chậm hơn hẳn.
      check('nhả ngay', release && release.at - before < (process.env.GDC_RIG === 'x11' ? 150 : 1500), release && `${release.at - before} ms`);
      const state = await until(async () => { const s = await desk.state(); return s.camera.status === 'off' ? s : null; }, 3000);
      check('camera tắt, chế độ off', state?.mode === 'off');
      await releasedOnce({ target, check });
    },
  },
  {
    name: 'quit', title: 'bấm Tắt rồi Thoát app: cả tiến trình app thoát sạch, không chỉ đóng cửa sổ', video: 'holdDrag',
    async run({ desk, check }) {
      await start(desk);
      await desk.control('stop');
      const child = desk.app.process();
      // Cửa sổ biến mất ngay giữa cú bấm, nên bước thu nhỏ lại sau đó có thể báo lỗi.
      await desk.inUi((ui) => ui.getByRole('button', { name: 'Thoát app', exact: true }).click()).catch(() => undefined);
      check('tiến trình đã thoát, mã 0', await until(() => child.exitCode !== null || child.signalCode !== null, 5000) && child.exitCode === 0, `mã ${child.exitCode} ${child.signalCode ?? ''}`);
    },
  },
  {
    name: 'crash', title: '[S3] app bị giết khi đang kéo: chuột vẫn được nhả', video: 'holdDrag',
    async run({ desk, target, check }) {
      await start(desk);
      check('đang kéo', await desk.phase('dragging'));
      const before = Date.now();
      process.kill(desk.pid, 'SIGKILL');
      const release = await until(() => target.of('release')[0], 3000);
      check('nhả sau khi app chết', release, release && `${release.at - before} ms`);
    },
  },
  {
    name: 'cameraLoss', title: '[S2] mất camera khi đang kéo: nhả, báo trạng thái, tự nối lại, không nhấn lại', video: 'holdDrag',
    async run({ desk, target, check }) {
      // Mở rồi đóng màn hiệu chỉnh để cửa sổ camera được tạo, chưa đụng tới chuột hay quyền điều khiển.
      await desk.control('calibrate');
      const engine = await desk.page('engine');
      await engine.waitForFunction(() => window.engine);
      await desk.control('cancelCalibration');
      await engine.evaluate(() => {
        const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        window.unplugged = false;
        navigator.mediaDevices.getUserMedia = async (c) => {
          if (window.unplugged) throw new DOMException('không có thiết bị', 'NotFoundError');
          const stream = await open(c);
          window.track = stream.getVideoTracks()[0];
          return stream;
        };
      });
      await start(desk);
      check('đang kéo', await desk.phase('dragging'));
      await engine.evaluate(() => { window.unplugged = true; window.track.stop(); });
      // Track bị dừng từ trong trang không phát sự kiện gì: engine chỉ biết sau STALL, còn main nhả sau 250 ms không có khung hình.
      check('nhả khi mất camera', await until(() => target.of('release').length === 1, 1000));
      check('báo mất camera', await until(async () => (await desk.state()).status === 'cameraDisconnected', 6000));
      await engine.evaluate(() => { window.unplugged = false; });
      check('tự nối lại', await until(async () => (await desk.state()).camera.status === 'running', 5000));
      const pressed = target.of('press').length;
      check('không tự nhấn lại ngay khi có hình', pressed === 1, `${pressed} lần nhấn`);
    },
  },
  {
    name: 'hotplug', rig: 'x11', title: '[C6] đang kéo ở màn đã chọn thì màn đó bị rút: nhả chuột, về màn chính, không gửi toạ độ cũ', video: 'holdDrag',
    async run({ desk, target, check }) {
      const { displays } = await desk.state();
      const [primary, wanted] = [displays.find((d) => d.isPrimary), displays.find((d) => !d.isPrimary)];
      await desk.configure({ displayId: wanted.id });
      await start(desk);
      check('đang kéo', await desk.phase('dragging'));
      check('con trỏ ở màn đã chọn', target.of('motion').length > 0 && target.of('motion').every((e) => inside(e, wanted.pixels)), JSON.stringify(target.of('motion').at(-1)));
      relayout('1920x1200+0+0');
      check('nhả chuột', await until(() => target.of('release').length === 1, 2000));
      const after = await until(async () => { const s = await desk.state(); return s.displays.length === 1 ? s : null; }, 4000);
      check('app thấy bố cục mới', after, after && `${displays.length} → ${after.displays.length} màn`);
      check('về màn chính', after?.targetId === primary.id, after?.targetId);
      check('có báo màn đã bị rút', after?.notices.some((n) => n.code === 'targetLost' && n.detail === wanted.id), JSON.stringify(after?.notices));
      target.clear();
      relayout('1920x1080+0+0 1920x1080+1920+0 1080x1920+3840+0');
      const three = await until(async () => { const s = await desk.state(); return s.displays.length === 3 ? s : null; }, 4000);
      check('cắm lại và đổi vị trí khi đang chạy', three && three.displays[2].pixels.x === 3840, three && JSON.stringify(three.displays.map((d) => d.pixels)));
      await sleep(1000);
      check('không nhấn lại', target.of('press').length === 0, clicks(target));
      const box = { x: 0, y: 0, width: 4920, height: 1920 };
      check('mọi toạ độ nằm trong desktop mới', target.of('motion').every((e) => inside(e, box)));
      relayout(process.env.GDC_LAYOUT ?? '1920x1200+0+1634 1920x1080+0+554 1080x1920+1920+0');
    },
  },
];
