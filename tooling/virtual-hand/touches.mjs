// Tạo lại dữ liệu cú chạm của bàn tay ảo cho tooling/score: node tooling/virtual-hand/touches.mjs
// Ba cú chạm × 10 góc tay, rồi các đoạn chụm ba ngón giữ lâu (chọn ứng dụng) và kéo lên, kéo xuống (cuộn). Góc tay ngẫu nhiên nhưng lần nào chạy cũng ra cùng một bộ. Mất chừng hai phút và dùng GPU.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { runJob } from './launch.mjs';

const OUT = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '../score/touches.json.gz');
const REST = 'ready';
/** Thế tay của từng cú chạm: ngón trỏ, ngón giữa, hay cả hai chụm với ngón cái. */
const TOUCHES = { index: 'touchIndex', middle: 'touchMiddle', both: 'touchBoth' };
const VIEWS = 10;
/** Từ thế nghỉ tới lúc ngón chạm hẳn. */
const ACTING_MS = 130;

let seed = 7;
const random = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
const around = (middle, spread) => middle + (random() * 2 - 1) * spread;
const views = Array.from({ length: VIEWS }, () => ({ yaw: around(0, 18), pitch: around(-3, 12), roll: around(0, 12), z: around(0, 0.08), x: around(0.5, 0.12), y: around(0.8, 0.05) }));

/** Xoè tay cho model dễ bắt, về thế nghỉ, rồi chạm nhanh. */
const enter = ({ x, y } = {}) => [{ pose: 'palm', x, y, ms: 250 }, { pose: REST, ms: 200 }, { ms: 650 }];
const act = (pose) => [{ pose, ms: ACTING_MS }, { ms: 150 }, { pose: REST, ms: ACTING_MS }, { ms: 500 }];
const startsAt = enter().reduce((sum, { ms }) => sum + ms, 0);
/** Chụm ba ngón, làm `during` trong lúc còn chụm, rồi mở ra. */
const pinch = (...during) => [{ pose: TOUCHES.both, ms: ACTING_MS }, ...during, { pose: REST, ms: ACTING_MS }, { ms: 500 }];
/** Đưa tay quá ngưỡng cuộn, dừng một lúc rồi về chỗ cũ. `dy` theo chiều cao khung hình, âm là đi lên. */
const lever = (y, dy) => pinch({ ms: 300 }, { y: y + dy, ms: 500 }, { ms: 600 }, { y, ms: 500 }, { ms: 200 });
const LONG = {
  appsHold: () => pinch({ ms: 2300 }),
  scrollUp: ({ y }) => lever(y, -0.09),
  scrollDown: ({ y }) => lever(y, 0.09),
};
const runOf = (touch, view, place, steps) => ({ touch, view, fps: 30, place, steps: [...enter(place), ...steps] });
// Đoạn mới nối vào sau: score và ca giao diện lấy đoạn đầu tiên của từng cú chạm.
const runs = [
  ...views.flatMap((place, view) => Object.entries(TOUCHES).map(([touch, pose]) => runOf(touch, view, place, act(pose)))),
  ...views.flatMap((place, view) => Object.entries(LONG).map(([touch, stepsAt]) => runOf(touch, view, place, stepsAt(place)))),
];

/** Cùng dạng bàn tay như trong recordings, để đọc bằng unpackHand của app. */
function pack({ side, label, score, landmarks, world }) {
  const flat = (points) => points.flat().map((v) => Math.round(v * 1e4));
  return { side, label, score: Math.round(score * 1e3) / 1e3, points: flat(landmarks), world: flat(world) };
}
/** Chỉ giữ từ lúc tay về thế nghỉ, đồng hồ tính lại từ 0. `actsAt` là lúc ngón chạm hẳn. */
function trim({ touch, view, frames }) {
  const kept = frames.filter((f) => f.step !== 'palm' && f.hands.length > 0);
  const start = kept[0].t;
  return { touch, view, startsAt: startsAt - start, actsAt: startsAt + ACTING_MS - start, frames: kept.map(({ t, hands }) => ({ t: t - start, hand: pack(hands[0]) })) };
}

mkdirSync(dirname(OUT), { recursive: true });
const raw = `${OUT}.tmp`;
runJob({ type: 'job-scene', runs, out: raw });
writeFileSync(OUT, gzipSync(JSON.stringify(JSON.parse(readFileSync(raw, 'utf8')).map(trim)), { level: 9 }));
rmSync(raw);
