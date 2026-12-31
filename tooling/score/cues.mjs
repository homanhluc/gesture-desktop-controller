// Chấm phản ứng của engine theo đề mà app đã ra (chế độ "Ghi bài mẫu"). Đây là nhãn thật: người dùng làm theo lời, không suy từ hình học của ngón tay.
/** Đề đổi rồi chừng này tay mới đổi theo, nên khoảng tính của mỗi đề lùi lại từng đó. Đo trên bản ghi: lùi 900 ms thì ngón đang khép khớp với đề nhất. */
const REACTION_MS = 900;
/** Người ta chạm 3 tới 5 lần trong một đề, nên không đếm số lần, chỉ xét có đúng ngón không. */
const WANTED = { index: ['left', 'double'], middle: ['right'], drag: ['left', 'double'] };
export const isTouchCue = (name) => name in WANTED;

/** Các đề của một đoạn khung hình, kèm chỉ số khung đầu và khung cuối. Đề bị cắt ngang thì bỏ. */
export function cuesOf(frames) {
  const cues = [...new Map(frames.flatMap(({ cue }) => (cue ? [[cue.t, cue]] : []))).values()];
  return cues.flatMap(({ name, t, ms }) => {
    const inside = frames.flatMap((f, i) => (f.t >= t + REACTION_MS && f.t < t + ms + REACTION_MS ? [i] : []));
    return inside.length > 0 && frames.at(-1).t >= t + ms ? [{ name, first: inside[0], last: inside.at(-1) }] : [];
  });
}

/** đúng: chỉ ra việc của đề. sót: không ra gì. nhầm: có ra việc khác, hoặc tay đang nghỉ mà ra việc. */
export function verdictOf(name, acts) {
  if (acts.length === 0) return isTouchCue(name) ? 'sót' : 'đúng';
  return acts.every((act) => WANTED[name]?.includes(act)) ? 'đúng' : 'nhầm';
}

export const scoreCues = ({ play }, runs) => runs.flatMap(({ name: file, frames }) => {
  const played = play(frames);
  return cuesOf(frames).map(({ name, first, last }) => {
    const acts = played.slice(first, last + 1).flatMap((p) => p.acts);
    return { file, s: frames[first].s, name, acts, verdict: verdictOf(name, acts) };
  });
});
