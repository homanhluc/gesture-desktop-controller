// Những gì finger.mjs bỏ qua ở đầu đoạn trỏ. Chỉ đọc file cục bộ, không chạy ứng dụng.
// node tooling/research/feel/starts.mjs --since 2027-01-01T08-16-53 --seconds 360 [--list] [--replay app/src]
import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { flat, percentile } from '../../score/hand.mjs';
import { loadModule, readEntries } from '../../score/replay.mjs';
import { measureFinger, pixelsOf } from './finger.mjs';

const { values: opts } = parseArgs({ options: {
  since: { type: 'string' }, through: { type: 'string' }, seconds: { type: 'string' },
  list: { type: 'boolean' }, replay: { type: 'string' },
} });
const folder = join(import.meta.dirname, '../../recordings');
const names = readdirSync(folder).filter((name) => name.endsWith('.jsonl.gz')).map((name) => name.slice(0, -'.jsonl.gz'.length)).sort();
const since = opts.since ?? names.at(-1);
const files = names.filter((name) => name >= since && (!opts.through || name <= opts.through));
if (!files.length) throw Error('Không có phiên trong khoảng này.');
const seconds = opts.seconds === undefined ? Infinity : Number(opts.seconds);
if (!(seconds > 0)) throw Error('--seconds phải dương.');
const src = opts.replay ? resolve(opts.replay) : join(import.meta.dirname, '../../../app/src');
const [{ unpackHand }, { bind }, { initialSession, stepSession }] = await Promise.all(
  ['shared/recording.ts', 'main/signs.ts', 'engines/session.ts'].map((file) => loadModule(src, file)),
);

// Dùng đúng tầm tay, tốc độ, cấu hình cử chỉ và vòng của phiên. Không có ảnh để phát lại tự động focus.
// Mặc định đo vị trí và trạng thái đã ghi. Engine bổ sung đặc trưng ngón và lý do chờ.
async function runsOf(name) {
  const entries = await readEntries(join(folder, name + '.jsonl.gz'));
  const runs = [];
  let config, bound, displays, mode, state, frames;
  for (const e of entries) {
    const s = (e.at - entries[0].at) / 1000;
    if (s > seconds) break;
    if (e.displays) displays = e.displays;
    if (e.config) {
      config = e.config;
      bound = bind(config, entries[0].platform.os);
    }
    if (e.type === 'mode') { mode = e.mode; state = null; }
    if (e.type !== 'frame' || mode !== 'on') continue;
    const { t, head, aspect } = e;
    const hands = e.hands.map(unpackHand);
    const dt = state ? t - frames.at(-1).t : Infinity;
    if (dt <= 0 || dt > 1000) {
      state = initialSession();
      state.cursor.position = e.cursor;
      frames = [];
      runs.push({ name, frames });
    }
    const out = stepSession(state, hands, t, { ...bound, displays, config, head, aspect, hasLens: config.lens, isPaused: false });
    state = out.state;
    const { gesture, cursor, wheel, homing, trail } = state;
    const hand = gesture.lastSeen === t ? gesture.hand : null;
    const waiting = !wheel && !homing && !cursor.isFrozen && cursor.landingSince === null && !!cursor.held;
    const replay = opts.replay ? { commands: out.commands, cursor: wheel?.from ?? cursor.position, phase: out.view.phase, touch: out.view.touch, ring: wheel?.ring } : {};
    const straight = trail.at(-1)?.t === t ? trail.at(-1).straight : null;
    const outside = !wheel && !homing && gesture.tracking === 'ready' && !gesture.aiming.isOn && !gesture.contact && !state.interaction.swipe;
    frames.push({ ...e, ...replay, s, hands, hand, waiting, outside, straight, recorded: e.cursor, range: config.range, speed: config.speed, displays });
  }
  return runs;
}

const displacement = (a, b) => Math.hypot((b.tip.x - a.tip.x) / a.palm.x, (b.tip.y - a.tip.y) / a.palm.y);
const moving = (f) => f.phase === 'move' && !f.ring && !f.touch && f.hand && f.cursor;
const tilted = (f) => f.phase === 'tracking' && !f.ring && !f.touch && f.outside && f.hand?.isRaised && f.straight >= 0.9
  && f.hand.gaps[0] > 0.33 && f.hand.bend > 45 && f.hand.bend <= 55;
// Khi so các bản, chọn theo vị trí đã ghi để tránh đổi mẫu chỉ vì bản thử đưa con trỏ tới mép.
const inside = ({ displays, recorded: p }) => p && displays.some(({ pixels: r }) =>
  p.x >= r.x + 5 && p.x < r.x + r.width - 5 && p.y >= r.y + 5 && p.y < r.y + r.height - 5);

function* spans(frames, test, minMs) {
  for (let i = 0; i < frames.length;) {
    if (!test(frames[i])) { i++; continue; }
    let j = i + 1;
    while (j < frames.length && frames[j].t - frames[j - 1].t < 90 && test(frames[j])) j++;
    if (frames[j - 1].t - frames[i].t >= minMs) yield frames.slice(i, j);
    i = j;
  }
}

// Tách riêng tầng con trỏ. Đầu ngón đi ngang 0,1 lòng bàn tay trong 300 ms rồi dừng, không có nhiễu.
// Trước khi đi, hoặc trỏ liên tục hoặc thôi trỏ 3 khung rồi trở lại đúng chỗ cũ.
async function probe({ range, speed, displays }) {
  const { initialCursor, stepCursor } = await loadModule(src, 'engines/pointer/cursor.ts');
  const { evened, DEFAULT_RANGE } = await loadModule(src, 'engines/pointer/range.ts');
  const screen = displays.find((d) => d.isPrimary).pixels;
  const ctx = { screen, range: evened(range ?? DEFAULT_RANGE, screen), speed };
  const origin = { x: screen.x + screen.width / 2, y: screen.y + screen.height / 2 };
  const palm = { x: 0.08, y: 0.14 }, control = { x: 0.5, y: 0.5 };
  for (const resume of [false, true]) {
    let state = initialCursor(origin);
    for (let n = -60; n <= 36; n++) {
      const isFrozen = resume && n >= -3 && n < 0;
      const tip = isFrozen ? null : { x: 0.5 + Math.max(0, Math.min(1, n / 9)) * 0.1 * palm.x, y: 0.35 };
      state = stepCursor(state, {
        t: (n + 61) * 1000 / 30, control, palm, tip, isFrozen, follow: 1, toThumb: { x: 0, y: 1 },
        isTapping: false, isOpening: false, isDragging: false,
      }, ctx);
    }
    console.log('Thử tín hiệu sạch theo cấu hình cuối, px sau 1,2 s', resume ? '· trỏ lại' : '· liên tục', flat(state.position, origin).toFixed(2));
  }
}

const starts = [], blocked = [], drift = [];
let lastFrame;
const toPixels = await pixelsOf(src);
for (const name of files) {
  const runs = await runsOf(name);
  for (const { frames } of runs) {
    lastFrame = frames.at(-1);
    for (const span of spans(frames, moving, 400)) {
      const first = span[0];
      if (!inside(first)) continue;
      let distance = 0, end;
      for (end of span) {
        if (flat(first.cursor, end.cursor) > 5) break;
        distance = Math.max(distance, displacement(first.hand, end.hand));
      }
      // Nếu không ra khỏi 5 px thì chỉ biết thời gian chờ tối thiểu đến hết đoạn.
      starts.push({ name, s: first.s, ms: end.t - first.t, distance, waiting: first.waiting });
    }
    for (const span of spans(frames, tilted, 150)) {
      const first = span[0], last = span.at(-1);
      blocked.push({ name, s: first.s, ms: last.t - first.t, distance: displacement(first.hand, last.hand) });
    }
  }
  const { taps } = measureFinger({ play: (frames) => frames }, runs, toPixels);
  for (const tap of taps) if (tap.kind === 0 && tap.drift !== null) drift.push(tap.drift);
}
const slow = starts.filter((r) => r.ms >= 150 && r.distance > 0.08);
console.log(opts.replay ?? 'Đã ghi', '· số lượt trỏ', starts.length, '· thời gian tới >5 px, p50 (ms)', percentile(starts.map((r) => r.ms), 0.5)?.toFixed(1) ?? '—');
console.log('Chờ ≥150 ms và ngón dịch >0,08 lòng bàn tay', slow.length, '· đang bị giữ lúc bắt đầu', slow.filter((r) => r.waiting).length);
console.log('Ngón thẳng ở góc (45°, 55°] còn chờ ≥150 ms', blocked.length, '· dịch >0,08 từ đầu tới cuối', blocked.filter((r) => r.distance > 0.08).length);
console.log('Trôi sau nhả trái khi tay quay lại, số mẫu', drift.length, '· p95 (px)', percentile(drift, 0.95)?.toFixed(1) ?? '—');
if (lastFrame) await probe(lastFrame);
if (opts.list) for (const r of [...blocked, ...slow]) {
  console.log(r.name, r.s.toFixed(3), r.waiting === undefined ? 'tracking' : r.waiting ? 'move (giữ)' : 'move', Math.round(r.ms), r.distance.toFixed(3));
}
