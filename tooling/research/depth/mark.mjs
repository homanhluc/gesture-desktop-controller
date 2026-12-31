// Trước mỗi lần bấm "Vừa bị sai", tay đi lên xuống và tới lui ra sao. Dùng để đo thói quen chống khuỷu tay rồi ngả cẳng tay.
//   node tooling/research/depth/mark.mjs <bản ghi> [số giây xem trước mỗi lần] [chỉ N lần cuối]
import { join } from 'node:path';
import { loadEngine, readEntries } from '../../score/replay.mjs';

const { unpackHand } = await loadEngine(join(import.meta.dirname, '../../../app/src'));
const [file, before = '15', last = '99'] = process.argv.slice(2);
const entries = await readEntries(file);
const start = entries[0].at;
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const PALM = [0, 5, 9, 13, 17];
const marks = entries.filter((e) => e.type === 'mark');
console.log('các lần đánh dấu (giây):', marks.map((m) => ((m.at - start) / 1000).toFixed(1)).join(', '));
for (const mark of marks.slice(-Number(last))) {
  const frames = entries.filter((e) => e.type === 'frame' && e.at <= mark.at && mark.at - e.at <= Number(before) * 1000);
  console.log(`\n== đánh dấu lúc ${((mark.at - start) / 1000).toFixed(1)}s. y tăng là xuống, cỡ tăng là tới gần camera`);
  let bucket = -1;
  for (const e of frames) {
    const b = Math.floor((e.at - mark.at) / 250);
    if (b === bucket) continue;
    bucket = b;
    const hand = e.hands.length ? unpackHand(e.hands[0]) : null;
    if (!hand) { console.log(((e.at - mark.at) / 1000).toFixed(2).padStart(7), 'không thấy tay'); continue; }
    const { landmarks: h, world: w } = hand;
    const d = (i, j) => Math.hypot((h[i].x - h[j].x) * e.aspect, h[i].y - h[j].y);
    const [y, x] = [mean(PALM.map((i) => h[i].y)), 1 - mean(PALM.map((i) => h[i].x))];
    const pitch = (Math.atan2(w[9].z - w[0].z, w[0].y - w[9].y) * 180) / Math.PI;
    console.log(((e.at - mark.at) / 1000).toFixed(2).padStart(7), `x ${x.toFixed(3)} y ${y.toFixed(3)} | dài ${d(0, 9).toFixed(3)} rộng ${d(5, 17).toFixed(3)} | nghiêng ${pitch.toFixed(0).padStart(4)}°`, '#'.repeat(Math.round(Math.max(d(0, 9), 1.4 * d(5, 17)) * 150)));
  }
}
