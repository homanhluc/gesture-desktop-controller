// Tay tựa yên, chỉ ngón trỏ hay cổ tay cử động: con trỏ có đi theo không, và đổi lại bấm có bị lệch, bấm xong có trôi, tay yên có rung không.
// Các bộ đo khác dời nguyên bàn tay hoặc chỉ nhìn lòng bàn tay, nên không thấy được chuyện này.
//   node tooling/research/feel/finger.mjs [app/src cần chấm ...] [--since 2026-12-30T18-55]
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { flat, percentile, readHand, rigid } from '../../score/hand.mjs';
import { closingsOf } from '../../score/presses.mjs';
import { loadEngine, loadModule, readRecordings } from '../../score/replay.mjs';

const HERE = import.meta.dirname;
/** Từ bản ghi này con trỏ đi theo đầu ngón trỏ, tức là thế tay đang dùng. */
const SINCE = '2026-12-30T18-55';
const [THUMB, TIP] = [4, 8];
const DEFAULT_RANGE = { right: { x: 1.31, y: 0 }, down: { x: 0, y: 0.46 }, rest: { x: 0.5, y: 0.85 } };
const EDGE_PX = 5;
const minus = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const len = (v) => Math.hypot(v.x, v.y);
const tipOf = (h) => h.points[TIP];
const pinchOf = ({ points }) => ({ x: (points[THUMB].x + points[TIP].x) / 2, y: (points[THUMB].y + points[TIP].y) / 2 });
const isAtEdge = ({ displays }, { cursor: c }) => {
  const { x, y, width, height } = displays.find((d) => d.isPrimary).pixels;
  return c.x < x + EDGE_PX || c.y < y + EDGE_PX || c.x > x + width - EDGE_PX || c.y > y + height - EDGE_PX;
};

/** Điểm người dùng đang trỏ đi từ `palms` trong `ms`. `finger` và `wrist`: lòng bàn tay đi dưới mấy phần quãng đó thì là chỉ ngón cử động, hay chỉ xoay cổ tay. */
const STROKE = { ms: 400, palms: 0.15, finger: 0.25, wrist: 0.6, awayMs: 500 };
const KINDS = ['trỏ, chỉ ngón đi xuống', 'trỏ, chỉ ngón đi hướng khác', 'trỏ, xoay cổ tay', 'trỏ, đưa cả tay', 'kéo'];
function followsOf(frames, hands, steps, toPixels) {
  // Gần một cú chạm hay lúc nghỉ thì ngón đi là để bấm hay để co lại, không phải để trỏ.
  const busy = steps.map((s) => (s.touch || s.phase !== 'move' ? s.t : null));
  const next = busy.reduceRight((all, t, i) => { all[i] = t ?? all[i + 1] ?? Infinity; return all; }, []);
  const previous = busy.reduce((all, t, i) => { all[i] = t ?? all[i - 1] ?? -Infinity; return all; }, []);
  const found = [];
  for (let i = 0; i < frames.length; i += 3) {
    let j = i;
    while (j + 1 < frames.length && frames[j + 1].t - frames[i].t <= STROKE.ms) j += 1;
    const isDrag = steps[i].phase === 'dragging';
    const all = Array.from({ length: j - i + 1 }, (_, k) => i + k);
    if (all.length < 5 || !all.every((k) => hands[k] && steps[k].cursor && steps[k].phase === steps[i].phase)) continue;
    if (!isDrag && (steps[i].phase !== 'move' || next[i] - frames[j].t < STROKE.awayMs || frames[i].t - previous[i] < STROKE.awayMs)) continue;
    const { palm } = hands[i];
    const point = isDrag ? pinchOf : tipOf;
    const went = minus(point(hands[j]), point(hands[i]));
    if (len(went) < STROKE.palms * palm || isAtEdge(frames[i], steps[i]) || isAtEdge(frames[j], steps[j])) continue;
    const wanted = toPixels(frames[i], { x: went.x / palm, y: went.y / palm });
    const got = minus(steps[j].cursor, steps[i].cursor);
    const share = flat(rigid(hands[j]), rigid(hands[i])) / len(went);
    const kind = isDrag ? 4 : share < STROKE.finger ? (went.y > 0.7 * len(went) ? 0 : 1) : share < STROKE.wrist ? 2 : 3;
    found.push({ kind, gain: (got.x * wanted.x + got.y * wanted.y) / len(wanted) ** 2 });
  }
  return found;
}

/** Đang trỏ mà con trỏ đứng im từ `ms` trong khi đầu ngón đi từ `palms`, rồi mới đi tiếp. Đầu và cuối đoạn trỏ thì bỏ `edgeMs`: lúc đó ngón còn đang duỗi ra hay co lại. */
const STALL = { ms: 85, palms: 0.05, edgeMs: 500, px: 0.01 };
function stallsOf(frames, hands, steps) {
  const found = [];
  const isOn = (i) => hands[i] && steps[i].cursor && steps[i].phase === 'move' && !steps[i].touch;
  for (let from = 0, to = 0; from < frames.length; from = to + 1) {
    to = from;
    if (!isOn(from)) continue;
    while (to + 1 < frames.length && isOn(to + 1)) to += 1;
    const inner = Array.from({ length: to - from + 1 }, (_, k) => from + k).filter((i) => frames[i].t - frames[from].t >= STALL.edgeMs && frames[to].t - frames[i].t >= STALL.edgeMs);
    let start = inner[0];
    for (const i of inner.slice(1)) {
      if (flat(steps[i].cursor, steps[i - 1].cursor) < STALL.px) continue;
      const ms = frames[i - 1].t - frames[start].t;
      if (ms >= STALL.ms && !isAtEdge(frames[start], steps[start]) && flat(tipOf(hands[i - 1]), tipOf(hands[start])) >= STALL.palms * hands[start].palm) found.push({ ms, next: flat(steps[i].cursor, steps[i - 1].cursor) });
      start = i;
    }
  }
  return found;
}

/** Yên thật: cả lòng bàn tay lẫn đầu ngón đều quanh quẩn một chỗ. Chỉ xét lòng bàn tay thì lúc cố ý vẫy ngón cũng bị tính là rung. */
const REST = { ms: 500, palm: 0.04, tip: 0.07 };
function shakesOf(frames, hands, steps, phase) {
  const shakes = [];
  for (let i = 0; i < frames.length; i += 1) {
    let j = i;
    const isStill = (k) => hands[k] && steps[k].phase === phase && flat(rigid(hands[k]), rigid(hands[i])) < REST.palm * hands[i].palm && flat(tipOf(hands[k]), tipOf(hands[i])) < REST.tip * hands[i].palm;
    while (hands[i] && j + 1 < frames.length && frames[j + 1].t - frames[i].t <= REST.ms && isStill(j + 1)) j += 1;
    if (!isStill(i) || frames[j].t - frames[i].t < REST.ms * 0.85) continue;
    shakes.push(Math.max(...steps.slice(i, j + 1).map((s) => flat(s.cursor, steps[i].cursor))));
    i = j;
  }
  return shakes;
}

/** Bấm lúc cả lòng bàn tay lẫn đầu ngón đã dừng (`quiet`), nên biết chắc đang ngắm chỗ nào. `back`: sau khi nhả, cả lòng bàn tay lẫn đầu ngón về lại thế trước lúc khép, tức là người dùng không định đi đâu. */
const TAP = { beforeMs: 66, answerMs: 400, liftMs: 700, afterMs: 600, palms: 0.15, quiet: { ms: 130, palms: 0.05 }, back: { palm: 0.08, tip: 0.15 } };
const isPress = (button) => ({ commands }) => commands.some((c) => c.type === 'button' && c.isDown && c.button === button);
const isLift = ({ commands }) => commands.some((c) => c.type === 'button' && !c.isDown);
/** `dip`: từ lúc khép tới lúc nhấn, con trỏ bị kéo xa nhất bao nhiêu px. `miss`: chỗ nhấn cách chỗ đang ngắm. `drift`: nhả xong tay về thế cũ thì con trỏ cách chỗ vừa bấm bao xa. */
function tapsOf(hands, steps) {
  return closingsOf(hands).flatMap(({ from, to, kind }) => {
    const aim = steps.findLastIndex((s, i) => i <= from && s.t <= steps[from].t - TAP.beforeMs);
    const press = steps.findIndex((s, i) => i > from && s.t <= steps[to].t + TAP.answerMs && isPress(['left', 'right'][kind])(s));
    if (aim < 0 || press < 0 || !steps[aim].cursor || steps[aim].phase !== 'move' || !hands.slice(aim, press + 1).every(Boolean)) return [];
    const palmsFrom = (i, point) => flat(point(hands[i]), point(hands[aim])) / hands[aim].palm;
    if (hands.slice(aim, to + 1).some((_, k) => palmsFrom(aim + k, rigid) > TAP.palms)) return [];
    if (steps.some((s, i) => i <= aim && steps[aim].t - s.t <= TAP.quiet.ms && !(hands[i] && palmsFrom(i, tipOf) < TAP.quiet.palms))) return [];
    const off = (i) => flat(steps[i].cursor, steps[aim].cursor);
    const lift = steps.findIndex((s, i) => i >= press && isLift(s));
    const end = lift < 0 ? -1 : steps.findLastIndex((s) => s.t <= steps[lift].t + TAP.afterMs);
    const isBack = end > lift && steps[lift].t - steps[press].t < TAP.liftMs && hands.slice(lift, end + 1).every(Boolean) && !steps.slice(lift + 1, end + 1).some((s) => s.touch)
      && palmsFrom(end, rigid) < TAP.back.palm && palmsFrom(end, tipOf) < TAP.back.tip;
    return [{ kind, dip: Math.max(...Array.from({ length: press - aim }, (_, k) => off(aim + k))), miss: off(press), drift: isBack ? flat(steps[end].cursor, steps[lift].cursor) : null }];
  });
}

/** Co ngón nghỉ rồi duỗi ra chỉ tiếp mà bàn tay không dời đi. `curl`: lúc co con trỏ bị kéo lệch bao xa. `open`: vừa chỉ lại, nó tự chạy bao nhiêu px trong nửa giây đầu. */
const BACK = { restMs: 200, beforeMs: 300, watchMs: 500, palms: 0.12 };
function returnsOf(hands, steps) {
  return steps.flatMap((step, i) => {
    if (step.phase !== 'move' || steps[i - 1]?.phase === 'move' || !hands[i]) return [];
    let last = i - 1;
    while (last >= 0 && steps[last].phase !== 'move') last -= 1;
    if (last < 0 || step.t - steps[last].t < BACK.restMs || steps.slice(last, i).some((s) => s.touch)) return [];
    const before = steps.findLastIndex((s, k) => k <= last && s.t <= steps[last].t - BACK.beforeMs);
    const isNear = (k, from) => hands[k] && hands[from] && flat(rigid(hands[k]), rigid(hands[from])) < BACK.palms * hands[from].palm;
    const isHeld = before >= 0 && steps[before].cursor && steps.slice(before, last).every((s, k) => s.phase === 'move' && isNear(before + k, before));
    const end = steps.findLastIndex((s) => s.t <= step.t + BACK.watchMs);
    const isStill = steps.slice(i, end + 1).every((s, k) => s.phase === 'move' && isNear(i + k, i));
    return [{ curl: isHeld ? flat(steps[last + 1].cursor, steps[before].cursor) : null, open: isStill ? Math.max(...steps.slice(i, end + 1).map((s) => flat(s.cursor, step.cursor))) : null }];
  });
}

/** Con trỏ phải đi bao nhiêu px nếu nó theo đúng điểm đang trỏ: tầm tay của bản đang chấm, chưa giảm lúc chậm. */
export async function pixelsOf(src) {
  const { evened, REACH, toStandard } = await loadModule(src, 'engines/pointer/range.ts');
  return ({ range, displays }, palms) => {
    const { width, height } = displays.find((d) => d.isPrimary).pixels;
    const d = toStandard(evened(range ?? DEFAULT_RANGE, { width, height }), palms);
    const own = { x: width / REACH.x, y: height / REACH.y };
    const steepest = Math.max(own.x, own.y);
    return { x: d.x * Math.sqrt(own.x * steepest), y: d.y * Math.sqrt(own.y * steepest) };
  };
}

export function measureFinger(engine, runs, toPixels) {
  const parts = runs.filter(({ frames }) => frames.length > 10).map(({ frames }) => {
    const [hands, steps] = [frames.map(readHand), engine.play(frames)];
    return { follows: followsOf(frames, hands, steps, toPixels), shakes: shakesOf(frames, hands, steps, 'move'), dragShakes: shakesOf(frames, hands, steps, 'dragging'), stalls: stallsOf(frames, hands, steps), taps: tapsOf(hands, steps), returns: returnsOf(hands, steps) };
  });
  return Object.fromEntries(['follows', 'shakes', 'dragShakes', 'stalls', 'taps', 'returns'].map((key) => [key, parts.flatMap((p) => p[key])]));
}

const known = (values) => values.filter((v) => v !== null);
export function printFinger({ follows, shakes, dragShakes, stalls, taps, returns }) {
  const line = (name, values, digits, shares) => console.log(`    ${name.padEnd(46)} n=${String(values.length).padEnd(6)}${shares.map((p) => (percentile(values, p)?.toFixed(digits) ?? '-').padStart(6)).join('')}`);
  console.log(`  con trỏ theo được mấy phần quãng tay trong ${STROKE.ms} ms (1 là đủ)   p10   p50   p90`);
  KINDS.forEach((name, kind) => line(name, follows.filter((f) => f.kind === kind).map((f) => f.gain), 2, [0.1, 0.5, 0.9]));
  console.log('  px                                                           p50   p90   p95');
  const [left, right] = [0, 1].map((kind) => taps.filter((t) => t.kind === kind));
  const rows = [
    ['lắc khi cả tay lẫn ngón đều yên', shakes], ['lắc khi đang kéo mà tay yên', dragShakes],
    ['bấm trái: con trỏ nhúc nhích trước khi nhấn', left.map((t) => t.dip)], ['bấm trái: lệch chỗ đang ngắm', left.map((t) => t.miss)], ['bấm trái: nhả xong tay về thế cũ mà trôi', known(left.map((t) => t.drift))],
    ['bấm phải: con trỏ nhúc nhích trước khi nhấn', right.map((t) => t.dip)], ['bấm phải: lệch chỗ đang ngắm', right.map((t) => t.miss)],
    ['co ngón nghỉ kéo con trỏ lệch đi', known(returns.map((r) => r.curl))], ['nghỉ xong chỉ tiếp, con trỏ tự chạy', known(returns.map((r) => r.open))],
  ];
  for (const [name, values] of rows) line(name, values, 0, [0.5, 0.9, 0.95]);
  console.log(`    đang trỏ mà con trỏ khựng lại: ${stalls.length} lần, tổng ${(stalls.reduce((sum, { ms }) => sum + ms, 0) / 1000).toFixed(1)} giây, rồi bước ${percentile(stalls.map(({ next }) => next), 0.5)?.toFixed(0) ?? '-'} px`);
}

if (process.argv[1] === import.meta.filename) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { since: { type: 'string', default: SINCE } } });
  const sources = positionals.length > 0 ? positionals.map((p) => resolve(p)) : [join(HERE, '../../../app/src')];
  for (const src of sources) {
    const engine = await loadEngine(src);
    console.log(`\n${src}`);
    printFinger(measureFinger(engine, await readRecordings(join(HERE, '../../recordings'), engine.unpackHand, values.since), await pixelsOf(src)));
  }
  process.exit(0);
}
