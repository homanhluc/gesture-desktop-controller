// Giữ chạm ngón giữa để mở kính lúp: chạy lại các bản ghi tay thật, từ trước khi có kính lúp. Đếm cú chuột phải thật nào bị biến thành kính, và lần chạm nghỉ nào tự mở kính.
//   node tooling/research/magnet/lens.mjs [đầu tên file, ví dụ 2026-12-31]
import { join } from 'node:path';
import { loadEngine, loadModule, readRecordings } from '../../score/replay.mjs';

const ROOT = join(import.meta.dirname, '../../..');
const src = join(ROOT, 'app/src');
const since = process.argv[2] ?? '';
const { unpackHand } = await loadEngine(src);
const { initialSession, stepSession } = await loadModule(src, 'engines/session.ts');
let [minutes, opened, lost, rights, pinch] = [0, 0, 0, 0, ''];
const lines = [];
const actsOf = (commands) => commands.filter((c) => c.type !== 'move').map((c) => JSON.stringify(c));
for (const { name, frames } of await readRecordings(join(ROOT, 'tooling/recordings'), unpackHand)) {
  if (name < since) continue;
  let [on, off, last, openedAt] = [initialSession(), initialSession(), null, null];
  for (const f of frames) {
    const ctx = { config: { hand: f.side, speed: 1, displayId: null, range: f.range }, displays: f.displays, aspect: f.aspect, head: f.head, isPaused: false };
    const [a, b] = [stepSession(on, f.hands, f.t, { ...ctx, hasLens: true }), stepSession(off, f.hands, f.t, ctx)];
    if (f.hands.length > 0 && last !== null) minutes += Math.max(0, Math.min(100, f.t - last)) / 60000;
    last = f.t;
    // Cuộn và việc của vòng tính theo chỗ con trỏ, mà con trỏ đi chậm lại khi kính mở: chỉ so nút bấm.
    if (actsOf(a.commands).filter((c) => c.includes('button')).join() !== actsOf(b.commands).filter((c) => c.includes('button')).join()) lost += 1;
    rights += b.commands.filter((c) => c.type === 'button' && c.button === 'right' && c.isDown).length;
    if (a.state.isMagnified && !on.isMagnified) {
      opened += 1;
      openedAt = f.t;
      const { since: from, origin } = a.state.interaction.contact;
      const { center, palm, gaps, reaches } = a.state.gesture.hand;
      pinch = `${Math.round(f.t - from)} ms, tay dời ${Math.hypot((center.x - origin.x) / palm.x, (center.y - origin.y) / palm.y).toFixed(2)}, khe ${gaps.map((g) => g.toFixed(2)).join('/')}, duỗi ${reaches.map((r) => r.toFixed(2)).join('/')}`;
    }
    if (!a.state.isMagnified && on.isMagnified) lines.push(`${name}  ${(openedAt / 1000).toFixed(1)}s  mở ${((f.t - openedAt) / 1000).toFixed(1)}s, chạm ${pinch}`);
    [on, off] = [a.state, b.state];
  }
}
console.log(lines.join('\n'));
console.log(`\n${minutes.toFixed(0)} phút thấy tay: kính tự mở ${opened} lần, ${(opened / (minutes / 60)).toFixed(1)} lần mỗi giờ. Cú chuột phải: ${rights}. Khung hình có nút bấm khác đi: ${lost}`);
