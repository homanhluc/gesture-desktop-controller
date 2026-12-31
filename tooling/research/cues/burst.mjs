// Lúc bung tay, từng ngón đi thế nào: khe trỏ/giữa/áp út/út tới ngón cái trên hình (theo lòng bàn tay), và độ thẳng của bốn ngón trong 3D.
//   node tooling/research/cues/burst.mjs <đầu tên file> <từ giây> <tới giây> [bước giây]
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadEngine, readEntries } from '../../score/replay.mjs';
const { unpackHand } = await loadEngine(join(import.meta.dirname, '../../../app/src'));
const [name, from, to, step = '0.1'] = process.argv.slice(2);
const folder = join(import.meta.dirname, '../../recordings');
const entries = await readEntries(join(folder, readdirSync(folder).find((f) => f.startsWith(name))));
let last = -Infinity;
for (const e of entries) {
  const s = (e.at - entries[0].at) / 1000;
  if (s < Number(from) || s > Number(to)) continue;
  if (e.type === 'mark') console.log(s.toFixed(2), '=== VỪA BỊ SAI ===');
  if (e.type !== 'frame') continue;
  const acts = e.commands.filter((c) => c.type !== 'move').map((c) => (c.type === 'button' ? `${c.button}${c.isDown ? '↓' : '↑'}` : c.type)).join(' ');
  if (!acts && s - last < Number(step)) continue;
  last = s;
  if (!e.hands.length) { console.log(s.toFixed(2), '-'); continue; }
  const { landmarks: h, world: w } = unpackHand(e.hands[0]);
  const flat = (i, j) => Math.hypot((h[i].x - h[j].x) * e.aspect, h[i].y - h[j].y);
  const deep = (i, j) => Math.hypot(w[i].x - w[j].x, w[i].y - w[j].y, w[i].z - w[j].z);
  const palm = Math.max(flat(0, 9), 1.4 * flat(5, 17));
  const straight = (b) => deep(b, b + 3) / (deep(b, b + 1) + deep(b + 1, b + 2) + deep(b + 2, b + 3));
  console.log(s.toFixed(2), 'khe', [8, 12, 16, 20].map((i) => (flat(4, i) / palm).toFixed(2)).join(' '), '| thẳng', [5, 9, 13, 17].map((b) => straight(b).toFixed(2)).join(' '), '| trỏ–giữa', (flat(8, 12) / palm).toFixed(2), 'cỡ', Math.log(palm).toFixed(2), e.phase, e.touch ?? '', acts);
}
