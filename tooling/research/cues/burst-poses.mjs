// Mỗi lần ba ngón bung ra: trước đó bao lâu tay còn nắm nghỉ, ngón trỏ có đang chạm không, và engine có ra lệnh chọn ứng dụng không.
//   GDC_SRC=<bản sao app/src> node tooling/research/cues/burst-poses.mjs <đầu tên file, bỏ trống là mọi bản ghi> [từ giây] [tới giây]
import { join } from 'node:path';
import { loadEngine, loadModule, readRecordings } from '../../score/replay.mjs';
const src = process.env.GDC_SRC ?? join(import.meta.dirname, '../../../app/src');
const { unpackHand } = await loadEngine(src);
const { initialGesture, stepGesture } = await loadModule(src, 'engines/gesture/gesture.ts');
const [name = '', from = 0, to = Infinity] = process.argv.slice(2);
for (const run of await readRecordings(join(import.meta.dirname, '../../recordings'), unpackHand)) {
  if (!run.name.startsWith(name)) continue;
  let [state, rested, touched, was] = [initialGesture(), -Infinity, -Infinity, false];
  for (const f of run.frames) {
    const frame = stepGesture(state, f.hands, f.t, f.aspect, f.side);
    state = frame.state;
    if (state.lastSeen !== f.t) continue;
    if (state.resting.isOn) rested = f.t;
    if (state.contact) touched = f.t;
    if (state.splayed.isOn && !was && f.s >= Number(from) && f.s <= Number(to)) console.log(run.name.slice(5, 16), f.s.toFixed(1), 'nghỉ cách', (f.t - rested).toFixed(0).padStart(7), 'ms | chạm cách', (f.t - touched).toFixed(0).padStart(7), 'ms', frame.isBurst ? '→ CHỌN ỨNG DỤNG' : '');
    was = state.splayed.isOn;
  }
}
