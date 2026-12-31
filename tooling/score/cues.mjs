// Chấm phản ứng của engine theo đề mà app đã ra (chế độ "Ghi bài mẫu"). Đây là nhãn thật: người dùng làm theo lời, không suy từ hình học của ngón tay.
/** Người ta phản ứng chậm chừng này sau khi đề hiện, nên khoảng tính của mỗi đề lùi lại từng đó. */
const REACTION_MS = 200;
const WANTED = { index: ['left'], middle: ['right'], drag: ['left'] };
export const isTouchCue = (name) => name in WANTED;

/** Các đề của một đoạn khung hình, kèm chỉ số khung đầu và khung cuối. Đề bị cắt ngang thì bỏ. */
export function cuesOf(frames) {
  const cues = [...new Map(frames.flatMap(({ cue }) => (cue ? [[cue.t, cue]] : []))).values()];
  return cues.flatMap(({ name, t, ms }) => {
    const inside = frames.flatMap((f, i) => (f.t >= t + REACTION_MS && f.t < t + ms + REACTION_MS ? [i] : []));
    return inside.length > 0 && frames.at(-1).t >= t + ms ? [{ name, first: inside[0], last: inside.at(-1) }] : [];
  });
}

/** đúng: làm đúng một lần. sót: không ra gì. thừa: có làm đúng nhưng còn làm thêm. nhầm: ra việc khác, hoặc tay đang nghỉ mà ra việc. */
export function verdictOf(name, acts) {
  const wanted = WANTED[name] ?? [];
  if (acts.join() === wanted.join()) return 'đúng';
  if (acts.length === 0) return 'sót';
  return wanted.length > 0 && acts.includes(wanted[0]) ? 'thừa' : 'nhầm';
}

export const scoreCues = ({ play }, runs) => runs.flatMap(({ name: file, frames }) => {
  const played = play(frames);
  return cuesOf(frames).map(({ name, first, last }) => {
    const acts = played.slice(first, last + 1).flatMap((p) => p.acts);
    return { file, s: frames[first].s, name, acts, verdict: verdictOf(name, acts) };
  });
});
