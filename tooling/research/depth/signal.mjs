// Đo tay tới gần hay lùi xa camera bằng cỡ bàn tay: rung bao nhiêu khi tay yên, và tay người dùng thật sự đi tới lui bao nhiêu.
// Chống khuỷu tay thì cẳng tay ngả tới lui, nên câu hỏi là: dùng nó thay cho lên xuống được không.
//   node tooling/research/depth/signal.mjs [đầu tên file]
import { join } from 'node:path';
import { percentile } from '../../score/hand.mjs';
import { loadEngine, readRecordings } from '../../score/replay.mjs';

const { unpackHand } = await loadEngine(join(import.meta.dirname, '../../../app/src'));
const PALM = [0, 1, 5, 9, 13, 17];
/** Cẳng tay từ khuỷu tới giữa lòng bàn tay và cách camera, ước lượng, để đổi ra xăng-ti-mét. */
const PALM_CM = 9.5;
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const spread = (pts) => { const [cx, cy] = [mean(pts.map((p) => p.x)), mean(pts.map((p) => p.y))]; return Math.sqrt(mean(pts.map((p) => (p.x - cx) ** 2 + (p.y - cy) ** 2))); };
/** Hai cách đo: `length` là lòng bàn tay dài nhất nhìn thấy, `fit` so hình với khớp 3D nên nghiêng tay không làm nó đổi. */
const sizes = ({ landmarks: h, world: w }, aspect) => {
  const at = (i) => ({ x: h[i].x * aspect, y: h[i].y });
  const d = (a, b) => Math.hypot(at(a).x - at(b).x, at(a).y - at(b).y);
  return { length: Math.max(d(0, 9), 1.4 * d(5, 17)), fit: spread(PALM.map(at)) / spread(PALM.map((i) => w[i])) };
};
const q = (l, digits = 3) => [0.05, 0.5, 0.95].map((p) => percentile(l, p).toFixed(digits)).join(' / ');
const corr = (a, b) => { const [ma, mb] = [mean(a), mean(b)]; return mean(a.map((v, i) => (v - ma) * (b[i] - mb))) / Math.sqrt(mean(a.map((v) => (v - ma) ** 2)) * mean(b.map((v) => (v - mb) ** 2))); };
for (const { name, frames } of await readRecordings(join(import.meta.dirname, '../../recordings'), unpackHand, process.argv[2] ?? '2026-12-31T02')) {
  const seen = frames.filter((f) => f.hands.length > 0).map((f) => ({ t: f.t, y: mean(PALM.map((i) => f.hands[0].landmarks[i].y)), x: mean(PALM.map((i) => f.hands[0].landmarks[i].x)) * f.aspect, ...sizes(f.hands[0], f.aspect) }));
  if (seen.length < 600) continue;
  const still = { y: [], length: [], fit: [] };
  for (let i = 0; i + 15 < seen.length; i += 15) {
    const w = seen.slice(i, i + 15);
    const palm = mean(w.map((s) => s.length));
    if (w.at(-1).t - w[0].t > 700 || Math.hypot(Math.max(...w.map((s) => s.y)) - Math.min(...w.map((s) => s.y)), Math.max(...w.map((s) => s.x)) - Math.min(...w.map((s) => s.x))) > 0.08 * palm) continue;
    const sd = (l) => { const m = mean(l); return Math.sqrt(mean(l.map((v) => (v - m) ** 2))); };
    still.y.push(sd(w.map((s) => s.y / palm)));
    still.length.push(sd(w.map((s) => Math.log(s.length))));
    still.fit.push(sd(w.map((s) => Math.log(s.fit))));
  }
  const log = (k) => seen.map((s) => Math.log(s[k]));
  const palm = percentile(seen.map((s) => s.length), 0.5);
  const range = (l) => percentile(l, 0.95) - percentile(l, 0.05);
  console.log(`${name}  ${seen.length} khung, tay yên ${still.y.length} đoạn`);
  if (still.y.length) console.log(`   rung khi yên (độ lệch chuẩn): lên xuống ${q(still.y)} lòng bàn tay | cỡ (length) ${q(still.length)} | cỡ (fit) ${q(still.fit)}`);
  console.log(`   khoảng đã dùng: lên xuống ${(range(seen.map((s) => s.y)) / palm).toFixed(2)} lòng bàn tay | cỡ length ×${Math.exp(range(log('length'))).toFixed(2)} fit ×${Math.exp(range(log('fit'))).toFixed(2)} | đi cùng nhau: length ${corr(log('length'), seen.map((s) => s.y)).toFixed(2)} fit ${corr(log('fit'), seen.map((s) => s.y)).toFixed(2)}`);
}
