// So các bản engine con trỏ theo cặp: cùng đoạn tay, cùng đích, cùng sai số của người mô phỏng. Bản đầu là mốc.
//   node tooling/research/feel/compare.mjs <mốc/app/src> <app/src> ...
import { join, resolve } from 'node:path';
import { measureAiming, restsOf } from '../../score/aiming.mjs';
import { percentile } from '../../score/hand.mjs';
import { loadEngine, loadModule, readRecordings } from '../../score/replay.mjs';

const [LIMIT, SINCE, DRAWS] = [120, '2026-12-30T15-20', 2000];
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const PER_SESSION = 24;
/** Mỗi lượt ngồi một số, vì các đích trong một lượt không độc lập. Log để vài đích rất lâu không lấn hết. */
const sessions = (list, size) => Array.from({ length: list.length / PER_SESSION }, (_, i) => mean(list.slice(i * PER_SESSION, (i + 1) * PER_SESSION).filter((r) => !size || r.size === size).map((r) => Math.log(r.ms))));
function change(base, mine) {
  const d = mine.map((v, i) => v - base[i]);
  const draws = Array.from({ length: DRAWS }, () => mean(d.map(() => d[Math.floor(Math.random() * d.length)]))).sort((a, b) => a - b);
  const pct = (v) => `${(100 * (Math.exp(v) - 1)).toFixed(1).replace(/^(?!-)/, '+')}%`;
  return `${pct(mean(d))} [${pct(draws[DRAWS * 0.025])}, ${pct(draws[DRAWS * 0.975])}]`.padEnd(26);
}
const base = {};
for (const src of process.argv.slice(2).map((p) => resolve(p))) {
  const engine = { ...(await loadEngine(src)), Glide: (await loadModule(src, 'engines/device/glide.ts')).Glide, evened: (await loadModule(src, 'engines/pointer/range.ts')).evened };
  const rests = restsOf(await readRecordings(join(import.meta.dirname, '../../recordings'), engine.unpackHand, SINCE));
  console.log(src.split('/').at(-1));
  for (const [name, isStraight, isResting] of [['thuộc méo', false, false], ['đưa thẳng', true, false], ['hay nghỉ', true, true]]) {
    const list = measureAiming(engine, rests, LIMIT, isStraight, isResting);
    base[name] ??= list;
    const from = base[name];
    console.log(`  ${name.padEnd(10)} n=${list.length / PER_SESSION} tb ${mean(list.map((r) => r.ms)).toFixed(0)} ms, bỏ ${String(list.filter((r) => !r.isWon).length).padEnd(3)} tay xa chỗ đầu p50/95 ${[0.5, 0.95].map((p) => percentile(list.map((r) => r.hand), p).toFixed(2)).join('/')} mọi đích ${change(sessions(from), sessions(list))} 24 px ${change(sessions(from, 24), sessions(list, 24))} 80 px ${change(sessions(from, 80), sessions(list, 80))}`);
  }
}
