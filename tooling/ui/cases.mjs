// Các ca thử giao diện. Mỗi ca mở một cửa sổ mới với cấu hình mặc định; chạy bằng run.mjs.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { flaws, SHOTS } from './window.mjs';

const pause = (page, ms = 120) => page.waitForTimeout(ms);
/** Cỡ lúc mới mở, và cỡ nhỏ nhất kéo được. */
const SIZES = [[1120, 760], [900, 620]];
const LANGUAGES = ['vi', 'en'];

const cardOf = (ui, name) => ui.locator('.card', { has: ui.locator(`b:text-is("${name}")`) });
const optionsOf = (ui, name) => cardOf(ui, name).locator('option').allTextContents();
const doingOf = (ui, name) => cardOf(ui, name).locator('span').first().textContent();
/** Bấm vào mép trái của thẻ rồi chọn một việc, như người dùng. */
async function pick(ui, card, action) {
  await cardOf(ui, card).scrollIntoViewIfNeeded();
  await cardOf(ui, card).click({ position: { x: 30, y: 38 } });
  await pause(ui, 200);
  if (action) await ui.locator(`select:open option:text-is("${action}")`).click();
  await pause(ui);
}

const GLYPHS = JSON.parse(readFileSync(join(import.meta.dirname, '../../app/src/renderer/ui/glyphs.json'), 'utf8'));
const LANDMARKS = { thumb: [4], index: [8], middle: [12], ring: [16], pinky: [20], knuckle: [5], palm: [0, 5, 9, 13, 17] };
/** Bàn tay đặt giữa khung hình, toạ độ đã lật gương như người dùng thấy. */
const onScreen = ([x, y]) => ({ x: 0.52 + (x / 48) * 0.24, y: 0.3 + (y / 48) * 0.427 });
const time = (ms, p95) => ({ ms, p95 });
const live = (change = {}) => ({
  phase: 'moving', label: 'Point', confidence: 0.93, hold: 0, side: 'Right', control: { x: 0.6, y: 0.5 }, cursor: { x: 900, y: 1500 }, brightness: 0.5, commands: [],
  hand: GLYPHS.Open_Palm.map(onScreen).map((p) => ({ x: 1 - p.x, y: p.y, z: 0 })), zone: [{ x: 0.44, y: 0.27 }, { x: 0.77, y: 0.23 }, { x: 0.79, y: 0.58 }, { x: 0.46, y: 0.62 }],
  metrics: { fps: 29.7, latencyMs: 38.4, latencyP95: 55.2, cpuPercent: 12, memoryMb: 400, engines: { vision: time(14.62, 21.3), gesture: time(0.24, 0.61), pointer: time(0.08, 0.2), action: time(0.03, 0.1), device: time(0.41, 1.9) } },
  ...change,
});
const CAMERA = { status: 'running', label: null, width: 1280, height: 720, fps: 30, devices: [], detail: null };
const RUNNING = { mode: 'on', status: 'active', targetId: 'laptop', camera: CAMERA };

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
const sceneOf = (language, scene, stopWith = ['Open_Palm']) => ({ type: 'calibration', language, point: 'thumb', stopWith, ...SCENES[scene] });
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
    name: 'layout', title: 'mọi chế độ, hai ngôn ngữ, hai cỡ cửa sổ: chỗ bấm to, không chữ nào bị cắt, không gì đè nhau',
    async run({ ui, stub, config, check, shot }) {
      for (const size of SIZES) {
        await stub('resize', ...size);
        for (const language of LANGUAGES) for (const profileId of ['airMouse', 'presentation', 'media', 'custom']) {
          await config({ language, profileId });
          await pause(ui);
          const found = await flaws(ui);
          check(`${profileId} ${language} ${size[0]} px`, found.length === 0, found);
          await shot(`layout-${profileId}-${language}-${size[0]}`, { fullPage: true });
        }
      }
    },
  },
  {
    name: 'assign', title: 'gán việc cho cử chỉ bằng vài cú bấm: lưu ngay, ghi được phím tắt, nói rõ khi vướng, về mặc định được',
    async run({ ui, stub, config, profile, check, shot }) {
      const of = (...trigger) => profile().mappings.find((m) => m.trigger.join() === trigger.join());
      for (const size of SIZES) for (const [language, card] of [['vi', 'Ngón cái chạm giữa'], ['en', 'Thumb to middle']]) {
        await stub('resize', ...size);
        await config({ language });
        await pick(ui, card);
        const hidden = await ui.evaluate(() => [...document.querySelectorAll('select:open option')].filter((o) => { const r = o.getBoundingClientRect(); return r.height < 44 || r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth || o.scrollWidth > o.clientWidth + 1; }).map((o) => o.textContent));
        check(`danh sách việc ${language} ${size[0]} px thấy hết một lượt, hàng nào cũng dễ bấm`, hidden.length === 0, hidden);
        await shot(`choices-${language}-${size[0]}`);
        await ui.keyboard.press('Escape');
      }
      await stub('resize', ...SIZES[0]);
      await config({ language: 'vi' });

      await pick(ui, 'Ngón cái chạm giữa', 'Sao chép');
      check('đổi việc thì ghi ra đĩa ngay, giữ nguyên id', of('Finger_Middle').id === 'right' && of('Finger_Middle').action.keys === 'Ctrl+C', of('Finger_Middle'));
      check('thẻ hiện việc mới', (await doingOf(ui, 'Ngón cái chạm giữa')) === 'Sao chép');
      await pick(ui, 'Cái, trỏ và út', 'Tăng âm lượng');
      check('cử chỉ chưa có việc thì gán được', of('ILoveYou')?.enabled && of('ILoveYou').action.key === 'volumeUp', of('ILoveYou'));
      await pick(ui, 'Ngón cái chạm út', 'Không làm gì');
      check('chọn Không làm gì thì tắt', of('Finger_Pinky').enabled === false);
      const swipe = await optionsOf(ui, 'Vuốt lên');
      check('vuốt không có lúc nhả, nên không mời gán kéo chuột hay đổi ứng dụng', swipe.includes('Cuộn lên') && !swipe.includes('Chuột trái, kéo thả') && !swipe.includes('Đổi ứng dụng'), swipe);

      await pick(ui, 'Ngón cái lên', 'Ghi phím tắt khác…');
      await ui.keyboard.press('Control+BracketLeft');
      check('phím app không gửi được thì báo và chờ phím khác', (await ui.locator('.recorder').inputValue()) === 'Chưa dùng được phím này');
      await ui.keyboard.press('Control+Shift+K');
      await pause(ui);
      check('ghi được phím tắt', of('Thumb_Up').enabled && of('Thumb_Up').action.keys === 'Ctrl+Shift+K' && (await doingOf(ui, 'Ngón cái lên')) === 'Phím Ctrl+Shift+K', of('Thumb_Up'));
      await pick(ui, 'Ngón cái lên', 'Ghi phím tắt khác…');
      await ui.keyboard.press('Escape');
      await pause(ui);
      check('Esc thì thôi, giữ việc cũ', (await ui.locator('.recorder').count()) === 0 && of('Thumb_Up').action.keys === 'Ctrl+Shift+K');

      await config({ profileId: 'custom' });
      await pause(ui);
      check('cử chỉ đang nằm trong chuỗi thì nói rõ chuỗi nào', (await optionsOf(ui, 'Nắm tay')).join() === 'Không làm gì' && (await cardOf(ui, 'Nắm tay').textContent()).includes('“Nắm tay + Vuốt sang trái”'));
      await pick(ui, 'Nắm tay + Vuốt sang trái', 'Không làm gì');
      await pick(ui, 'Nắm tay', 'Tắt tiếng');
      check('tắt chuỗi rồi thì gán riêng được', of('Closed_Fist')?.action.key === 'mute', of('Closed_Fist'));
      const reset = ui.locator('.mode button');
      await reset.click();
      check('Về mặc định hỏi lại trước đã', of('Closed_Fist')?.action.key === 'mute' && (await reset.textContent()) !== 'Về mặc định');
      await reset.click();
      await pause(ui);
      check('bấm lần nữa thì trả lại bộ cử chỉ mặc định', !of('Closed_Fist') && of('Closed_Fist', 'Swipe_Left').enabled);
    },
  },
  {
    name: 'pointer', title: 'chọn điểm dẫn con trỏ, chỉnh bằng nút cộng trừ, bỏ hiệu chỉnh tới khi về quãng chung',
    async run({ ui, stub, config, profile, saved, check, shot }) {
      for (const [point, name] of [['index', 'đầu ngón trỏ'], ['palm', 'tâm bàn tay'], ['knuckle', 'gốc ngón trỏ'], ['pinky', 'đầu ngón út']]) {
        await ui.locator(`.picker .${point}`).click();
        await pause(ui);
        check(`theo ${name}: lưu ngay, lời văn đổi theo`, profile().pointer.point === point && (await ui.locator('.card.fixed span').textContent()) === `Con trỏ đi theo ${name}`);
      }
      await ui.keyboard.press('ArrowRight');
      await pause(ui);
      check('phím mũi tên cũng chuyển điểm được', profile().pointer.point === 'knuckle', profile().pointer.point);
      for (const button of ['Tăng Tốc độ', 'Tăng Tốc độ', 'Giảm Tốc độ']) await ui.getByRole('button', { name: button, exact: true }).click();
      await pause(ui);
      check('cộng, cộng, trừ: 1.0 thành 1.2', profile().pointer.sensitivity === 1.2, profile().pointer.sensitivity);
      const reach = { right: { x: 2, y: 0 }, down: { x: 0, y: 1.4 }, rest: { x: 0.5, y: 0.5 }, createdAt: '2026-12-30T12:00:00.000Z' };
      await config({ calibrations: ['thumb', 'palm'].map((point) => ({ point, ...reach })) });
      await ui.locator('.picker .palm').click();
      await pause(ui);
      await shot('pointer', { fullPage: true });
      check('điểm đã hiệu chỉnh có dấu tích', (await ui.locator('.picker span').allTextContents()).filter((s) => s.includes('✓')).join() === 'Tâm tay ✓,Cái ✓');
      const source = () => ui.locator('.reach p').first().textContent();
      const clear = async () => { await ui.getByRole('button', { name: 'Bỏ hiệu chỉnh' }).click(); await pause(ui); };
      await clear();
      check('bỏ của tâm bàn tay thì suy từ ngón cái, và nói rõ như vậy', saved().calibrations.map((c) => c.point).join() === 'thumb' && (await source()) === 'Đang suy từ lần hiệu chỉnh ở đầu ngón cái.', await source());
      const borrowed = [];
      for (const size of SIZES) for (const language of LANGUAGES) {
        await stub('resize', ...size);
        await config({ language });
        await pause(ui);
        borrowed.push(...(await flaws(ui)));
        await shot(`borrowed-${language}-${size[0]}`, { fullPage: true });
      }
      check('lúc đang suy từ điểm khác, chữ vẫn vừa chỗ', borrowed.length === 0, borrowed);
      await config({ language: 'vi' });
      await pause(ui);
      await clear();
      check('bỏ lần nữa là về quãng chung, không phải đổi điểm dẫn', saved().calibrations.length === 0 && profile().pointer.point === 'palm' && (await source()) === 'Đang dùng tầm tay chung cho mọi người.', await source());
      await ui.getByRole('button', { name: 'Hiệu chỉnh tầm tay' }).click();
      await stub('set', { mode: 'calibrating', status: 'active' });
      await pause(ui);
      await ui.locator('.reach .main').click();
      const asked = (await stub('calls')).filter(([method]) => method === 'control').map(([, action]) => action);
      check('nút hiệu chỉnh, rồi nút để sau, gọi đúng lệnh', asked.join() === 'calibrate,cancelCalibration', asked);
    },
  },
  {
    name: 'live', title: 'lúc đang chạy: điểm dẫn và vùng tay trên hình camera, thẻ sáng theo cử chỉ, số đo từng engine, mọi trạng thái đều có lời',
    async run({ ui, stub, config, check, shot }) {
      const show = async (change) => { await stub('live', live(change)); await pause(ui, 80); };
      const colorAt = ({ x, y }) => ui.evaluate((at) => { const c = document.querySelector('canvas'); return [...c.getContext('2d').getImageData(Math.round(at.x * c.width), Math.round(at.y * c.height), 1, 1).data]; }, { x, y });
      const isOrange = ([r, g, b, a]) => a > 240 && r > 240 && Math.abs(g - 122) < 14 && Math.abs(b - 69) < 14;
      const centre = (point) => { const spots = LANDMARKS[point].map((i) => onScreen(GLYPHS.Open_Palm[i])); return { x: spots.reduce((s, p) => s + p.x, 0) / spots.length, y: spots.reduce((s, p) => s + p.y, 0) / spots.length }; };
      await stub('set', RUNNING);
      await ui.waitForSelector('canvas:not([hidden])');
      for (const point of Object.keys(LANDMARKS)) {
        await ui.locator(`.picker .${point}`).click();
        await show();
        const orange = [];
        for (const other of Object.keys(LANDMARKS)) if (isOrange(await colorAt(centre(other)))) orange.push(other);
        check(`hình camera chỉ tô cam ${point}`, orange.join() === point, orange);
      }
      const [inside, outside] = [await colorAt({ x: 0.5, y: 0.35 }), await colorAt({ x: 0.2, y: 0.35 })];
      check('vùng tay phủ cam nhạt, ngoài vùng thì trong suốt', inside[3] > 25 && inside[3] < 70 && outside[3] === 0, [inside, outside]);
      await ui.locator('summary').click();
      await ui.waitForSelector('.engines');
      await show();
      const slowest = () => ui.locator('.engines .slowest').innerText();
      check('đủ năm engine và dòng tổng, chỉ ra engine tốn nhất', (await ui.locator('.engines tbody tr').count()) === 6 && (await slowest()).startsWith('Nhìn bàn tay'), await slowest());
      for (const size of SIZES) for (const language of LANGUAGES) {
        await stub('resize', ...size);
        await config({ language });
        await show({ label: 'Finger_Ring', phase: 'switching', hold: 0.4 });
        const found = await flaws(ui);
        check(`đang chạy ${language} ${size[0]} px, mở cả bảng số đo`, found.length === 0, found);
        await shot(`live-${language}-${size[0]}`, { fullPage: true });
      }
      await config({ language: 'vi' });
      for (const [label, name] of [['Finger_Index', 'Ngón cái chạm trỏ'], ['Swipe_Left', 'Vuốt sang trái'], ['Point', 'Thả lỏng bàn tay']]) {
        await show({ label });
        const lit = await ui.locator('.card.active b').allTextContents();
        check(`${label} thì đúng thẻ đó sáng`, lit.join() === name, lit);
      }
      const STATES = [['calibrating', 'active'], ['test', 'active'], ['paused', 'paused'], ['on', 'noHand'], ['on', 'cameraDisconnected', 'lost'], ['off', 'permissionRequired', 'denied'], ['off', 'error', 'error', 'engine.crashed'], ['off', 'ready', 'off']];
      for (const [mode, status, camera = 'running', detail = null] of STATES) {
        await stub('set', { mode, status, camera: { ...CAMERA, status: camera, detail } });
        await pause(ui);
        const [title, hint] = [await ui.locator('h1').textContent(), await ui.locator('.status p').textContent()];
        const found = await flaws(ui);
        check(`trạng thái ${mode}/${status} có lời dễ hiểu và không vỡ`, title && hint && !/\w\.\w/.test(title + hint) && found.length === 0, [title, hint, ...found]);
      }
      check('dừng lại thì không thẻ nào còn sáng', (await ui.locator('.card.active').count()) === 0);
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
      page = await overlay(sceneOf('vi', 'resting', ['Closed_Fist', 'Swipe_Left']), [1920, 1200]);
      await page.waitForSelector('.stage');
      check('chỉ đúng cử chỉ người dùng đang gán để dừng', (await page.locator('footer p').textContent()) === 'Muốn thôi: Nắm tay + Vuốt sang trái');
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
