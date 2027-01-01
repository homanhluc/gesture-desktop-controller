// Chạm ngón giữa trong bản ghi tay thật giữ bao lâu, chạy như chưa có kính lúp: cú nhấc trong 0,8 giây là chuột phải, lâu hơn là bỏ.
//   node tooling/research/magnet/rights.mjs [đầu tên file]
import { join } from 'node:path';
import { loadEngine, loadModule, readRecordings } from '../../score/replay.mjs';

const ROOT = join(import.meta.dirname, '../../..');
const src = join(ROOT, 'app/src');
const since = process.argv[2] ?? '';
const { unpackHand } = await loadEngine(src);
const { initialSession, stepSession } = await loadModule(src, 'engines/session.ts');
const touches = [];
for (const { name, frames } of await readRecordings(join(ROOT, 'tooling/recordings'), unpackHand)) {
  if (name < since) continue;
  let [state, open] = [initialSession(), null];
  for (const f of frames) {
    const out = stepSession(state, f.hands, f.t, { config: { hand: f.side, speed: 1, displayId: null, range: f.range }, displays: f.displays, aspect: f.aspect, head: f.head, isPaused: false });
    state = out.state;
    const { contact } = state.interaction;
    const isRight = out.commands.some((c) => c.type === 'button' && c.button === 'right' && c.isDown);
    if (open && contact?.since !== open.since) {
      touches.push({ name, at: open.since, ms: f.t - open.since, isRight, moved: open.moved });
      open = null;
    }
    if (contact?.touch === 'middle' && state.gesture.hand) {
      const { center, palm } = state.gesture.hand;
      const moved = Math.hypot((center.x - contact.origin.x) / palm.x, (center.y - contact.origin.y) / palm.y);
      open = { since: contact.since, moved: Math.max(open?.moved ?? 0, moved) };
    }
  }
}
const rights = touches.filter((t) => t.isRight).map((t) => t.ms).sort((a, b) => a - b);
const at = (q) => Math.round(rights[Math.min(rights.length - 1, Math.floor(q * rights.length))]);
console.log(`${rights.length} cú chuột phải, giữ: giữa ${at(0.5)}, 90% ${at(0.9)}, 95% ${at(0.95)}, 99% ${at(0.99)}, lâu nhất ${at(1)} ms`);
for (const ms of [300, 400, 500, 600, 700, 800, 1000]) {
  console.log(`mốc ${ms} ms: nuốt ${rights.filter((v) => v >= ms).length} cú chuột phải, chạm lâu bỏ dở thành kính ${touches.filter((t) => !t.isRight && t.ms >= ms && t.moved < 0.35).length}`);
}
