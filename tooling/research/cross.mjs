// Nếu con trỏ sang được màn bên cạnh thì đẩy quá mép bao xa mới nên cho sang: mỗi phút con trỏ sang màn mấy lần trên bản ghi.
// Lúc ghi con trỏ bị giữ trong một màn nên tay cứ đẩy thoải mái vào mép: đây là mức nhiều nhất, không phải số lần nhầm.
//   node tooling/research/cross.mjs
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadEngine, loadModule, readRecordings } from '../score/replay.mjs';

const ROOT = join(import.meta.dirname, '../..');
console.log('CROSS_PALMS  sang màn mỗi phút dẫn con trỏ   ở lại dưới 1 giây rồi về');
for (const palms of [0, 0.05, 0.1, 0.15, 0.2, 0.3]) {
  const src = mkdtempSync(join(tmpdir(), 'cross-'));
  cpSync(join(ROOT, 'app/src'), src, { recursive: true });
  const file = join(src, 'engines/pointer/cursor.ts');
  writeFileSync(file, readFileSync(file, 'utf8').replace(/const CROSS_PALMS = [\d.]+;/, `const CROSS_PALMS = ${palms};`));
  const { unpackHand } = await loadEngine(src);
  const { initialSession, stepSession } = await loadModule(src, 'engines/session.ts');
  const { displayAt } = await loadModule(src, 'engines/pointer/topology.ts');
  let [crossed, brief, moving] = [0, 0, 0];
  for (const { frames } of await readRecordings(join(ROOT, 'tooling/recordings'), unpackHand)) {
    let [state, on, since] = [initialSession(), null, -Infinity];
    for (const f of frames) {
      const r = stepSession(state, f.hands, f.t, { config: { hand: f.side, speed: 1, displayId: null, range: f.range }, displays: f.displays, aspect: f.aspect, isPaused: false });
      if (r.view.phase === 'move') moving += Math.min(100, f.t - (state.gesture.t || f.t));
      state = r.state;
      const at = state.cursor.position && displayAt(f.displays, state.cursor.position)?.id;
      if (at && on && at !== on) { crossed += 1; if (f.t - since < 1000) brief += 1; since = f.t; }
      on = at ?? on;
    }
  }
  console.log(String(palms).padEnd(12), (crossed / (moving / 60000)).toFixed(2).padStart(8), String(brief).padStart(30));
  rmSync(src, { recursive: true, force: true });
}
