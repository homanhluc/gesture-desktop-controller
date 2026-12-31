// Đề chạm nào vẫn sót khi không khoá vì tay chạm mặt: khe ngón hẹp nhất, có thành cú chạm không, và luật nào bỏ nó.
//   node tooling/research/cues/misses.mjs [đầu tên file]
import { join } from 'node:path';
import { cuesOf, isTouchCue, verdictOf } from '../../score/cues.mjs';
import { actsOf, loadEngine, loadModule, mainOf, readRecordings } from '../../score/replay.mjs';

const src = join(import.meta.dirname, '../../../app/src');
const { unpackHand } = await loadEngine(src);
const { initialSession, stepSession } = await loadModule(src, 'engines/session.ts');
const touch = await loadModule(src, 'engines/gesture/touch.ts');
for (const { name: file, frames } of await readRecordings(join(import.meta.dirname, '../../recordings'), unpackHand, process.argv[2] ?? '2026-12-31T02', true)) {
  let state = initialSession();
  const played = frames.map((f) => {
    const r = stepSession(state, f.hands, f.t, { config: { hand: f.side, speed: 1, displayId: mainOf(f.displays), range: f.range }, displays: f.displays, aspect: f.aspect, isPaused: false });
    state = r.state;
    return { acts: actsOf(r.commands), g: state.gesture, touch: r.view.touch, contact: state.interaction.contact };
  });
  console.log(file);
  for (const { name, first, last } of cuesOf(frames)) {
    if (!isTouchCue(name)) continue;
    const span = played.slice(first, last + 1);
    const verdict = verdictOf(name, span.flatMap((p) => p.acts));
    const hands = span.filter((p) => p.g.hand);
    const least = (k) => Math.min(...hands.map((p) => p.g.hand.gaps[k])).toFixed(2);
    const runs = span.filter((p, i) => p.touch && span[i - 1]?.touch !== p.touch).map((p) => p.touch);
    const share = (test) => `${Math.round((100 * hands.filter(test).length) / Math.max(1, hands.length))}%`;
    const why = ['isLyingFlat', 'isRolling', 'isRushing'].map((k) => `${k} ${share((p) => touch[k]?.(p.g.hand, p.g.trail))}`).join(' ');
    console.log(' ', name.padEnd(7), verdict.padEnd(5), `khe trỏ ${least(0)} giữa ${least(1)}`, `chạm [${runs}]`.padEnd(26), `nghỉ ${share((p) => p.g.resting.isOn)}`, `giơ ${share((p) => p.g.hand.isRaised)}`, why, span.flatMap((p) => p.acts).join(','));
  }
}
