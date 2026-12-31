// Mỗi lần đè hoặc kéo chuột trái: giữ bao lâu, tay ở thế nắm nghỉ bao nhiêu phần, khe ngón cái với ngón trỏ rộng cỡ nào, nhả vì sao.
//   node tooling/research/cues/stuck.mjs [đầu tên file] [chỉ in lần giữ lâu hơn, giây]
import { join } from 'node:path';
import { percentile } from '../../score/hand.mjs';
import { loadEngine, loadModule, mainOf, readRecordings } from '../../score/replay.mjs';

const src = join(import.meta.dirname, '../../../app/src');
const { unpackHand } = await loadEngine(src);
const { initialSession, stepSession } = await loadModule(src, 'engines/session.ts');
const longest = Number(process.argv[3] ?? 1);
for (const { name, frames } of await readRecordings(join(import.meta.dirname, '../../recordings'), unpackHand, process.argv[2])) {
  let state = initialSession();
  let held = null;
  for (const f of frames) {
    const r = stepSession(state, f.hands, f.t, { config: { hand: f.side, speed: 1, displayId: mainOf(f.displays), range: f.range }, displays: f.displays, aspect: f.aspect, head: f.head, isPaused: false });
    state = r.state;
    const isDown = ['pressed', 'dragging'].includes(state.interaction.contact?.stage);
    if (isDown) {
      held ??= { s: f.s, t: f.t, fist: [], gaps: [], fistRun: 0, fistSince: null };
      const { hand, resting } = state.gesture;
      const isFist = resting.isOn;
      held.fistSince = isFist ? held.fistSince ?? f.t : null;
      held.fistRun = Math.max(held.fistRun, isFist ? f.t - held.fistSince : 0);
      held.fist.push(isFist);
      held.gaps.push(hand.gaps[0]);
      held.reaches = [...(held.reaches ?? []), hand.reaches[0]];
      continue;
    }
    if (!held) continue;
    const seconds = (f.t - held.t) / 1000;
    if (seconds >= longest) console.log(`${name} ${held.s.toFixed(1).padStart(7)}s giữ ${seconds.toFixed(1).padStart(5)}s  nắm nghỉ ${String(Math.round((100 * held.fist.filter(Boolean).length) / held.fist.length)).padStart(3)}%, liền nhau ${(held.fistRun / 1000).toFixed(1)}s  khe ${[0.05, 0.5, 0.95].map((p) => percentile(held.gaps, p).toFixed(2)).join('/')}  trỏ duỗi ${[0.05, 0.5, 0.95].map((p) => percentile(held.reaches, p).toFixed(2)).join('/')}  hết vì ${f.hands.length === 0 || r.view.isAway ? 'mất tay' : 'mở ngón'}`);
    held = null;
  }
}
