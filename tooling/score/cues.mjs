// Chấm phản ứng của engine theo đề mà app đã ra (chế độ "Ghi bài mẫu"). Đây là nhãn thật: người dùng làm theo lời, không suy từ hình học của ngón tay.
import { mainOf } from './replay.mjs';

/**
 * Đề đổi rồi chừng này tay mới đổi theo, nên khoảng tính của mỗi đề lùi lại từng đó. Đo trên bản ghi: lùi 900 ms thì ngón đang khép khớp với đề nhất.
 * Đây là giả định, và điểm phụ thuộc vào nó: `node tooling/cues.mjs` in cả điểm khi giả định khác đi.
 */
export const REACTION_MS = 900;
/** Người ta chạm 3 tới 5 lần trong một đề, nên không đếm số lần, chỉ xét có đúng ngón không. */
const WANTED = { index: ['left', 'double'], middle: ['right'], drag: ['left', 'double'] };
export const isTouchCue = (name) => name in WANTED;
/** Con trỏ đi ít nhất chừng này thì mới là đã kéo, hay đã đi. Dưới mức này là rung và bấm lệch. */
export const MOVED_PX = 24;

/** Các đề của một đoạn khung hình, kèm chỉ số khung đầu và khung cuối. Đề chưa ghi đủ tới lúc tay kịp làm xong thì bỏ. */
export function cuesOf(frames, reactionMs = REACTION_MS) {
  const cues = [...new Map(frames.flatMap(({ cue }) => (cue ? [[cue.t, cue]] : []))).values()];
  return cues.flatMap(({ name, t, ms }) => {
    const inside = frames.flatMap((f, i) => (f.t >= t + reactionMs && f.t < t + ms + reactionMs ? [i] : []));
    return inside.length > 0 && frames.at(-1).t >= t + ms + reactionMs - 100 ? [{ name, first: inside[0], last: inside.at(-1) }] : [];
  });
}

/** Con trỏ đi xa nhất bao nhiêu trong một lần giữ chuột trái trọn vẹn: có nhấn, có đi, có nhả. Và đi bao nhiêu khi không giữ gì. `cursor` là chỗ con trỏ sau khung hình đó. */
export function motionOf(steps) {
  let [from, dragged, longest, moved, at] = [null, 0, 0, 0, null];
  for (const { commands, cursor } of steps) {
    if (from) dragged = Math.max(dragged, Math.hypot(cursor.x - from.x, cursor.y - from.y));
    else if (at && cursor) moved += Math.hypot(cursor.x - at.x, cursor.y - at.y);
    at = cursor;
    for (const { isDown } of commands.filter((c) => c.type === 'button' && c.button === 'left')) {
      if (!isDown && from) longest = Math.max(longest, dragged);
      [from, dragged] = [isDown ? cursor : null, 0];
    }
  }
  return { dragged: longest, moved };
}

/** đúng: chỉ ra việc của đề, và kéo hay di chuyển thì con trỏ phải đi thật. sót: không ra gì, hoặc nhấn mà không kéo. nhầm: có ra việc khác, hoặc tay đang nghỉ mà ra việc. */
export function verdictOf(name, acts, { dragged, moved } = { dragged: Infinity, moved: Infinity }) {
  if (!acts.every((act) => WANTED[name]?.includes(act))) return 'nhầm';
  if (name === 'drag') return dragged >= MOVED_PX ? 'đúng' : 'sót';
  if (name === 'move') return moved >= MOVED_PX ? 'đúng' : 'sót';
  return isTouchCue(name) && acts.length === 0 ? 'sót' : 'đúng';
}

/**
 * Đề nhầm mà vẫn ra đúng việc, còn việc thừa là việc của đề sát cạnh: người ta làm trễ hay sớm hơn giả định, chưa chắc engine hiểu sai. Vẫn tính là nhầm, chỉ để biết phần nào là do chỗ cắt đề.
 * `results` là các đề của cùng một lần làm, theo thứ tự.
 */
export const isMixedUp = ({ name, acts, verdict }, i, results) => verdict === 'nhầm' && acts.some((act) => WANTED[name]?.includes(act))
  && acts.every((act) => [i - 1, i, i + 1].some((k) => WANTED[results[k]?.name]?.includes(act)));

/** Làm bài mẫu thì không thấy con trỏ, nên nó có thể đang nằm sát mép và đứng yên dù tay đã kéo. Đề nào cũng cho nó xuất phát từ giữa màn. */
function centred([state, wasScrolling], { displays }) {
  const { x, y, width, height } = displays.find((d) => d.id === mainOf(displays)).pixels;
  const middle = { x: x + width / 2, y: y + height / 2 };
  const position = state.cursor.position ?? middle;
  const [dx, dy] = [middle.x - position.x, middle.y - position.y];
  const move = (p) => ({ x: p.x + dx, y: p.y + dy });
  return [{ ...state, cursor: { ...state.cursor, position: move(position) }, lastPress: state.lastPress && move(state.lastPress), trail: state.trail.map((p) => ({ ...p, at: move(p.at) })) }, wasScrolling];
}

export const scoreCues = ({ play }, runs, reactionMs = REACTION_MS) => runs.flatMap(({ name: file, frames }) => {
  const played = play(frames, { isKept: true });
  return cuesOf(frames, reactionMs).map(({ name, first, last }) => {
    const during = first > 0 ? play(frames.slice(first, last + 1), { from: centred(played[first - 1].after, frames[first]) }) : played.slice(first, last + 1);
    const [acts, motion] = [during.flatMap((p) => p.acts), motionOf(during)];
    return { file, s: frames[first].s, name, acts, ...motion, verdict: verdictOf(name, acts, motion) };
  });
});
