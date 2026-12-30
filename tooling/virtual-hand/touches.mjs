// Tạo lại dữ liệu cú chạm của bàn tay ảo cho tooling/score: node tooling/virtual-hand/touches.mjs
// Bốn ngón × 10 góc tay. Góc tay ngẫu nhiên nhưng lần nào chạy cũng ra cùng một bộ.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { runJob } from './launch.mjs';

const OUT = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '../score/touches.json.gz');
const GESTURES = { Pinch: 'touchIndex', Pinch_Middle: 'touchMiddle', Pinch_Ring: 'touchRing', Pinch_Pinky: 'touchPinky' };
const VIEWS = 10;
const CLOSING_MS = 130;

let seed = 7;
const random = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
const around = (middle, spread) => middle + (random() * 2 - 1) * spread;
const views = Array.from({ length: VIEWS }, () => ({ yaw: around(0, 18), pitch: around(-3, 12), roll: around(0, 12), z: around(0, 0.08), x: around(0.5, 0.12), y: around(0.8, 0.05) }));

/** Xoè tay cho model dễ bắt, thả lỏng, rồi chạm nhanh một ngón. */
const enter = ({ x, y }) => [{ pose: 'palm', x, y, ms: 250 }, { pose: 'ready', ms: 200 }, { ms: 650 }];
const touch = (pose) => [{ pose, ms: CLOSING_MS }, { ms: 150 }, { pose: 'ready', ms: CLOSING_MS }, { ms: 500 }];
const closesAt = enter({}).reduce((sum, { ms }) => sum + ms, 0);
const runs = views.flatMap((place, view) => Object.entries(GESTURES).map(([want, pose]) => ({ want, view, fps: 30, place, steps: [...enter(place), ...touch(pose)] })));

/** Cùng dạng bàn tay như trong recordings, để đọc bằng unpackHand của app. */
function pack({ side, label, score, landmarks, world }) {
  const flat = (points) => points.flat().map((v) => Math.round(v * 1e4));
  return { side, label, score: Math.round(score * 1e3) / 1e3, points: flat(landmarks), world: flat(world) };
}
/** Chỉ giữ từ lúc tay thả lỏng, đồng hồ tính lại từ 0. */
function trim({ want, view, frames }) {
  const kept = frames.filter((f) => f.step !== 'palm' && f.hands.length > 0);
  const start = kept[0].t;
  return { want, view, startsAt: closesAt - start, contactAt: closesAt + CLOSING_MS - start, frames: kept.map(({ t, hands }) => ({ t: t - start, hand: pack(hands[0]) })) };
}

mkdirSync(dirname(OUT), { recursive: true });
const raw = `${OUT}.tmp`;
runJob({ type: 'job-scene', runs, out: raw });
writeFileSync(OUT, gzipSync(JSON.stringify(JSON.parse(readFileSync(raw, 'utf8')).map(trim)), { level: 9 }));
rmSync(raw);
