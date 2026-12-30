// Xem tận mắt từng ca hai bản phản ứng khác nhau: ảnh gom nhiều ca để lướt, bảng số từng khung hình để soi một ca.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

/** Hai bản nhận cùng một cử chỉ lệch nhau dưới mức này thì là cùng một cú. */
const SAME_MS = 200;
const AROUND = { before: 700, after: 500 };
/** Nhiều hơn thì chia sang ảnh khác, để từng ô còn đọc được. */
const PER_SHEET = 40;

export const matches = (event, events) => events.some((e) => e.gesture === event.gesture && Math.abs(e.t - event.t) <= SAME_MS);
const clock = (ms) => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(1).padStart(4, '0')}`;

const describe = ({ result, events }) => (result === 'nhầm' ? `nhầm ${events.map((e) => e.gesture).join(' + ')}` : result);

/** Tay ảo làm sai cử chỉ này, rồi tới những cú trên recordings mà hai bản khác nhau. Chưa có gì khác thì là mọi cú, để xem trước khi sửa. */
export function casesOf(gesture, runs, { now, base }) {
  const wrong = now.touches.flatMap((touch, i) => (touch.want !== gesture || touch.result === 'đúng' ? [] : [{
    title: `tay ảo góc ${touch.view}, chậm ×${touch.slower}, ${touch.rate} fps: ${describe(touch)}${base ? ` (mốc: ${describe(base.touches[i])})` : ''}`,
    at: touch.contactAt, frames: touch.frames, now: touch.steps, base: base?.touches[i].steps,
  }]));
  const real = runs.map((run, i) => {
    const [mine, theirs] = [now, base].map((side) => side?.parts[i].events.filter((e) => e.gesture === gesture) ?? []);
    const of = (events, title) => events.map((e) => ({ title: `${run.name} ${clock(e.t)} ${title}`, at: e.t, frames: run.frames, now: now.parts[i].steps, base: base?.parts[i].steps }));
    const changed = base ? [...of(theirs.filter((e) => !matches(e, mine)), 'mất'), ...of(mine.filter((e) => !matches(e, theirs)), 'thêm')] : [];
    return { every: of(mine, base ? 'như mốc' : ''), changed: changed.sort((x, y) => x.at - y.at) };
  });
  const changed = real.flatMap((run) => run.changed);
  return [...wrong, ...(changed.length > 0 ? changed : real.flatMap((run) => run.every))];
}

const isNear = (t, at) => t >= at - AROUND.before && t <= at + AROUND.after;
const nameOf = (c) => (c.type === 'button' ? `${c.button}${c.isDown ? '↓' : '↑'}` : c.type === 'switchApp' ? c.step : (c.keys ?? c.key ?? c.type));
const numbers = (values) => values.map((v) => v.toFixed(2).padStart(5)).join('');

/** Từng khung hình quanh một ca: ngón cách ngón cái bao xa, duỗi bao nhiêu, và mỗi bản đang làm gì. */
export function printCase({ title, at, frames, now, base }, readHand) {
  console.log(`${title}\n        cách ngón cái          độ duỗi\n    ms   trỏ giữa áp út  út    trỏ giữa áp út  út      ${base ? 'mốc         ' : ''}nay         lệnh`);
  frames.forEach((frame, i) => {
    if (!isNear(frame.t, at)) return;
    const hand = readHand(frame);
    const sent = now[i].commands.filter((c) => c.type !== 'move').map(nameOf).join(' ');
    console.log(`${String(Math.round(frame.t - at)).padStart(6)}  ${hand ? `${numbers(hand.gaps)}   ${numbers(hand.reaches)}` : '(không thấy tay)'.padEnd(43)}     ${base ? base[i].view.phase.padEnd(12) : ''}${now[i].view.phase.padEnd(12)}${sent}`);
  });
}

/** Các đoạn liền nhau cùng một phase. */
const spansOf = (steps, at) => steps.filter((s) => isNear(s.t, at)).reduce((spans, { t, view: { phase } }) => {
  const last = spans.at(-1);
  return last?.phase === phase ? [...spans.slice(0, -1), { ...last, to: t - at }] : [...spans, { phase, from: t - at, to: t - at }];
}, []);

/** Vẽ các ca ra một hay nhiều ảnh `<folder>/<name>-1.png`, trả về đường dẫn các ảnh. */
export function drawSheets(cases, folder, name, readHand) {
  mkdirSync(folder, { recursive: true });
  const cells = cases.map(({ title, at, frames, now, base }, i) => ({
    title: `${i + 1}. ${title}`, now: spansOf(now, at), base: base ? spansOf(base, at) : [],
    path: frames.filter((f) => isNear(f.t, at) && f.hands.length > 0).map((f) => ({ t: f.t - at, gaps: readHand(f).gaps })),
  }));
  return Array.from({ length: Math.ceil(cells.length / PER_SHEET) }, (_, n) => {
    const file = join(folder, `${name}-${n + 1}.png`);
    const input = JSON.stringify({ ...AROUND, cells: cells.slice(n * PER_SHEET, (n + 1) * PER_SHEET) });
    const drawn = spawnSync('python3', [join(import.meta.dirname, 'sheet.py'), file], { input, encoding: 'utf8' });
    if (drawn.status !== 0) throw new Error(`không vẽ được ảnh (cần python3 và Pillow): ${drawn.stderr || drawn.error?.message}`);
    return file;
  });
}
