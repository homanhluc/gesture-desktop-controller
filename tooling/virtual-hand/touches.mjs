// Tạo lại dữ liệu cú chạm của bàn tay ảo cho tooling/score: node tooling/virtual-hand/touches.mjs
// Ba cú chạm × 10 góc tay, rồi các đoạn chụm ba ngón giữ lâu và kéo lên, kéo xuống (không ra gì). Cuối file: thế dẫn con trỏ (`sword`),
// các cú đi thẳng từ thế đó, cuộn bằng ngón cái và chữ V. Góc tay ngẫu nhiên nhưng lần nào chạy cũng ra cùng một bộ. Mất chừng hai phút và dùng GPU.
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

/** Xoè tay cho model dễ bắt, về thế xuất phát `rest`, rồi chạm nhanh. */
const enter = ({ x, y } = {}, rest = REST) => [{ pose: 'palm', x, y, ms: 250 }, { pose: rest, ms: 200 }, { ms: 650 }];
const act = (pose, rest = REST) => [{ pose, ms: ACTING_MS }, { ms: 150 }, { pose: rest, ms: ACTING_MS }, { ms: 500 }];
const startsAt = enter().reduce((sum, { ms }) => sum + ms, 0);
/** Chụm ba ngón, làm `during` trong lúc còn chụm, rồi mở ra. */
const pinch = (rest, ...during) => [{ pose: TOUCHES.both, ms: ACTING_MS }, ...during, { pose: rest, ms: ACTING_MS }, { ms: 500 }];
/** Đưa tay đi xa, dừng một lúc rồi về chỗ cũ. `dy` theo chiều cao khung hình, âm là đi lên. */
const lever = (rest, y, dy) => pinch(rest, { ms: 300 }, { y: y + dy, ms: 500 }, { ms: 600 }, { y, ms: 500 }, { ms: 200 });
const LONG = {
  appsHold: () => pinch(REST, { ms: 2300 }),
  scrollUp: ({ y }) => lever(REST, y, -0.09),
  scrollDown: ({ y }) => lever(REST, y, 0.09),
};
const SWORD = 'sword';
const FROM_SWORD = {
  sword: () => [{ ms: 500 }],
  swordIndex: () => act('swordTouchIndex', SWORD),
  swordMiddle: () => act('swordTouchMiddle', SWORD),
  swordBoth: () => pinch(SWORD, { ms: 2300 }),
  swordScrollUp: ({ y }) => lever(SWORD, y, -0.09),
  swordScrollDown: ({ y }) => lever(SWORD, y, 0.09),
};
/** Cẳng tay dựng, nắm tay, ngón cái chìa chéo ra ngoài như ảnh người dùng chụp; chờ hơn một giây, lắc cổ tay `degrees` độ cho ngón đi lên (dương) hay xuống, rồi đưa về. Người ta để ngón ở đầu kia rồi mới lắc, nên lúc chờ cổ tay lệch sẵn một nửa. */
const thumb = (degrees) => [{ pose: 'thumb', roll: -degrees, ms: 300 }, { ms: 1400 }, { roll: degrees, ms: 600 }, { ms: 200 }, { roll: -degrees, ms: 400 }, { ms: 500 }];
const SWIPES = { thumbScrollUp: 20, thumbScrollDown: -20 };
/** Chữ V giữ yên thì đóng ứng dụng; đưa qua đưa lại lâu cũng như vậy thì không. Chờ sẵn thật lâu rồi mới bấm chuột phải thì chỉ ra chuột phải. */
const VICTORY = {
  victory: () => [{ pose: 'victory', ms: 200 }, { ms: 2600 }, { pose: SWORD, ms: 200 }, { ms: 500 }],
  victoryMove: ({ x }) => [{ pose: 'victory', ms: 200 }, ...Array.from({ length: 4 }, () => [{ x: x + 0.05, ms: 400 }, { x: x - 0.05, ms: 400 }]).flat(), { pose: SWORD, ms: 200 }, { ms: 500 }],
};
const POISED_MS = 2800;
const POISED = { poised: () => [{ pose: 'poised', ms: 200 }, { ms: POISED_MS - 200 }, ...act('swordTouchMiddle', SWORD)] };
const thumbViews = () => Array.from({ length: VIEWS }, () => ({ yaw: around(0, 18), pitch: around(0, 12), roll: around(0, 8), z: around(0, 0.06), x: around(0.42, 0.06), y: around(0.62, 0.05) }));
const swipeOf = (touch, view, place) => ({ touch, view, fps: 30, place, steps: [{ pose: 'palm', x: place.x, y: place.y, ms: 300 }, ...thumb(SWIPES[touch])] });
const runOf = (touch, view, place, steps, rest = REST) => ({ touch, view, fps: 30, place, steps: [...enter(place, rest), ...steps] });
const each = (table, rest) => views.flatMap((place, view) => Object.entries(table).map(([touch, stepsAt]) => runOf(touch, view, place, stepsAt(place), rest)));
// Đoạn mới nối vào sau: score và ca giao diện lấy đoạn đầu tiên của từng cú chạm.
const runs = [
  ...views.flatMap((place, view) => Object.entries(TOUCHES).map(([touch, pose]) => runOf(touch, view, place, act(pose)))),
  ...each(LONG, REST),
  ...each(FROM_SWORD, SWORD),
  ...thumbViews().flatMap((place, view) => Object.keys(SWIPES).map((touch) => swipeOf(touch, view, place))),
  ...each(VICTORY, SWORD),
  ...each(POISED, SWORD),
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
  const waits = touch in POISED ? POISED_MS : 0;
  return { touch, view, startsAt: startsAt - start, actsAt: startsAt + waits + ACTING_MS - start, frames: kept.map(({ t, hands }) => ({ t: t - start, hand: pack(hands[0]) })) };
}

mkdirSync(dirname(OUT), { recursive: true });
const raw = `${OUT}.tmp`;
runJob({ type: 'job-scene', runs, out: raw });
writeFileSync(OUT, gzipSync(JSON.stringify(JSON.parse(readFileSync(raw, 'utf8')).map(trim)), { level: 9 }));
rmSync(raw);
