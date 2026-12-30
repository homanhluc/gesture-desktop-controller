// Phần nhận tay tốn thời gian vào đâu trong lần dùng thật: có tay hay không có tay, và tay trở lại thì bao lâu mới có việc đầu tiên.
// node tooling/research/vision-cost/idle.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { constants, gunzipSync } from 'node:zlib';

const DIR = join(import.meta.dirname, '../../recordings');
const quantile = (values, p) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))];
const show = (values) => `n ${values.length}, p5 ${quantile(values, 0.05)?.toFixed(1)}, p50 ${quantile(values, 0.5)?.toFixed(1)}, p95 ${quantile(values, 0.95)?.toFixed(1)}`;
const ms = { seen: [], none: [] };
const [gaps, firsts, modes] = [[], [], {}];
for (const name of readdirSync(DIR).filter((f) => f.endsWith('.gz'))) {
  const text = gunzipSync(readFileSync(join(DIR, name)), { finishFlush: constants.Z_SYNC_FLUSH }).toString();
  let [mode, lastSeen, back, last, wasSeen] = ['off', null, null, null, false];
  for (const line of text.split('\n')) {
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.type === 'mode') mode = e.mode;
    if (e.type !== 'frame') continue;
    if (last !== null && e.t < last) lastSeen = back = null;
    const took = last === null ? 0 : Math.min(200, Math.max(0, e.t - last));
    last = e.t;
    const isSeen = e.hands.length > 0;
    const row = (modes[mode] ??= { seen: 0, none: 0, idle5: 0 });
    row[isSeen ? 'seen' : 'none'] += took / 60000;
    if (!isSeen && lastSeen !== null && e.t - lastSeen > 5000) row.idle5 += took / 60000;
    ms[isSeen ? 'seen' : 'none'].push(e.inferenceMs);
    if (isSeen) {
      if (lastSeen !== null && !wasSeen) { gaps.push(e.t - lastSeen); if (e.t - lastSeen > 5000) back = e.t; }
      lastSeen = e.t;
    }
    wasSeen = isSeen;
    if (back !== null && e.commands.some((c) => c.type !== 'move')) { firsts.push(e.t - back); back = null; }
  }
}
console.log('phút theo chế độ:', Object.fromEntries(Object.entries(modes).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([a, b]) => [a, +b.toFixed(1)]))])));
console.log('model khi thấy tay (ms):', show(ms.seen));
console.log('model khi không có tay (ms):', show(ms.none));
for (const [a, b] of [[0, 200], [200, 500], [500, 1000], [1000, 5000], [5000, Infinity]]) console.log(`mất tay ${a}–${b} ms: ${gaps.filter((g) => g > a && g <= b).length} lần`);
console.log('vắng tay trên 5 giây rồi trở lại, tới việc đầu tiên (ms):', show(firsts));
