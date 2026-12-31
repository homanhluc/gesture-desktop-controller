// Phần khoá lúc tay chạm mặt: chặn bao nhiêu thời gian điều khiển thật, làm mất bao nhiêu việc, và cỡ tay so với mặt lúc đó.
//   node tooling/research/cues/blocked.mjs [đầu tên file]
import { join } from 'node:path';
import { percentile } from '../../score/hand.mjs';
import { actsOf, loadEngine, loadModule, mainOf, readRecordings } from '../../score/replay.mjs';

const src = join(import.meta.dirname, '../../../app/src');
const { unpackHand } = await loadEngine(src);
const { initialSession, stepSession } = await loadModule(src, 'engines/session.ts');
const d = (h, a, c, k) => Math.hypot((h[a].x - h[c].x) * k, h[a].y - h[c].y);
const groups = {};
for (const isDrill of [false, true]) for (const { name, frames } of await readRecordings(join(import.meta.dirname, '../../recordings'), unpackHand, process.argv[2] ?? '2026-12-31T02', isDrill)) {
  if (!frames.some((f) => f.head)) continue;
  let [on, off] = [initialSession(), initialSession()];
  for (const f of frames) {
    const cue = isDrill ? (f.cue && f.t > f.cue.t + 900 ? f.cue.name : null) : 'dùng thật';
    const step = (state, head) => stepSession(state, f.hands, f.t, { config: { hand: f.side, speed: 1, displayId: mainOf(f.displays), range: f.range }, displays: f.displays, aspect: f.aspect, head, isPaused: false });
    const [a, b] = [step(on, f.head), step(off, null)];
    [on, off] = [a.state, b.state];
    if (!cue || !f.hands.length) continue;
    const g = groups[`${name} ${cue}`] ??= { n: 0, away: 0, kept: 0, free: 0, ratios: [], ratiosAway: [] };
    g.n += 1;
    g.kept += actsOf(a.commands).length;
    g.free += actsOf(b.commands).length;
    if (a.view.isAway) g.away += 1;
    const box = on.presence.head?.box;
    const h = f.hands[0].landmarks;
    if (box) (a.view.isAway ? g.ratiosAway : g.ratios).push(Math.max(d(h, 0, 9, f.aspect), 1.4 * d(h, 5, 17, f.aspect)) / (box.width * f.aspect));
  }
}
const q = (l) => (l.length ? [0.05, 0.5, 0.95].map((p) => percentile(l, p).toFixed(2)).join('/') : '-').padEnd(16);
console.log('bản ghi, lúc                     khung   khoá  việc còn/nếu không khoá  cỡ tay lúc không khoá  lúc khoá (p5/50/95)');
for (const [k, g] of Object.entries(groups)) console.log(k.padEnd(32), String(g.n).padStart(6), `${Math.round((100 * g.away) / g.n)}%`.padStart(6), `${g.kept}/${g.free}`.padStart(12), '            ', q(g.ratios), '     ', q(g.ratiosAway));
