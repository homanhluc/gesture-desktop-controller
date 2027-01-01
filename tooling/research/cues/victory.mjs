// Mỗi lần chữ V bật lên trong các bản ghi: bật ra từ nắm tay hay giơ lên từ thế khác, và đứng yên lâu nhất bao lâu.
// `VICTORY` trong gesture.ts và `VICTORY_HOLD` trong shared/gestures.ts chọn từ bảng này. Khoảng một phút.
//   [GDC_SRC=<bản sao app/src>] node tooling/research/cues/victory.mjs [lấy từ bản ghi nào trở đi, theo đầu tên file]
import { join } from 'node:path';
import { closingJobs, loadModule, mainOf, readRecordings } from '../../score/replay.mjs';

const src = process.env.GDC_SRC ?? join(import.meta.dirname, '../../../app/src');
const [{ initialSession, stepSession }, { unpackHand }] = await Promise.all([loadModule(src, 'engines/session.ts'), loadModule(src, 'shared/recording.ts')]);
const asClosing = await closingJobs(src);
/** Tay còn nắm trong khoảng này trước khi chữ V hiện ra là bật ngón ra từ nắm tay, như `BURST_MS`. */
const FLICK_MS = 500;
const STILL_MS = [0, 300, 400, 500, 600, 700, 800, 1000, 1200, 2000];

const signs = [];
for (const { name, frames } of await readRecordings(join(import.meta.dirname, '../../recordings'), unpackHand, process.argv[2])) {
  let [state, sign] = [initialSession(), null];
  for (const f of frames) {
    const { closedAt } = state.gesture;
    ({ state } = stepSession(state, f.hands, f.t, { config: { hand: f.side, speed: 1, displayId: mainOf(f.displays), range: f.range }, displays: f.displays, aspect: f.aspect, head: f.head, isPaused: false, ...asClosing }));
    const { closing } = state.interaction;
    if (!closing) { sign = null; continue; }
    if (!sign) signs.push(sign = { at: `${name.slice(5)} ${f.s.toFixed(1)}s`, isFlicked: f.t - closedAt <= FLICK_MS, still: 0, thumb: [] });
    // Ra việc rồi thì engine thôi đếm lại, kể cả khi tay đi.
    if (!sign.isDone) sign.still = Math.max(sign.still, f.t - closing.since);
    sign.isDone = closing.isDone;
    sign.thumb.push(state.gesture.hand.victory.thumb ?? state.gesture.hand.gaps[1]);
  }
}
const middle = (list) => list.toSorted((a, b) => a - b)[list.length >> 1];
for (const s of signs.filter(({ still }) => still >= STILL_MS[1])) console.log(`${s.at.padEnd(22)} ${s.isFlicked ? 'bật từ nắm tay ' : 'giơ từ thế khác'} yên ${s.still.toFixed(0).padStart(5)} ms, ngón cái cách ngón áp út ${middle(s.thumb).toFixed(2)}`);
console.log(`\nyên ít nhất, ms  ${STILL_MS.map((ms) => String(ms).padStart(5)).join('')}`);
for (const [title, isFlicked] of [['bật từ nắm tay ', true], ['giơ từ thế khác', false]]) console.log(`${title}  ${STILL_MS.map((ms) => String(signs.filter((s) => s.isFlicked === isFlicked && s.still >= ms).length).padStart(5)).join('')}`);
