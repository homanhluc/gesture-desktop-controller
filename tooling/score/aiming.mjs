// Ngắm có dễ không: một người dùng mô phỏng nhìn con trỏ (trễ), đưa tay từng nhịp về phía đích, thấy lệch thì chỉnh tiếp.
// Bàn tay là những đoạn tay thật đang giữ yên trong bản ghi, dời đi theo ý người mô phỏng, nên nhiễu landmark và tay run là thật.
// Mô hình này chỉ để SO các bản engine với nhau, số tuyệt đối không phải của người dùng.
// Chạy riêng: node tooling/score/aiming.mjs [app/src cần chấm ...]
import { join, resolve } from 'node:path';
import { flat, percentile, readHand, rigid } from './hand.mjs';
import { withClock } from './pointer.mjs';
import { loadEngine, loadModule, readRecordings } from './replay.mjs';

const SCREEN = { x: 0, y: 0, width: 1920, height: 1200 };
const DISPLAYS = [{ id: '1', name: '1', isPrimary: true, mirrorOf: null, scale: 1, rotation: 0, pixels: SCREEN, bounds: SCREEN }];
/** Tầm tay người dùng đã đo. */
const RANGE = { right: { x: 1.338, y: -0.3 }, down: { x: 0.003, y: 0.498 }, rest: { x: 0.565, y: 0.912 } };
const SIZES = [24, 40, 80];
const LENGTHS = [200, 400, 800, 1500];
const [FRAME_MS, INFERENCE_MS, TICK_MS] = [33, 23, 8];

/** Nhìn rồi phản ứng mất `seeMs`. Thời gian một nhịp đo trên tay thật: 0,09 lòng bàn tay mất 236 ms, 0,37 mất 572 ms. Sai số cuối nhịp theo quãng đi. */
const USER = { seeMs: 170, msPerRoot: 800, shortestMs: 100, along: 0.07, across: 0.035, least: 0.004, calmPx: 4, patienceMs: 250, isHappy: 0.35, learns: 0.2 };
/** Người hay nghỉ: cứ chừng này đích lại hạ tay xuống, rồi giơ lên ở chỗ tựa cũ trong khi con trỏ vẫn đứng ở đích vừa bấm. */
const BREAK = { goals: 3, awayMs: 800, readyMs: 500 };
const [DWELL_MS, GIVE_UP_MS, WARM_UP_MS] = [200, 8000, 1500];

const add = (a, b, k = 1) => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const length = ({ x, y }) => Math.hypot(x, y);
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
function dice(seed) {
  let s = seed;
  const next = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
  return { next, normal: () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()) };
}

/** Ngón trỏ thẳng thì duỗi từ 1,28; tay thả lỏng tới 1,17 và không dẫn con trỏ. */
const STILL = { ms: 1000, palms: 0.05, gapMs: 60, opened: 0.35, straight: 1.2 };
/** Những đoạn tay thật giữ yên ở thế chỉ, ngón không chạm nhau. */
export function restsOf(runs) {
  return runs.flatMap(({ frames }) => {
    const hands = frames.map(readHand);
    const rests = [];
    for (let i = 0, j = 0; i < hands.length; i = j + 1) {
      j = i;
      if (!hands[i]) continue;
      const isSame = (h) => h && Math.min(h.gaps[0], h.gaps[1]) > STILL.opened && h.reaches[0] >= STILL.straight && flat(rigid(h), rigid(hands[i])) < STILL.palms * hands[i].palm;
      while (isSame(hands[j + 1]) && frames[j + 1].t - frames[j].t < STILL.gapMs) j += 1;
      if (frames[j].t - frames[i].t >= STILL.ms) rests.push({ palm: mean(hands.slice(i, j + 1).map((h) => h.palm)), at: rigid(hands[i]), hands: frames.slice(i, j + 1).map((f) => f.hands[0]), aspect: frames[i].aspect, side: frames[i].hands[0].side.toLowerCase() });
    }
    return rests;
  });
}

/** Tay phải đi bao nhiêu lòng bàn tay để con trỏ đi một quãng trên màn, nếu con trỏ bám đúng tầm tay đã đo. */
const toHandBy = ({ right, down }) => ({ x, y }) => add({ x: (right.x * x) / SCREEN.width, y: (right.y * x) / SCREEN.width }, down, y / SCREEN.height);
/** Người chưa thuộc độ méo của tầm tay: muốn con trỏ đi hướng nào thì đưa tay đúng hướng đó. Quãng thì vẫn quen dần. */
const PER_PALM = Math.sqrt((SCREEN.width / length(RANGE.right)) * (SCREEN.height / length(RANGE.down)));
const straight = ({ x, y }) => ({ x: x / PER_PALM, y: y / PER_PALM });
const eased = (k) => k ** 3 * (10 - 15 * k + 6 * k ** 2);

/** Người dùng quen dần với con trỏ: đưa tay từng cỡ thì con trỏ đi được mấy phần quãng đáng lẽ. Độ lớn của tay chia theo bậc gấp đôi. */
class Feel {
  gains = Array(10).fill(0.8);
  at(hand) { const k = Math.min(8.99, Math.max(0, Math.log2(hand / 0.005))); return this.gains[Math.floor(k)] * (1 - (k % 1)) + this.gains[Math.floor(k) + 1] * (k % 1); }
  /** Phải đưa tay dài gấp mấy lần. */
  stretch(hand) { let s = 1; for (let i = 0; i < 12; i += 1) s = (s + 1 / this.at(hand * s)) / 2; return s; }
  learn(hand, gain) { const k = Math.round(Math.min(9, Math.max(0, Math.log2(hand / 0.005)))); this.gains[k] += (Math.min(3, Math.max(0.1, gain)) - this.gains[k]) * USER.learns; }
}

/** Một người ngồi bấm lần lượt các đích với một đoạn tay yên. Trả về kết quả từng đích. */
function sit({ play, Glide }, rest, goals, seed, handFor, isResting) {
  let awayFrom = -Infinity;
  const [{ next, normal }, feel, painted, results] = [dice(seed), new Feel(), [], []];
  let [hand, stroke, ended, goal, trip] = [{ x: 0, y: 0 }, null, 0, null, null];
  let line = null;
  const seenAt = (t) => painted.findLast((p) => p.t <= t);
  const aimAt = (from) => {
    const [size, far] = goals[results.length];
    for (let k = 0; ; k += 1) {
      const turn = next() * 2 * Math.PI;
      const at = { x: from.x + Math.cos(turn) * far, y: from.y + Math.sin(turn) * far };
      if (at.x > 30 && at.y > 30 && at.x < SCREEN.width - 30 && at.y < SCREEN.height - 30) return { ...at, size, far };
      // Không hướng nào đủ chỗ thì lấy một góc xa.
      if (k > 200) return { x: from.x < SCREEN.width / 2 ? SCREEN.width - 100 : 100, y: 100 + next() * 1000, size, far };
    }
  };
  /** Nhìn chỗ con trỏ rồi đưa tay một nhịp về phía đích. */
  const plan = (t, seen) => {
    if (stroke) { const moved = add(seen, stroke.seen, -1); const want = add(stroke.goal, stroke.seen, -1); feel.learn(stroke.length, (moved.x * want.x + moved.y * want.y) / (length(want) ** 2) / stroke.scale); }
    const ideal = handFor(add(goal, seen, -1));
    const scale = feel.stretch(length(ideal));
    const size = length(ideal) * scale;
    const [u, off] = [{ x: ideal.x / length(ideal), y: ideal.y / length(ideal) }, [USER.along, USER.across].map((k) => normal() * (USER.least + k * size))];
    const by = { x: u.x * (size + off[0]) - u.y * off[1], y: u.y * (size + off[0]) + u.x * off[1] };
    stroke = { from: hand, by, start: t, ms: Math.max(USER.shortestMs, USER.msPerRoot * Math.sqrt(length(by))), length: length(by), scale: length(by) / length(ideal), seen, goal };
    trip.strokes += 1;
  };
  const live = (t) => {
    const cursor = painted.at(-1);
    if (!cursor || t < WARM_UP_MS || results.length === goals.length || t < awayFrom + BREAK.awayMs + BREAK.readyMs) return;
    if (!goal) { goal = aimAt(cursor); trip = { start: t, from: cursor, strokes: 0, path: 0, last: cursor, inside: null }; stroke = null; ended = t; }
    if (stroke && t < stroke.start + stroke.ms) hand = add(stroke.from, stroke.by, eased((t - stroke.start) / stroke.ms)); else if (stroke && !stroke.isDone) { hand = add(stroke.from, stroke.by); stroke.isDone = true; ended = t; }
    trip.path += flat(cursor, trip.last);
    trip.last = cursor;
    const isIn = Math.max(Math.abs(cursor.x - goal.x), Math.abs(cursor.y - goal.y)) <= goal.size / 2;
    trip.inside = isIn ? (trip.inside ?? t) : null;
    const isWon = trip.inside !== null && t - trip.inside >= DWELL_MS;
    if (isWon || t - trip.start > GIVE_UP_MS) {
      results.push({ size: goal.size, far: goal.far, ms: (isWon ? trip.inside : t) - trip.start, isWon, fixes: trip.strokes - 1, detour: trip.path / flat(trip.from, goal), hand: length(hand) });
      goal = null;
      if (isResting && results.length % BREAK.goals === 0) [awayFrom, hand] = [t, { x: 0, y: 0 }];
      return;
    }
    const [seen, before] = [seenAt(t - USER.seeMs), seenAt(t - USER.seeMs - 50)];
    const isCalm = before && flat(seen, before) <= USER.calmPx;
    if (stroke && (!stroke.isDone || t - ended < USER.seeMs || !(isCalm || t - ended > USER.seeMs + USER.patienceMs))) return;
    if (!stroke && t - ended < USER.seeMs) return;
    if (Math.max(Math.abs(seen.x - goal.x), Math.abs(seen.y - goal.y)) > goal.size * USER.isHappy) plan(t, seen);
  };
  const loop = rest.hands.length * 2 - 2;
  const frameAt = (n) => {
    if (n * FRAME_MS < awayFrom + BREAK.awayMs) return { t: n * FRAME_MS, hands: [], aspect: rest.aspect, displays: DISPLAYS, side: rest.side, range: RANGE };
    const k = n % loop;
    const base = rest.hands[k < rest.hands.length ? k : loop - k];
    const shift = { x: 0.5 * rest.aspect + hand.x * rest.palm - rest.at.x, y: 0.5 + hand.y * rest.palm - rest.at.y };
    return { t: n * FRAME_MS, hands: [{ ...base, landmarks: base.landmarks.map((p) => ({ x: p.x - shift.x / rest.aspect, y: p.y + shift.y, z: p.z })) }], aspect: rest.aspect, displays: DISPLAYS, side: rest.side, range: RANGE };
  };
  withClock((until) => {
    line = new Glide((p) => painted.push({ t: performance.now(), ...p }));
    // `play` chỉ gọi `map`, nên đưa cho nó một danh sách mà khung hình sau được tạo ra từ phản ứng ở khung hình trước.
    play({ map(step) {
      for (let n = 1; results.length < goals.length; n += 1) {
        // Bản engine này không nhận bàn tay ở đoạn này: bỏ lượt.
        if (n * FRAME_MS > goals.length * (GIVE_UP_MS + USER.seeMs)) break;
        const { commands } = step(frameAt(n));
        const wait = (to) => { for (let t = performance.now() + TICK_MS; t <= to; t += TICK_MS) { until(t); live(t); } until(to); };
        wait(n * FRAME_MS + INFERENCE_MS);
        for (const c of commands) if (c.type === 'move') line.to(c.at, false); else line.finish();
        wait((n + 1) * FRAME_MS);
      }
      return [];
    } });
  });
  return results;
}

/** Có đoạn tay yên mà engine không coi là thế chỉ: con trỏ không đi, người mô phỏng cứ đưa tay ra xa mãi. Đó không phải chuyện ngắm khó hay dễ. */
const LED_SHARE = 0.95;
const isLed = ({ play }, rest) => {
  const loop = [...rest.hands, ...rest.hands.toReversed(), ...rest.hands];
  const steps = play(loop.map((hand, n) => ({ t: n * FRAME_MS, hands: [hand], aspect: rest.aspect, displays: DISPLAYS, side: rest.side, range: RANGE }))).filter((s) => s.t >= WARM_UP_MS);
  return steps.filter((s) => s.phase === 'move').length >= LED_SHARE * steps.length;
};

const ROUNDS = 2;
/** Mỗi đoạn tay yên là một lượt ngồi: mọi cỡ đích và quãng, xáo trộn như nhau cho mọi bản engine. Vài đích đầu là lúc làm quen, không tính. */
export function measureAiming(engine, rests, limit = 40, isStraight = false, isResting = false) {
  const practice = 8;
  return rests.filter((rest) => isLed(engine, rest)).slice(0, limit).flatMap((rest, i) => {
    const { next } = dice(i + 1);
    const goals = Array.from({ length: ROUNDS }, () => SIZES.flatMap((size) => LENGTHS.map((far) => [size, far]))).flat().map((g) => [next(), g]).sort((a, b) => a[0] - b[0]).map(([, g]) => g);
    return sit(engine, rest, [...goals.slice(0, practice), ...goals], i + 100, isStraight ? straight : toHandBy(engine.evened?.(RANGE, SCREEN) ?? RANGE), isResting).slice(practice);
  });
}

const spread = (values, digits) => [0.5, 0.9].map((p) => percentile(values, p).toFixed(digits)).join('/').padStart(11);
export function summary(results) {
  const row = (list) => `${spread(list.map((r) => r.ms), 0)}${mean(list.map((r) => r.ms)).toFixed(0).padStart(6)}${mean(list.map((r) => r.fixes)).toFixed(2).padStart(6)}${mean(list.map((r) => r.detour)).toFixed(2).padStart(6)}${list.filter((r) => !r.isWon).length.toString().padStart(4)}${percentile(list.map((r) => r.hand), 0.95).toFixed(2).padStart(6)}`;
  return [['mọi đích', results], ...SIZES.map((size) => [`đích ${size} px`, results.filter((r) => r.size === size)])].map(([name, list]) => `${name.padEnd(12)}${row(list)}`).join('\n');
}

const SINCE = '2026-12-30T15-20';
if (process.argv[1] === import.meta.filename) {
  const HERE = import.meta.dirname;
  const sources = process.argv.length > 2 ? process.argv.slice(2).map((p) => resolve(p)) : [join(HERE, '../.cache/score-base'), join(HERE, '../../app/src')];
  for (const src of sources) {
    const engine = { ...(await loadEngine(src)), Glide: (await loadModule(src, 'engines/device/glide.ts')).Glide, evened: (await loadModule(src, 'engines/pointer/range.ts')).evened };
    const rests = restsOf(await readRecordings(join(HERE, '../recordings'), engine.unpackHand, SINCE));
    console.log(`\n${src}\n              ms p50/p90    tb  chỉnh  vòng  bỏ  tay   (${Math.min(40, rests.length)} lượt)`);
    for (const [name, isStraight] of [['người đã thuộc độ méo của tầm tay', false], ['người đưa tay thẳng về phía đích', true]]) console.log(`${name}\n${summary(measureAiming(engine, rests, 40, isStraight))}`);
  }
}
