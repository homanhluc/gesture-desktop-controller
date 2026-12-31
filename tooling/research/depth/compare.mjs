// Lái lên xuống bằng gì thì êm nhất khi chống khuỷu tay: chỗ bàn tay (y), cỡ tay, độ nghiêng, hay gộp lại.
// Lấy quãng tín hiệu lúc người dùng cố ý ngả tới lui, chia cho độ rung lúc tay yên trong cùng bản ghi; cả hai sau khi làm mượt như con trỏ.
//   node tooling/research/depth/compare.mjs <bản ghi> <từ giây> <tới giây>
import { join } from 'node:path';
import { percentile } from '../../score/hand.mjs';
import { loadEngine, readEntries } from '../../score/replay.mjs';

const { unpackHand } = await loadEngine(join(import.meta.dirname, '../../../app/src'));
const [file, from, to] = process.argv.slice(2);
const entries = await readEntries(file);
const start = entries[0].at;
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const sd = (l) => { const m = mean(l); return Math.sqrt(mean(l.map((v) => (v - m) ** 2))); };
const rows = entries.filter((e) => e.type === 'frame' && e.hands.length > 0).map((e) => {
  const { landmarks: h, world: w } = unpackHand(e.hands[0]);
  const d = (i, j) => Math.hypot((h[i].x - h[j].x) * e.aspect, h[i].y - h[j].y);
  const palm = Math.max(d(0, 9), 1.4 * d(5, 17));
  const knuckles = { y: mean([5, 9, 13, 17].map((i) => w[i].y)), z: mean([5, 9, 13, 17].map((i) => w[i].z)) };
  const gap = Math.hypot((h[4].x - h[8].x) * e.aspect, h[4].y - h[8].y) / palm;
  return { s: (e.at - start) / 1000, x: mean([0, 5, 9, 13, 17].map((i) => h[i].x)) * e.aspect, palm, gap, y: mean([0, 5, 9, 13, 17].map((i) => h[i].y)) / 0.13, size: Math.log(palm), width: Math.log(d(5, 17)), pitch: Math.atan2(knuckles.z - w[0].z, w[0].y - knuckles.y) };
});
const KEYS = ['y', 'size', 'width', 'pitch'];
const smooth = (tau) => { let last = null; return rows.map((r) => { const k = last && r.s - last.s < 0.2 ? 1 - Math.exp(-(r.s - last.s) / tau) : 1; last = { s: r.s, ...Object.fromEntries(KEYS.map((n) => [n, (last?.[n] ?? r[n]) + (r[n] - (last?.[n] ?? r[n])) * k])) }; return last; }); };
for (const tau of [0.001, 0.08, 0.15]) {
  const soft = smooth(tau);
  const demo = soft.filter((r) => r.s >= from && r.s <= to);
  const still = [];
  for (let i = 0; i + 15 < rows.length; i += 15) {
    const w = rows.slice(i, i + 15);
    if (w.at(-1).s - w[0].s > 0.7 || (w[0].s >= from && w[0].s <= to)) continue;
    const span = (k) => Math.max(...w.map((r) => r[k])) - Math.min(...w.map((r) => r[k]));
    if (Math.hypot(span('x'), span('y') * 0.13) < 0.08 * w[0].palm) still.push(soft.slice(i, i + 15));
  }
  const noise = Object.fromEntries(KEYS.map((k) => [k, percentile(still.map((w) => sd(w.map((r) => r[k]))), 0.5)]));
  const loud = Object.fromEntries(KEYS.map((k) => [k, percentile(still.map((w) => sd(w.map((r) => r[k]))), 0.95)]));
  const range = Object.fromEntries(KEYS.map((k) => [k, percentile(demo.map((r) => r[k]), 0.95) - percentile(demo.map((r) => r[k]), 0.05)]));
  // Gộp cỡ và độ nghiêng: mỗi thứ chia cho quãng của nó, rồi cộng theo phần `share` của độ nghiêng.
  const mix = (share) => { const v = (r) => (1 - share) * r.size / range.size - share * r.pitch / range.pitch; const l = demo.map(v); const span = percentile(l, 0.95) - percentile(l, 0.05); const n = still.map((w) => sd(w.map(v)) / span); return [percentile(n, 0.5), percentile(n, 0.95)]; };
  console.log(`\nlàm mượt ${tau * 1000} ms, ${still.length} đoạn yên. Rung tính bằng px trên màn cao 1080 (giữa, p95)`);
  for (const k of KEYS) console.log(`  ${k.padEnd(6)} quãng ${range[k].toFixed(3)}  rung ${(1080 * noise[k] / range[k]).toFixed(1).padStart(6)} ${(1080 * loud[k] / range[k]).toFixed(1).padStart(7)}`);
  for (const share of [0.3, 0.5, 0.7]) console.log(`  gộp, nghiêng ${share}   rung ${mix(share).map((v) => (1080 * v).toFixed(1).padStart(6)).join(' ')}`);
  const c = (a, b) => { const [ma, mb] = [mean(a), mean(b)]; return mean(a.map((v, i) => (v - ma) * (b[i] - mb))) / sd(a) / sd(b); };
  if (tau < 0.01) console.log('  đi cùng nhau lúc làm mẫu: cỡ–nghiêng', c(demo.map((r) => r.size), demo.map((r) => r.pitch)).toFixed(2), ' cỡ–y', c(demo.map((r) => r.size), demo.map((r) => r.y)).toFixed(2), ' nghiêng–y', c(demo.map((r) => r.pitch), demo.map((r) => r.y)).toFixed(2));
}
// Khép ngón để bấm có làm các số này nhảy không: so ngay trước lúc khép với lúc khép sát.
const demoRange = Object.fromEntries(KEYS.map((k) => { const l = rows.filter((r) => r.s >= from && r.s <= to).map((r) => r[k]); return [k, percentile(l, 0.95) - percentile(l, 0.05)]; }));
const jumps = rows.flatMap((r, i) => { const before = rows[i - 6]; return before && r.gap < 0.25 && rows[i - 1].gap >= 0.25 && before.gap > 0.4 && r.s - before.s < 0.35 && Math.hypot(r.x - before.x) < 0.02 ? [Object.fromEntries(KEYS.map((k) => [k, Math.abs(r[k] - before[k]) / demoRange[k]]))] : []; });
console.log(`\n${jumps.length} lần khép ngón: nhảy bao nhiêu px (giữa, p95):`, KEYS.map((k) => `${k} ${[0.5, 0.95].map((p) => (1080 * percentile(jumps.map((j) => j[k]), p)).toFixed(0)).join('/')}`).join('  '));
