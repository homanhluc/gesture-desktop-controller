// Bung ba ngón khác chữ V ở đâu: đo ngón cái trong đoạn bung mẫu, so với mọi lúc app nhận là chữ V ở các bản ghi khác.
//   node tooling/research/cues/burst-v.mjs <đầu tên file làm mẫu> <từ giây> <tới giây>
import { join } from 'node:path';
import { percentile } from '../../score/hand.mjs';
import { loadEngine, loadModule, readRecordings } from '../../score/replay.mjs';
const src = join(import.meta.dirname, '../../../app/src');
const { unpackHand } = await loadEngine(src);
const { initialGesture, stepGesture } = await loadModule(src, 'engines/gesture/gesture.ts');
const [name, from, to] = process.argv.slice(2);
const [burst, holds] = [[], []];
for (const run of await readRecordings(join(import.meta.dirname, '../../recordings'), unpackHand)) {
  let [state, since, current] = [initialGesture(), null, []];
  const end = () => { if (since !== null && current.length > 10) holds.push({ name: `${run.name.slice(5, 16)}@${since.toFixed(1)}`, frames: current }); [since, current] = [null, []]; };
  for (const f of run.frames) {
    state = stepGesture(state, f.hands, f.t, f.aspect, f.side).state;
    const { hand } = state;
    if (!hand || state.lastSeen !== f.t) { end(); continue; }
    const m = { index: hand.gaps[0], middle: hand.gaps[1], thumbStraight: hand.thumb.straight, apart: hand.thumb.apart, spread: hand.spread, thumbFan: hand.splay.thumb, vs: hand.victory.straight, others: hand.victory.others };
    const isDemo = run.name.startsWith(name) && f.s >= from && f.s <= to;
    if (isDemo) { if (m.vs >= 0.92 && m.index >= 0.85 && m.middle >= 1.15) burst.push(m); continue; }
    if (state.victory.isOn) { since ??= f.s; current.push(m); } else end();
  }
  end();
}
const keys = ['index', 'middle', 'thumbStraight', 'apart', 'spread', 'thumbFan', 'others'];
const show = (l) => keys.map((k) => `${k} ${[0.05, 0.5, 0.95].map((p) => percentile(l.map((m) => m[k]), p).toFixed(2)).join('/')}`).join(' | ');
console.log('bung mẫu', burst.length, show(burst));
console.log('mọi khung chữ V', holds.flatMap((h) => h.frames).length, show(holds.flatMap((h) => h.frames)));
for (const h of holds.sort((a, b) => b.frames.length - a.frames.length).slice(0, 14)) console.log(h.name, h.frames.length, show(h.frames));
