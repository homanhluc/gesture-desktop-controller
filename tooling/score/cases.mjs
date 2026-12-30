// Xem tận mắt từng ca hai bản phản ứng khác nhau: ảnh gom nhiều ca để lướt, bảng số từng khung hình để soi một ca.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { readHand } from './hand.mjs';

/** Hai bản ra cùng một việc lệch nhau dưới mức này thì là cùng một cú. */
const SAME_MS = 200;
const AROUND = { before: 700, after: 500 };
/** Nhiều hơn thì chia sang ảnh khác, để từng ô còn đọc được. */
const PER_SHEET = 40;
const AXIS = { from: 0, to: 1.2, mark: 0.22, name: 'cách ngón', note: '0,22 là đã chạm hẳn' };

export const matches = (event, events) => events.some((e) => e.act === event.act && Math.abs(e.t - event.t) <= SAME_MS);
const clock = (seconds) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;
const describe = ({ result, got }) => (result === 'nhầm' ? `nhầm ${got}` : result);

/** Cảnh tay ảo này ra sai việc. */
export const sceneCases = (touch, { now, base }) => now.scenes.flatMap((scene, i) => (scene.touch !== touch || scene.result === 'đúng' ? [] : [{
  title: `tay ảo chậm ×${scene.slower}, ${scene.rate} fps: ${describe(scene)}${base ? ` (mốc: ${describe(base.scenes[i])})` : ''}`,
  at: scene.actsAt, frames: scene.frames, now: scene.steps, base: base?.scenes[i].steps,
}]));

/** Những cú trên bản ghi mà hai bản khác nhau. Chưa có gì khác thì là mọi cú, để xem trước khi sửa. */
export function actCases(act, runs, { now, base }) {
  const real = runs.map((run, i) => {
    const [mine, theirs] = [now, base].map((side) => side?.real.events[i].filter((e) => e.act === act) ?? []);
    const second = (t) => run.frames.find((f) => f.t === t).s;
    const of = (events, title) => events.map((e) => ({ title: `${run.name} ${clock(second(e.t))} ${title}`, at: e.t, frames: run.frames, now: now.real.steps[i], base: base?.real.steps[i] }));
    const changed = base ? [...of(theirs.filter((e) => !matches(e, mine)), 'mất'), ...of(mine.filter((e) => !matches(e, theirs)), 'thêm')] : [];
    return { every: of(mine, ''), changed: changed.sort((x, y) => x.at - y.at) };
  });
  const changed = real.flatMap((run) => run.changed);
  return changed.length > 0 ? changed : real.flatMap((run) => run.every);
}

const isNear = (t, at) => t >= at - AROUND.before && t <= at + AROUND.after;
const numbers = (values) => values.slice(0, 2).map((v) => v.toFixed(2).padStart(6)).join('');

/** Từng khung hình quanh một ca: ngón cách ngón cái bao xa, duỗi bao nhiêu, và mỗi bản đang làm gì. */
export function printCase({ title, at, frames, now, base }) {
  console.log(`${title}\n        cách ngón cái    độ duỗi\n    ms    trỏ  giữa      trỏ  giữa   ${base ? 'mốc         ' : ''}nay         việc`);
  frames.forEach((frame, i) => {
    if (!isNear(frame.t, at)) return;
    const hand = readHand(frame);
    console.log(`${String(Math.round(frame.t - at)).padStart(6)}  ${(hand ? `${numbers(hand.gaps)}   ${numbers(hand.reaches)}` : '(không thấy tay)').padEnd(27)}   ${base ? base[i].phase.padEnd(12) : ''}${now[i].phase.padEnd(12)}${now[i].acts.join(' ')}`);
  });
}

/** Các đoạn liền nhau cùng một phase. */
const spansOf = (steps, at) => steps.filter((s) => isNear(s.t, at)).reduce((spans, { t, phase }) => {
  const last = spans.at(-1);
  return last?.phase === phase ? [...spans.slice(0, -1), { ...last, to: t - at }] : [...spans, { phase, from: t - at, to: t - at }];
}, []);

/** Vẽ các ca ra một hay nhiều ảnh `<folder>/<name>-1.png`, trả về đường dẫn các ảnh. */
export function drawSheets(cases, folder, name) {
  mkdirSync(folder, { recursive: true });
  const cells = cases.map(({ title, at, frames, now, base }, i) => ({
    title: `${i + 1}. ${title}`, now: spansOf(now, at), base: base ? spansOf(base, at) : [],
    path: frames.filter((f) => isNear(f.t, at) && f.hands.length > 0).map((f) => ({ t: f.t - at, values: readHand(f).gaps })),
  }));
  return Array.from({ length: Math.ceil(cells.length / PER_SHEET) }, (_, n) => {
    const file = join(folder, `${name}-${n + 1}.png`);
    const input = JSON.stringify({ ...AROUND, axis: AXIS, cells: cells.slice(n * PER_SHEET, (n + 1) * PER_SHEET) });
    const done = spawnSync('python3', [join(import.meta.dirname, 'sheet.py'), file], { input, encoding: 'utf8' });
    if (done.status !== 0) throw new Error(`không vẽ được ảnh (cần python3 và Pillow): ${done.stderr || done.error?.message}`);
    return file;
  });
}
