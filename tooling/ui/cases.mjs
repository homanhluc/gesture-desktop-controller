// Các ca thử giao diện. Mỗi ca mở một cửa sổ mới với cấu hình mặc định; chạy bằng run.mjs.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { loadModule } from '../score/replay.mjs';
import { flaws, SHOTS } from './window.mjs';

const APP = join(import.meta.dirname, '../../app/src');
const { defaultConfig, waitMs } = await loadModule(APP, 'shared/config.ts');
const CLOSE_SHOWN_MS = waitMs(defaultConfig(), 'victory');
const { shapeOf } = await loadModule(APP, 'engines/gesture/shape.ts');

const pause = (page, ms = 250) => page.waitForTimeout(ms);
/** Phần trong của cửa sổ lúc mới mở và lúc thu nhỏ hết cỡ, đã trừ thanh tiêu đề 37 px của GNOME. */
const SIZES = [[1120, 723], [900, 583]];
const LANGUAGES = ['vi', 'en'];

/** Bàn tay ảo do MediaPipe đọc ra, trước lúc chạm và đúng lúc chạm. */
const TOUCHES = JSON.parse(gunzipSync(readFileSync(join(import.meta.dirname, '../score/touches.json.gz'))));
const handAt = (touch, t) => {
  const { points } = TOUCHES.find((c) => c.touch === touch).frames.findLast((f) => f.t <= t).hand;
  return Array.from({ length: 21 }, (_, i) => ({ x: points[i * 3] / 1e4, y: points[i * 3 + 1] / 1e4 - 0.12, z: 0 }));
};
const CLOSED_AT = 1050;
/** Thế tay lấy từ mẫu của bộ test. */
const posed = (name) => JSON.parse(readFileSync(join(import.meta.dirname, '../../app/tests/fixtures/hands.json'))).find((h) => h.name === name).landmarks.map(([x, y, z]) => ({ x, y, z }));
/** Mẫu cử chỉ riêng, lấy từ tay ảo. */
const OWN_SHAPES = ['ily', 'flickPinky', 'victory'].map((name) => shapeOf({ world: JSON.parse(readFileSync(join(import.meta.dirname, '../../app/tests/fixtures/hands.json'))).find((h) => h.name === name).world.map(([x, y, z]) => ({ x, y, z })) }, 'right'));
const HANDS = { move: posed('point'), open: handAt('index', 0), index: handAt('index', CLOSED_AT), middle: handAt('middle', CLOSED_AT), both: handAt('both', CLOSED_AT), burst: posed('burst'), scroll: posed('thumbUp'), victory: posed('victory') };

const live = (change = {}) => {
  const touch = change.touch ?? null;
  const phase = change.phase ?? (touch ? 'pressed' : 'move');
  return { phase, touch, act: null, hand: HANDS[touch ?? ({ move: 'move', scrolling: 'scroll', closing: 'victory' }[phase] ?? 'open')], control: { x: 0.6, y: 0.5 }, zone: null, sign: null, isAway: false, cursor: { x: 900, y: 1500 }, brightness: 0.5, metrics: null, ...change };
};
/** Thay hình camera giả bằng một căn phòng có người và bàn tay khớp với khung xương, để ảnh chụp giống lúc dùng thật. */
const drawRoom = (ui, hand) => ui.evaluate(async (points) => {
  const video = document.querySelector('video');
  if (!video) return;
  // Cửa sổ app gắn hình camera vào sau, gắn đè lên căn phòng thì ảnh hỏng.
  for (let i = 0; i < 40 && !video.srcObject; i++) await new Promise((resolve) => { setTimeout(resolve, 50); });
  const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 });
  const g = canvas.getContext('2d');
  const fill = (color, ...shape) => { g.fillStyle = color; g.beginPath(); g.ellipse(...shape, 0, 0, 7); g.fill(); };
  g.fillStyle = '#b9ab98'; g.fillRect(0, 0, 1280, 720);
  g.fillStyle = '#e9e4d6'; g.fillRect(60, 40, 260, 330);
  g.fillStyle = '#7c5f49'; g.fillRect(0, 560, 1280, 160);
  fill('#4b5a73', 930, 760, 330, 300); fill('#c99a7c', 930, 330, 105, 135); fill('#33271f', 930, 235, 118, 80);
  g.lineCap = g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = '#dcab8c';
  const at = (i) => [points[i].x * 1280, points[i].y * 720];
  const path = (chain, width) => { g.lineWidth = width; g.beginPath(); for (const i of chain) g.lineTo(...at(i)); };
  for (const chain of [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]]) { path(chain, 30); g.stroke(); }
  path([0, 1, 5, 9, 13, 17, 0], 34); g.fill(); g.stroke();
  g.lineWidth = 80; g.beginPath(); g.moveTo(...at(0)); g.lineTo(at(0)[0] - 30, 760); g.stroke();
  video.srcObject = canvas.captureStream(0);
  return video.play();
}, hand);

const CAMERA = { status: 'running', label: null, width: 1280, height: 720, fps: 30, devices: [{ id: '1', label: 'Integrated Camera' }], detail: null };
const INPUT = { backend: 'portal', status: 'ready', reason: null, missingDisplays: [] };
const running = (mode, status) => ({ mode, status, camera: CAMERA, input: INPUT });
const failed = (mode, status, camera, reason = null, inputStatus = 'ready', detail = null) => ({ mode, status, camera: { ...CAMERA, status: camera, detail }, input: { ...INPUT, status: inputStatus, reason } });
const STATES = {
  off: [failed('off', 'ready', 'off')],
  starting: [failed('on', 'noHand', 'starting')],
  noHand: [running('on', 'noHand'), { phase: 'idle', hand: null, control: null }],
  move: [running('on', 'active'), {}],
  rest: [running('on', 'active'), { phase: 'tracking' }],
  index: [running('on', 'active'), { touch: 'index', act: 'left' }],
  double: [running('on', 'active'), { touch: 'index', act: 'double' }],
  drag: [running('on', 'active'), { touch: 'index', phase: 'dragging' }],
  middle: [running('on', 'active'), { touch: 'middle', act: 'middle' }],
  scroll: [running('on', 'active'), { phase: 'scrolling', act: 'scroll' }],
  hold: [running('on', 'active'), { phase: 'closing' }],
  apps: [running('on', 'active'), { act: 'burst', hand: HANDS.burst }],
  close: [running('on', 'active'), { act: 'victory', hand: HANDS.victory }],
  dark: [running('on', 'noHand'), { phase: 'idle', hand: null, control: null, brightness: 0.1 }],
  away: [running('on', 'active'), { phase: 'tracking', isAway: true }],
  paused: [running('paused', 'paused'), { phase: 'paused' }],
  calibrating: [running('calibrating', 'active'), { phase: 'paused' }],
  waiting: [failed('off', 'permissionRequired', 'off', 'portal.waiting', 'needsConsent')],
  refused: [failed('off', 'permissionRequired', 'off', 'portal.denied', 'needsConsent')],
  denied: [{ ...failed('on', 'permissionRequired', 'denied'), platform: { os: 'win32', release: '10.0.26100', session: null, desktop: null, version: '1.1.1' } }],
  deniedOff: [{ ...failed('off', 'permissionRequired', 'denied'), platform: { os: 'darwin', release: '15.0', session: null, desktop: null, version: '1.1.1' } }],
  lost: [failed('on', 'cameraDisconnected', 'lost')],
  busy: [failed('on', 'cameraDisconnected', 'busy')],
  missing: [failed('on', 'cameraDisconnected', 'missing')],
  crashed: [failed('off', 'error', 'error', null, 'ready', 'engine.crashed')],
  blocked: [failed('on', 'error', 'running', 'win32.blocked', 'error')],
  strange: [failed('on', 'error', 'running', 'Error: portal rejected NotifyPointerMotionAbsolute', 'error')],
};
/** Các màn làm cùng người dùng: ghi mẫu cử chỉ và ra đề. */
const SAMPLE = { type: 'sample', take: 1, of: 3, problem: null, isHolding: false };
const DRILL = { type: 'drill', cue: 'index', n: 7, of: 36, ms: 1700 };
const CUES = ['index', 'middle', 'drag', 'move', 'rest', 'chin', 'head'];
const RECORDING = { recording: '/home/ban/recordings' };
const NEEDS_SETUP = { shortcuts: { toggle: 'needsSetup', stop: 'needsSetup' } };
const NOTICES = { targetLost: 'HDMI-1', configReset: '/home/ban/.config/gesture-desktop-controller/config.json.hong-1798650000000', configUpgraded: '/home/ban/.config/gesture-desktop-controller/config.json.v5', screenLocked: null };
/** Đặt cửa sổ vào một trạng thái, kèm hình tay khớp với nó. */
async function enter({ ui, stub }, name) {
  const [state, change] = STATES[name];
  await stub('set', state);
  if (!change) return pause(ui);
  await ui.waitForSelector('canvas');
  const view = live(change);
  await drawRoom(ui, view.hand ?? HANDS.open.map((p) => ({ ...p, y: p.y + 2 })));
  await stub('live', view);
  // Tên việc của ca trước còn ở lại chừng một giây.
  await pause(ui, view.touch || view.act ? 250 : 950);
}

/** Các chỗ tay đã đi tới khi hiệu chỉnh, tính từ chỗ nghỉ theo lòng bàn tay. */
const REACHED = { rest: { x: 0, y: 0 }, left: { x: -1.1, y: 0.08 }, right: { x: 1.25, y: -0.06 }, up: { x: 0.06, y: -0.85 }, down: { x: -0.04, y: 0.6 } };
const upTo = (step) => Object.fromEntries(Object.entries(REACHED).slice(0, Object.keys(REACHED).indexOf(step)));
const SCENES = {
  waiting: { step: 'rest', progress: 0, hand: null, reached: {}, problem: null },
  resting: { step: 'rest', progress: 0.6, hand: REACHED.rest, reached: {}, problem: null },
  left: { step: 'left', progress: 0.1, hand: { x: -0.6, y: 0 }, reached: upTo('left'), problem: null },
  tooClose: { step: 'left', progress: 0, hand: { x: -0.08, y: 0 }, reached: upTo('left'), problem: 'tooClose' },
  right: { step: 'right', progress: 0.6, hand: { x: 1.2, y: 0 }, reached: upTo('right'), problem: null },
  wrongWay: { step: 'up', progress: 0, hand: { x: 0.7, y: 0.15 }, reached: upTo('up'), problem: 'wrongWay' },
  down: { step: 'down', progress: 0.1, hand: { x: 0, y: 0.4 }, reached: upTo('down'), problem: null },
  lost: { step: 'down', progress: 0, hand: null, reached: upTo('down'), problem: null },
  // Ngồi xa camera thì tay nhỏ, đi được nhiều lòng bàn tay hơn.
  far: { step: 'down', progress: 0.1, hand: { x: 0.3, y: 3.4 }, reached: { rest: { x: 0, y: 0 }, left: { x: -5, y: 0.6 }, right: { x: 5.5, y: -0.4 }, up: { x: 0.2, y: -3.8 } }, problem: null },
  done: { step: null, progress: 0, hand: REACHED.down, reached: REACHED, problem: null },
};
const sceneOf = (language, scene) => ({ type: 'calibration', language, ...SCENES[scene] });
/** Hình vẽ của overlay có che chữ hay sát chữ quá, có gì ra ngoài màn không. Lúc xong thì vùng tay phủ kín màn là đúng ý. */
const overlayFlaws = (page) => page.evaluate(() => {
  const isDone = document.querySelector('.stage.done') !== null;
  const boxes = (selectors, margin) => selectors.map((s) => [s, document.querySelector(s)]).filter(([, e]) => getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).opacity !== '0').map(([s, e]) => {
    const r = e.getBoundingClientRect();
    return { s, left: r.left - margin, top: r.top - margin, right: r.right + margin, bottom: r.bottom + margin };
  });
  const texts = boxes(['h1', '.message p', 'ol', 'button', 'footer p'], 0);
  const shapes = boxes(isDone ? ['.arrow'] : ['.zone', '.arrow', '.hand'], 16);
  const isHit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const hits = texts.flatMap((a, i) => [...shapes, ...texts.slice(i + 1)].filter((b) => isHit(a, b)).map((b) => `${b.s} đè ${a.s}`));
  return [...hits, ...[...texts, ...shapes].filter((b) => b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight).map((b) => `${b.s} ra ngoài màn`)];
});

export const CASES = [
  {
    name: 'states', title: 'mọi trạng thái, hai ngôn ngữ, hai cỡ cửa sổ, cả khi đang ghi và chưa có phím tắt: vừa một màn, chỗ bấm to, không gì đè nhau',
    async run(window) {
      const { ui, stub, config, check, shot } = window;
      for (const [size, isBusy] of [...SIZES.map((size) => [size, false]), [SIZES[1], true]]) for (const language of LANGUAGES) {
        await stub('resize', ...size);
        if (isBusy) await stub('set', { ...RECORDING, ...NEEDS_SETUP });
        await config({ language });
        for (const name of Object.keys(STATES)) {
          await enter(window, name);
          const [title, hint] = [await ui.locator('h1').textContent(), await ui.locator('.now p').textContent()];
          const found = await flaws(ui);
          check(`${name} ${language} ${size[0]} px${isBusy ? ' đang ghi' : ''}`, title && hint && !/[a-z]\.[a-z]/.test(title + hint) && found.length === 0, [title, hint, ...found]);
          await shot(`${name}-${language}-${size[0]}${isBusy ? '-recording' : ''}`);
        }
      }
    },
  },
  {
    name: 'live', title: 'lúc đang chạy: đầu ngón chạm nhau thì sáng, đúng dòng hướng dẫn sáng theo, tên việc hiện đủ lâu để đọc',
    async run(window) {
      const { ui, stub, check } = window;
      const TIPS = { thumb: 4, index: 8, middle: 12 };
      const litTips = (hand) => ui.evaluate(([points, tips]) => {
        const canvas = document.querySelector('canvas');
        const isSun = ({ x, y }) => { const [r, g, b] = canvas.getContext('2d').getImageData(Math.round((1 - x) * canvas.width), Math.round(y * canvas.height), 1, 1).data; return r > 240 && Math.abs(g - 90) < 14 && b < 90; };
        return Object.keys(tips).filter((name) => isSun(points[tips[name]]));
      }, [hand, TIPS]);
      const litRows = () => ui.locator('.guide .lit h2').allTextContents();
      const WANTED = { move: ['index', 'Di chuyển', 'Di chuyển'], rest: ['', 'Nghỉ', 'Con trỏ đứng yên'], away: ['', 'Nghỉ', 'Tay sát mặt, đang nghỉ'], index: ['thumb,index', 'Chuột trái', 'Bấm trái'], middle: ['thumb,middle', 'Chuột phải', 'Chuột phải'], hold: ['index,middle', 'Đóng ứng dụng', 'Đóng ứng dụng: giữ yên'], apps: ['index', 'Di chuyển', 'Chọn ứng dụng'], close: ['index', 'Di chuyển', 'Đóng ứng dụng'], drag: ['thumb,index', 'Chuột trái', 'Đang kéo'], scroll: ['thumb', 'Cuộn trang', 'Đang cuộn'] };
      for (const [name, [tips, row, label]] of Object.entries(WANTED)) {
        await enter(window, name);
        const seen = [(await litTips(live(STATES[name][1]).hand)).join(), (await litRows()).join(), await ui.locator('.doing').textContent()];
        check(`${name}: đúng đầu ngón, đúng dòng, đúng tên việc`, JSON.stringify(seen) === JSON.stringify([tips, row, label]), seen);
        await pause(ui, 950);
      }
      const progress = () => ui.evaluate(() => { const [run] = document.querySelector('.hold')?.getAnimations() ?? []; return run ? { at: run.currentTime, of: run.effect.getTiming().duration } : null; });
      await stub('live', live({ act: 'left' }));
      await stub('live', live({ phase: 'closing' }));
      await pause(ui, 1100);
      await stub('live', live({ phase: 'closing', cursor: { x: 1, y: 1 } }));
      await pause(ui, 100);
      const filled = await progress();
      check('giơ chữ V thì vạch chờ chạy một mạch đúng quãng phải giữ, kể cả ngay sau một cú bấm', filled?.of === CLOSE_SHOWN_MS && filled.at > 1100, filled);
      await stub('live', live({ phase: 'move', hand: HANDS.victory }));
      await pause(ui);
      check('đóng ứng dụng xong mà chưa hạ tay thì hết vạch chờ', (await progress()) === null && (await ui.locator('.doing').textContent()) === 'Di chuyển');
      await stub('live', live({ phase: 'closing' }));
      await pause(ui, 100);
      const again = await progress();
      check('giơ lại thì vạch chờ chạy lại từ đầu', again !== null && again.at < 1000, again);
      await stub('live', live({ act: 'middle' }));
      await pause(ui, 500);
      const soon = await ui.locator('.doing').textContent();
      await pause(ui, 700);
      check('tên việc vừa làm ở lại chừng một giây rồi nhường chỗ', soon === 'Chuột phải' && (await ui.locator('.doing').textContent()) === 'Di chuyển');
      await stub('live', live({ phase: 'tracking' }));
      await pause(ui);
      check('thế tay khác thì sáng dòng Nghỉ', (await litRows()).join() === 'Nghỉ', await litRows());
      await enter(window, 'paused');
      check('tạm dừng thì không dòng nào sáng', (await litRows()).length === 0);
      await enter(window, 'move');
      await stub('set', STATES.off[0]);
      check('tắt thì không dòng nào sáng', (await litRows()).length === 0);
      // Số liệu tới 30 lần mỗi giây; vẽ lại cả trang theo nó thì máy nóng mà không ai thấy gì khác.
      await enter(window, 'move');
      await ui.evaluate(() => { window.writes = 0; new MutationObserver((m) => { window.writes += m.length; }).observe(document.querySelector('main'), { childList: true, attributes: true, characterData: true, subtree: true }); });
      for (let i = 0; i < 30; i++) await stub('live', live({ cursor: { x: i, y: i } }));
      check('30 khung hình liền không đụng tới DOM', (await ui.evaluate(() => window.writes)) === 0, await ui.evaluate(() => window.writes));
    },
  },
  {
    name: 'buttons', title: 'nút nào gọi đúng việc nấy, phím tắt nằm trên nút, trỏ vào hướng dẫn thì hình to đổi theo',
    async run(window) {
      const { ui, stub, check, shot } = window;
      const press = (name) => ui.getByRole('button', { name, exact: true }).click();
      const asked = async () => (await stub('calls')).filter(([method]) => method === 'control').map(([, action]) => action).join();
      await press('Bật');
      await enter(window, 'move');
      await press('Tạm dừng');
      await enter(window, 'paused');
      await press('Tiếp tục');
      await press('Tắt');
      await enter(window, 'waiting');
      await press('Thôi');
      await enter(window, 'calibrating');
      await press('Để sau');
      check('bật, tạm dừng, tiếp tục, tắt, thôi chờ, thôi hiệu chỉnh', (await asked()) === 'start,pause,resume,stop,stop,cancelCalibration', await asked());
      await enter(window, 'blocked');
      await press('Bật lại');
      check('đang hỏng thì một nút là tắt rồi bật lại', (await asked()).endsWith('cancelCalibration,stop,start') && (await ui.getByRole('button', { name: 'Tạm dừng' }).count()) === 0, await asked());
      await enter(window, 'move');
      check('phím tắt nằm trên nút nó thay', (await ui.locator('kbd').allTextContents()).join() === 'Ctrl+Alt+X,Ctrl+Alt+G');
      check('đang chạy thì không có nút thoát app', (await ui.getByRole('button', { name: 'Thoát app' }).count()) === 0);
      await enter(window, 'off');
      await press('Thoát app');
      check('đã tắt thì thoát được app', (await asked()).endsWith(',quit'), await asked());
      const big = () => ui.locator('.stage .hand').innerHTML();
      const before = await big();
      await ui.locator('.guide .victory').hover();
      await pause(ui);
      check('trỏ vào một dòng thì hình to làm đúng thế tay đó', before !== (await big()));
      await shot('hover-victory');
      await ui.locator('.guide .scroll').hover();
      await pause(ui);
      await shot('hover-scroll');
      await ui.keyboard.press('Tab');
      await pause(ui);
      await shot('focus');
    },
  },
  {
    name: 'settings', title: 'cài đặt: đổi là lưu ngay, chỉ hiện chọn màn và camera khi có hơn một, danh sách mở ra dễ bấm',
    async run(window) {
      const { ui, stub, config, saved, check, shot } = window;
      const open = () => ui.getByRole('button', { name: 'Cài đặt', exact: true }).click();
      await open();
      check('một màn, một camera thì không hỏi chọn', (await ui.locator('select').count()) === 1);
      for (const button of ['Nhanh hơn', 'Nhanh hơn', 'Chậm hơn']) await ui.getByRole('button', { name: button, exact: true }).click();
      await ui.getByText('Trái', { exact: true }).click();
      await pause(ui);
      check('nút cộng trừ và tay điều khiển ghi ra đĩa ngay', saved().speed === 1.1 && saved().hand === 'left', saved());
      await shot('settings');
      await ui.getByRole('button', { name: 'Hiệu chỉnh tầm tay', exact: true }).click();
      check('nút hiệu chỉnh gọi đúng lệnh', (await stub('calls')).some(([method, action]) => method === 'control' && action === 'calibrate'));
      await stub('plug');
      await pause(ui);
      const displays = ui.getByRole('combobox', { name: 'Màn hình' });
      await displays.click();
      await pause(ui);
      const low = await ui.evaluate(() => [...document.querySelectorAll('select:open option')].filter((o) => { const r = o.getBoundingClientRect(); return r.height < 44 || r.bottom > innerHeight || r.right > innerWidth || r.top < 0; }).map((o) => o.textContent));
      check('hàng nào trong danh sách cũng dễ bấm và nằm trong cửa sổ', low.length === 0, low);
      await shot('settings-list');
      await ui.locator('select:open option').nth(2).click();
      await pause(ui);
      check('chọn màn khác thì lưu id của màn đó', saved().displayId === 'desk', saved().displayId);
      await displays.click();
      await ui.locator('select:open option').first().click();
      await pause(ui);
      check('chọn tất cả màn hình thì lưu null', saved().displayId === null, saved().displayId);
      await config({ cameraId: '2', range: { right: { x: 2, y: 0 }, down: { x: 0, y: 1.4 }, rest: { x: 0.5, y: 0.5 } } });
      for (const size of SIZES) for (const language of LANGUAGES) {
        await stub('resize', ...size);
        await config({ language });
        await pause(ui);
        const found = await flaws(ui);
        check(`nhiều màn, nhiều camera ${language} ${size[0]} px`, found.length === 0, found);
        await shot(`settings-many-${language}-${size[0]}`);
      }
    },
  },
  {
    name: 'signs', title: 'cử chỉ riêng: chọn việc, ghi mẫu, ghi lại, xoá phải bấm hai lần; mọi màn vừa một cửa sổ ở hai ngôn ngữ',
    async run(window) {
      const { ui, stub, config, saved, check, shot } = window;
      const press = (name) => ui.getByRole('button', { name, exact: true }).click();
      const asked = async () => JSON.stringify((await stub('calls')).filter(([method]) => method === 'recordSign').map(([, ...args]) => args));
      await press('Cử chỉ riêng');
      await shot('signs-empty');
      await press('Thêm cử chỉ');
      await ui.getByText('Soạn', { exact: true }).click();
      await press('Sao chép');
      check('chọn việc có sẵn thì mở phần ghi mẫu', (await asked()) === '[[{"preset":"copy"},null]]', await asked());
      await press('Thêm cử chỉ');
      await ui.getByText('Phím', { exact: true }).click();
      await press('Tổ hợp phím khác');
      await ui.keyboard.press('Control+Shift+KeyP');
      await pause(ui);
      await shot('signs-keys');
      await press('Dùng Ctrl+Shift+P');
      check('tự bấm một tổ hợp phím cũng được', (await asked()).endsWith('[{"keys":["Ctrl","Shift","P"]},null]]'), await asked());

      const actions = [{ preset: 'copy' }, { preset: 'switchApp' }, { preset: 'volumeUp' }, { keys: ['Ctrl', 'Alt', 'Shift', 'Meta', 'F12'] }, { preset: 'screenshot' }, { preset: 'previousTrack' }];
      const full = actions.map((action, n) => ({ id: String(n), action, takes: [OWN_SHAPES[n % OWN_SHAPES.length]] }));
      for (const size of SIZES) for (const language of LANGUAGES) {
        await stub('resize', ...size);
        await stub('set', { ...STATES.off[0], lesson: null, ...RECORDING });
        await config({ language, signs: full });
        await pause(ui);
        const look = async (name) => { const found = await flaws(ui); check(`${name} ${language} ${size[0]} px`, found.length === 0, found); await shot(`signs-${name}-${language}-${size[0]}`); };
        await look('full');
        await config({ language, signs: full.slice(0, 2) });
        await ui.locator('.signs .add').click();
        for (let n = 0; n < 5; n++) {
          await ui.locator('.signs .segmented label').nth(n).click();
          await pause(ui);
          await look(`pick${n}`);
        }
        await ui.locator('.signs .foot button').click();
        for (const [name, change] of Object.entries({ first: {}, holding: { take: 2, isHolding: true }, everyday: { problem: 'everyday' }, builtin: { problem: 'builtin' }, taken: { problem: 'taken' }, different: { take: 3, problem: 'different' } })) {
          await enter(window, 'move');
          await stub('set', { ...running('sampling', 'active'), lesson: { ...SAMPLE, ...change } });
          await pause(ui, 500);
          await look(`sample-${name}`);
        }
        await stub('set', { lesson: null });
      }
      await config({ language: 'vi', signs: full });
      await enter(window, 'move');
      await stub('live', live({ phase: 'tracking', sign: '1' }));
      await pause(ui);
      check('đang giơ cử chỉ nào thì dòng đó sáng và tên việc hiện trên hình', (await ui.locator('.signs .lit h2').allTextContents()).join() === 'Về ứng dụng trước đó' && (await ui.locator('.doing').textContent()) === 'Về ứng dụng trước đó');
      await shot('signs-lit');
      await ui.getByRole('button', { name: 'Ghi lại', exact: true }).first().click();
      check('ghi lại thì giữ id và việc cũ', (await asked()).endsWith('[{"preset":"copy"},"0"]]'), await asked());
      await ui.getByRole('button', { name: 'Xoá', exact: true }).first().click();
      await pause(ui);
      check('bấm Xoá một lần thì chưa mất gì', saved().signs.length === 6);
      await press('Xoá thật');
      await pause(ui);
      check('bấm lần nữa mới xoá, đúng cái đó', saved().signs.map((s) => s.id).join() === '1,2,3,4,5', saved().signs.map((s) => s.id));
    },
  },
  {
    name: 'swap', title: 'đổi thao tác có sẵn: đổi việc, đổi thế tay, không làm gì, về như ban đầu; hình và tên theo đúng thứ đang dùng',
    async run(window) {
      const { ui, stub, config, saved, check, shot } = window;
      const press = (name) => ui.getByRole('button', { name, exact: true }).click();
      const names = async () => (await ui.locator('.guide h2').allTextContents()).join();
      const asked = async () => JSON.stringify((await stub('calls')).filter(([method]) => method === 'recordSign').map(([, ...args]) => args));
      check('chuột trái, di chuyển, cuộn và nghỉ không đổi được', (await ui.locator('.guide button').count()) === 3);

      await ui.locator('.guide .victory').click({ position: { x: 30, y: 20 } });
      await pause(ui);
      check('bấm chỗ nào trên dòng cũng mở được trang đổi', (await ui.locator('.swap h2').textContent()) === 'Đóng ứng dụng');
      await press(/^Đổi việc/);
      await ui.getByText('Cửa sổ', { exact: true }).click();
      await press('Chọn ứng dụng');
      await pause(ui);
      check('đổi việc là lưu ngay, về lại danh sách với tên mới, hai thao tác kia giữ nguyên', JSON.stringify(saved().gestures) === '{"middle":{"action":{"preset":"rightClick"},"takes":null},"burst":{"action":{"preset":"chooseApp"},"takes":null},"victory":{"action":{"preset":"chooseApp"},"takes":null}}' && (await names()) === 'Di chuyển,Chuột trái,Chuột phải,Cuộn trang,Chọn ứng dụng,Chọn ứng dụng,Nghỉ', [saved().gestures, await names()]);

      await press('Đổi Chuột phải');
      await press(/^Đổi việc/);
      await ui.getByText('Cửa sổ', { exact: true }).click();
      check('thao tác ra việc tức thì thì không cho đóng ứng dụng', (await ui.getByRole('button', { name: 'Đóng ứng dụng', exact: true }).count()) === 0);
      await ui.getByText('Phím', { exact: true }).click();
      await press('Tổ hợp phím khác');
      await ui.keyboard.press('Control+Shift+KeyP');
      await press('Dùng Ctrl+Shift+P');
      await pause(ui);
      check('gán được tổ hợp phím bất kỳ', JSON.stringify(saved().gestures.middle) === '{"action":{"keys":["Ctrl","Shift","P"]},"takes":null}' && (await names()).includes('Ctrl+Shift+P'), saved().gestures.middle);

      await press('Đổi Ctrl+Shift+P');
      await press('Không làm gì');
      await pause(ui);
      check('không làm gì thì lưu là không có việc', saved().gestures.middle.action === null && (await names()).includes('Không làm gì'), saved().gestures.middle);
      await press('Đổi Không làm gì');
      check('không có việc thì chưa có gì để đổi thế tay', (await ui.locator('.swap .way').count()) === 1);
      await press('Như ban đầu: Chuột phải');
      await pause(ui);
      check('một nút là về như ban đầu', JSON.stringify(saved().gestures.middle) === '{"action":{"preset":"rightClick"},"takes":null}', saved().gestures.middle);

      await press('Đổi Chuột phải');
      await press(/^Đổi thế tay/);
      check('đổi thế tay thì mở phần ghi mẫu cho đúng thao tác đó, chưa đổi gì trong cài đặt', (await asked()) === '[[{"preset":"rightClick"},"middle"]]' && saved().gestures.middle.takes === null, await asked());
      await enter(window, 'move');
      await stub('set', { ...running('sampling', 'active'), lesson: SAMPLE });
      await pause(ui);
      check('đang ghi mẫu thì trang Cách dùng hiện ba ô mẫu', (await ui.locator('.takes li').count()) === 3);
      await stub('set', { ...running('on', 'active'), lesson: null });

      const usual = defaultConfig().gestures;
      const own = { ...usual, burst: { ...usual.burst, takes: [OWN_SHAPES[0]] } };
      await config({ gestures: own });
      await enter(window, 'move');
      await stub('live', live({ phase: 'tracking', sign: 'burst' }));
      await pause(ui);
      check('giơ thế tay mới thì sáng đúng dòng, hiện đúng tên việc', (await ui.locator('.guide .lit h2').allTextContents()).join() === 'Chọn ứng dụng' && (await ui.locator('.doing').textContent()) === 'Chọn ứng dụng' && (await ui.locator('.guide .burst .own').count()) === 1);
      await config({ gestures: { ...usual, middle: { ...usual.middle, takes: [OWN_SHAPES[0]] } } });
      await stub('live', live({ touch: 'middle' }));
      await pause(ui, 1000);
      check('thế cũ đã bị thay thì chạm vào không sáng dòng nào, không báo việc nào', (await ui.locator('.guide .lit').count()) === 0 && (await ui.locator('.doing').count()) === 0);
      await config({ gestures: { ...usual, victory: { ...usual.victory, takes: [OWN_SHAPES[0]] } } });
      await stub('live', live({ phase: 'move', sign: 'victory' }));
      await pause(ui, 100);
      check('đóng ứng dụng bằng thế tay mới thì vạch chờ chạy đủ hai giây', (await ui.evaluate(() => document.querySelector('.doing .hold')?.getAnimations()[0]?.effect.getTiming().duration)) === 2000 && (await ui.locator('.doing').textContent()) === 'Đóng ứng dụng: giữ yên');

      const changed = { middle: { action: null, takes: null }, burst: { action: { keys: ['Ctrl', 'Alt', 'Shift', 'Meta', 'F12'] }, takes: [OWN_SHAPES[0]] }, victory: { action: { preset: 'previousTrack' }, takes: null } };
      const closing = { ...usual, middle: { action: { preset: 'switchApp' }, takes: null }, burst: { action: { preset: 'closeApp' }, takes: [OWN_SHAPES[1]] } };
      for (const size of SIZES) for (const language of LANGUAGES) {
        await stub('resize', ...size);
        await enter(window, 'off');
        await config({ language });
        const look = async (name) => { await pause(ui); const found = await flaws(ui); check(`${name} ${language} ${size[0]} px`, found.length === 0, found); await shot(`swap-${name}-${language}-${size[0]}`); };
        for (const [set, gestures] of Object.entries({ usual, changed, closing })) {
          await config({ gestures });
          await ui.mouse.move(5, 5);
          await look(`list-${set}`);
          for (const id of ['middle', 'burst', 'victory']) {
            await ui.locator(`.guide .${id} button`).click();
            await look(`${set}-${id}`);
            await ui.locator('.swap .foot button').click();
          }
        }
        await ui.locator('.guide .victory button').hover();
        await look('hover');
      }
    },
  },
  {
    name: 'drill', title: 'ra đề: chỉ có nút khi đang ghi, mỗi đề một hình và một câu, không vẽ khung xương, thôi được bất cứ lúc nào',
    async run(window) {
      const { ui, stub, config, check, shot } = window;
      check('không ghi thì không có nút', (await ui.getByRole('button', { name: 'Ghi bài mẫu' }).count()) === 0);
      await stub('set', RECORDING);
      await ui.getByRole('button', { name: 'Ghi bài mẫu' }).click();
      check('nút gọi đúng lệnh', (await stub('calls')).some(([method, action]) => method === 'control' && action === 'drill'));
      for (const size of SIZES) for (const language of LANGUAGES) for (const cue of CUES) {
        await stub('resize', ...size);
        await config({ language });
        await stub('set', { ...running('drilling', 'active'), ...RECORDING, lesson: { ...DRILL, cue } });
        await pause(ui);
        const found = await flaws(ui);
        check(`${cue} ${language} ${size[0]} px`, found.length === 0 && (await ui.locator('canvas').count()) === 0, found);
        await shot(`drill-${cue}-${language}-${size[0]}`);
      }
      await ui.locator('nav .command').last().click();
      check('thôi được giữa chừng', (await stub('calls')).some(([method, action]) => method === 'control' && action === 'cancelLesson'));
    },
  },
  {
    name: 'help', title: 'thông báo đọc hết được ở mọi cỡ, từng cái một; đánh dấu lúc bị sai; phím tắt hỏng thì nói rõ',
    async run(window) {
      const { ui, stub, config, check, shot } = window;
      for (const size of SIZES) for (const language of LANGUAGES) for (const [code, detail] of Object.entries(NOTICES)) {
        await stub('resize', ...size);
        await config({ language });
        await stub('set', { ...STATES.off[0], ...RECORDING, notices: [{ id: 1, code, detail }] });
        await pause(ui);
        const found = await flaws(ui);
        check(`${code} ${language} ${size[0]} px`, found.length === 0, found);
        await shot(`notice-${code}-${language}-${size[0]}`);
      }
      await config({ language: 'vi' });
      await stub('set', { notices: [{ id: 1, code: 'configReset', detail: 'x' }, { id: 2, code: 'targetLost', detail: 'HDMI-1' }] });
      await ui.getByRole('button', { name: 'Đã hiểu' }).click();
      await pause(ui);
      check('đọc xong một cái thì tới cái kia', (await ui.locator('.notice p').textContent()).startsWith('File cài đặt'));
      await ui.getByRole('button', { name: 'Vừa bị sai' }).click();
      check('đánh dấu xong thì nút nói đã ghi', (await stub('calls')).some(([method]) => method === 'markProblem') && (await ui.getByRole('button', { name: 'Đã ghi lại' }).count()) === 1);
      await stub('set', { notices: [], ...NEEDS_SETUP });
      await ui.getByRole('button', { name: 'Thêm phím tắt' }).click();
      await pause(ui);
      check('không thêm được phím tắt thì nói vì sao', (await ui.locator('.strip p').first().textContent()).includes('gsettings'));
      for (const [status, toggle] of [['taken', 'registered'], ['unsupported', 'unsupported']]) for (const language of LANGUAGES) {
        await config({ language });
        await stub('set', { shortcuts: { toggle, stop: status } });
        await pause(ui);
        const found = await flaws(ui);
        check(`phím tắt ${status} ${language}`, found.length === 0, found);
        await shot(`shortcut-${status}-${language}`);
      }
    },
  },
  {
    name: 'hud', title: 'dấu cạnh con trỏ: đưa tay thì chỉ còn một chấm, có việc mới hiện đủ; chữ chỉ hiện khi có chuyện và không bị cắt',
    async run({ overlay, check }) {
      const SIZE = [240, 28];
      const JOBS = { vi: 'Đóng ứng dụng', en: 'Close the app' };
      const show = async (language, status, touch = null, phase = 'move', camera = 'running', scroll = 0, isLeft = false) => {
        const page = await overlay({ type: 'hud', language, status, camera, touch, phase, scroll, ...(phase === 'closing' ? { job: JOBS[language], holdMs: CLOSE_SHOWN_MS } : { job: null, holdMs: null }) }, SIZE);
        await overlay({ type: 'side', isLeft }, SIZE);
        await page.waitForSelector('.hud');
        // Lớp phủ thật thì trong suốt, đặt trên màn hình của người dùng.
        await page.evaluate(() => { document.documentElement.style.background = '#c8cfd4'; });
        await pause(page);
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(SHOTS, `hud-${language}-${touch ?? (camera === 'running' ? status : camera)}${['dragging', 'scrolling', 'tracking'].includes(phase) ? `-${phase}` : ''}${scroll ? `-${scroll > 0 ? 'down' : 'up'}` : ''}${isLeft ? '-left' : ''}.png`) });
        return page.evaluate(() => {
          const [pill, dots] = ['.hud', '.hud svg'].map((s) => document.querySelector(s).getBoundingClientRect());
          const shown = (s) => Number(getComputedStyle(document.querySelector(s)).opacity);
          return { left: dots.left, right: innerWidth - dots.right, dots: ['.thumb', '.index', '.middle'].filter((s) => shown(s) > 0).length, arrows: ['up', 'down'].filter((s) => document.querySelector(`.arrows .${s}`).getClientRects().length > 0 && shown(`.arrows .${s}`) === 1).join(), isWhole: pill.left >= 0 && pill.right <= innerWidth && pill.bottom <= innerHeight, text: document.querySelector('.hud span').textContent, lit: ['thumb', 'index', 'middle'].filter((dot) => getComputedStyle(document.querySelector(`svg .${dot}`)).fill === 'rgb(255, 90, 60)').join(), hold: document.querySelector('.hold').getAnimations()[0]?.effect.getTiming().duration };
        });
      };
      const seen = [];
      for (const language of LANGUAGES) for (const args of [['active'], ['active', null, 'tracking'], ['active', 'index', 'pressed'], ['active', 'index', 'dragging'], ['active', 'middle', 'pressed'], ['active', null, 'closing'], ['active', 'index', 'pressed', 'running', 0, true], ['active', null, 'scrolling'], ['active', null, 'scrolling', 'running', 1], ['active', null, 'scrolling', 'running', -1], ['active', 'both', 'tracking'], ['noHand'], ['noHand', null, 'idle', 'starting'], ['paused'], ['cameraDisconnected'], ['permissionRequired'], ['error']]) seen.push([args.join(' '), await show(language, ...args)]);
      check('không cảnh nào bị cắt', seen.every(([, s]) => s.isWhole), seen.filter(([, s]) => !s.isWhole));
      check('chấm son đúng các ngón đang làm việc, đứng yên thì không chấm nào màu son', seen.every(([name, s]) => s.lit === ({ active: 'index', 'active  scrolling': 'thumb', 'active  scrolling running 1': 'thumb', 'active  scrolling running -1': 'thumb', 'active index pressed': 'thumb,index', 'active index pressed running 0 true': 'thumb,index', 'active index dragging': 'thumb,index', 'active middle pressed': 'thumb,middle', 'active  closing': 'index,middle' }[name] ?? (name.startsWith('active both') ? 'thumb,index,middle' : ''))), seen.map(([name, s]) => [name, s.lit]));
      check('ba chấm luôn ở sát mép gần con trỏ', seen.every(([name, s]) => (name.endsWith('true') ? s.right : s.left) === 8), seen.map(([name, s]) => [name, s.left, s.right]));
      check('đang đưa tay thì chỉ còn một chấm', seen.every(([name, s]) => s.dots === (name === 'active' ? 1 : 3)), seen.map(([name, s]) => [name, s.dots]));
      const named = await overlay({ type: 'hud', language: 'vi', status: 'active', camera: 'running', touch: null, phase: 'move', scroll: 0, job: 'Về ứng dụng trước đó', holdMs: null }, SIZE);
      await pause(named, 700);
      const label = await named.evaluate(() => { const hud = document.querySelector('.hud'); return { text: hud.querySelector('span').textContent, isWhole: hud.getBoundingClientRect().right <= innerWidth, ground: getComputedStyle(hud).backgroundColor, alpha: getComputedStyle(hud).opacity }; });
      check('đang giơ thế tay tự đặt thì có tên việc trên nền tối, không bị cắt, kể cả khi ngón trỏ vẫn duỗi', label.text === 'Về ứng dụng trước đó' && label.isWhole && label.ground === 'rgba(27, 27, 26, 0.88)' && label.alpha === '1', label);
      await overlay({ type: 'hud', language: 'vi', status: 'active', camera: 'running', touch: null, phase: 'move', scroll: 0, job: 'Đóng ứng dụng', holdMs: 2000 }, SIZE);
      await pause(named);
      check('thế tay tự đặt mà phải giữ lâu thì cũng có vòng chờ', (await named.evaluate(() => document.querySelector('.hold').getAnimations()[0]?.effect.getTiming().duration)) === 2000);
      await named.screenshot({ path: join(SHOTS, 'hud-vi-own-closing.png') });
      check('mũi tên theo chiều trang chạy, chưa cuộn thì sáng cả hai', seen.every(([name, s]) => s.arrows === ({ 'active  scrolling': 'up,down', 'active  scrolling running 1': 'down', 'active  scrolling running -1': 'up' }[name] ?? '')), seen.map(([name, s]) => [name, s.arrows]));
      check('vòng chờ chỉ chạy lúc giơ chữ V, đúng quãng phải giữ', seen.every(([name, s]) => s.hold === (name === 'active  closing' ? CLOSE_SHOWN_MS : undefined)), seen.map(([name, s]) => [name, s.hold]));
      check('đang mở camera thì không báo là chưa thấy tay', seen.filter(([name]) => name.endsWith('starting')).map(([, s]) => s.text).join() === 'Đang mở camera,Opening the camera');
      check('chỉ có chữ khi sắp đóng ứng dụng, đang mở camera hoặc có lỗi', seen.every(([name, s]) => (s.text !== '') === ['active  closing', 'noHand  idle starting', 'cameraDisconnected', 'permissionRequired', 'error'].includes(name)), seen.map(([, s]) => s.text));
    },
  },
  {
    name: 'calibration', title: 'màn hiệu chỉnh: mọi bước và lời nhắc đều đọc được từ xa, trên màn ngang, dọc và màn nhỏ; thoát được bằng nút, Esc',
    async run({ overlay, stub, check }) {
      let page;
      for (const size of [[1920, 1200], [1080, 1920], [1280, 720]]) for (const language of LANGUAGES) {
        for (const scene of Object.keys(SCENES)) {
          page = await overlay(sceneOf(language, scene), size);
          await page.emulateMedia({ reducedMotion: 'reduce' });
          await page.waitForSelector(`.stage.${SCENES[scene].step ?? 'done'}`);
          await pause(page, 450);
          const found = await overlayFlaws(page);
          check(`${scene} ${language} ${size.join('×')}`, found.length === 0, found);
          await page.screenshot({ path: join(SHOTS, `calibration-${size[0]}-${language}-${scene}.png`) });
        }
        await overlay(null, size);
      }
      page = await overlay(sceneOf('vi', 'resting'), [1920, 1200]);
      await page.waitForSelector('.stage');
      // Vẽ lại cả trang mỗi khung hình thì các chuyển động êm sẽ đứng khựng, trình đọc màn hình thì đọc đi đọc lại.
      await page.evaluate(() => { window.first = document.querySelector('.stage'); window.writes = 0; new MutationObserver((m) => { window.writes += m.length; }).observe(document.querySelector('.message'), { childList: true, characterData: true, subtree: true }); });
      for (let i = 0; i < 30; i++) await overlay({ ...sceneOf('vi', 'resting'), progress: i / 30 }, [1920, 1200]);
      check('30 khung hình liền: vẫn là màn đó, không ghi lại chữ', await page.evaluate(() => window.first === document.querySelector('.stage') && window.writes === 0));
      await page.locator('button').click();
      await page.keyboard.press('Escape');
      await pause(page);
      check('nút Để sau và phím Esc đều thoát', (await stub('calls')).filter(([method]) => method === 'cancel').length === 2);
    },
  },
];
