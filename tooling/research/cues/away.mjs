// Lúc app coi tay đang bận: khung mặt ở đâu, tay ở đâu, lòng bàn tay to cỡ nào so với mặt. Cả bản ghi, không chỉ lúc ra đề.
import { join } from 'node:path';
import { loadEngine, loadModule, readEntries } from '../../score/replay.mjs';
const src = join(import.meta.dirname, '../../../app/src');
const { unpackHand } = await loadEngine(src);
const { initialPresence, stepPresence } = await loadModule(src, 'engines/gesture/index.ts');
const entries = await readEntries(process.argv[2]);
let s = initialPresence(), mode = 'off', sec = -1, away = 0, n = 0, cue = '';
const f2 = (v) => v.toFixed(2);
const byMode = {};
for (const e of entries) {
  if (e.type === 'mode') { mode = e.mode; console.log('---', mode); }
  if (e.type === 'cue') cue = e.cue;
  if (e.type !== 'frame') continue;
  const hands = e.hands.map(unpackHand);
  s = stepPresence(s, hands, e.head, e.aspect, e.t, false);
  if (hands.length) { byMode[mode] ??= [0, 0]; byMode[mode][0]++; if (s.isAway) byMode[mode][1]++; }
  n++; if (s.isAway) away++;
  const now = Math.floor((e.at - entries[0].at) / 2000);
  if (e.head !== undefined && now !== sec) {
    sec = now;
    const h = hands[0]?.landmarks, b = s.head?.box;
    const d = (a, c) => Math.hypot((h[a].x - h[c].x) * e.aspect, h[a].y - h[c].y);
    const palm = h ? Math.max(d(0, 9), 1.4 * d(5, 17)) : 0;
    console.log(String(now * 2).padStart(4), mode === 'drilling' ? cue.padEnd(6) : '      ', 'dò', e.head ? `${f2(e.head.x)},${f2(e.head.y)} ${f2(e.head.width)}x${f2(e.head.height)}` : 'không thấy      ', '| giữ', b ? `${f2(b.x)},${f2(b.y)} ${f2(b.width)}x${f2(b.height)}` : '-', '| tay', h ? `cổ ${f2(h[0].x)},${f2(h[0].y)} trỏ ${f2(h[8].x)},${f2(h[8].y)} giữa ${f2(h[12].x)},${f2(h[12].y)}` : 'không', b && h ? `tỉ lệ ${f2(palm / (b.width * e.aspect))}` : '', s.isAway ? 'BẬN' : '', hands.length);
  }
}
console.log(byMode);
