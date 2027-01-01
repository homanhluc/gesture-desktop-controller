// Đang nắm nghỉ mà ba ngón bật ra như cú bung: lần nào ra việc, lần nào bị bỏ và vì sao. Chạy lại khi sửa `SPLAY`, `BURST_MS` hay luật chạm lúc nắm tay.
//   [GDC_SRC=<bản sao app/src>] node tooling/research/cues/burst-missed.mjs [lấy từ bản ghi nào trở đi, theo đầu tên file]
import { join } from 'node:path';
import { closingJobs, loadModule, mainOf, readRecordings } from '../../score/replay.mjs';

const src = process.env.GDC_SRC ?? join(import.meta.dirname, '../../../app/src');
const [{ initialSession, stepSession }, { unpackHand }] = await Promise.all([loadModule(src, 'engines/session.ts'), loadModule(src, 'shared/recording.ts')]);
const closing = await closingJobs(src);
/** Từ lúc tay thôi nắm, cú bật ngón nào cũng xong trong khoảng này. */
const FLICK_MS = 700;
/** Từng số đo so với ngưỡng `SPLAY` trong gesture.ts: từ 1 là đạt. Đạt từ `NEAR` ở mọi số thì coi là người ta định bung. */
const NEAR = 0.9;
const ratiosOf = ({ victory, thumb, splay, gaps }) => ({ 'trỏ và giữa thẳng': victory.straight / 0.9, 'hai ngón kia gập': 1.05 / victory.others, 'cái thẳng': thumb.straight / 0.95, 'cái xa út': splay.thumb / 0.75, 'cái xa trỏ': gaps[0] / 0.8, 'cái xa giữa': gaps[1] / 1.1 });

/** Vì sao một khung hình đã đủ dáng mà không ra việc. */
function blockOf({ gesture, interaction }, t) {
  if (gesture.contact) return 'ngón còn bị coi là đang chạm';
  if (t < interaction.burstFrom) return 'vừa có cú chạm, đang chờ cho qua';
  return t - gesture.closedAt > 500 ? 'rời thế nắm quá lâu' : null;
}

const flicks = [];
for (const { name, frames } of await readRecordings(join(import.meta.dirname, '../../recordings'), unpackHand, process.argv[2])) {
  let [state, flick] = [initialSession(), null];
  for (const f of frames) {
    const wasResting = state.gesture.resting.isOn;
    const { state: next, commands } = stepSession(state, f.hands, f.t, { config: { hand: f.side, speed: 1, displayId: mainOf(f.displays), range: f.range }, displays: f.displays, aspect: f.aspect, head: f.head, isPaused: false, ...closing });
    state = next;
    const { hand, lastSeen, resting } = state.gesture;
    if (wasResting && !resting.isOn) flicks.push(flick = { at: `${name.slice(5)} ${f.s.toFixed(1)}s`, from: f.t, best: 0, short: [], blocks: [], isDone: false });
    if (!flick || f.t - flick.from > FLICK_MS || lastSeen !== f.t) continue;
    if (commands.some((c) => c.type === 'apps')) flick.isDone = true;
    const ratios = Object.entries(ratiosOf(hand));
    const worst = Math.min(...ratios.map(([, r]) => r));
    if (worst > flick.best) Object.assign(flick, { best: worst, short: ratios.filter(([, r]) => r < 1).map(([what, r]) => `${what} ${(r * 100).toFixed(0)}%`) });
    if (worst >= 1) flick.blocks.push(blockOf(state, f.t));
  }
}
const meant = flicks.filter(({ best, isDone }) => isDone || best >= NEAR);
const missed = meant.filter(({ isDone }) => !isDone).map((m) => ({ ...m, why: m.blocks.find(Boolean) ?? (m.blocks.length > 0 ? 'đủ dáng nhưng không giữ được' : 'gần tới ngưỡng') }));
for (const { at, why, short } of missed) console.log(`${at.padEnd(22)} ${why}${short.length > 0 ? `: ${short.join(', ')}` : ''}`);
console.log(`\n${meant.length} lần định bung, ${meant.length - missed.length} lần ra việc, ${missed.length} lần bị bỏ`);
for (const why of new Set(missed.map((m) => m.why))) console.log(`${String(missed.filter((m) => m.why === why).length).padStart(4)}  ${why}`);
