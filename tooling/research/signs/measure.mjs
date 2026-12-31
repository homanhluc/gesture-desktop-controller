// Cử chỉ riêng nhầm bao nhiêu và bắt được bao nhiêu: node tooling/research/signs/measure.mjs
// Mẫu là ba góc nhìn của tay ảo. Nhầm: chạy trên mọi bản ghi tay thật, trong đó không ai giơ các thế này. Bắt được: chín góc nhìn còn lại.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadModule, readRecordings } from '../../score/replay.mjs';

const TOOLING = join(import.meta.dirname, '../..');
const APP = join(TOOLING, '../app');
const load = (path) => loadModule(join(APP, 'src'), path);
const [{ initialGesture, stepGesture }, { shapeOf }, { initialSigns, signAt, startSampling, stepSampling, stepSigns }, { unpackHand }, { extractFeatures }] = await Promise.all(
  ['engines/gesture/gesture.ts', 'engines/gesture/shape.ts', 'engines/gesture/signs.ts', 'shared/recording.ts', 'engines/gesture/landmarks.ts'].map(load));

/** Bản ghi từ lúc này dùng cách điều khiển gần với bây giờ. */
const SINCE = '2026-12-30T13-38';
const TAKES = 3;
const POSES = ['ily', 'three', 'four', 'horns', 'call', 'okay', 'flickPinky', 'flickRing', 'touchRing', 'touchPinky', 'thumbDown', 'victory', 'point', 'palm', 'fist'];
const fixtures = JSON.parse(readFileSync(join(APP, 'tests/fixtures/hands.json'), 'utf8')).filter((h) => !h.photo);
/** Thế chưa quay thì ghép: mỗi ngón lấy khớp của một thế đã quay, cùng góc nhìn. Thứ tự: cái, trỏ, giữa, áp út, út. */
const SPLICED = {
  three: ['fist', 'point', 'victory', 'palm', 'fist'], four: ['fist', 'point', 'palm', 'palm', 'palm'],
  horns: ['fist', 'ily', 'fist', 'fist', 'ily'], call: ['ily', 'fist', 'fist', 'fist', 'ily'], okay: ['pinch', 'pinch', 'palm', 'palm', 'palm'],
};
const PER_FINGER = 12;
const splice = (parts, view) => {
  const from = parts.map((name) => filmed(name)[view]);
  return [...from.flatMap((shape, finger) => shape.slice(finger * PER_FINGER, (finger + 1) * PER_FINGER)), ...from[0].slice(PER_FINGER * parts.length)];
};
const viewsOf = (name) => (SPLICED[name] ? filmed('fist').map((_, view) => splice(SPLICED[name], view)) : filmed(name));
const filmed = (name) => fixtures.filter((h) => h.name === name).map((h) => shapeOf({ world: h.world.map(([x, y, z]) => ({ x, y, z })) }, 'right'));

const points = (rows) => rows.map(([x, y, z]) => ({ x, y, z }));
/** Giơ yên một thế hơn một giây qua đúng phần ghi mẫu của app, để biết app có nhận thế đó không. Thế ghép thì không có hình, coi như ngón cái không tựa lên ngón nào. */
function verdict(name, shape) {
  const seen = fixtures.find((h) => h.name === name);
  const hand = seen ? extractFeatures({ side: 'Right', landmarks: points(seen.landmarks), world: points(seen.world) }, 16 / 9) : { center: { x: 0.5, y: 0.5 }, palm: { x: 0.1, y: 0.15 }, gaps: [1, 1], reaches: [1, 1] };
  let state = startSampling();
  for (let t = 0; t <= 1200; t += 33) state = stepSampling(state, { ...hand, shape }, [], t);
  return state.problem ?? 'nhận';
}

const runs = await readRecordings(join(TOOLING, 'recordings'), unpackHand, SINCE);
const replay = (sign) => runs.reduce((sum, { frames }) => {
  let [gesture, signs, fired] = [initialGesture(), initialSigns(), 0];
  for (const { t, hands, aspect, side } of frames) {
    const frame = stepGesture(gesture, hands, t, aspect, side);
    gesture = frame.state;
    const sample = gesture.lastSeen === t ? hands.find((h) => h.side === gesture.hand?.side) : undefined;
    const next = stepSigns(signs, frame, sample ? shapeOf(sample, side) : null, [sign], t);
    signs = next.state;
    if (next.fired) fired++;
  }
  return sum + fired;
}, 0);

const minutes = runs.reduce((sum, { frames }) => sum + (frames.at(-1).t - frames[0].t), 0) / 60_000;
console.log(`${minutes.toFixed(0)} phút tay thật\n${'thế'.padEnd(12)}lúc ghi mẫu   bắt được góc khác   nhầm`);
for (const name of POSES) {
  const views = viewsOf(name);
  const sign = { id: name, takes: views.slice(0, TAKES), repeats: false };
  const rest = views.slice(TAKES);
  console.log(`${name.padEnd(12)}${verdict(name, views[0]).padEnd(14)}${rest.filter((s) => signAt([sign], s) === name).length}/${rest.length}`.padEnd(45), replay(sign));
}
