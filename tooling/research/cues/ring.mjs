// Chọn ô trong vòng tròn: `FOLD`, `LEASH` trong engines/pointer/stick.ts và `LIT`, `SEEN_MS` trong engines/action/wheel.ts. Ba bài, lấy từ tay thật trong bản ghi:
//   1. cú bấm thật: luật đang chấm lấy ô nào, ô khi đó đã lấy sáng được bao lâu trước lúc chạm, và vòng mở ra sau đó có bị bỏ không
//   2. cú gập ngón giữa thật, rồi một nét đưa sạch về từng ô: cuối nét đúng ô nào
//   3. người dùng mô phỏng: cũng cú gập thật đó, nét đầu lệch hướng như đo được trên tay thật, thấy ô sáng sai thì nhích lại theo hình, đúng thì bấm
// Bài 1 và 2 phát lại nguyên bản ghi: bàn tay khi đó đang đuổi theo ô sáng của bản cũ. Bài 3 có phản hồi nhưng người là giả: chỉ dùng để so hai bản với nhau, không phải số của người thật.
//   node tooling/research/cues/ring.mjs [app/src cần chấm ...] [--since 2027-01-01T01-07]     bản đầu tiên phải là bản đã chạy lúc ghi, không thì bài 1 phát lại không khớp
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { percentile } from '../../score/hand.mjs';
import { habitsOf, loadModule, readEntries } from '../../score/replay.mjs';

const { values: { since }, positionals } = parseArgs({ allowPositionals: true, options: { since: { type: 'string', default: '2027-01-01T01-07' } } });
const APP = join(import.meta.dirname, '../../../app/src');
const RECORDINGS = join(import.meta.dirname, '../../recordings');
const SLOTS = [0, 1, 2, 3, 4, 5];
const FREE = SLOTS.map(() => 0);
const STEP_MS = 33;
/** Bản ghi ngắt lâu hơn mức này thì engine bắt đầu lại. */
const BREAK_MS = 1000;
/** Luật đang chấm nhận tay lại từ chừng này trước lúc chạm, với đúng ô đang sáng khi đó. */
const TAKEOVER_MS = 700;
/** Gập ngón giữa thì `middle` xuống dưới `folded`; chỉ tính lần gập trong `withinMs` đầu. Chỗ tay chậm nhất trong `ms` sau đó là nơi nét đưa bắt đầu. */
const FOLDS = { folded: 0.95, withinMs: 1500, ms: 330, leastFrames: 4 };
/** Chụm ngón thì đầu ngón đi bao nhiêu lòng bàn tay trong `ms` trước lúc chạm, đo trên các cú bấm thật. */
const PINCH = { x: 0.16, y: 0.34, ms: 138, from: 0.55, to: 0.13 };
/** Hình tới mắt trễ chừng `lagMs`, nhìn xong quyết định mất `lookMs`. */
const EYES = { lagMs: 66, lookMs: 200, giveUpMs: 12_000 };
/** `dir` lệch hướng nét đầu (độ), `lost` tỉ lệ đưa bừa, `amp` và `nudge` biên độ nét đầu và nét sửa, `relax` thả lỏng về bao nhiêu phần trước khi bấm. Hàng đầu là số đo trên tay thật, các hàng sau là thói quen khác để luật mới không chỉ hợp một kiểu người. */
const PEOPLE = {
  'như bản ghi': { dir: 34, lost: 0.3, amp: 0.63, nudge: 0.38, relax: 0.25 },
  'đã quen': { dir: 18, lost: 0.03, amp: 0.45, nudge: 0.3, relax: 0.25 },
  'thả lỏng rồi mới bấm': { dir: 25, lost: 0.1, amp: 0.55, nudge: 0.35, relax: 0.7 },
  'sửa xong bấm luôn': { dir: 25, lost: 0.1, amp: 0.55, nudge: 0.35, relax: 0, isHasty: true },
  'bấm không cần nhìn': { dir: 11, lost: 0, amp: 0.45, isBlind: true },
};
const ROUNDS = 4;

const radians = (slot) => ((240 + 60 * slot) * Math.PI) / 180;
const smooth = (part) => { const k = Math.min(1, Math.max(0, part)); return k * k * k * (10 - 15 * k + 6 * k * k); };
const share = (part, all) => `${((100 * part) / Math.max(1, all)).toFixed(0)}%`.padStart(4);
const mid = (values, p = 0.5) => percentile(values, p).toFixed(0);
/** Số ngẫu nhiên lặp lại được, để hai bản luật gặp đúng một người dùng. */
function dice(seed) {
  let n = seed;
  const roll = () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 2 ** 32; };
  const normal = () => Math.sqrt(-2 * Math.log(1 - roll())) * Math.cos(2 * Math.PI * roll());
  roll();
  return { roll, normal, around: (middle, spread) => middle * Math.exp(spread * normal()) };
}

/** Mỗi lần vòng mở trong một bản ghi, kể cả chuỗi vòng chế độ rồi vòng việc: đúng những số `stepStick` nhận, và ô đã sáng khi đó. */
function chainsOf(name, entries, { unpackHand, initialGesture, stepGesture }) {
  const chains = [];
  let [gesture, open, side, last] = [initialGesture(), null, 'right', 0];
  for (const e of entries) {
    if (e.config) side = habitsOf(e.config).side;
    if (e.type !== 'frame') continue;
    if (e.t - last > BREAK_MS) gesture = initialGesture();
    last = e.t;
    const step = stepGesture(gesture, e.hands.map(unpackHand), e.t, e.aspect, side, Boolean(e.ring));
    gesture = step.state;
    if (e.ring && !open) chains.push(open = { at: `${name.slice(5, 19)} ${((e.at - entries[0].at) / 1000).toFixed(0)}s`, rings: [], frames: [] });
    if (e.ring && open.rings.at(-1)?.ring !== e.ring) open.rings.push({ ring: e.ring, t: e.t, pick: null });
    if (open && e.picked) Object.assign(open.rings.findLast(({ ring, pick }) => ring === e.picked.ring && pick === null) ?? {}, { pick: e.picked.slot, pickT: e.t });
    if (!e.ring) { open = null; continue; }
    const { hand, lastSeen, resting } = gesture;
    if (hand && lastSeen === e.t) open.frames.push({ t: e.t, tip: hand.tip, center: hand.center, palm: hand.palm, gap: hand.gaps[0], middle: hand.reaches[1], isTouching: step.touch !== null, isFist: resting.isOn, lit: e.lit ?? null });
  }
  return chains.filter(({ frames }) => frames.length > FOLDS.leastFrames);
}

async function readChains() {
  const engine = Object.assign({}, ...(await Promise.all(['shared/recording.ts', 'engines/gesture/gesture.ts'].map((path) => loadModule(APP, path)))));
  const names = (existsSync(RECORDINGS) ? readdirSync(RECORDINGS) : []).filter((name) => name.endsWith('.jsonl.gz') && name >= since).sort();
  return (await Promise.all(names.map(async (name) => chainsOf(name, await readEntries(join(RECORDINGS, name)), engine)))).flat();
}

/** Cần gạt và vòng của một bản app/src. `lit` là ô đang sáng lúc nhận tay. */
const startRing = ({ startStick, openedWheel }, first) => ({ stick: startStick(first), wheel: openedWheel(first.t), since: null });
function stepRing({ stepStick, isStickHeld, openedWheel, stepWheel }, was, f) {
  const stick = stepStick(was.stick, f);
  const since = f.isTouching ? (was.since ?? f.t) : null;
  const { wheel } = stepWheel(was.wheel, { t: f.t, pull: isStickHeld(stick) ? null : stick.pull, isClicked: false, pressedSince: since, isFist: f.isFist, isLowered: false, slots: FREE });
  return { stick, since, wheel: wheel ?? openedWheel(f.t) };
}

/** `then` là bản đã chạy lúc ghi: chỉ nó biết cần gạt khi đó đang ở đâu, nên nó đưa tay tới lúc luật đang chấm nhận. */
function pressesOf(engine, then, chains) {
  return chains.flatMap(({ at, rings, frames }) => rings.flatMap(({ ring, t, pick, pickT }, i) => {
    const [first, last] = [frames.findIndex((f) => f.t >= t), frames.findLastIndex((f) => f.t < pickT)];
    const down = frames.findLastIndex((f, k) => k <= last && f.isTouching && !frames[k - 1]?.isTouching);
    if (pick === null || first < 0 || down <= first) return [];
    const litSince = (k) => frames.findLastIndex((f, n) => n < k && f.lit !== frames[k].lit) + 1;
    const start = Math.max(first, frames.findIndex((f) => f.t >= frames[down].t - TAKEOVER_MS));
    const { stick } = frames.slice(1, start + 1).reduce((was, f) => stepRing(then, was, f), startRing(then, frames[0]));
    const from = litSince(start);
    const given = { since: null, stick: { ...engine.startStick(frames[start]), ...stick }, wheel: { ...engine.openedWheel(frames[start].t), lit: frames[start].lit, litAt: frames[from].t, seen: from > first ? frames[from - 1].lit : null } };
    const { wheel } = frames.slice(start + 1, down + 1).reduce((was, f) => stepRing(engine, was, f), given);
    const shown = litSince(down);
    return [{ at, ring, pick, takes: wheel.lit, shownMs: frames[down].t - frames[shown].t, was: shown > first ? frames[shown - 1].lit : null, next: rings[i + 1] }];
  }));
}

/** Từ lúc vòng mở tới chỗ tay chậm nhất sau cú gập ngón giữa. */
const foldsOf = (chains) => chains.flatMap(({ frames }) => {
  const fold = frames.findIndex((f) => f.middle < FOLDS.folded);
  if (fold < 3 || frames[fold].t - frames[0].t > FOLDS.withinMs) return [];
  const pace = (i) => Math.hypot((frames[i].tip.x - frames[i - 2].tip.x) / frames[i].palm.x, (frames[i].tip.y - frames[i - 2].tip.y) / frames[i].palm.y) / (frames[i].t - frames[i - 2].t);
  const near = frames.map((_, i) => i).filter((i) => i >= fold && frames[i].t <= frames[fold].t + FOLDS.ms);
  const slowest = near.reduce((a, b) => (pace(b) < pace(a) ? b : a));
  const path = frames.slice(0, slowest + 1).filter((f) => !f.isTouching);
  return path.length < FOLDS.leastFrames ? [] : [path];
});

/** Một người đưa ngón từ chỗ cú gập dừng lại. Ngón run như tay thật, cả bàn tay đi theo ngón 0,6 phần. */
function person(engine, fold, { roll, normal }, shake = 0.012) {
  const end = fold.at(-1);
  let ring = fold.slice(1).reduce((was, f) => stepRing(engine, was, f), startRing(engine, fold[0]));
  let [x, y, t, jitter] = [0, 0, end.t, { x: 0, y: 0 }];
  const shown = [{ t, lit: ring.wheel.lit }];
  const put = (gap = PINCH.from, isTouching = false) => {
    t += STEP_MS;
    jitter = { x: 0.7 * jitter.x + shake * normal(), y: 0.7 * jitter.y + shake * normal() };
    ring = stepRing(engine, ring, { t, gap, isTouching, isFist: false, middle: 0.66, palm: end.palm, tip: { x: end.tip.x + (x + jitter.x) * end.palm.x, y: end.tip.y + (y + jitter.y) * end.palm.y }, center: { x: end.center.x + 0.6 * x * end.palm.x, y: end.center.y + 0.6 * y * end.palm.y } });
    shown.push({ t, lit: ring.wheel.lit });
  };
  const go = (dx, dy, ms, gapAt) => {
    const from = { x, y, t };
    while (t < from.t + ms) { const k = smooth((t + STEP_MS - from.t) / ms); [x, y] = [from.x + dx * k, from.y + dy * k]; put(gapAt?.(k)); }
  };
  return {
    go, lit: () => ring.wheel.lit, shown, ms: () => t - end.t, at: () => ({ x, y }),
    changes: () => shown.filter((s, i) => i > 0 && s.lit !== shown[i - 1].lit).length,
    look: () => { const until = t + EYES.lookMs + 60 * roll(); while (t < until) put(); return shown.findLast((s) => s.t <= t - EYES.lagMs)?.lit ?? null; },
    press: () => { go(PINCH.x, PINCH.y, PINCH.ms, (k) => PINCH.from + (PINCH.to - PINCH.from) * k); put(PINCH.to, true); return ring.wheel.lit; },
  };
}

/** Một nét gọn từ chỗ dừng ra giữa ô, không sửa gì: luật có nhận đúng nét đó không. */
function strokeOf(engine, fold, slot, seed) {
  const luck = dice(seed);
  const hand = person(engine, fold, luck, 0.006);
  const [size, lasts] = [0.3 + 0.4 * luck.roll(), 180 + 160 * luck.roll()];
  hand.go(size * Math.cos(radians(slot)), size * Math.sin(radians(slot)), lasts);
  hand.go(0, 0, 200);
  return hand.lit();
}

function choiceOf(engine, fold, slot, { dir, lost, amp, nudge, relax, isHasty, isBlind }, seed) {
  const luck = dice(seed);
  const hand = person(engine, fold, luck);
  const veer = (degrees) => (luck.normal() * degrees * Math.PI) / 180;
  const reach = (angle, size, ms) => hand.go(size * Math.cos(angle), size * Math.sin(angle), ms);
  const [aim, size] = [luck.roll() < lost ? 2 * Math.PI * luck.roll() : radians(slot) + veer(dir), luck.around(amp, 0.42)];
  reach(aim, size, 250 + 300 * Math.min(1, size));
  const done = (taken, tries) => ({ slot, taken, tries, ms: hand.ms(), changes: hand.changes() });
  if (isBlind) { const taken = hand.press(); return done(taken, taken === slot ? 0 : 1); }
  for (let tries = 0; hand.ms() < EYES.giveUpMs; tries++) {
    const seen = hand.look();
    if (seen === slot) {
      const { x, y } = hand.at();
      const back = Math.min(0.9, Math.abs(luck.normal()) * relax);
      reach(Math.atan2(-y, -x) + veer(20), Math.hypot(x, y) * back, 180);
      if (hand.shown.findLast((s) => s.t <= hand.shown.at(-1).t - EYES.lagMs)?.lit === slot) return done(hand.press(), tries);
      continue;
    }
    const [to, from] = [slot, seen].map((s) => (s === null ? { x: 0, y: 0 } : { x: Math.cos(radians(s)), y: Math.sin(radians(s)) }));
    const far = luck.around(nudge, 0.4);
    reach(Math.atan2(to.y - from.y, to.x - from.x) + veer(20), far, 180 + 200 * far);
    if (isHasty) return done(hand.press(), 1);
  }
  return done(null, Infinity);
}

const chains = await readChains();
const folds = foldsOf(chains);
if (folds.length === 0) throw new Error('Chưa có bản ghi nào mở vòng: chạy ./installs/run.sh rồi giơ chữ V vài lần.');
const trials = (run) => Array.from({ length: ROUNDS }, (_, round) => folds.flatMap((fold, i) => SLOTS.map((slot) => run(fold, slot, round * 7919 + i * 131 + slot * 17 + 1)))).flat();
const sources = positionals.length > 0 ? positionals : [APP];
const engines = await Promise.all(sources.map(async (src) => Object.assign({}, ...(await Promise.all(['engines/pointer/stick.ts', 'engines/action/wheel.ts'].map((path) => loadModule(resolve(src), path)))))));
for (const [i, src] of sources.entries()) {
  const engine = engines[i];
  const presses = pressesOf(engine, engines[0], chains);
  console.log(`\n${src}\n1. ${presses.length} cú bấm thật, ${presses.filter((p) => p.takes === p.pick).length} cú vẫn lấy ô cũ`);
  for (const p of presses.filter(({ takes, pick }) => takes !== pick)) console.log(`   ${p.at.padEnd(26)}${p.ring.padEnd(7)}đã lấy ô ${p.pick}, mới sáng ${p.shownMs.toFixed(0)} ms trước lúc chạm (trước đó là ô ${p.was ?? '-'}); giờ lấy ô ${p.takes ?? '-'}${p.next ? `; vòng ${p.next.ring} mở ra sau đó ${p.next.pick === null ? 'bị bỏ' : `lấy ô ${p.next.pick}`}` : ''}`);
  const strokes = trials((fold, slot, seed) => ({ slot, lit: strokeOf(engine, fold, slot, seed) }));
  const count = (rows, test) => share(rows.filter(test).length, rows.length);
  console.log(`2. ${folds.length} cú gập thật rồi một nét về từng ô: đúng ô ${count(strokes, (s) => s.lit === s.slot)}, sai ô ${count(strokes, (s) => s.lit !== null && s.lit !== s.slot)}, không sáng ${count(strokes, (s) => s.lit === null)}`);
  for (const [name, habits] of Object.entries(PEOPLE)) {
    const all = trials((fold, slot, seed) => choiceOf(engine, fold, slot, habits, seed));
    const times = all.map(({ ms }) => ms);
    console.log(`3. ${name.padEnd(21)} xong sau ${mid(times).padStart(5)} ms, p90 ${mid(times, 0.9).padStart(5)}; trúng ngay nét đầu ${count(all, (a) => a.tries === 0)}; đổi ô ${(all.reduce((sum, a) => sum + a.changes, 0) / all.length).toFixed(1)} lần; lấy nhầm ${((100 * all.filter((a) => a.taken !== null && a.taken !== a.slot).length) / all.length).toFixed(1)}%, không lấy được ${count(all, (a) => a.taken === null)}`);
  }
}
process.exit(0);
