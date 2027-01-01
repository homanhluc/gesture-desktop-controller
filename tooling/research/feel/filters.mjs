// So bộ lọc đang dùng (One Euro) với Kalman và trung bình trượt trên đúng đường đi của đầu ngón trỏ trong bản ghi thật.
// Mốc đúng là đường đã làm mượt đều hai phía nên không trễ. Nó biết cả tương lai, nên chỉ dùng để chấm, không dùng được lúc chạy.
//   node tooling/research/feel/filters.mjs [--since 2026-12-31T23-34] [--through ...] [--every 2]
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { percentile } from '../../score/hand.mjs';
import { replaySessions } from './sessions.mjs';

const FRAME_S = 1 / 30;
const [GAP_MS, LEAST_FRAMES] = [90, 40];
/** Savitzky–Golay bậc hai, 7 điểm: giữ đúng đỉnh và chỗ dừng. */
const SMOOTH = [-2, 3, 6, 7, 6, 3, -2].map((w) => w / 21);
const REACH = (SMOOTH.length - 1) / 2;
/** Tốc độ theo lòng bàn tay mỗi giây. Yên phải kéo dài `settleMs`, không thì đo nhầm lúc bộ lọc còn đang đuổi theo. */
const PACE = { still: 0.12, slow: 0.6, fast: 1.5, stopping: 0.3, settleMs: 400, stopMs: 300 };

const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
const rms = (values) => Math.sqrt(mean(values.map((v) => v * v)));
const towards = (from, to, share) => ({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share });
/** Hệ số của bộ lọc thông thấp bậc một cắt ở `hz`. */
const shareOf = (hz, dt) => 1 / (1 + 1 / (2 * Math.PI * hz * dt));

/** Mỗi bộ lọc là hàm tạo ra một hàm nhận (điểm đo, giây từ khung hình trước) và trả về điểm đã lọc. */
const raw = () => (p) => p;
const average = (share) => () => { let at = null; return (p, dt) => (at = at ? towards(at, p, 1 - (1 - share) ** (dt / FRAME_S)) : p); };
const adaptiveAverage = (least, perSpeed) => () => {
  let [at, last] = [null, null];
  return (p, dt) => { const speed = last ? Math.hypot(p.x - last.x, p.y - last.y) / dt : 0; last = p; return (at = at ? towards(at, p, Math.min(1, least + perSpeed * speed)) : p); };
};
const oneEuro = (cutoffHz, beta, speedHz) => () => {
  let [at, last, speed] = [null, null, { x: 0, y: 0 }];
  return (p, dt) => {
    if (last) speed = towards(speed, { x: (p.x - last.x) / dt, y: (p.y - last.y) / dt }, shareOf(speedHz, dt));
    last = p;
    return (at = at ? towards(at, p, shareOf(cutoffHz + beta * Math.hypot(speed.x, speed.y), dt)) : p);
  };
};
/** Nhiễu của một số đo lúc tay yên, đo trên chính các bản ghi này. */
const MEASURED = 0.0052;
/** Kalman vận tốc đều, mỗi trục một bộ. `q` là mật độ nhiễu gia tốc: nhỏ thì mượt mà trễ, lớn thì bám mà rung. */
const kalmanAxis = (q) => {
  let [x, v, a, b, c] = [null, 0, MEASURED ** 2, 0, 4];
  return (z, dt) => {
    if (x === null) return (x = z);
    x += v * dt;
    [a, b, c] = [a + 2 * dt * b + dt * dt * c + (q * dt ** 3) / 3, b + dt * c + (q * dt ** 2) / 2, c + q * dt];
    const [kx, kv, off] = [a / (a + MEASURED ** 2), b / (a + MEASURED ** 2), z - x];
    [x, v, a, b, c] = [x + kx * off, v + kv * off, (1 - kx) * a, (1 - kx) * b, c - kv * b];
    return x;
  };
};
const kalman = (q) => () => { const [x, y] = [kalmanAxis(q), kalmanAxis(q)]; return (p, dt) => ({ x: x(p.x, dt), y: y(p.y, dt) }); };

/** Đầu ngón trỏ lúc đang trỏ, theo lòng bàn tay, cắt thành từng đoạn liền. Cỡ bàn tay lấy chung một số cho cả đoạn để không đo nhầm nhiễu của nó. */
function tracksOf(runs) {
  return runs.flatMap(({ frames }) => {
    const spans = frames.reduce((all, f, i) => {
      if (!f.hand || f.isBusy || f.phase !== 'move') return all;
      const follows = all.length > 0 && all.at(-1).at(-1) === frames[i - 1] && f.t - frames[i - 1].t < GAP_MS;
      if (follows) all.at(-1).push(f); else all.push([f]);
      return all;
    }, []);
    return spans.filter((span) => span.length >= LEAST_FRAMES).map((span) => {
      const [width, height] = ['x', 'y'].map((axis) => percentile(span.map((f) => f.hand.palm[axis]), 0.5));
      const points = span.map((f) => ({ t: f.t, x: f.hand.tip.x / width, y: f.hand.tip.y / height }));
      const truth = points.map((_, i) => (i < REACH || i >= points.length - REACH ? null
        : { x: SMOOTH.reduce((sum, w, k) => sum + w * points[i + k - REACH].x, 0), y: SMOOTH.reduce((sum, w, k) => sum + w * points[i + k - REACH].y, 0) }));
      return points.map((p, i) => ({ ...p, truth: truth[i], speed: truth[i - 1] && truth[i + 1] ? { x: (truth[i + 1].x - truth[i - 1].x) / ((points[i + 1].t - points[i - 1].t) / 1000), y: (truth[i + 1].y - truth[i - 1].y) / ((points[i + 1].t - points[i - 1].t) / 1000) } : null }));
    });
  });
}

function measure(tracks, create) {
  const found = { shake: [], slow: [], fast: [], lateMs: [], over: [] };
  for (const track of tracks) {
    const filter = create();
    let [before, movedAt, stopped] = [null, 0, null];
    track.forEach(({ t, x, y, truth, speed }, i) => {
      const at = filter({ x, y }, i > 0 ? (t - track[i - 1].t) / 1000 : FRAME_S);
      const pace = speed && Math.hypot(speed.x, speed.y);
      if (speed && before) {
        const off = { x: at.x - truth.x, y: at.y - truth.y };
        if (pace >= PACE.still) movedAt = t;
        if (pace < PACE.still && t - movedAt > PACE.settleMs) found.shake.push(Math.hypot(at.x - before.x, at.y - before.y));
        if (pace >= PACE.still && pace < PACE.slow) found.slow.push(Math.hypot(off.x, off.y));
        if (pace > PACE.fast) {
          stopped = { t, x: speed.x / pace, y: speed.y / pace };
          found.fast.push(Math.hypot(off.x, off.y));
          found.lateMs.push((-1000 * (off.x * stopped.x + off.y * stopped.y)) / pace);
        }
        if (stopped && pace < PACE.stopping && t - stopped.t < PACE.stopMs) found.over.push(Math.max(0, off.x * stopped.x + off.y * stopped.y));
      }
      before = at;
    });
  }
  return { shake: 1000 * rms(found.shake), slow: 1000 * rms(found.slow), fast: 1000 * rms(found.fast), lateMs: percentile(found.lateMs, 0.5), over: 1000 * percentile(found.over, 0.95) };
}

const { values } = parseArgs({ options: { since: { type: 'string', default: '2026-12-31T23-34' }, through: { type: 'string' }, every: { type: 'string', default: '1' } } });
const tracks = tracksOf(await replaySessions(join(import.meta.dirname, '../../../app/src'), { ...values, every: Number(values.every) }));
const FILTERS = {
  'không lọc': raw, 'ĐANG DÙNG: One Euro 1 Hz, β 12': oneEuro(1, 12, 4), 'One Euro 0,6 Hz, β 16': oneEuro(0.6, 16, 4),
  ...Object.fromEntries([0.0003, 0.03, 0.3, 3].map((q) => [`Kalman vận tốc đều, q ${q}`, kalman(q)])),
  ...Object.fromEntries([0.2, 0.35, 0.5].map((share) => [`trung bình trượt ${share}`, average(share)])), 'trung bình trượt theo tốc độ 0,1 + 0,2v': adaptiveAverage(0.1, 0.2),
};
console.log(`${tracks.length} đoạn trỏ. Phần nghìn lòng bàn tay, trừ cột trễ.\n${''.padEnd(40)}rung lúc yên  lệch lúc chậm  lệch lúc nhanh  trễ (ms)  đi lố p95`);
for (const [name, filter] of Object.entries(FILTERS)) {
  const m = measure(tracks, filter);
  console.log(`${name.padEnd(40)}${m.shake.toFixed(2).padStart(12)}${m.slow.toFixed(1).padStart(15)}${m.fast.toFixed(1).padStart(16)}${m.lateMs.toFixed(1).padStart(10)}${m.over.toFixed(1).padStart(11)}`);
}
