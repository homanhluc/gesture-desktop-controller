// Trong từng đề của Ghi bài mẫu, tay thật sự đã làm gì: thấy tay bao nhiêu, có bị coi là đang bận không, ngón cái tới gần ngón trỏ và ngón giữa cỡ nào.
//   node tooling/research/cues/look.mjs [đầu tên file]
import { join } from 'node:path';
import { cuesOf, scoreCues } from '../../score/cues.mjs';
import { loadEngine, loadModule, mainOf, readRecordings } from '../../score/replay.mjs';

const src = join(import.meta.dirname, '../../../app/src');
const engine = await loadEngine(src);
const { initialSession, stepSession } = await loadModule(src, 'engines/session.ts');
const runs = await readRecordings(join(import.meta.dirname, '../../recordings'), engine.unpackHand, process.argv[2], true);
const verdicts = scoreCues(engine, runs);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const gap = (h, tip) => dist(h.world[4], h.world[tip]) / dist(h.world[0], h.world[9]);
const pct = (list, test) => `${Math.round((100 * list.filter(test).length) / Math.max(1, list.length))}%`.padStart(5);
let n = 0;
for (const run of runs) {
  let state = initialSession();
  const views = run.frames.map((f) => {
    const r = stepSession(state, f.hands, f.t, { config: { hand: f.side, speed: 1, displayId: mainOf(f.displays), range: f.range }, displays: f.displays, aspect: f.aspect, head: f.head, isPaused: false, now: () => performance.now() });
    state = r.state;
    return r.view;
  });
  console.log('đề        kết quả  thấy tay  bận   khung  gần nhất: trỏ (lúc)  giữa (lúc)  mặt');
  for (const { name, first, last } of cuesOf(run.frames)) {
    const span = run.frames.slice(first, last + 1);
    const nearest = (tip) => span.reduce((best, f) => { const h = f.hands[0]; const g = h ? gap(h, tip) : Infinity; return g < best.g ? { g, at: f.t - span[0].t } : best; }, { g: Infinity, at: 0 });
    const [i, m] = [nearest(8), nearest(12)];
    console.log(name.padEnd(8), verdicts[n++].verdict.padEnd(8), pct(span, (f) => f.hands.length > 0), pct(views.slice(first, last + 1), (v) => v.isAway), String(span.length).padStart(6), `${i.g.toFixed(2)} (${Math.round(i.at)})`.padStart(16), `${m.g.toFixed(2)} (${Math.round(m.at)})`.padStart(14), span.filter((f) => f.head).length, '/', span.filter((f) => f.head !== undefined).length);
  }
}
