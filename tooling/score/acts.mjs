// Đếm việc của chuột mà một bản engine làm ra, trên tay ảo và trên bản ghi tay thật.
import { judgeLabels } from './labels.mjs';

/** Mọi việc engine có thể làm. */
export const ACTS = ['left', 'double', 'right', 'scroll', 'apps', 'close'];
/** Từng cảnh tay ảo (tooling/virtual-hand/touches.mjs) phải ra đúng việc nào. `both` là chụm ba rồi thả nhanh, `victoryMove` là giơ chữ V mà tay cứ đi, `poised` là ngón cái chờ thật lâu rồi mới bấm phải. */
export const EXPECTED = {
  index: 'left', middle: 'right', both: '', appsHold: '', scrollUp: '', scrollDown: '',
  sword: '', swordIndex: 'left', swordMiddle: 'right', swordBoth: '', swordScrollUp: '', swordScrollDown: '', thumbScrollUp: 'scroll', thumbScrollDown: 'scroll',
  victory: 'close', victoryMove: '', poised: 'right',
};
export const SCENES = Object.keys(EXPECTED);
/** Tay ảo khép ngón trong chừng này (ACTING_MS trong virtual-hand/touches.mjs). */
const CLOSING_MS = 130;
/** Phát chậm bốn lần thì ngón giữa bị giữ quá lâu, engine cố ý coi là nghỉ tay. */
export const isFair = ({ touch, slower }) => !(EXPECTED[touch] === 'right' && slower === 4);

/** Từng cảnh tay ảo: `result` là đúng, trượt (không ra gì) hay nhầm (ra việc khác). Có việc sau bao lâu: `lateMs` tính từ lúc ngón khép xong, `wholeMs` từ lúc bắt đầu khép. */
export const measureScenes = (engine, scenes) => scenes.filter(isFair).map((scene) => {
  const steps = engine.play(scene.frames);
  const got = steps.flatMap((s) => s.acts).join(' ');
  const result = got === EXPECTED[scene.touch] ? 'đúng' : got === '' ? 'trượt' : 'nhầm';
  const act = steps.find((s) => s.acts.length > 0);
  const isTimed = result === 'đúng' && act;
  return { ...scene, steps, got, result, lateMs: isTimed ? act.t - scene.actsAt : null, wholeMs: isTimed ? act.t - scene.actsAt + CLOSING_MS * scene.slower : null };
});

const LEAVING = { ms: 400, goneMs: 1000 };
/**
 * Mỗi lần tay rời hẳn khung hình, có bao nhiêu việc lọt ra ngay trước đó. Bản ghi hết trước khi biết tay có quay lại không, hoặc app đang tạm dừng, thì không tính.
 * Đây là số nghi ngờ, không phải số cú nhầm: có người bấm xong rồi mới hạ tay.
 */
function leaksOf(events, frames) {
  const seen = frames.filter((f) => f.hands.length > 0);
  const end = frames.at(-1).t;
  return seen.filter((f, i) => (seen[i + 1]?.t ?? end) - f.t >= LEAVING.goneMs && f.mode !== 'paused').map(({ t }) => events.filter((e) => Math.abs(e.t - t) <= LEAVING.ms).length);
}

export function measureRecordings(engine, runs) {
  const steps = runs.map(({ frames }) => engine.play(frames));
  const events = steps.map((list) => list.flatMap(({ t, acts }) => acts.map((act) => ({ t, act }))));
  return { steps, events, leaks: runs.flatMap(({ frames }, i) => leaksOf(events[i], frames)), labels: judgeLabels(runs, steps) };
}
