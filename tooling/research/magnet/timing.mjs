// Lúc người dùng bấm thật thì viền đã kịp hiện chưa, và viền có chớp không: phát lại tay thật trên một màn hình tưởng tượng phủ kín nút.
// Bản ghi không có hình màn hình nên chỗ có nút là giả; tốc độ tay, lúc dừng và lúc bấm là thật.
//   node tooling/research/magnet/timing.mjs [--since 2026-12-31T18] [app/src cần chấm ...]
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { percentile } from '../../score/hand.mjs';
import { loadModule, readEntries } from '../../score/replay.mjs';

const RECORDINGS = join(import.meta.dirname, '../../recordings');
const BREAK_MS = 1000;
/** Viền hiện chưa được chừng này đã đổi hay tắt thì mắt thấy là chớp. */
const BLINK_MS = 150;
const FLAT = { times: 1.6, px: 2, reach: 24 };
/** Nút rời nhau như thanh công cụ, và nút nhỏ sát nhau như lưới biểu tượng. */
const DESKS = { 'nút 96×34 cách nhau 24×16': { width: 96, height: 34, x: 120, y: 50 }, 'nút 40×40 sát nhau': { width: 40, height: 40, x: 40, y: 40 } };

const distanceTo = (r, p) => Math.hypot(Math.max(r.x - p.x, 0, p.x - (r.x + r.width - 1)), Math.max(r.y - p.y, 0, p.y - (r.y + r.height - 1)));
const around = (desk, p) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => ({ x: (Math.floor(p.x / desk.x) + i) * desk.x + (desk.x - desk.width) / 2, y: (Math.floor(p.y / desk.y) + j) * desk.y + (desk.y - desk.height) / 2, width: desk.width, height: desk.height })));
const under = (desk, p) => around(desk, p).find((r) => distanceTo(r, p) === 0) ?? null;
/** Trả lời như `findTarget`. Bản trước khi có `objects.ts` không cho viền lúc con trỏ đã nằm trên nút. */
const finderOn = (desk, isOld) => (p) => {
  const [first, second] = around(desk, p).map((r) => ({ r, away: distanceTo(r, p) })).sort((a, b) => a.away - b.away);
  if (first.away === 0) return isOld ? null : first.r;
  return first.away > FLAT.reach || second.away <= first.away * FLAT.times + FLAT.px ? null : first.r;
};
const keyOf = (r) => r && `${r.x},${r.y}`;
const isQuickClick = (commands) => [true, false].every((isDown) => commands.some((c) => c.type === 'button' && c.button === 'left' && c.isDown === isDown));

async function replay(src, files, desk) {
  const [{ unpackHand }, { bind }, { initialSession, stepSession }, { defaultConfig }] = await Promise.all(['shared/recording.ts', 'main/signs.ts', 'engines/session.ts', 'shared/config.ts'].map((f) => loadModule(src, f)));
  const [usual, targetAt] = [defaultConfig(), finderOn(desk, !existsSync(join(src, 'engines/pointer/objects.ts')))];
  const clicks = [];
  const waits = [];
  let [blinks, changes, frames] = [0, 0, 0];
  for (const entries of files) {
    let [config, bound, displays, mode, state, last] = [null, null, null, 'off', null, 0];
    let [shown, shownAt, cell, cellAt] = [null, 0, null, 0];
    for (const e of entries) {
      if (e.displays) displays = e.displays;
      if (e.config) { config = { ...usual, ...e.config, gestures: { ...usual.gestures, ...e.config.gestures } }; bound = bind(config, entries[0].platform.os); }
      if (e.type === 'mode') { mode = e.mode; state = null; }
      if (e.type !== 'frame' || mode !== 'on') continue;
      const { t, head, aspect } = e;
      if (!state || t <= last || t - last > BREAK_MS) { state = initialSession(); state.cursor.position = e.cursor; }
      last = t;
      const [aimed, border] = [state.wheel ? null : state.cursor.position, state.focus.shown];
      const out = stepSession(state, e.hands.map(unpackHand), t, { ...bound, displays, config, head, aspect, hasLens: config.lens ?? true, isPaused: false, targetAt });
      ({ state } = out);
      if (isQuickClick(out.commands) && aimed) clicks.push({ hasBorder: border !== null, isOn: under(desk, aimed) !== null, isRight: border !== null && keyOf(border) === keyOf(under(desk, aimed)) });
      frames += state.gesture.hand ? 1 : 0;
      const [now, here] = [keyOf(state.focus.shown), state.cursor.position && keyOf(under(desk, state.cursor.position))];
      if (here !== cell) [cell, cellAt] = [here, t];
      if (now === shown) continue;
      changes += 1;
      if (shown && t - shownAt < BLINK_MS) blinks += 1;
      if (now && now === cell) waits.push(t - cellAt);
      [shown, shownAt] = [now, t];
    }
  }
  return { clicks, waits, minutes: (frames * 33) / 60_000, blinks, changes };
}

const args = process.argv.slice(2);
const since = args[0] === '--since' ? args.splice(0, 2)[1] : '2026-12-31T18';
const files = await Promise.all(readdirSync(RECORDINGS).filter((f) => f.endsWith('.jsonl.gz') && f >= since).sort().map((f) => readEntries(join(RECORDINGS, f))));
const share = (list, test) => `${((100 * list.filter(test).length) / list.length).toFixed(0)}%`;
for (const src of (args.length > 0 ? args : [join(import.meta.dirname, '../../../app/src')]).map((p) => resolve(p))) {
  console.log(`\n${src}`);
  for (const [name, desk] of Object.entries(DESKS)) {
    const { clicks, waits, minutes, blinks, changes } = await replay(src, files, desk);
    console.log(`${name.padEnd(28)}${clicks.length} cú bấm nhanh, có viền ${share(clicks, (c) => c.hasBorder)}; trong nút thì có viền đúng nút ${share(clicks.filter((c) => c.isOn), (c) => c.isRight)}. Vào nút tới lúc có viền p50/p90 ${[0.5, 0.9].map((p) => percentile(waits, p)?.toFixed(0) ?? '–').join('/')} ms. Mỗi phút viền đổi ${(changes / minutes).toFixed(0)} lần, chớp ${(blinks / minutes).toFixed(1)} lần.`);
  }
}
