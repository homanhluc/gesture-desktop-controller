// Chạy lại mọi lần hiệu chỉnh tầm tay đã ghi: có nhận ra người dùng ngả cẳng tay hay nâng tay không, và tầm tay ra bao nhiêu.
//   [GDC_SRC=<bản sao app/src>] node tooling/research/depth/calibrations.mjs
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadEngine, loadModule, mainOf, readEntries } from '../../score/replay.mjs';
const src = process.env.GDC_SRC ?? join(import.meta.dirname, '../../../app/src');
const folder = join(import.meta.dirname, '../../recordings');
const { unpackHand } = await loadEngine(src);
const { initialSession, stepSession } = await loadModule(src, 'engines/session.ts');
const { calibrationStep, startCalibration, stepCalibration } = await loadModule(src, 'engines/pointer/calibration.ts');
for (const file of readdirSync(folder).filter((f) => f.endsWith('.gz')).sort()) {
  let entries;
  try { entries = await readEntries(join(folder, file)); } catch { continue; }
  let [isOn, displays, config, session, calibration, frames] = [false, [], {}, initialSession(), null, 0];
  const start = entries[0]?.at;
  for (const e of entries) {
    if (e.displays) displays = e.displays;
    if (e.config) config = e.config;
    if (e.type === 'mode') {
      if (isOn && e.mode !== 'calibrating' && frames > 30) console.log(file.slice(0, 19), `${((e.at - start) / 1000).toFixed(0)} s`, 'dở ở bước', calibrationStep(calibration), JSON.stringify(calibration.reached));
      isOn = e.mode === 'calibrating';
      if (isOn) [session, calibration, frames] = [initialSession(), startCalibration(), 0];
    }
    if (!isOn || e.type !== 'frame') continue;
    frames += 1;
    const { state, view } = stepSession(session, e.hands.map(unpackHand), e.t, { config: { hand: config.hand ?? 'right', speed: 1, displayId: mainOf(displays), range: null }, displays, aspect: e.aspect, head: e.head, isPaused: true });
    session = state;
    const hand = view.control && state.gesture.hand ? { control: view.control, palm: state.gesture.hand.palm } : null;
    calibration = stepCalibration(calibration, hand, e.t);
    if (!calibration.range) continue;
    console.log(file.slice(0, 19), `${((e.at - start) / 1000).toFixed(0)} s`, JSON.stringify(calibration.range), JSON.stringify(calibration.reached));
    isOn = false;
  }
}
