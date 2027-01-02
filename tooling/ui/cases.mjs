// Các ca thử giao diện. Mỗi ca mở một cửa sổ mới với cấu hình mặc định; chạy bằng run.mjs.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { loadModule } from '../score/replay.mjs';
import { flaws, SHOTS } from './window.mjs';

const APP = join(import.meta.dirname, '../../app/src');
const { defaultConfig, slotsOf, waitMs } = await loadModule(APP, 'shared/config.ts');
const { actionName, isCloseApp, PRESET_IDS } = await loadModule(APP, 'shared/actions.ts');
/** Vạch chờ của chữ V khi nó mở vòng chọn nhanh. */
const HOLD_SHOWN_MS = waitMs(defaultConfig(), 'victory');
const { MODES } = await loadModule(APP, 'shared/wheel.ts');
const { translate } = await loadModule(APP, 'shared/i18n.ts');
const { shapeOf } = await loadModule(APP, 'engines/gesture/shape.ts');

const pause = (page, ms = 250) => page.waitForTimeout(ms);
/** Đặc hơn thì che mất chữ của trang bên dưới, loãng hơn thì hình và tên việc bên trên không còn rõ. */
const isVeiled = (opacity) => opacity >= 0.55 && opacity <= 0.75;
/** Sáu ô mặc định của vòng chọn nhanh. */
const USUAL = defaultConfig().wheel;
const SLOTS = USUAL.map((_, slot) => slot);
/** Mọi việc gán được cho một ô, thêm vài tổ hợp phím từ ngắn tới dài nhất có thể gõ. */
const JOBS = [...PRESET_IDS.filter((preset) => !['quickWheel', 'modeWheel'].includes(preset)).map((preset) => ({ preset })), ...[['Ctrl', 'Shift', 'T'], ['Ctrl', 'Alt', 'Delete'], ['Ctrl', 'Shift', 'Meta', 'Delete'], ['Ctrl', 'Alt', 'Shift', 'Meta', 'F12']].map((keys) => ({ keys }))];
/** Xoay vòng để việc nào cũng lần lượt nằm ở cả sáu ô. */
const ROUNDS = JOBS.map((_, k) => SLOTS.map((slot) => JOBS[(k + slot) % JOBS.length]));
/** Sáu tên dài cùng một lúc, để nhìn ảnh. */
const LONGEST = [{ preset: 'switchApp' }, { preset: 'showDesktop' }, JOBS.at(-1), { preset: 'screenshot' }, JOBS.at(-3), { preset: 'volumeUp' }];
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
const HANDS = { move: posed('point'), open: handAt('index', 0), index: handAt('index', CLOSED_AT), middle: handAt('middle', CLOSED_AT), both: handAt('both', CLOSED_AT), burst: posed('burst'), scroll: posed('thumbUp'), victory: posed('victory'), four: posed('four') };

const live = (change = {}) => {
  const touch = change.touch ?? null;
  const phase = change.phase ?? (touch ? 'pressed' : 'move');
  return { phase, touch, act: null, hand: HANDS[touch ?? ({ move: 'move', scrolling: 'scroll', closing: 'victory' }[phase] ?? 'open')], control: { x: 0.6, y: 0.5 }, zone: null, sign: null, isAway: false, scroll: 0, wheel: null, picked: null, cursor: { x: 900, y: 1500 }, brightness: 0.5, metrics: null, ...change };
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
  hold: [running('on', 'active'), { phase: 'closing', sign: 'victory' }],
  apps: [running('on', 'active'), { act: 'burst', hand: HANDS.burst }],
  wheel: [running('on', 'active'), { phase: 'choosing', hand: HANDS.move, wheel: { ring: 'quick', lit: 4, pull: { x: -1, y: 0.4 }, isPressed: false } }],
  modes: [running('on', 'active'), { phase: 'choosing', hand: HANDS.four, wheel: { ring: 'modes', lit: null, pull: { x: 0, y: 0 }, isPressed: false } }],
  media: [running('on', 'active'), { phase: 'choosing', hand: HANDS.move, wheel: { ring: 'media', lit: 2, pull: { x: 1, y: 0 }, isPressed: false } }],
  pick: [running('on', 'active'), { phase: 'tracking', act: 'pick', picked: { ring: 'quick', slot: 4 } }],
  dark: [running('on', 'noHand'), { phase: 'idle', hand: null, control: null, brightness: 0.1 }],
  away: [running('on', 'active'), { phase: 'tracking', isAway: true }],
  paused: [running('paused', 'paused'), { phase: 'paused' }],
  calibrating: [running('calibrating', 'active'), { phase: 'paused' }],
  waiting: [failed('off', 'permissionRequired', 'off', 'portal.waiting', 'needsConsent')],
  refused: [failed('off', 'permissionRequired', 'off', 'portal.denied', 'needsConsent')],
  denied: [{ ...failed('on', 'permissionRequired', 'denied'), platform: { os: 'win32', release: '10.0.26100', session: null, desktop: null, version: '1.1.1', hasLens: false, hasSight: false } }],
  deniedOff: [{ ...failed('off', 'permissionRequired', 'denied'), platform: { os: 'darwin', release: '15.0', session: null, desktop: null, version: '1.1.1', hasLens: false, hasSight: false } }],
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
const NOTICES = { targetLost: 'HDMI-1', configReset: '/home/ban/.config/gesture-desktop-controller/config.json.hong-1798650000000', configUpgraded: '/home/ban/.config/gesture-desktop-controller/config.json.v5', wheelAdded: '/home/ban/.config/gesture-desktop-controller/config.json.v6', modesAdded: '/home/ban/.config/gesture-desktop-controller/config.json.v7', screenLocked: null, screenAccess: null, zoomShortcut: null, lensFailed: null };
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

/** Giữa ô thứ mấy của vòng trong trang sửa, theo toạ độ cửa sổ. */
const spotOf = (ui, slot) => ui.evaluate((n) => { const r = document.querySelector('.ring').getBoundingClientRect(); const a = ((240 + n * 60) * Math.PI) / 180; return { x: r.left + r.width * (0.5 + 0.325 * Math.cos(a)), y: r.top + r.height * (0.5 + 0.325 * Math.sin(a)) }; }, slot);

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
      const WANTED = { move: ['index', 'Di chuyển', 'Di chuyển'], rest: ['', 'Nghỉ', 'Con trỏ đứng yên'], away: ['', 'Nghỉ', 'Tay sát mặt, đang nghỉ'], index: ['thumb,index', 'Chuột trái', 'Bấm trái'], middle: ['thumb,middle', 'Chuột phải', 'Chuột phải'], hold: ['index,middle', 'Vòng chọn nhanh', 'Vòng chọn nhanh: giữ yên'], wheel: ['index', 'Vòng chọn nhanh', 'Vòng chọn nhanh'], modes: ['index', 'Đổi chế độ', 'Đổi chế độ'], media: ['index', 'Đổi chế độ', 'Media'], pick: ['', 'Nghỉ', 'Sao chép'], apps: ['index', 'Di chuyển', 'Chọn ứng dụng'], drag: ['thumb,index', 'Chuột trái', 'Đang kéo'], scroll: ['thumb', 'Cuộn trang', 'Đang cuộn'] };
      for (const [name, [tips, row, label]] of Object.entries(WANTED)) {
        await enter(window, name);
        const seen = [(await litTips(live(STATES[name][1]).hand)).join(), (await litRows()).join(), await ui.locator('.doing').textContent()];
        check(`${name}: đúng đầu ngón, đúng dòng, đúng tên việc`, JSON.stringify(seen) === JSON.stringify([tips, row, label]), seen);
        await pause(ui, 950);
      }
      const progress = () => ui.evaluate(() => { const [run] = document.querySelector('.hold')?.getAnimations() ?? []; return run ? { at: run.currentTime, of: run.effect.getTiming().duration } : null; });
      await stub('live', live({ act: 'left' }));
      await stub('live', live({ phase: 'closing', sign: 'victory' }));
      await pause(ui, 450);
      await stub('live', live({ phase: 'closing', sign: 'victory', cursor: { x: 1, y: 1 } }));
      await pause(ui, 100);
      const filled = await progress();
      check('giơ chữ V thì vạch chờ chạy một mạch đúng quãng phải giữ, kể cả ngay sau một cú bấm', filled?.of === HOLD_SHOWN_MS && filled.at >= Math.min(HOLD_SHOWN_MS, 450), filled);
      await stub('live', live({ phase: 'move', hand: HANDS.victory }));
      // Tên cú bấm ở trên còn nán lại gần một giây.
      await pause(ui, 500);
      check('ra việc rồi mà chưa hạ tay thì hết vạch chờ', (await progress()) === null && (await ui.locator('.doing').textContent()) === 'Di chuyển');
      await stub('live', live({ phase: 'closing', sign: 'victory' }));
      await pause(ui, 100);
      const again = await progress();
      check('giơ lại thì vạch chờ chạy lại từ đầu', again !== null && again.at < HOLD_SHOWN_MS, again);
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
      // Windows và macOS: cả hai tính năng đều ghi là bản thử, và phải tự bật.
      await stub('set', { platform: { os: 'darwin', session: null, desktop: null, release: '25.0', version: '1.5.0', hasLens: true, hasSight: true } });
      const { range } = saved();
      await config({ postures: [{ head: { x: 0.9, y: 0.5 }, range }, { head: { x: 1.4, y: 0.2 }, range }] });
      for (const language of LANGUAGES) {
        await config({ language });
        await pause(ui);
        const found = await flaws(ui);
        check(`máy Mac, cửa sổ nhỏ nhất, ${language}`, found.length === 0, found);
        await shot(`settings-mac-${language}`);
      }
      check('chưa chọn thì kính lúp đang tắt', saved().lens === null && await ui.getByRole('radiogroup', { name: 'Magnifier (beta)' }).getByText('Off').evaluate((text) => text.previousElementSibling.checked), saved().lens);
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
      check('chuột trái, di chuyển, cuộn và nghỉ không đổi được', (await ui.locator('.guide button').count()) === 4);

      const wheelSigns = () => ui.locator('.guide .victory .sign').count();
      check('chữ V mở vòng chọn nhanh thì hình có vòng sáu chấm', (await wheelSigns()) === 1);
      await ui.locator('.guide .victory').click({ position: { x: 30, y: 20 } });
      await pause(ui);
      check('bấm chỗ nào trên dòng cũng mở được: vòng chọn nhanh thì ra sáu ô để sửa, từ đó sang được trang đổi', (await ui.locator('.ring button').count()) === 6);
      await press('Đổi thao tác này');
      check('trang đổi đúng thao tác đó', (await ui.locator('.swap h2').textContent()) === 'Vòng chọn nhanh');
      await press(/^Đổi việc/);
      await ui.getByText('Cửa sổ', { exact: true }).click();
      await press('Chọn ứng dụng');
      await pause(ui);
      check('đổi việc là lưu ngay, về lại danh sách với tên mới, hai thao tác kia giữ nguyên', JSON.stringify(saved().gestures) === '{"middle":{"action":{"preset":"rightClick"},"takes":null},"burst":{"action":{"preset":"chooseApp"},"takes":null},"victory":{"action":{"preset":"chooseApp"},"takes":null},"four":{"action":{"preset":"modeWheel"},"takes":null}}' && (await names()) === 'Di chuyển,Chuột trái,Chuột phải,Cuộn trang,Chọn ứng dụng,Chọn ứng dụng,Đổi chế độ,Nghỉ', [saved().gestures, await names()]);

      check('chữ V đổi sang việc khác thì hình thôi có vòng', (await wheelSigns()) === 0);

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
      await config({ gestures: { ...usual, victory: { action: { preset: 'closeApp' }, takes: [OWN_SHAPES[0]] } } });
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
          for (const id of ['middle', 'burst', 'victory', 'four']) {
            await ui.locator(`.guide .${id} button`).click();
            await look(`${set}-${id}`);
            await ui.locator('.signs .foot button').first().click();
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
    name: 'hud', title: 'dấu cạnh con trỏ: đưa tay thì chỉ là một giọt nhỏ, có việc thì nở thành con dấu đọc được từ xa; không gì bị cắt, luôn sát con trỏ',
    async run({ overlay, check }) {
      const NAMES = { vi: ['Vòng chọn nhanh', 'Về ứng dụng trước đó'], en: ['Quick wheel', 'Previous app'] };
      const TROUBLES = ['cameraDisconnected', 'permissionRequired', 'error'];
      /** Cảnh, dạng phải hiện ra, và có chữ hay không. */
      const scenes = (language) => ({
        move: [{}, 'live'], still: [{ phase: 'tracking' }, 'still'], both: [{ phase: 'tracking', touch: 'both' }, 'still'],
        noHand: [{ status: 'noHand', phase: 'idle' }, 'empty'], paused: [{ status: 'paused', phase: 'paused' }, 'empty'],
        left: [{ phase: 'pressed', touch: 'index' }, 'live open'], drag: [{ phase: 'dragging', touch: 'index' }, 'live open'],
        right: [{ phase: 'pressed', touch: 'middle', action: { preset: 'rightClick' } }, 'ink open'],
        scroll: [{ phase: 'scrolling' }, 'ink open'], down: [{ phase: 'scrolling', scroll: 1 }, 'ink open'], up: [{ phase: 'scrolling', scroll: -1 }, 'ink open'],
        waiting: [{ phase: 'closing', action: { preset: 'quickWheel' }, name: NAMES[language][0], holdMs: HOLD_SHOWN_MS }, 'ink open waiting', NAMES[language][0]],
        own: [{ action: { preset: 'switchApp' }, name: NAMES[language][1] }, 'ink open', NAMES[language][1]],
        starting: [{ status: 'noHand', phase: 'idle', camera: 'starting' }, 'ink open', { vi: 'Đang mở camera', en: 'Opening the camera' }[language]],
        ...Object.fromEntries(TROUBLES.map((status) => [status, [{ status, phase: 'idle' }, 'alert open', true]])),
      });
      const viewOf = (language, change) => ({ type: 'hud', language, status: 'active', camera: 'running', touch: null, phase: 'move', act: null, scroll: 0, action: null, name: '', holdMs: null, ...change });
      const look = (page) => page.evaluate(() => {
        const hud = document.querySelector('.hud');
        const [seal, label] = ['.seal', 'span'].map((s) => hud.querySelector(s));
        const [box, text] = [seal, label].map((e) => e.getBoundingClientRect());
        const edge = (30 * innerHeight) / 116;
        const isWhole = [box, ...(text.width ? [text] : [])].every((r) => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight) && label.scrollWidth <= label.clientWidth + 1;
        return { form: hud.className.split(/\s+/).slice(1).filter(Boolean).join(' '), text: label.textContent, size: seal.offsetHeight, font: parseFloat(getComputedStyle(label).fontSize), isWhole, near: [hud.offsetLeft, innerWidth - hud.offsetLeft - hud.offsetWidth].map((gap) => Math.round(gap - edge)), hold: hud.querySelector('.hold').getAnimations()[0]?.effect.getTiming().duration ?? null };
      });
      for (const size of [[460, 116], [782, 197]]) for (const language of LANGUAGES) {
        for (const [name, [change, form, text = '']] of Object.entries(scenes(language))) {
          const page = await overlay(viewOf(language, change), size);
          await page.waitForSelector('.hud');
          await page.evaluate(() => { document.documentElement.style.background = '#c8cfd4'; });
          // Con dấu của cảnh trước còn nán lại một nhịp.
          await pause(page, 620);
          const seen = await look(page);
          const isRight = seen.form === form && (text === true ? seen.text.length > 3 : seen.text === text) && seen.isWhole && seen.near[0] === 0 && seen.hold === (change.holdMs ?? null) && (!form.includes('open') || (seen.size >= 55 && seen.font >= 28));
          check(`${name} ${language} ${size[0]} px`, isRight, seen);
          await page.screenshot({ path: join(SHOTS, `hud-${language}-${size[0]}-${name}.png`) });
        }
        await overlay(null, size);
      }
      const page = await overlay(viewOf('vi', { status: 'error' }), [460, 116]);
      await overlay({ type: 'side', isLeft: true, isAbove: true }, [460, 116]);
      await pause(page, 400);
      const flipped = await look(page);
      check('sát mép phải và mép dưới thì lật sang bên kia, vẫn sát con trỏ', flipped.near[1] === 0 && flipped.isWhole, flipped);
      await page.screenshot({ path: join(SHOTS, 'hud-vi-flipped.png') });
      await overlay({ type: 'side', isLeft: false, isAbove: false }, [460, 116]);

      const isOpen = async () => (await look(page)).form.includes('open');
      await overlay(viewOf('vi', {}), [460, 116]);
      await pause(page, 600);
      await overlay(viewOf('vi', { touch: 'index', phase: 'pressed', act: 'double' }), [460, 116]);
      await overlay(viewOf('vi', {}), [460, 116]);
      await pause(page, 60);
      const rings = await page.locator('.ripple').count();
      await pause(page, 140);
      const soon = await isOpen();
      await pause(page, 500);
      check('cú bấm chỉ dài một khung hình vẫn hiện con dấu đủ lâu để thấy, bấm đúp thì hai vòng loang, rồi tự thu lại và dọn sạch', rings === 2 && soon && !(await isOpen()) && (await page.locator('.ripple').count()) === 0, [rings, soon]);
      await overlay(viewOf('vi', { phase: 'choosing' }), [460, 116]);
      await pause(page, 200);
      const veils = await page.evaluate(() => [['.seal', '::before'], ['.drop']].map(([part, pseudo]) => Number(getComputedStyle(document.querySelector(part), pseudo).opacity)));
      check('nhìn xuyên qua được cả con dấu lẫn giọt nhỏ, để không che chữ của trang', veils.every(isVeiled), veils);
      check('vòng chọn nhanh đang mở thì dấu ẩn đi', (await page.evaluate(() => getComputedStyle(document.querySelector('.hud')).opacity)) === '0');
    },
  },
  {
    name: 'wheel', title: 'vòng chọn nhanh: tên việc nào ở ô nào cũng nằm gọn trong ô; ô đang chỉ thì sáng, lấy rồi thì đóng dấu',
    async run({ overlay, check }) {
      const IDLE = { ring: 'quick', lit: null, pull: { x: 0, y: 0 }, isPressed: false };
      const viewOf = (language, wheel, state = IDLE, picked = null) => ({ type: 'wheel', language, title: null, slots: wheel.map((action) => action && { job: action, name: actionName(action, language, 'linux'), isHeld: isCloseApp(action) }), wheel: state, picked: picked === null ? null : { ring: 'quick', slot: picked } });
      /** Vòng chế độ, rồi vòng việc của từng chế độ. */
      const modesOf = (language, state = {}, picked = null) => ({ type: 'wheel', language, title: null, slots: MODES.map((mode) => ({ job: mode, name: translate(language, `mode.${mode}`), isHeld: false })), wheel: { ...IDLE, ring: 'modes', ...state }, picked });
      const modeOf = (language, mode, state = {}, picked = null) => ({ ...viewOf(language, slotsOf(defaultConfig(), mode)), title: translate(language, `mode.${mode}`), wheel: state && { ...IDLE, ring: mode, ...state }, picked });
      const point = (slot) => { const a = ((240 + slot * 60) * Math.PI) / 180; return { x: Math.cos(a) * 1.1, y: Math.sin(a) * 1.1 }; };
      const lit = (slot, isPressed = false) => ({ ...IDLE, lit: slot, pull: point(slot), isPressed });

      /** Hình hay chữ nào thò ra khỏi ô của nó, hoặc bị cắt mất phần đuôi. */
      const spills = (page) => page.evaluate(async () => {
        await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null)));
        const box = document.querySelector('.wheel').getBoundingClientRect();
        const linesOf = (e) => { const range = document.createRange(); range.selectNodeContents(e); return [...range.getClientRects()]; };
        const name = [...document.querySelectorAll('.name strong, .name span')].filter((e) => { const r = linesOf(e); return r.some(({ left, right, top, bottom }) => [[left, top], [right, top], [left, bottom], [right, bottom]].some(([x, y]) => Math.hypot(x - box.left - box.width / 2, y - box.top - box.height / 2) > (box.width * 112) / 640)); });
        return [...name.map((e) => `giữa vòng: ${e.textContent}`), ...[...document.querySelectorAll('.wheel li')].flatMap((li) => {
          const face = document.querySelector(`.face[data-slot="${li.dataset.slot}"] path`);
          const label = li.querySelector('span');
          const rects = [...[...li.querySelectorAll('.icon')].map((icon) => icon.getBoundingClientRect()), ...linesOf(label)];
          const isInside = rects.flatMap((r) => [[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]]).every(([x, y]) => face.isPointInFill(new DOMPoint(((x - box.left) / box.width) * 640, ((y - box.top) / box.height) * 640)));
          return isInside && label.scrollHeight <= label.clientHeight + 2 ? [] : [`ô ${li.dataset.slot}: ${label.textContent}`];
        })];
      });
      for (const size of [440, 626, 860]) {
        const found = [];
        await overlay(null, [size, size]);
        const page = await overlay(viewOf('vi', USUAL, null), [size, size]);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        for (const language of LANGUAGES) for (const wheel of ROUNDS) {
          await overlay(viewOf(language, wheel, null), [size, size]);
          await overlay(viewOf(language, wheel), [size, size]);
          await page.waitForFunction((name) => document.querySelector('.wheel:not(.left) li span')?.textContent.replaceAll('\u200b', '') === name, actionName(wheel[0], language, 'linux'));
          found.push(...(await spills(page)));
        }
        check(`mọi tên việc vừa trong mọi ô, vòng ${size} px`, found.length === 0, [...new Set(found)]);
      }

      await overlay(null, [626, 626]);
      const page = await overlay(viewOf('vi', USUAL), [626, 626]);
      await page.evaluate(() => { document.documentElement.style.background = '#8f9a94'; });
      const state = () => page.evaluate(() => ({ lit: [...document.querySelectorAll('.wheel li.lit')].map((e) => e.textContent).join(), name: [...document.querySelectorAll('.name > *')].map((e) => e.textContent).join(' | '), classes: document.querySelector('.wheel').className.split(/\s+/).slice(1).filter(Boolean).join(' ') }));
      const play = async (view, ms, name) => { await overlay(view, [626, 626]); await pause(page, ms); await page.screenshot({ path: join(SHOTS, `wheel-${name}.png`) }); return state(); };
      const idle = await play(viewOf('vi', USUAL), 700, 'idle');
      check('mới mở thì chưa ô nào sáng, giữa vòng nói phải làm gì', idle.lit === '' && idle.name === 'Nhích ngón | hạ tay để thôi', idle);
      const veils = await page.evaluate(() => [getComputedStyle(document.querySelector('.wheel canvas')).opacity, getComputedStyle(document.querySelector('.wheel .hub')).fillOpacity].map(Number));
      const solid = await page.evaluate(() => [...document.querySelectorAll('.wheel li, .wheel .name')].every((e) => getComputedStyle(e).opacity === '1'));
      check('nhìn xuyên qua được cả vòng lẫn đĩa giữa, để không che chữ của trang; tên việc thì vẫn đặc', veils.every(isVeiled) && solid, [veils, solid]);
      for (const slot of SLOTS) {
        const seen = await play(viewOf('vi', USUAL, lit(slot)), 220, `lit-${slot}`);
        const name = actionName(USUAL[slot], 'vi', 'linux');
        check(`chỉ tới ô ${slot} thì đúng ô đó sáng, giữa vòng nói tên và cách lấy`, seen.lit === name && seen.name === `${name} | ${isCloseApp(USUAL[slot]) ? 'bấm rồi giữ' : 'bấm để chọn'}`, seen);
      }
      const closeSlot = USUAL.findIndex(isCloseApp);
      const held = await play(viewOf('vi', USUAL, lit(closeSlot, true)), 300, 'held');
      check('ô đóng ứng dụng thì bấm rồi phải giữ: có vạch chạy', held.classes === 'pressed held' && (await page.evaluate(() => document.querySelector('.wheel .hold').getAnimations().length)) === 1, held);
      await play(viewOf('vi', USUAL, lit(4)), 200, 'before-pick');
      const picked = await play(viewOf('vi', USUAL, null, 4), 150, 'picked');
      check('lấy một ô thì đóng dấu', picked.classes.includes('left picked') && (await page.locator('.stamp .icon').count()) === 1, picked);
      await play(viewOf('vi', [null, ...USUAL.slice(1)]), 700, 'with-empty');
      check('ô để trống thì không có nhãn', (await page.locator('.wheel:not(.left) li').count()) === 5);
      const dropped = await play(viewOf('vi', USUAL, null), 120, 'dropped');
      check('thôi thì vòng thu lại, không có dấu nào', (await page.locator('.wheel.dropped').count()) === 1 && (await page.locator('.wheel.dropped .stamp').count()) === 0, dropped);
      for (const language of LANGUAGES) {
        await play(viewOf(language, LONGEST, null), 400, 'gone');
        await play(viewOf(language, LONGEST), 900, `longest-${language}`);
      }
      await play(viewOf('vi', LONGEST, null), 400, 'gone');

      const opened = await play(modesOf('vi'), 900, 'modes');
      check('vòng chế độ: sáu chế độ, chưa sáng ô nào', opened.lit === '' && (await page.locator('.wheel:not(.left) li').count()) === MODES.length, opened);
      await play(modesOf('vi', { lit: 2, pull: point(2) }), 250, 'modes-lit');
      await overlay(modeOf('vi', 'media', {}, { ring: 'modes', slot: 2 }), [626, 626]);
      for (const ms of [60, 120, 180]) { await pause(page, 60); await page.screenshot({ path: join(SHOTS, `wheel-turn-${ms}.png`) }); }
      await pause(page, 900);
      const titleOf = () => page.evaluate(() => { const now = document.querySelector('.wheel:not(.left)'); return [now.querySelector('.name strong').textContent, now.querySelectorAll('.badge .icon').length, now.querySelectorAll('li').length].join(); });
      const badge = await page.evaluate(() => { const [hub, mark] = ['.hub', '.badge'].map((part) => document.querySelector(`.wheel:not(.left) ${part}`)); const [a, b] = [hub, mark].map((e) => e.getBoundingClientRect()); return { off: Math.round(a.left + a.width / 2 - b.left - b.width / 2), ink: getComputedStyle(mark, '::before').content }; });
      check('dấu của chế độ nằm giữa vòng, không dính kiểu của con dấu cạnh con trỏ', badge.off === 0 && badge.ink === 'none', badge);
      check('chọn Media thì vòng cũ đi hẳn, vòng mới mang tên và dấu của Media', (await titleOf()) === 'Media,1,6', await titleOf());
      await page.screenshot({ path: join(SHOTS, 'wheel-media.png') });
      await play(modeOf('vi', 'media', { lit: 1, pull: point(1), isPressed: true }, { ring: 'media', slot: 1 }), 120, 'media-volume');
      check('giữ ngón ở ô âm lượng: ô đó đỏ son, vòng vẫn mở', (await page.locator('.wheel.took:not(.left) li.lit').count()) === 1);
      await play(modeOf('vi', 'media', null, null), 150, 'media-done');
      for (const size of [440, 860]) for (const language of LANGUAGES) for (const mode of ['modes', ...MODES]) {
        await overlay(null, [size, size]);
        const shown = await overlay(mode === 'modes' ? modesOf(language) : modeOf(language, mode), [size, size]);
        await shown.emulateMedia({ reducedMotion: 'reduce' });
        await pause(shown, 60);
        const found = await spills(shown);
        check(`vòng ${mode} ${language} ${size} px: tên nào cũng nằm gọn`, found.length === 0, found);
      }
      await overlay(null, [626, 626]);
    },
  },
  {
    name: 'ring', title: 'trang sửa vòng chọn nhanh: tên việc nào ở ô nào cũng nằm gọn, bấm ô nào đổi đúng ô đó, để trống được, vừa một màn',
    async run({ ui, stub, config, saved, check, shot }) {
      const press = (name) => ui.getByRole('button', { name, exact: true }).click();
      /** Nút lùi ở chân trang. Ô "Quay lại" của trình duyệt cũng mang đúng tên đó. */
      const back = () => ui.locator('.foot button').first().click();
      const openEditor = async () => { await ui.locator('.guide .victory button').click(); await ui.waitForSelector('.ring button'); };
      /** Chỗ nào của chữ và hình mà bấm vào lại không trúng đúng ô của nó. Lệch 1 px ở góc khung chữ thì mắt không thấy. */
      const misses = () => ui.evaluate(() => [...document.querySelectorAll('.ring button')].flatMap((button) => {
        const label = button.querySelector('b');
        const range = document.createRange();
        range.selectNodeContents(label);
        const isMine = [...[...button.querySelectorAll('.icon')].map((icon) => icon.getBoundingClientRect()), ...range.getClientRects()].flatMap((r) => [[r.left + 1, r.top + 1], [r.right - 1, r.top + 1], [r.left + 1, r.bottom - 1], [r.right - 1, r.bottom - 1]]).every(([x, y]) => button.contains(document.elementFromPoint(x, y)));
        return isMine && label.scrollHeight <= label.clientHeight + 2 ? [] : [label.textContent];
      }));
      for (const size of SIZES) for (const language of LANGUAGES) {
        await stub('resize', ...size);
        await config({ language, wheel: USUAL });
        await openEditor();
        const found = [];
        for (const wheel of ROUNDS) {
          await config({ wheel });
          await ui.waitForFunction((name) => document.querySelector('.ring b').textContent.replaceAll('\u200b', '') === name, actionName(wheel[0], language, 'linux'));
          found.push(...(await misses()));
        }
        check(`trang sửa ${language} ${size[0]} px: mọi tên việc vừa trong mọi ô`, found.length === 0, [...new Set(found)]);
        await config({ wheel: LONGEST });
        await pause(ui);
        await shot(`wheel-edit-longest-${language}-${size[0]}`);
        await config({ wheel: [USUAL[0], null, ...USUAL.slice(2)] });
        await pause(ui);
        const broken = await flaws(ui);
        check(`trang sửa ${language} ${size[0]} px: vừa một màn, chỗ bấm to`, broken.length === 0, broken);
        await shot(`wheel-edit-${language}-${size[0]}`);
        await ui.mouse.move(...Object.values(await spotOf(ui, 0)));
        await pause(ui, 100);
        await shot(`wheel-edit-${language}-${size[0]}-hover`);
        await ui.mouse.click(...Object.values(await spotOf(ui, 3)));
        await pause(ui);
        const chooser = await flaws(ui);
        check(`chọn việc cho một ô ${language} ${size[0]} px`, chooser.length === 0, chooser);
        await shot(`wheel-pick-${language}-${size[0]}`);
        await back();
        await back();
      }

      await config({ language: 'vi', wheel: USUAL });
      for (const slot of SLOTS) {
        await openEditor();
        const { x, y } = await spotOf(ui, slot);
        await ui.mouse.click(x, y);
        check(`bấm giữa ô ${slot} thì chọn việc cho đúng ô đó`, (await ui.locator('.signs h2').textContent()) === 'Ô này làm việc gì?');
        await ui.getByText('Cửa sổ', { exact: true }).click();
        if (slot === 0) check('trong vòng không mở lại được chính vòng đó', (await ui.getByRole('button', { name: 'Vòng chọn nhanh', exact: true }).count()) === 0);
        await press('Chụp màn hình');
        await pause(ui, 80);
        const expected = USUAL.map((action, i) => (i === slot ? { preset: 'screenshot' } : action));
        check(`đổi ô ${slot} là lưu ngay, năm ô kia giữ nguyên`, JSON.stringify(saved().wheel) === JSON.stringify(expected), saved().wheel);
        await config({ wheel: USUAL });
        await back();
      }
      await openEditor();
      await ui.mouse.click(...Object.values(await spotOf(ui, 5)));
      await press('Để trống');
      await pause(ui, 80);
      check('để trống một ô', saved().wheel[5] === null && (await ui.locator('.ring .empty').textContent()) === 'Trống', saved().wheel);
      await ui.mouse.click(...Object.values(await spotOf(ui, 5)));
      check('ô đang trống thì chỉ có thêm, không có để trống lần nữa', (await ui.getByRole('button', { name: 'Để trống' }).count()) === 0);
      await back();
      await press('Đổi thao tác này');
      check('từ vòng sang được trang đổi việc và đổi thế tay của chữ V', (await ui.locator('.swap .way').count()) === 2);
      await back();
      await ui.locator('.guide .four button').click();
      await ui.waitForSelector('.ring button');
      for (const [slot, mode] of MODES.entries()) {
        await ui.mouse.click(...Object.values(await spotOf(ui, slot)));
        const title = await ui.locator('.ring p strong').textContent();
        check(`bấm chế độ ${mode} thì vào sáu ô của nó`, title === translate('vi', `mode.${mode}`), title);
        await ui.mouse.click(...Object.values(await spotOf(ui, 3)));
        await ui.getByText('Cửa sổ', { exact: true }).click();
        await press('Chụp màn hình');
        await pause(ui, 80);
        check(`đổi một ô của ${mode} thì chỉ ô đó đổi`, JSON.stringify(saved().modes[mode]) === JSON.stringify(slotsOf(defaultConfig(), mode).map((action, i) => (i === 3 ? { preset: 'screenshot' } : action))), saved().modes[mode]);
        await shot(`modes-edit-${mode}`);
        await back();
      }
      await shot('modes-edit');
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
