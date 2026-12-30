// Tạo lại dữ liệu cú chạm và cú búng của bàn tay ảo cho tooling/score: node tooling/virtual-hand/touches.mjs
// Hai kiểu × bốn ngón × 10 góc tay. Góc tay ngẫu nhiên nhưng lần nào chạy cũng ra cùng một bộ. Mất chừng hai phút và dùng GPU.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { runJob } from './launch.mjs';

const OUT = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '../score/touches.json.gz');
/** Mỗi kiểu: thế tay lúc nghỉ, và thế tay khi trỏ, giữa, áp út, út làm việc. */
const STYLES = {
  touch: { rest: 'ready', poses: ['touchIndex', 'touchMiddle', 'touchRing', 'touchPinky'] },
  flick: { rest: 'grip', poses: ['flickIndex', 'flickMiddle', 'flickRing', 'flickPinky'] },
};
const VIEWS = 10;
/** Từ thế nghỉ tới lúc ngón chạm hẳn hoặc duỗi hẳn. */
const ACTING_MS = 130;

let seed = 7;
const random = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
const around = (middle, spread) => middle + (random() * 2 - 1) * spread;
const views = Array.from({ length: VIEWS }, () => ({ yaw: around(0, 18), pitch: around(-3, 12), roll: around(0, 12), z: around(0, 0.08), x: around(0.5, 0.12), y: around(0.8, 0.05) }));

/** Xoè tay cho model dễ bắt, về thế nghỉ, rồi làm nhanh một ngón. */
const enter = (rest, { x, y } = {}) => [{ pose: 'palm', x, y, ms: 250 }, { pose: rest, ms: 200 }, { ms: 650 }];
const act = (pose, rest) => [{ pose, ms: ACTING_MS }, { ms: 150 }, { pose: rest, ms: ACTING_MS }, { ms: 500 }];
const startsAt = enter().reduce((sum, { ms }) => sum + ms, 0);
const runs = views.flatMap((place, view) => Object.entries(STYLES).flatMap(([fingers, { rest, poses }]) => (
  poses.map((pose, finger) => ({ fingers, finger, view, fps: 30, place, steps: [...enter(rest, place), ...act(pose, rest)] })))));

/** Cùng dạng bàn tay như trong recordings, để đọc bằng unpackHand của app. */
function pack({ side, label, score, landmarks, world }) {
  const flat = (points) => points.flat().map((v) => Math.round(v * 1e4));
  return { side, label, score: Math.round(score * 1e3) / 1e3, points: flat(landmarks), world: flat(world) };
}
/** Chỉ giữ từ lúc tay về thế nghỉ, đồng hồ tính lại từ 0. `actsAt` là lúc ngón chạm hẳn hoặc duỗi hẳn. */
function trim({ fingers, finger, view, frames }) {
  const kept = frames.filter((f) => f.step !== 'palm' && f.hands.length > 0);
  const start = kept[0].t;
  return { fingers, finger, view, startsAt: startsAt - start, actsAt: startsAt + ACTING_MS - start, frames: kept.map(({ t, hands }) => ({ t: t - start, hand: pack(hands[0]) })) };
}

mkdirSync(dirname(OUT), { recursive: true });
const raw = `${OUT}.tmp`;
runJob({ type: 'job-scene', runs, out: raw });
writeFileSync(OUT, gzipSync(JSON.stringify(JSON.parse(readFileSync(raw, 'utf8')).map(trim)), { level: 9 }));
rmSync(raw);
