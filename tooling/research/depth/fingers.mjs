// Lúc ngả cẳng tay ra sau, ngón trỏ khép lại thật hay chỉ trông như vậy: so khe trên hình với khe và độ duỗi trong 3D, theo từng cỡ tay.
//   node tooling/research/depth/fingers.mjs <bản ghi> <từ giây> <tới giây>
import { join } from 'node:path';
import { percentile } from '../../score/hand.mjs';
import { loadEngine, readEntries } from '../../score/replay.mjs';
const { unpackHand } = await loadEngine(join(import.meta.dirname, '../../../app/src'));
const [file, from, to] = process.argv.slice(2);
const entries = await readEntries(file);
const start = entries[0].at;
const rows = entries.filter((e) => e.type === 'frame' && e.hands.length).map((e) => {
  const { landmarks: h, world: w } = unpackHand(e.hands[0]);
  const flat = (i, j) => Math.hypot((h[i].x - h[j].x) * e.aspect, h[i].y - h[j].y);
  const deep = (i, j) => Math.hypot(w[i].x - w[j].x, w[i].y - w[j].y, w[i].z - w[j].z);
  const palm = Math.max(flat(0, 9), 1.4 * flat(5, 17));
  return { s: (e.at - start) / 1000, size: Math.log(palm), flat: flat(4, 8) / palm, deep: deep(4, 8) / deep(0, 9), straight: deep(5, 8) / (deep(5, 6) + deep(6, 7) + deep(7, 8)), middle: deep(9, 12) / (deep(9, 10) + deep(10, 11) + deep(11, 12)), pitch: (Math.atan2(w[9].z - w[0].z, w[0].y - w[9].y) * 180) / Math.PI };
});
const demo = rows.filter((r) => r.s >= from && r.s <= to).sort((a, b) => a.size - b.size);
const show = (label, l) => console.log(label.padEnd(26), String(l.length).padStart(5), ...['pitch', 'flat', 'deep', 'straight', 'middle'].map((k) => `${k} ${[0.25, 0.5, 0.75].map((p) => percentile(l.map((r) => r[k]), p).toFixed(2)).join('/')}`.padEnd(30)));
const part = Math.floor(demo.length / 4);
for (let i = 0; i < 4; i++) show(['ngả ra sau nhất', 'hơi ra sau', 'hơi tới trước', 'tới trước nhất'][i], demo.slice(i * part, (i + 1) * part));
const rest = rows.filter((r) => r.s < from - 5);
show('lúc khác, khe hình < 0,2', rest.filter((r) => r.flat < 0.2));
show('lúc khác, ngón trỏ duỗi', rest.filter((r) => r.straight > 0.95));
