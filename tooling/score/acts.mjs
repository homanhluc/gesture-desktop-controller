// Đếm việc của chuột mà một bản engine làm ra, trên tay ảo và trên bản ghi tay thật.
import { judgeLabels } from './labels.mjs';
import { readHand } from './hand.mjs';

/** Mọi việc engine có thể làm. */
export const ACTS = ['left', 'double', 'right', 'scroll', 'apps', 'close'];
/** Từng cảnh tay ảo (tooling/virtual-hand/touches.mjs) phải ra đúng việc nào. `both` là chụm ba rồi thả nhanh, `victoryMove` là giơ chữ V mà tay cứ đi, `poised` là ngón cái chờ thật lâu rồi mới bấm phải. */
const EXPECTED = {
  index: 'left', middle: 'right', both: '', appsHold: '', scrollUp: '', scrollDown: '',
  sword: '', swordIndex: 'left', swordMiddle: 'right', swordBoth: '', swordScrollUp: '', swordScrollDown: '', thumbScrollUp: 'scroll', thumbScrollDown: 'scroll',
  victory: 'close', victoryMove: '', poised: 'right',
};
export const SCENES = Object.keys(EXPECTED);
/** Phát chậm bốn lần thì ngón giữa bị giữ quá lâu, engine cố ý coi là nghỉ tay. */
const isFair = ({ touch, slower }) => !(EXPECTED[touch] === 'right' && slower === 4);

/** Từng cảnh tay ảo: `result` là đúng, trượt (không ra gì) hay nhầm (ra việc khác). `lateMs` là từ lúc ngón bắt đầu khép tới lúc có việc. */
export const measureScenes = (engine, scenes) => scenes.filter(isFair).map((scene) => {
  const steps = engine.play(scene.frames);
  const got = steps.flatMap((s) => s.acts).join(' ');
  const result = got === EXPECTED[scene.touch] ? 'đúng' : got === '' ? 'trượt' : 'nhầm';
  const act = steps.find((s) => s.acts.length > 0);
  return { ...scene, steps, got, result, lateMs: result === 'đúng' && act ? act.t - scene.actsAt : null };
});

const LEAVING = { ms: 400, goneMs: 1000 };
/** Mỗi lần tay rời hẳn khung hình, có bao nhiêu việc lọt ra ngay trước đó: đang hạ tay nghỉ thì không ai định bấm gì. */
function leaksOf(events, hands) {
  const seen = hands.flatMap((h) => (h ? [h.t] : []));
  return seen.filter((t, i) => (seen[i + 1] ?? Infinity) - t >= LEAVING.goneMs).map((t) => events.filter((e) => Math.abs(e.t - t) <= LEAVING.ms).length);
}

export function measureRecordings(engine, runs) {
  const steps = runs.map(({ frames }) => engine.play(frames));
  const events = steps.map((list) => list.flatMap(({ t, acts }) => acts.map((act) => ({ t, act }))));
  return { steps, events, leaks: runs.flatMap(({ frames }, i) => leaksOf(events[i], frames.map(readHand))), labels: judgeLabels(runs, steps) };
}
