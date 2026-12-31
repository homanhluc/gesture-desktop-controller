// So các bản engine con trỏ theo cặp: cùng đoạn tay, cùng đích, cùng sai số của người mô phỏng. Bản đầu là mốc. Mỗi bản chạy một tiến trình riêng cho nhanh.
//   node tooling/research/feel/compare.mjs <mốc/app/src> <app/src> ...
import { execFile } from 'node:child_process';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { measureAiming, PEOPLE, restsOf } from '../../score/aiming.mjs';
import { percentile } from '../../score/hand.mjs';
import { loadEngine, loadModule, readRecordings } from '../../score/replay.mjs';

const [LIMIT, SINCE, DRAWS] = [120, '2026-12-30T15-20', 2000];
const ONE = '--one';
const HOW = { ...PEOPLE, 'chỉ ngón trỏ, hay nghỉ': { isFinger: true, isStraight: true, isResting: true } };
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
/** Mỗi lượt ngồi một số, vì các đích trong một lượt không độc lập. Log để vài đích rất lâu không lấn hết. */
const sessions = (list, ids, size) => ids.map((id) => mean(list.filter((r) => r.id === id && (!size || r.size === size)).map((r) => Math.log(r.ms))));
function change(base, mine) {
  const d = mine.map((v, i) => v - base[i]);
  const draws = Array.from({ length: DRAWS }, () => mean(d.map(() => d[Math.floor(Math.random() * d.length)]))).sort((a, b) => a - b);
  const pct = (v) => `${(100 * (Math.exp(v) - 1)).toFixed(1).replace(/^(?!-)/, '+')}%`;
  return `${pct(mean(d))} [${pct(draws[DRAWS * 0.025])}, ${pct(draws[DRAWS * 0.975])}]`.padEnd(26);
}

async function measure(src) {
  const engine = { ...(await loadEngine(src)), Glide: (await loadModule(src, 'engines/device/glide.ts')).Glide, evened: (await loadModule(src, 'engines/pointer/range.ts')).evened };
  const rests = restsOf(await readRecordings(join(import.meta.dirname, '../../recordings'), engine.unpackHand, SINCE));
  return Object.fromEntries(Object.entries(HOW).map(([name, how]) => [name, measureAiming(engine, rests, { ...how, limit: LIMIT })]));
}

if (process.argv[2] === ONE) {
  process.stdout.write(JSON.stringify(await measure(process.argv[3])));
} else {
  const sources = process.argv.slice(2).map((p) => resolve(p));
  const run = promisify(execFile);
  const measured = await Promise.all(sources.map(async (src) => JSON.parse((await run(process.execPath, [import.meta.filename, ONE, src], { maxBuffer: 2 ** 28 })).stdout)));
  for (const name of Object.keys(HOW)) {
    console.log(name);
    // Bản nào không nhận bàn tay ở một đoạn thì bỏ đoạn đó ở mọi bản.
    const ids = [...new Set(measured[0][name].map((r) => r.id))].filter((id) => measured.every((all) => all[name].some((r) => r.id === id)));
    const lists = measured.map((all) => all[name].filter((r) => ids.includes(r.id)));
    const against = (list, size) => change(sessions(lists[0], ids, size), sessions(list, ids, size));
    lists.forEach((list, i) => console.log(`  ${sources[i].split('/').slice(-2).join('/').padEnd(24)} n=${ids.length} tb ${mean(list.map((r) => r.ms)).toFixed(0)} ms, bỏ ${String(list.filter((r) => !r.isWon).length).padEnd(4)} tay xa chỗ đầu p50/95 ${[0.5, 0.95].map((p) => percentile(list.map((r) => r.hand), p).toFixed(2)).join('/')} mọi đích ${against(list)} 24 px ${against(list, 24)}`));
  }
}
