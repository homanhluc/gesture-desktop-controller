// Phá từng cảnh tay ảo như webcam và model vẫn phá: hụt khung hình, thoáng không thấy tay, đọc nhầm tay trái phải, điểm rung. Đếm cú ra nhầm việc và cú bị sót.
//   node tooling/stress.mjs                     # khoảng 20 giây
//   node tooling/stress.mjs --show nhầm         # từng cú, cú kéo xa nhất ở trên
//   node tooling/stress.mjs --base <app/src cũ> # so với bản khác
import { availableParallelism } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { EXPECTED, isFair } from './score/acts.mjs';
import { loadEngine, mirrored, readActs } from './score/replay.mjs';

const SOURCE = join(import.meta.dirname, '../app/src');
/** Kéo quá chừng này là đã dời thứ gì đó đi, không còn là cú bấm lệch. */
const DRAG_PX = 24;
/** Rung thêm cho mỗi điểm, theo chiều rộng khung hình: gấp đôi mức rung của webcam lúc tay để yên. */
const NOISE = 0.002;

/** Số ngẫu nhiên cố định theo hạt giống, để lần nào chạy cũng ra đúng những ca đó. */
const randomOf = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const gone = (frame) => ({ ...frame, hands: [] });
const flipped = (frame) => ({ ...frame, hands: frame.hands.map((h) => ({ ...h, side: h.side === 'Left' ? 'Right' : 'Left' })) });
const shaken = (frame, random) => ({ ...frame, hands: frame.hands.map((h) => ({ ...h, landmarks: h.landmarks.map((p) => ({ x: p.x + (random() - 0.5) * 2 * NOISE, y: p.y + (random() - 0.5) * 2 * NOISE, z: p.z })) })) });
/** Phá ở khung thứ i thì mọi thứ trước đó vẫn y nguyên, nên chỉ phải chạy lại từ `same` trở đi. */
const each = (frames, of) => frames.map((_, i) => ({ at: i, same: i, frames: of(i) }));
/** Mỗi kiểu phá trả về mọi biến thể của một cảnh. */
const HARMS = {
  'nguyên vẹn': (frames) => [{ at: 0, frames }],
  'mất 1 khung hình': (frames) => each(frames, (i) => frames.toSpliced(i, 1)),
  'mất 2 khung hình liền': (frames) => each(frames, (i) => frames.toSpliced(i, 2)),
  'không thấy tay 1 khung hình': (frames) => each(frames, (i) => frames.with(i, gone(frames[i]))),
  'nhầm tay trái phải 1 khung hình': (frames) => each(frames, (i) => frames.with(i, flipped(frames[i]))),
  'mất đều 1 trong 5': (frames) => [0, 1, 2, 3, 4].map((k) => ({ at: k, frames: frames.filter((_, i) => i % 5 !== k) })),
  'điểm rung gấp đôi': (frames) => [1, 2, 3, 4, 5].map((seed) => { const random = randomOf(seed); return { at: seed, frames: frames.map((f) => shaken(f, random)) }; }),
};

/** Tay trái là ảnh lật của tay phải, và engine đối xứng: hai kiểu này đủ cho thấy điều đó. */
const BOTH_HANDS = ['nguyên vẹn', 'mất đều 1 trong 5'];

/** Lúc chuột trái bị giữ thì con trỏ đã đi xa nhất bao nhiêu, và cuối cảnh có còn giữ gì không. */
function draggedBy(steps) {
  let [from, at, farthest, isDown] = [null, null, 0, false];
  for (const { commands } of steps) for (const c of commands) {
    if (c.type === 'move') at = c.at;
    if (c.type === 'button' && c.button === 'left') [isDown, from] = [c.isDown, at];
    if (isDown && from && at) farthest = Math.max(farthest, Math.hypot(at.x - from.x, at.y - from.y));
  }
  return { farthest, isStuck: isDown };
}

/** Chạy phần việc của một luồng. */
async function work({ src, part, parts }) {
  const { play, unpackHand } = await loadEngine(src);
  const scenes = readActs(unpackHand).filter((s) => isFair(s) && s.slower === 1).flatMap((s) => [{ ...s, hand: 'phải' }, { ...s, hand: 'trái', frames: s.frames.map(mirrored) }]).filter((_, i) => i % parts === part);
  return scenes.flatMap(({ touch, view, rate, hand, frames }) => {
    const intact = play(frames, { isKept: true });
    return Object.entries(HARMS).filter(([harm]) => hand === 'phải' || BOTH_HANDS.includes(harm)).flatMap(([harm, of]) => of(frames).map(({ at, same = 0, frames: harmed }) => {
      const steps = [...intact.slice(0, same), ...play(harmed.slice(same), same > 0 ? { from: intact[same - 1].after } : {})];
      const got = steps.flatMap((s) => s.acts).join(' ');
      const { farthest, isStuck } = draggedBy(steps);
      return { touch, view, rate, hand, harm, at, got, farthest, isStuck, result: got === EXPECTED[touch] && farthest < DRAG_PX ? 'đúng' : got === '' ? 'sót' : 'nhầm' };
    }));
  });
}

async function measure(src) {
  const parts = Math.max(1, availableParallelism() - 4);
  const lists = await Promise.all(Array.from({ length: parts }, (_, part) => new Promise((done, fail) => {
    const worker = new Worker(import.meta.filename, { workerData: { src, part, parts } });
    worker.once('message', done).once('error', fail);
  })));
  return lists.flat();
}

const tally = (list) => ({ n: list.length, wrong: list.filter((r) => r.result === 'nhầm').length, missed: list.filter((r) => r.result === 'sót').length, dragged: list.filter((r) => r.farthest >= DRAG_PX).length, stuck: list.filter((r) => r.isStuck).length });
const COLUMNS = ['n', 'wrong', 'missed', 'dragged', 'stuck'];
function printTable(title, now, base, keyOf) {
  console.log(`\n${title.padEnd(36)}${['số ca', 'nhầm', 'sót', 'kéo nhầm', 'kẹt nút'].map((c) => c.padStart(base ? 14 : 10)).join('')}`);
  for (const key of new Set(now.map(keyOf))) {
    const [mine, theirs] = [now, base].map((list) => list && tally(list.filter((r) => keyOf(r) === key)));
    console.log(`${key.padEnd(36)}${COLUMNS.map((c) => (theirs && c !== 'n' ? `${theirs[c]} → ${mine[c]}` : String(mine[c])).padStart(base ? 14 : 10)).join('')}`);
  }
}

async function main() {
  const { values } = parseArgs({ options: { show: { type: 'string' }, base: { type: 'string' } } });
  const [now, base] = [await measure(SOURCE), values.base ? await measure(resolve(values.base)) : null];
  if (values.show) return now.filter((r) => r.result === values.show).sort((a, b) => b.farthest - a.farthest).forEach((r) => console.log(`${r.touch} góc ${r.view}, ${r.rate} hình/giây, tay ${r.hand}, ${r.harm} (${r.at}): ra ${r.got || 'không gì'}, kéo ${r.farthest.toFixed(0)} px${r.isStuck ? ', KẸT NÚT' : ''}`));
  printTable('Kiểu phá', now, base, (r) => r.harm);
  printTable('Cảnh', now, base, (r) => r.touch);
  printTable('Tay và nhịp hình', now, base, (r) => `tay ${r.hand}, ${r.rate} hình/giây`);
  return undefined;
}

if (isMainThread) await main();
else parentPort.postMessage(await work(workerData));
