// Tay chống cằm và tay điều khiển ngay trước mặt khác nhau ở đâu, khi cỡ tay chồng lên nhau: cỡ lòng bàn tay so với mặt, và đầu ngón ở cao cỡ nào trên mặt.
// Độ cao tính theo khung mặt: 0 là lông mày, 1 là cằm, âm là cao hơn lông mày.
//   node tooling/research/cues/signals.mjs [đầu tên file]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { percentile } from '../../score/hand.mjs';
import { loadEngine, loadModule, readRecordings } from '../../score/replay.mjs';

const src = join(import.meta.dirname, '../../../app/src');
const { unpackHand } = await loadEngine(src);
const { initialPresence, stepPresence } = await loadModule(src, 'engines/gesture/index.ts');
const TIPS = [4, 8, 12, 16, 20];
function measure(h, box, aspect) {
  const d = (a, c) => Math.hypot((h[a].x - h[c].x) * aspect, h[a].y - h[c].y);
  const isIn = (p) => p.x >= box.x - 0.35 * box.width && p.x <= box.x + 1.35 * box.width && p.y >= box.y - 0.75 * box.height && p.y <= box.y + 1.3 * box.height;
  const height = (i) => (h[i].y - box.y) / box.height;
  return { isOn: TIPS.filter((i) => isIn(h[i])).length >= 3, size: Math.max(d(0, 9), 1.4 * d(5, 17)) / (box.width * aspect), tip: TIPS.map(height).sort((a, b) => a - b)[2], wrist: height(0) };
}
const groups = {};
for (const isDrill of [false, true]) for (const { name, frames } of await readRecordings(join(import.meta.dirname, '../../recordings'), unpackHand, process.argv[2] ?? '2026-12-31T02', isDrill)) {
  if (!frames.some((f) => f.head)) continue;
  let state = initialPresence();
  for (const f of frames) {
    state = stepPresence(state, f.hands, f.head, f.aspect, f.t, false);
    const cue = isDrill ? (f.cue && f.t > f.cue.t + 900 ? f.cue.name : null) : 'dùng thật';
    if (!cue || !state.head || !f.hands.length) continue;
    const m = measure(f.hands[0].landmarks, state.head.box, f.aspect);
    if (m.isOn) (groups[`${name.slice(11)} ${cue}`] ??= []).push(m);
  }
}
const q = (l) => (l.length ? [0.05, 0.25, 0.5, 0.75, 0.95].map((p) => percentile(l, p).toFixed(2).padStart(5)).join(' ') : '-').padEnd(32);
console.log('tay trong vùng đầu        khung  cỡ tay (p5 25 50 75 95)          | chỉ lúc cỡ tay 0,35–0,45:  khung  đầu ngón giữa hàng               cổ tay');
for (const [k, l] of Object.entries(groups)) {
  const near = l.filter((m) => m.size > 0.35 && m.size <= 0.45);
  console.log(k.padEnd(22), String(l.length).padStart(7), '', q(l.map((m) => m.size)), '|', String(near.length).padStart(7), '', q(near.map((m) => m.tip)), q(near.map((m) => m.wrist)));
}
console.log('\nẢnh người khác');
for (const { name, aspect, head, hands } of JSON.parse(readFileSync(join(src, '../tests/fixtures/heads.json'), 'utf8'))) {
  for (const { landmarks } of head ? hands : []) {
    const m = measure(landmarks.map(([x, y]) => ({ x, y })), head, aspect);
    console.log(name.padEnd(12), m.isOn ? 'trong vùng đầu' : 'ngoài         ', `cỡ ${m.size.toFixed(2)}  đầu ngón ${m.tip.toFixed(2)}  cổ tay ${m.wrist.toFixed(2)}`);
  }
}
