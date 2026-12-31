// Phát lại bản ghi có người dùng ngả cẳng tay: con trỏ có lên khi ngả ra sau, xuống khi tới trước không, và rung, trôi lúc bấm thêm bao nhiêu.
// Tầm tay lấy từ chính đoạn làm mẫu, như lúc hiệu chỉnh.
// Cần bản thử chưa đưa vào app: patch -p1 < tooling/research/depth/lean.patch (gỡ bằng patch -R).
//   node tooling/research/depth/replay.mjs <đầu tên file> <từ giây> <tới giây> [lean ...]
import { join } from 'node:path';
import { percentile } from '../../score/hand.mjs';
import { loadEngine, loadModule, mainOf, readRecordings } from '../../score/replay.mjs';

const src = join(import.meta.dirname, '../../../app/src');
const { unpackHand } = await loadEngine(src);
const { initialSession, stepSession } = await loadModule(src, 'engines/session.ts');
const [name, from, to, ...leans] = process.argv.slice(2);
const run = (await readRecordings(join(import.meta.dirname, '../../recordings'), unpackHand, name)).filter((r) => r.name.startsWith(name)).sort((a, b) => b.frames.length - a.frames.length)[0];
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const palmOf = (f) => { const h = f.hands[0].landmarks; const d = (i, j) => Math.hypot((h[i].x - h[j].x) * f.aspect, h[i].y - h[j].y); return Math.max(d(0, 9), 1.4 * d(5, 17)); };
const demo = run.frames.filter((f) => f.s >= from && f.s <= to && f.hands.length);
const sizes = demo.map((f) => Math.log(palmOf(f)));
const [back, front] = [percentile(sizes, 0.05), percentile(sizes, 0.95)];
const heightAt = (test) => mean(demo.filter((_, i) => test(sizes[i])).map((f) => f.hands[0].landmarks[9].y));
const sag = (heightAt((s) => s > front - 0.05) - heightAt((s) => s < back + 0.05)) / Math.exp(mean(sizes));
console.log(`làm mẫu: cỡ tay đổi ${Math.exp(front - back).toFixed(2)} lần, bàn tay đi ${sag.toFixed(2)} lòng bàn tay trong hình (dương là hạ xuống khi tới trước)`);
for (const lean of [0, ...(leans.length ? leans.map(Number) : [3, 4, 5])]) {
  const own = run.frames[0].range;
  const down = lean ? sag + lean * (front - back) : own.down.y;
  const range = lean ? { ...own, down: { x: 0, y: 0.9 * down }, rest: { x: 0.5, y: 0.5 }, lean } : own;
  let state = initialSession();
  const log = run.frames.map((f) => {
    const r = stepSession(state, f.hands, f.t, { config: { hand: f.side, speed: 1, displayId: mainOf(f.displays), range }, displays: f.displays, aspect: f.aspect, head: f.head, isPaused: false });
    state = r.state;
    return { s: f.s, at: state.cursor.position, isMoving: !state.cursor.isFrozen, hand: f.hands[0]?.landmarks, size: f.hands.length ? Math.log(palmOf(f)) : null, palm: f.hands.length ? palmOf(f) : null, press: r.commands.some((c) => c.type === 'button' && c.isDown), isDown: ['pressed', 'dragging'].includes(state.interaction.contact?.stage), drag: state.interaction.phase === 'dragging' };
  });
  const height = run.frames[0].displays.find((d) => d.id === mainOf(run.frames[0].displays)).pixels.height;
  // Hai mẫu cách nhau 1/4 giây trong lúc làm mẫu: tay to lên rõ thì con trỏ phải xuống.
  let [right, wrong] = [0, 0];
  for (let i = 8; i < log.length; i += 4) {
    const [a, b] = [log[i - 8], log[i]];
    if (b.s < from || b.s > to || !a.at || !b.at || a.size === null || b.size === null || !b.isMoving || Math.abs(b.size - a.size) < 0.05) continue;
    const dy = b.at.y - a.at.y;
    if (Math.abs(dy) >= 5) dy * (b.size - a.size) > 0 ? (right += 1) : (wrong += 1);
  }
  const inDemo = log.filter((l) => l.s >= from && l.s <= to && l.at).map((l) => l.at.y);
  const shake = [], calm = [], drift = [], pressed = [];
  // Lắc còn lại sau khi trừ đi quãng đi đều: ngả tay chậm thì không tính là lắc.
  const wobble = (l) => { const n = l.length, m = mean(l), k = l.reduce((a, v, i) => a + (i - (n - 1) / 2) * (v - m), 0) / ((n * (n * n - 1)) / 12); return Math.sqrt(mean(l.map((v, i) => (v - m - k * (i - (n - 1) / 2)) ** 2))); };
  for (let i = 0; i + 15 < log.length; i += 15) {
    const w = log.slice(i, i + 15);
    if (w.some((l) => !l.hand || !l.isMoving || !l.at) || (w[0].s >= from && w[0].s <= to)) continue;
    const span = (f) => Math.max(...w.map(f)) - Math.min(...w.map(f));
    if (Math.hypot(span((l) => l.hand[9].x * 1.78), span((l) => l.hand[9].y)) < 0.08 * w[0].palm) {
      shake.push(wobble(w.map((l) => l.at.y)));
      if (span((l) => l.size) < 0.04) calm.push(span((l) => l.at.y));
    }
  }
  for (const [i, l] of log.entries()) if (l.press && log[i - 12]?.at && log[i - 12].isMoving) drift.push(Math.abs(l.at.y - log[i - 12].at.y));
  // Từ lúc nhấn tới lúc nhả mà chỗ bàn tay không đi: cỡ tay tự đổi bao nhiêu.
  for (let i = 0, start = -1; i < log.length; i++) {
    if (log[i].isDown && start < 0) start = i;
    if (!log[i].isDown && start >= 0) { const w = log.slice(start, i).filter((l) => l.size !== null); if (w.length > 5) pressed.push(Math.max(...w.map((l) => l.size)) - Math.min(...w.map((l) => l.size))); start = -1; }
  }
  const q = (l) => [0.5, 0.95].map((p) => percentile(l, p).toFixed(0)).join(' / ');
  console.log(`lean ${lean}: đúng chiều ${right}/${right + wrong}, con trỏ đi ${((percentile(inDemo, 0.95) - percentile(inDemo, 0.05)) / height * 100).toFixed(0)}% chiều cao | lắc (đã trừ quãng đi đều) ${q(shake)} px, n=${shake.length} | cả cỡ tay cũng yên: con trỏ xê dịch ${q(calm)} px, n=${calm.length} | lên xuống trong 0,4 s trước lúc bấm ${q(drift)} px (n=${drift.length}) | số lần nhấn ${log.filter((l) => l.press).length}, kéo ${log.filter((l, i) => l.drag && !log[i - 1]?.drag).length} | cỡ tay đổi trong lúc nhấn giữ ${[0.5, 0.95].map((p) => percentile(pressed, p).toFixed(2)).join('/')} (n=${pressed.length})`);
}
