// Danh sách ca kiểm thử đầu-cuối. Mỗi ca chạy một video tay trong scenarios.mjs; chạy bằng run.mjs.
// `styles`: các kiểu tay phải thử, bỏ trống là chỉ kiểu mặc định.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clickAt, consent, focus, focused, isKeyHeld, openTarget, sleep, typeKey, until, words } from './desk.mjs';
import { lengthOf, STYLES } from './scenarios.mjs';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const relayout = (spec) => spawnSync(join(dirname(fileURLToPath(import.meta.url)), '../rigs/x11-layout.sh'), [spec], { stdio: 'inherit' });
const clicks = (target) => target.of('press', 'release').map((e) => `${e.type}${e.button}`).join(' ');
const keys = (target) => target.of('key', 'keyUp').map((e) => `${e.name}${e.type === 'key' ? '↓' : '↑'}`).join(' ');
/** Kịch bản basics: click, double click, kéo thả, chuột phải. */
const BASIC_CLICKS = 'press1 release1 press1 release1 press1 release1 press1 release1 press3 release3';
/** Chờ thêm sau khi tay rời khung hình, để thao tác cuối kịp tới ứng dụng. */
const TAIL_MS = 800;
/** Từ lúc ngón bắt đầu động tới lúc ứng dụng nhận cú nhấn, tính dư. Trước đó là chỗ người dùng đang ngắm. */
const PRESSING_MS = 350;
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
/** Bấm nút hiệu chỉnh trong giao diện, trả về cửa sổ hướng dẫn. */
const openGuide = async (desk) => {
  let guide = null;
  await desk.inUi(async () => {
    await desk.clickButton(words['calibration.start']);
    guide = await until(() => guideOf(desk), 4000);
  });
  return guide;
};

export const CASES = [
  {
    name: 'basics', title: '[A1][B1][B2][B4][B5] tay dẫn con trỏ; việc của ngón trỏ, giữa, áp út; mở cả bàn tay; cuộn hai ngón', video: 'basics', styles: STYLES,
    async run({ desk, target, check }) {
      check('camera chạy', await start(desk));
      await sleep(lengthOf('basics') + TAIL_MS);
      const [press, release, , , , , dragPress, dragRelease] = target.of('press', 'release');
      check('đúng thứ tự: click, double click, kéo thả, chuột phải; mở bàn tay và cuộn không bấm gì', clicks(target) === BASIC_CLICKS, clicks(target));
      check('ứng dụng nhận ra đúng một double click', target.of('double').length === 1, `${target.of('double').length} lần`);
      check('ngón áp út là Alt+Left', keys(target) === 'Alt_L↓ Left↓ Left↑ Alt_L↑', keys(target));
      check('có di chuyển thật', target.of('motion').length > 20, `${target.of('motion').length} sự kiện`);
      const aimed = press && target.of('motion').filter((e) => e.at < press.at - PRESSING_MS).at(-1);
      check('click trúng chỗ đang ngắm trước khi động ngón', aimed && distance(aimed, press) < HALF_BUTTON_PX, aimed && `lệch ${distance(aimed, press).toFixed(1)} px`);
      check('click không lệch khi nhả', press && distance(press, release) < 3, press && `${distance(press, release).toFixed(1)} px`);
      check('kéo đi xa rồi thả', dragPress && distance(dragPress, dragRelease) > 100, dragPress && `${distance(dragPress, dragRelease).toFixed(0)} px`);
      const scrolled = target.of('scroll').reduce((s, e) => s + e.dy, 0);
      check('cuộn xuống', scrolled >= 1, `${scrolled.toFixed(1)} nấc`);
      const { metrics } = (await desk.lives()).at(-1);
      const engines = Object.entries(metrics.engines).map(([name, { ms }]) => `${name} ${ms.toFixed(1)}`).join(', ');
      check('nhịp khung hình 20–30 fps', metrics.fps >= 20, `${metrics.fps.toFixed(1)} fps, trễ xử lý p95 ${metrics.latencyP95.toFixed(0)} ms, từng engine (ms): ${engines}`);
    },
  },
  {
    name: 'slowDouble', title: 'hai cú cách nhau gần nửa giây là đúng hai lần nhấn, theo đúng nhịp tay', video: 'slowDouble', styles: STYLES,
    async run({ desk, target, check }) {
      await start(desk);
      await sleep(lengthOf('slowDouble') + TAIL_MS);
      const [first, second] = target.of('press');
      check('hai lần nhấn, không thêm không bớt', clicks(target) === 'press1 release1 press1 release1', clicks(target));
      // Mỗi lần nhấn có thể lệch một khung hình.
      check('khoảng cách giữa hai lần nhấn đúng như tay', second && Math.abs(second.at - first.at - 440) <= 70, second && `tay 440 ms, ứng dụng nhận ${second.at - first.at} ms`);
    },
  },
  {
    name: 'hud', title: '[U2] thanh trạng thái hiện khi điều khiển, không chặn cú bấm, và biến mất khi dừng',
    async run({ desk, target, check }) {
      await start(desk);
      const bar = await until(async () => (await desk.overlays())[0]);
      check('thanh trạng thái hiện', bar, JSON.stringify(bar));
      const [x, y] = [bar.x + bar.width / 2, bar.y + bar.height / 2];
      clickAt(x, y);
      check('bấm vào giữa thanh thì ứng dụng bên dưới nhận được', await until(() => target.of('press').length === 1, 2000), clicks(target));
      await desk.control('stop');
      check('dừng thì không còn lớp phủ nào', await until(async () => (await desk.overlays()).length === 0, 1500), JSON.stringify(await desk.overlays()));
    },
  },
  {
    name: 'apps', rig: 'x11', title: 'ngón út: Alt được giữ suốt lúc chọn, mỗi bước một lần Tab, ngón về là nhả', video: 'apps', styles: STYLES,
    async run({ desk, target, check }) {
      await start(desk);
      await sleep(lengthOf('apps') + TAIL_MS);
      check('cú nhanh là một lần Alt+Tab; giữ rồi đưa tay sang phải thì thêm một Tab', keys(target) === 'Alt_L↓ Tab↓ Tab↑ Alt_L↑ Alt_L↓ Tab↓ Tab↑ Tab↓ Tab↑ Alt_L↑', keys(target));
      check('ứng dụng thấy Alt đang giữ ở mọi lần Tab', target.of('key').filter((e) => e.name === 'Tab').every((e) => e.held.includes('alt')));
      check('không còn phím nào bị giữ', !isKeyHeld());
      check('không bấm chuột', clicks(target) === '', clicks(target));
    },
  },
  {
    name: 'apps', rig: 'wayland', title: 'đổi ứng dụng thật trên GNOME khi đang mở ba ứng dụng', video: 'apps', styles: STYLES,
    async run({ desk, target, check }) {
      const others = await Promise.all(['second', 'third'].map((name) => openTarget(name)));
      try {
        await start(desk);
        // Bảng chọn xếp theo lần dùng gần nhất, nên lần lượt dùng từng ứng dụng để biết trước thứ tự.
        for (const name of ['third', 'second', 'target']) focus(name);
        check('đang dùng ứng dụng thứ nhất', await until(() => focused() === 'target', 1000), focused());
        check('cú nhanh thì về ứng dụng dùng ngay trước đó', await until(() => focused() !== 'target', 9000) && focused() === 'second', focused());
        check('giữ ngón thì bảng chọn mở, chưa đổi ứng dụng', (await desk.phase('switching', 5000)) && isKeyHeld() && focused() === 'second', focused());
        check('đưa tay sang phải rồi cho ngón về thì sang ứng dụng xa hơn', await until(() => focused() !== 'second', 5000) && focused() === 'third', focused());
        await sleep(1000);
        check('ở yên ứng dụng vừa chọn, không còn phím nào bị giữ', focused() === 'third' && !isKeyHeld(), focused());
        check('không bấm chuột vào ứng dụng nào', [target, ...others].every((app) => clicks(app) === ''));
      } finally {
        for (const app of others) app.stop();
      }
    },
  },
  {
    name: 'screens', title: '[C4] vuốt phải sang màn sát bên phải, trỏ ở đó, vuốt trái quay về', video: 'screens',
    async run({ desk, target, check }) {
      await start(desk);
      const [laptop, ...others] = (await desk.state()).displays.map((d) => d.pixels);
      const right = others.find((d) => d.x === laptop.x + laptop.width);
      const targetOf = async () => (await desk.state()).targetId;
      check('đang điều khiển màn laptop', await desk.phase('move'));
      const first = await targetOf();
      const second = await until(async () => { const id = await targetOf(); return id && id !== first ? id : null; }, 12000);
      const switchedAt = Date.now();
      check('vuốt phải thì đổi màn', second, `${first} → ${second}`);
      await sleep(1800);
      const moves = target.of('motion').filter((e) => e.at > switchedAt + 200);
      check('con trỏ thật nằm trong màn bên phải', moves.length > 5 && moves.every((e) => inside(e, right)), `${moves.length} sự kiện, cuối ở ${JSON.stringify(moves.at(-1) && [moves.at(-1).x, moves.at(-1).y])}`);
      check('vuốt trái thì quay về', await until(async () => (await targetOf()) === first, 8000));
      const backAt = Date.now();
      await sleep(1500);
      const back = target.of('motion').filter((e) => e.at > backAt + 200);
      check('con trỏ thật lại nằm trong màn laptop', back.length > 0 && back.every((e) => inside(e, laptop)), `${back.length} sự kiện`);
      check('không bấm gì ngoài ý muốn', clicks(target) === '', clicks(target));
    },
  },
  {
    name: 'pause', title: '[B6][S7] xoè tay giữ yên để tạm dừng và tiếp tục; lúc dừng không thao tác nào lọt ra', video: 'pause',
    async run({ desk, target, check }) {
      await start(desk);
      const mode = async (wanted) => until(async () => (await desk.state()).mode === wanted, 12000);
      check('tạm dừng', await mode('paused'));
      target.clear();
      const isResumed = await mode('on');
      // Bàn tay còn xoè một lúc sau khi tiếp tục, nên mọi sự kiện tới đây đều là lọt ra lúc đang dừng.
      check('di tay, động ngón trỏ và út khi đang dừng: chuột và phím không nhúc nhích', target.events.length === 0, target.events.map((e) => e.type).join(' '));
      check('làm lại thì tiếp tục', isResumed);
      check('di chuột lại được', await until(() => target.of('motion').length > 0, 4000));
    },
  },
  {
    name: 'settings', rig: 'x11', title: 'đổi điểm dẫn và đổi việc cho từng ngón ngay trong giao diện, lúc app đang chạy, thì tay làm đúng theo', video: 'fingers',
    async run({ desk, target, check }) {
      await desk.inUi(async (ui) => {
        const jobOf = (gesture) => ui.getByRole('combobox', { name: words[`gesture.${gesture}`], exact: true });
        await ui.getByRole('radio', { name: words['point.index'], exact: true }).check();
        await jobOf('Finger_Index').selectOption('record');
        await ui.getByRole('textbox', { name: words['keys.press'] }).press('Control+Shift+K');
        await jobOf('Finger_Middle').selectOption({ label: words['do.none'] });
        await jobOf('Finger_Ring').selectOption({ label: words['do.click.left.2'] });
        await jobOf('Finger_Pinky').selectOption({ label: words['do.media.mute'] });
      });
      await start(desk);
      check('đang dẫn con trỏ', await desk.phase('move'));
      const { control, hand } = await desk.ui.evaluate(() => new Promise((resolve) => { const stop = window.app.onLive((l) => { if (l.control && l.hand) { stop(); resolve(l); } }); }));
      check('con trỏ theo đầu ngón trỏ', distance(control, { x: 1 - hand[8].x, y: hand[8].y }) < 0.02, JSON.stringify(control));
      await sleep(lengthOf('fingers') + TAIL_MS);
      const [combo, ...more] = target.of('key').filter((e) => e.name.toLowerCase() === 'k');
      check('trỏ: gửi đúng tổ hợp vừa ghi, một lần', combo && more.length === 0 && ['ctrl', 'shift'].every((m) => combo.held.includes(m)), keys(target));
      check('giữa: không làm gì; áp út: đúng một double click', clicks(target) === 'press1 release1 press1 release1' && target.of('double').length === 1, clicks(target));
      check('út: tắt tiếng', target.of('key').filter((e) => e.name === 'AudioMute').length === 1, keys(target));
    },
  },
  {
    name: 'calibrate', title: 'hiệu chỉnh: đủ năm bước rồi tự đóng, và từ đó tay chỉ đi trong quãng đã đo là con trỏ tới cả bốn mép màn', video: 'calibrate',
    async run({ desk, target, check }) {
      await desk.ui.evaluate(() => {
        window.steps = [];
        window.app.onCalibration((view) => { const step = view ? (view.step ?? 'done') : 'closed'; if (window.steps.at(-1) !== step) window.steps.push(step); });
      });
      const guide = await openGuide(desk);
      check('hướng dẫn hiện to bằng cả màn', guide, JSON.stringify(guide));
      target.clear();
      const steps = () => desk.ui.evaluate(() => window.steps);
      await until(async () => (await steps()).includes('closed'), lengthOf('calibrate') + 5000);
      check('đủ năm bước theo thứ tự rồi tự đóng', (await steps()).join(' ') === 'rest left right up down done closed', (await steps()).join(' '));
      const { config, mode } = await desk.state();
      const { point } = config.profiles.find((p) => p.id === config.profileId).pointer;
      check('lưu tầm tay cho điểm đang dẫn con trỏ', config.calibrations.map((c) => c.point).join() === point, JSON.stringify(config.calibrations));
      check('về như trước khi đo: app tắt, camera tắt', mode === 'off' && (await until(async () => (await desk.state()).camera.status === 'off', 2000)));
      check('lúc đo chuột không nhúc nhích', target.events.length === 0, target.events.map((e) => e.type).join(' '));
      // Diễn lại đúng các động tác vừa đo, lần này để dẫn con trỏ thật.
      await start(desk);
      await sleep(lengthOf('calibrate') + TAIL_MS);
      const { displays: [screen] } = await desk.state();
      const { x, y, width, height } = screen.pixels;
      const [xs, ys] = ['x', 'y'].map((axis) => target.of('motion').map((e) => e[axis]));
      const reached = [Math.min(...xs) - x, x + width - 1 - Math.max(...xs), Math.min(...ys) - y, y + height - 1 - Math.max(...ys)];
      check('con trỏ tới mép trái, phải, trên, dưới', reached.every((gap) => Math.abs(gap) <= 1), `còn cách ${reached.map((gap) => gap.toFixed(0)).join(', ')} px`);
    },
  },
  {
    name: 'calibrateCancel', title: 'thôi hiệu chỉnh bằng cách xoè tay giữ yên hoặc bấm Esc: đóng ngay, không lưu gì, về đúng chế độ trước đó', video: 'pause',
    async run({ desk, target, check }) {
      const isClosed = (mode) => until(async () => (await desk.state()).mode === mode && !(await guideOf(desk)), 10000);
      check('hướng dẫn hiện', await openGuide(desk));
      check('xoè tay giữ yên thì đóng, app tắt như trước', await isClosed('off'));
      await turnOn(desk);
      check('đang điều khiển vẫn mở được', await openGuide(desk));
      target.clear();
      typeKey('Escape');
      check('Esc thì đóng, điều khiển tiếp', await isClosed('on'));
      check('Esc không lọt sang ứng dụng khác', target.of('key').length === 0, keys(target));
      check('con trỏ lại theo tay', await until(() => target.of('motion').length > 0, 5000));
      check('không lưu gì', (await desk.state()).config.calibrations.length === 0);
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
      const LIST = 'org.gnome.settings-daemon.plugins.media-keys';
      const read = (...args) => spawnSync('gsettings', ['get', ...args], { encoding: 'utf8' }).stdout.trim();
      const paths = read(LIST, 'custom-keybindings').match(/\/[^']+/g) ?? [];
      const press = (name) => {
        const path = paths.find((p) => p.includes(name));
        // GNOME không cho đọc phím thật trong rig, nên chạy thẳng lệnh nó sẽ chạy. App trong rig dùng thư mục dữ liệu riêng.
        return path && spawnSync('sh', ['-c', `${JSON.parse(read(`${LIST}.custom-keybinding:${path}`, 'command'))} --user-data-dir='${desk.data}'`]);
      };
      const mode = (wanted) => until(async () => (await desk.state()).mode === wanted, 5000);
      press('toggle');
      check('phím bật tắt: tạm dừng', await mode('paused'), paths.join(' '));
      press('toggle');
      check('bấm lại: tiếp tục', await mode('on'));
      press('stop');
      check('phím dừng khẩn cấp: tắt hẳn', await mode('off'));
    },
  },
  {
    name: 'loseHand', title: '[S1] đang kéo mà tay biến mất thì nhả chuột', video: 'loseHand', styles: STYLES,
    async run({ desk, target, check }) {
      await start(desk);
      check('đang kéo', await desk.phase('dragging'));
      check('đã nhả', await until(() => target.of('release').length === 1, 4000));
      await sleep(1000);
      check('không nhấn lại', clicks(target) === 'press1 release1', clicks(target));
    },
  },
  {
    name: 'emergency', title: '[S7] dừng khẩn cấp khi đang kéo: nhả chuột và tắt camera', video: 'holdDrag',
    async run({ desk, target, check }) {
      await start(desk);
      check('đang kéo', await desk.phase('dragging'));
      const before = Date.now();
      await desk.control('emergencyStop');
      const release = await until(() => target.of('release')[0], 2000);
      check('nhả ngay', release && release.at - before < 100, release && `${release.at - before} ms`);
      const state = await until(async () => { const s = await desk.state(); return s.camera.status === 'off' ? s : null; }, 3000);
      check('camera tắt, chế độ off', state?.mode === 'off');
      await sleep(1500);
      check('không còn thao tác nào', clicks(target) === 'press1 release1', clicks(target));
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
    name: 'crashApps', title: '[S3] app bị giết khi đang mở bảng chọn ứng dụng: phím vẫn được nhả', video: 'holdApps',
    async run({ desk, check }) {
      await start(desk);
      check('đang giữ phím', (await desk.phase('switching')) && (await until(isKeyHeld, 1000)));
      const before = Date.now();
      process.kill(desk.pid, 'SIGKILL');
      check('nhả sau khi app chết', await until(() => !isKeyHeld(), 3000), `${Date.now() - before} ms`);
    },
  },
  {
    name: 'cameraLoss', title: '[S2] mất camera khi đang kéo: nhả, báo trạng thái, tự nối lại, không nhấn lại', video: 'holdDrag',
    async run({ desk, target, check }) {
      await desk.ui.evaluate(() => window.app.listCameras());
      const engine = await desk.page('engine');
      await engine.waitForFunction(() => window.engine);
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
      check('nhả khi mất camera', await until(() => target.of('release').length === 1, 1000));
      check('báo mất camera', await until(async () => (await desk.state()).status === 'cameraDisconnected', 3000));
      await engine.evaluate(() => { window.unplugged = false; });
      check('tự nối lại', await until(async () => (await desk.state()).camera.status === 'running', 5000));
      check('có báo đã nối lại', (await desk.state()).notices.some((n) => n.code === 'cameraRecovered'));
      const pressed = target.of('press').length;
      check('không tự nhấn lại ngay khi có hình', pressed === 1, `${pressed} lần nhấn`);
    },
  },
  {
    name: 'hotplug', rig: 'x11', title: '[C6] rút màn khi đang kéo: nhả chuột, cập nhật bố cục, không gửi toạ độ cũ', video: 'holdDrag',
    async run({ desk, target, check }) {
      await start(desk);
      check('đang kéo', await desk.phase('dragging'));
      const before = await desk.state();
      relayout('1920x1200+0+0');
      check('nhả chuột', await until(() => target.of('release').length === 1, 2000));
      const after = await until(async () => { const s = await desk.state(); return s.displays.length === 1 ? s : null; }, 4000);
      check('app thấy bố cục mới', after, after && `${before.displays.length} → ${after.displays.length} màn`);
      check('có thông báo đổi màn hình', after?.notices.some((n) => n.code === 'displaysChanged'));
      target.clear();
      relayout('1920x1080+0+0 1920x1080+1920+0 1080x1920+3840+0');
      const three = await until(async () => { const s = await desk.state(); return s.displays.length === 3 ? s : null; }, 4000);
      check('cắm lại và đổi vị trí khi đang chạy', three && three.displays[2].pixels.x === 3840, three && three.layout);
      await sleep(1000);
      check('không nhấn lại', target.of('press').length === 0);
      const box = { x: 0, y: 0, width: 4920, height: 1920 };
      check('mọi toạ độ nằm trong desktop mới', target.of('motion').every((e) => inside(e, box)));
      relayout(process.env.GDC_LAYOUT ?? '1920x1200+0+1634 1920x1080+0+554 1080x1920+1920+0');
    },
  },
];
