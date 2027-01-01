// Con trỏ có ở đúng chỗ tay muốn không. Thước đo tính thẳng từ landmark; đường con trỏ hiện ra thì dựng lại qua `Glide` của chính bản đang chấm.
// Chạy riêng: node tooling/score/pointer.mjs [app/src cần chấm ...]
import { join, resolve } from 'node:path';
import { flat, percentile, readHand, rigid } from './hand.mjs';
import { glide, loadEngine, loadModule, readRecordings, restingHand } from './replay.mjs';

/** Màn hình được vẽ lại chừng 120 lần mỗi giây. */
const PAINT_MS = 8;
const minus = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const farthest = (points, from) => Math.max(...points.map((p) => flat(p, from)));
/** Các khung hình trong khoảng `from`..`to` mili giây quanh khung hình `i`. */
const around = (list, i, from, to) => {
  const [start, end] = [list[i].t + from, list[i].t + to];
  let [a, b] = [i, i];
  while (a > 0 && list[a - 1].t >= start) a -= 1;
  while (a < i && list[a].t < start) a += 1;
  while (b < list.length - 1 && list[b + 1].t <= end) b += 1;
  return [a, b];
};

const SMOOTH = { ms: 25, frames: 3 };
/** Đường tay thật: làm mượt đều cả hai phía nên không trễ, khác với bộ lọc của engine chỉ biết quá khứ. */
function pathOf(hands) {
  const centers = hands.map((h) => h && rigid(h));
  return hands.map((hand, i) => {
    if (!hand) return null;
    let [x, y, total] = [0, 0, 0];
    for (let j = Math.max(0, i - SMOOTH.frames); j <= Math.min(hands.length - 1, i + SMOOTH.frames); j += 1) {
      if (!hands[j]) continue;
      const weight = Math.exp(-(((hands[j].t - hand.t) / SMOOTH.ms) ** 2) / 2);
      [x, y, total] = [x + centers[j].x * weight, y + centers[j].y * weight, total + weight];
    }
    return { x: x / total, y: y / total };
  });
}

/** Chạy một việc với đồng hồ ảo, để `Glide` tự hẹn giờ mà không phải chờ thật. `until(t)` cho mọi hẹn giờ tới lúc `t` chạy xong. */
export function withClock(run) {
  const { setInterval, clearInterval } = globalThis;
  const timers = new Map();
  let [now, last] = [0, 0];
  globalThis.setInterval = (task, every) => { timers.set(++last, { at: now + every, every, task }); return last; };
  globalThis.clearInterval = (id) => timers.delete(id);
  performance.now = () => now;
  const until = (to) => {
    for (let due; (due = [...timers.values()].find((x) => x.at <= to));) {
      now = due.at;
      due.at += due.every;
      due.task();
    }
    now = Math.max(now, to);
  };
  try { run(until); } finally {
    Object.assign(globalThis, { setInterval, clearInterval });
    delete performance.now;
  }
}

/** Con trỏ thật sự hiện ở đâu theo thời gian: lệnh tới sau khi model chạy xong, rồi `Glide` chen các bước ở giữa. */
function paint(Glide, frames, steps, arrival = (i) => steps[i].t + frames[i].inferenceMs) {
  const painted = [];
  withClock((until) => {
    const line = new Glide((p) => painted.push({ t: performance.now(), ...p }));
    steps.forEach(({ commands }, i) => {
      until(arrival(i));
      for (const c of commands) if (c.type === 'move') line.to(c.at, false); else line.finish();
    });
    until(performance.now() + 100);
  });
  return painted;
}

/** Một ngón khép vào ngón cái rồi mở ra: sát tới `deepest`, từ ít nhất `drop` xa hơn trong vòng `lookBackMs`. */
const CLOSING = { lookBackMs: 700, deepest: 0.36, drop: 0.15, bounce: 0.12, startShare: 0.85, apartMs: 150 };
/** `from` là lúc bắt đầu khép, `to` là lúc sát nhất. Cú sau của double click cách cú trước có vài khung hình nên được tính riêng. */
function closingsOf(hands) {
  const found = hands.flatMap((hand, to) => [0, 1].flatMap((finger) => {
    const gap = (i) => hands[i]?.gaps[finger];
    if (!(gap(to) <= CLOSING.deepest && gap(to) <= gap(to - 1) && gap(to) < gap(to + 1) && gap(to) <= hand.gaps[1 - finger])) return [];
    let peak = to;
    for (let i = to - 1; hand.t - hands[i]?.t <= CLOSING.lookBackMs && gap(peak) - gap(i) <= CLOSING.bounce; i -= 1) if (gap(i) > gap(peak)) peak = i;
    const drop = gap(peak) - gap(to);
    if (drop < CLOSING.drop) return [];
    return [{ from: peak + hands.slice(peak, to).findLastIndex((h) => h.gaps[finger] >= gap(to) + drop * CLOSING.startShare), to }];
  }));
  return found.filter(({ to }, i) => i === 0 || hands[to].t - hands[found[i - 1].to].t >= CLOSING.apartMs);
}

/** Chỗ con trỏ ngay trước khi ngón bắt đầu động là chỗ đang ngắm. Tay đi quá `stillPalms` là đang dời con trỏ chứ không phải bấm tại chỗ. */
const AIM = { beforeMs: 66, answerMs: 400, watchMs: 500, stillPalms: 0.12 };
const isPress = ({ commands }) => commands.some((c) => c.type === 'button' && c.isDown);
const isLift = ({ commands }) => commands.some((c) => c.type === 'button' && !c.isDown);
const isStill = (hands, path, a, b) => path.slice(a, b + 1).every((p) => p && flat(p, path[a]) <= AIM.stillPalms * hands[a].palm);

/** Mỗi cú bấm tại chỗ: bấm lệch chỗ đang ngắm bao nhiêu px. */
const missesOf = (closings, hands, path, steps) => closings.flatMap(({ from, to }) => {
  const [aim] = around(steps, from, -AIM.beforeMs, 0);
  const [, end] = around(steps, to, 0, AIM.answerMs);
  const press = steps.findIndex((s, i) => i > from && i <= end && isPress(s));
  if (steps[aim].phase !== 'move' || press < 0 || !isStill(hands, path, aim, to)) return [];
  return [flat(steps[press].cursor, steps[aim].cursor)];
});
/** Tay còn đi nhanh hơn `speed` (lòng bàn tay/giây) trong `beforeMs` trước lúc ngón khép là vừa di vừa bấm. */
const MOVING = { beforeMs: 100, speed: 0.4 };
/** Vừa di vừa bấm: từ lúc ngón bắt đầu khép tới lúc nhấn, con trỏ tụt xuống nhiều nhất bao nhiêu px. Gồm cả phần tay thật sự đi xuống. */
const sinksOf = (closings, hands, path, steps) => closings.flatMap(({ from, to }) => {
  const [before] = around(steps, from, -MOVING.beforeMs, 0);
  const [, end] = around(steps, to, 0, AIM.answerMs);
  const press = steps.findIndex((s, i) => i > from && i <= end && isPress(s));
  if (before === from || steps[before].phase !== 'move' || steps[from].phase !== 'move' || press < 0 || !path[before] || !path[from]) return [];
  const speed = flat(path[from], path[before]) / hands[from].palm / ((steps[from].t - steps[before].t) / 1000);
  return speed < MOVING.speed ? [] : [Math.max(...steps.slice(from, press + 1).map((s) => s.cursor.y - steps[from].cursor.y))];
});
/** Nhả rồi tay ở yên chờ bấm tiếp: con trỏ trôi xa nhất bao nhiêu px trong nửa giây. */
const driftsOf = (hands, path, steps) => steps.flatMap((step, i) => {
  if (!isLift(step) || !step.cursor) return [];
  const [, end] = around(steps, i, 0, AIM.watchMs);
  if (!isStill(hands, path, i, end)) return [];
  return [farthest(steps.slice(i, end + 1).map((s) => s.cursor), step.cursor)];
});

const REST = { ms: 500, palms: 0.05, points: [0, 1, 5, 8, 9, 13, 17] };
/** Con trỏ lắc bao nhiêu px trong những nửa giây mà cả bàn tay lẫn đầu ngón trỏ đứng yên. Bàn tay yên mà đầu ngón đi là người dùng đang trỏ. */
function shakesOf(hands, steps) {
  const shakes = [];
  for (let i = 0; i < steps.length; i += 1) {
    const [, end] = around(steps, i, 0, REST.ms);
    if (steps[end].t - steps[i].t < REST.ms * 0.8) continue;
    const isResting = hands.slice(i, end + 1).every((h, k) => h && steps[i + k].phase === 'move' && REST.points.every((n) => flat(h.points[n], hands[i].points[n]) <= REST.palms * hands[i].palm));
    if (!isResting) continue;
    shakes.push(farthest(steps.slice(i, end + 1).map((s) => s.cursor), steps[i].cursor));
    i = end;
  }
  return shakes;
}

/** Một lần tay đi thẳng từ chỗ yên tới chỗ yên, con trỏ được dẫn suốt và không chạm mép. Tốc độ theo lòng bàn tay/giây. */
const STROKE = { speed: 0.4, palms: 0.12, straight: 0.75, minMs: 100, maxMs: 1500, beforeMs: 66, afterMs: 150, edgePx: 4 };
function strokesOf(hands, path, steps, screen) {
  const isFast = path.map((p, i) => p && path[i - 1] && path[i + 1] && flat(path[i + 1], path[i - 1]) / hands[i].palm / ((steps[i + 1].t - steps[i - 1].t) / 1000) > STROKE.speed);
  const strokes = [];
  for (let i = 1; i < steps.length; i += 1) {
    if (!isFast[i] || isFast[i - 1]) continue;
    const stop = isFast.findIndex((fast, k) => k > i && !fast);
    if (stop < 0) break;
    const [[a], [, b]] = [around(steps, i, -STROKE.beforeMs, 0), around(steps, stop, 0, STROKE.afterMs)];
    const isInside = ({ x, y }) => x > screen.x + STROKE.edgePx && y > screen.y + STROKE.edgePx && x < screen.x + screen.width - STROKE.edgePx && y < screen.y + screen.height - STROKE.edgePx;
    const isLed = steps.slice(a, b + 1).every((s, k) => path[a + k] && s.phase === 'move' && isInside(s.cursor)) && !isFast.slice(stop, b + 1).some(Boolean);
    const ms = steps[stop].t - steps[i].t;
    i = stop;
    if (!isLed || ms < STROKE.minMs || ms > STROKE.maxMs) continue;
    const walked = path.slice(a + 1, b + 1).reduce((sum, p, k) => sum + flat(p, path[a + k]), 0);
    const length = flat(path[b], path[a]);
    if (length >= STROKE.palms * hands[a].palm && length >= STROKE.straight * walked) strokes.push([a, b]);
  }
  return strokes;
}

/** Phần đường đã đi được tính theo hướng từ chỗ đầu tới chỗ cuối. */
const progressOf = (points) => {
  const whole = minus(points.at(-1), points[0]);
  return points.map((p) => dot(minus(p, points[0]), whole) / dot(whole, whole));
};
const HALF = 0.5;
const crossing = (times, progress) => {
  const i = progress.findIndex((p) => p >= HALF);
  return i <= 0 ? times[0] : times[i - 1] + ((HALF - progress[i - 1]) / (progress[i] - progress[i - 1])) * (times[i] - times[i - 1]);
};
/** Giá trị của một đường gãy khúc tại từng thời điểm. */
function valuesAt(times, knots, values) {
  let k = 0;
  return times.map((t) => {
    while (k < knots.length - 2 && knots[k + 1] <= t) k += 1;
    return values[k] + ((t - knots[k]) / (knots[k + 1] - knots[k])) * (values[k + 1] - values[k]);
  });
}
/** Con trỏ qua giữa đường muộn hơn tay bao lâu, trên đường đi cách chỗ tay trung bình bao nhiêu px, và khi tay dừng thì đi lố hơn chính tay bao nhiêu px. Con trỏ không nhúc nhích thì không có gì để đo. */
function followOf([a, b], path, steps, painted) {
  const times = Array.from({ length: Math.floor((steps[b].t - steps[a].t) / PAINT_MS) }, (_, i) => steps[a].t + i * PAINT_MS);
  let next = painted.findIndex((p) => p.t > times[0]);
  const shown = times.map((t) => { while (painted[next]?.t <= t) next += 1; return painted[Math.max(0, next - 1)]; });
  const length = flat(shown[0], shown.at(-1));
  if (length === 0) return [];
  const [byHand, byCursor] = [valuesAt(times, steps.slice(a, b + 1).map((s) => s.t), progressOf(path.slice(a, b + 1))), progressOf(shown)];
  return [{
    lateMs: crossing(times, byCursor) - crossing(times, byHand),
    offPx: (times.reduce((sum, _, i) => sum + Math.abs(byCursor[i] - byHand[i]), 0) / times.length) * length,
    overPx: (Math.max(...byCursor) - Math.max(...byHand)) * length,
  }];
}

/** Tay vừa trở lại, hoặc con trỏ vừa được dẫn tiếp sau một lúc đứng yên. */
const BACK = { restMs: 300, watchMs: 500, gain: 1.5 };
/** Lúc trở lại con trỏ tự đi bao nhiêu px, tức là phần dài hơn `gain` lần quãng mà tay đi được giải thích nổi. */
const returnsOf = (hands, path, steps, screen, range) => steps.flatMap((step, i) => {
  if (step.phase !== 'move' || steps[i - 1]?.phase === 'move') return [];
  const before = steps.slice(0, i).findLastIndex((s) => s.phase === 'move' && s.cursor);
  if (before < 0 || step.t - steps[before].t < BACK.restMs) return [];
  const [, end] = around(steps, i, 0, BACK.watchMs);
  const perPalm = Math.max(screen.width / Math.hypot(range.right.x, range.right.y), screen.height / Math.hypot(range.down.x, range.down.y));
  let extra = 0;
  for (let k = i; k <= end; k += 1) {
    const byHand = path[k] && path[k - 1] ? (flat(path[k], path[k - 1]) / hands[k].palm) * perPalm * BACK.gain : 0;
    if (steps[k].cursor && steps[k - 1].cursor) extra += Math.max(0, flat(steps[k].cursor, steps[k - 1].cursor) - byHand);
  }
  return [extra];
});

const SWEEP = { startMs: 1000, palmsPerSecond: 0.8, ms: 5000 };
/** Tay nằm nghỉ rồi dời đều về một phía: đi bao nhiêu lòng bàn tay thì con trỏ chạm mép. null là không tới được. */
function reachTo(play, hand, palm, { x, y }) {
  const far = (t) => (Math.max(0, t - SWEEP.startMs) / 1000) * SWEEP.palmsPerSecond;
  const frames = glide(hand, palm, (t) => ({ x: x * far(t), y: y * far(t) }), SWEEP.startMs + SWEEP.ms);
  const { width, height } = frames[0].displays[0].pixels;
  const isThere = ({ cursor: c }) => c && (x ? (x > 0 ? c.x >= width - 2 : c.x <= 2) : y > 0 ? c.y >= height - 2 : c.y <= 2);
  const arrived = play(frames).find(isThere);
  return arrived ? far(arrived.t) : null;
}
function reachesOf({ play, unpackHand }) {
  const hand = restingHand(unpackHand);
  const { palm } = readHand({ t: 0, hands: [hand], aspect: 16 / 9 });
  const [right, left, down, up] = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => reachTo(play, hand, palm, { x, y }));
  return { width: left === null || right === null ? null : left + right, height: up === null || down === null ? null : up + down };
}

/** Màn hình vẽ 60 lần mỗi giây. So từng lần vẽ với tốc độ trung bình quanh nó `aroundMs`; chậm hơn `slowest` px mỗi lần vẽ thì coi như đang đứng. */
const DRAWN = { everyMs: 1000 / 60, aroundMs: 60, slowest: 3, slow: 8, stuckShare: 0.2 };
/** Mỗi lần vẽ lúc con trỏ đang đi: tốc độ trung bình quanh đó, và lần này lệch khỏi nó bao nhiêu. Khung hình tới lúc nào thì lấy đúng lúc đó trong bản ghi. */
function unevennessOf(Glide, frames, steps) {
  const startedAt = frames[0].s * 1000;
  const painted = paint(Glide, frames, steps, (i) => frames[i].s * 1000 - startedAt);
  const drawn = [];
  for (let [t, k] = [painted[0]?.t ?? 0, 0]; k < painted.length - 1; t += DRAWN.everyMs) {
    while (painted[k + 1]?.t <= t) k += 1;
    drawn.push(painted[k]);
  }
  const speeds = drawn.slice(1).map((p, i) => ({ x: p.x - drawn[i].x, y: p.y - drawn[i].y }));
  const reach = Math.ceil((2.5 * DRAWN.aroundMs) / DRAWN.everyMs);
  const weights = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-((((i - reach) * DRAWN.everyMs) / DRAWN.aroundMs) ** 2) / 2));
  return speeds.flatMap((now, i) => {
    let [x, y, total] = [0, 0, 0];
    for (let j = Math.max(0, i - reach); j <= Math.min(speeds.length - 1, i + reach); j += 1) {
      const weight = weights[j - i + reach];
      [x, y, total] = [x + speeds[j].x * weight, y + speeds[j].y * weight, total + weight];
    }
    const usual = Math.hypot(x, y) / total;
    if (usual < DRAWN.slowest) return [];
    return [{ usual, off: Math.hypot(now.x - x / total, now.y - y / total), isStuck: Math.hypot(now.x, now.y) < DRAWN.stuckShare * usual }];
  });
}
/** Phần trăm tốc độ nhấp nhô quanh tốc độ trung bình. */
const rippleOf = (list) => (list.length === 0 ? null : 100 * Math.sqrt(list.reduce((sum, d) => sum + d.off ** 2, 0) / list.reduce((sum, d) => sum + d.usual ** 2, 0)));

const DEFAULT_RANGE = { right: { x: 1.31, y: 0 }, down: { x: 0, y: 0.46 } };
/** `engine` là kết quả của `loadEngine`, kèm `Glide` lấy từ `engines/device/glide.ts` của chính bản đó. */
export function measurePointer(engine, { runs }) {
  const parts = runs.filter(({ frames }) => frames.length > 1).map(({ frames }) => {
    const [hands, steps] = [frames.map(readHand), engine.play(frames)];
    const [path, screen] = [pathOf(hands), frames[0].displays.find((d) => d.isPrimary).pixels];
    const painted = paint(engine.Glide, frames, steps);
    const closings = closingsOf(hands);
    return {
      misses: missesOf(closings, hands, path, steps), sinks: sinksOf(closings, hands, path, steps), drifts: driftsOf(hands, path, steps), shakes: shakesOf(hands, steps),
      follows: painted.length > 0 ? strokesOf(hands, path, steps, screen).flatMap((stroke) => followOf(stroke, path, steps, painted)) : [],
      uneven: unevennessOf(engine.Glide, frames, steps),
      returns: returnsOf(hands, path, steps, screen, frames[0].range ?? DEFAULT_RANGE),
    };
  });
  const all = (key) => parts.flatMap((p) => p[key]);
  return { misses: all('misses'), sinks: all('sinks'), drifts: all('drifts'), shakes: all('shakes'), follows: all('follows'), uneven: all('uneven'), returns: all('returns'), ...reachesOf(engine) };
}

const spread = (values) => [percentile(values, 0.5), percentile(values, 0.95)];
/** `read` cho số giữa và số ở mức 95%; hàng cuối là hai chiều của màn. null là không đo được. */
export const POINTER_ROWS = [
  { name: 'bấm lệch chỗ đang ngắm (px)', step: 1, digits: 1, read: (m) => spread(m.misses), count: (m) => m.misses.length },
  { name: 'tụt xuống khi vừa di vừa bấm (px)', step: 2, digits: 1, read: (m) => spread(m.sinks), count: (m) => m.sinks.length },
  { name: 'trôi trong nửa giây sau khi nhả (px)', step: 1, digits: 1, read: (m) => spread(m.drifts), count: (m) => m.drifts.length },
  { name: 'lắc khi tay yên (px)', step: 1, digits: 1, read: (m) => spread(m.shakes), count: (m) => m.shakes.length },
  { name: 'gợn: mọi lúc, và lúc đi chậm (% tốc độ)', step: 3, digits: 0, read: (m) => [rippleOf(m.uneven), rippleOf(m.uneven.filter((d) => d.usual < DRAWN.slow))], count: (m) => m.uneven.length },
  { name: 'khựng giữa đường (% số lần vẽ)', step: 0.5, digits: 1, read: (m) => [(100 * m.uneven.filter((d) => d.isStuck).length) / Math.max(1, m.uneven.length)], count: (m) => m.uneven.length },
  { name: 'con trỏ đi sau tay (ms)', step: 5, digits: 0, read: (m) => spread(m.follows.map((f) => f.lateMs)), count: (m) => m.follows.length },
  { name: 'cách chỗ tay trong lúc đi (px)', step: 3, digits: 0, read: (m) => spread(m.follows.map((f) => f.offPx)), count: (m) => m.follows.length },
  { name: 'đi lố khi tay dừng (px)', step: 2, digits: 1, read: (m) => spread(m.follows.map((f) => f.overPx)), count: (m) => m.follows.length },
  { name: 'tự đi khi tay trở lại (px)', step: 5, digits: 0, read: (m) => spread(m.returns), count: (m) => m.returns.length },
  { name: 'tay đi hết màn, ngang và dọc (lòng bàn tay)', step: 0.05, digits: 2, read: (m) => [m.width, m.height] },
];

/** Bản ghi từ đây về sau dẫn con trỏ bằng tâm bàn tay. */
const SINCE = '2026-12-30T13-38';
if (process.argv[1] === import.meta.filename) {
  const HERE = import.meta.dirname;
  const sources = process.argv.length > 2 ? process.argv.slice(2).map((p) => resolve(p)) : [join(HERE, '../.cache/score-base'), join(HERE, '../../app/src')];
  for (const src of sources) {
    const engine = { ...(await loadEngine(src)), Glide: (await loadModule(src, 'engines/device/glide.ts')).Glide };
    const measured = measurePointer(engine, { runs: await readRecordings(join(HERE, '../recordings'), engine.unpackHand, SINCE) });
    console.log(`\n${src}`);
    for (const { name, digits, read, count } of POINTER_ROWS) console.log(`${name.padEnd(46)}${read(measured).map((v) => (v?.toFixed(digits) ?? '-').padStart(8)).join('')}${count ? `  trên ${count(measured)}` : ''}`);
  }
}
