// Những lần người dùng thật sự khép hay búng một ngón, tìm thẳng trong landmark, rồi xem engine có nhận không và con trỏ có bị kéo đi không.
// Không cần engine nên bản ghi cũ vẫn chấm được kiểu búng: từ trước khi có kiểu này, người dùng vẫn hay nắm tay rồi duỗi ngón trỏ ra.
import { flat, rigid, TOUCHES } from './hand.mjs';

/** Mọi ngón đều dưới `folded` là đang nắm. Ngón qua `out` là đã duỗi, còn dưới `in` là vẫn co; ở giữa thì chưa rõ. */
const REACH = { folded: 1, in: 0.98, out: 1.1 };
/** Model hay hụt một khung hình: ngón đang duỗi bỗng thành co rồi duỗi lại. Phải co liền chừng này khung hình mới là co thật. */
const STEADY = 3;
/** Duỗi thêm ít hơn `clear` thì giống tay đang thả lỏng dần hơn là búng. */
const RISE = { withinMs: 350, gapMs: 100, settleMs: 200, clear: 0.25 };

/**
 * Mỗi lần có ngón duỗi ra từ tay đang nắm. `from`, `at`, `to` là số thứ tự khung hình: còn nắm lần cuối, ngón vừa duỗi, ngón duỗi hết cỡ.
 * `kind` là số thứ tự ngón nếu chỉ mình nó duỗi, 'open' là xoè tay, 'two' là giơ hai ngón, null là không rõ.
 */
export function risesOf(hands) {
  const rises = hands.flatMap((hand, at) => {
    if (!hand || !hands[at - 1] || !hand.reaches.some((r, k) => r > REACH.out && hands[at - 1].reaches[k] <= REACH.out)) return [];
    const from = hands.slice(0, at).findLastIndex((h) => !h || Math.max(...h.reaches) < REACH.folded);
    const lead = hands.slice(Math.max(0, from - STEADY + 1), at + 1);
    const isUnbroken = from >= STEADY - 1 && lead.every((h, i) => h && (i === 0 || h.t - lead[i - 1].t <= RISE.gapMs));
    if (!isUnbroken || hand.t - hands[from].t > RISE.withinMs || lead.slice(0, STEADY).some((h) => Math.max(...h.reaches) >= REACH.folded)) return [];
    const after = hands.slice(at).filter((h) => h && h.t - hand.t <= RISE.settleMs);
    const finger = hand.reaches.indexOf(Math.max(...hand.reaches));
    const peak = after.reduce((best, h) => (h.reaches[finger] > best.reaches[finger] ? h : best));
    const isClear = peak.reaches[finger] - hands[from].reaches[finger] >= RISE.clear;
    return [{ from, at, to: hands.indexOf(peak, at), kind: isClear ? kindOf(after.at(-1).reaches) : null }];
  });
  // Xoè tay thì các ngón qua mốc ở những khung hình khác nhau: cùng một lần nắm thì chỉ là một lần duỗi.
  return rises.filter((rise, i) => rise.from !== rises[i - 1]?.from);
}

function kindOf(reaches) {
  const out = reaches.flatMap((r, k) => (r > REACH.out ? [k] : []));
  if (out.length >= 3) return 'open';
  if (reaches.some((r) => r >= REACH.in && r <= REACH.out)) return null;
  if (out.length === 2) return out[0] === 0 && out[1] === 1 ? 'two' : null;
  return out[0] ?? null;
}

const CLOSING = { lookBackMs: 700, deepest: 0.42, drop: 0.15, bounce: 0.12, startShare: 0.85, apartMs: 250 };

/** Mỗi lần một ngón khép rõ vào ngón cái rồi mở ra, kể cả khép hụt. `from` là lúc bắt đầu khép, `to` là lúc sát nhất. */
export function closingsOf(hands) {
  const all = TOUCHES.flatMap((_, finger) => hands.flatMap((hand, to) => {
    const gap = (i) => hands[i]?.gaps[finger];
    const isLowest = gap(to) <= CLOSING.deepest && gap(to) <= gap(to - 1) && gap(to) < gap(to + 1) && gap(to) === Math.min(...hand.gaps);
    if (!isLowest) return [];
    let peak = to;
    for (let i = to - 1; hand.t - hands[i]?.t <= CLOSING.lookBackMs && gap(peak) - gap(i) <= CLOSING.bounce; i -= 1) if (gap(i) > gap(peak)) peak = i;
    const drop = gap(peak) - gap(to);
    if (drop < CLOSING.drop) return [];
    const from = peak + hands.slice(peak, to).findLastIndex((h) => h.gaps[finger] >= gap(to) + drop * CLOSING.startShare);
    return [{ from, to, kind: finger, depth: gap(to) }];
  })).sort((a, b) => a.to - b.to);
  // Ngón run quanh chỗ sát nhất thì có vài đáy liền nhau: giữ đáy sâu nhất.
  return all.reduce((kept, next) => {
    const last = kept.at(-1);
    if (!last || hands[next.to].t - hands[last.to].t >= CLOSING.apartMs) return [...kept, next];
    return next.depth < last.depth ? [...kept.slice(0, -1), next] : kept;
  }, []);
}

const ANSWER_MS = 350;
/** Engine đáp lại một lần duỗi ngón bằng việc gì (`event` là null nếu không gì cả), và có sai không. Không rõ người dùng định gì thì không tính là sai. */
export function answerTo({ from, at, kind }, hands, events) {
  const [start, end] = [hands[from].t, hands[at].t + ANSWER_MS];
  const event = events.find((e) => e.t >= start && e.t <= end) ?? null;
  const isWrong = kind !== null && event?.gesture !== TOUCHES[kind];
  return { kind, t: hands[at].t, event, isWrong, lateMs: event ? event.t - start : null };
}

/** Ngón trỏ còn duỗi là còn đè chuột. Nút nhả trước khi ngón co thật thì rơi thứ đang kéo; `lateMs` là nhả muộn bao lâu sau khi ngón đã co. */
export function releaseAfter({ event }, hands, steps) {
  const isUp = (s) => s.commands.some((c) => c.type === 'button' && c.button === 'left' && !c.isDown);
  const released = steps.find((s) => s.t > event.t && isUp(s));
  const isFolded = (h) => !h || h.reaches[0] <= REACH.out;
  const folded = hands.findIndex((_, i) => steps[i].t > event.t && hands.slice(i, i + STEADY).every(isFolded));
  if (!released || folded < 0) return [];
  const lateMs = released.t - steps[folded].t;
  return [{ isDropped: lateMs < 0, lateMs }];
}

const STRAY = { ms: 500, rise: 0.15 };
/** Một việc ra mà ngón của nó không hề vừa duỗi thêm. */
export function isStray({ t, gesture }, hands) {
  const reaches = hands.filter((h) => h && h.t <= t && t - h.t <= STRAY.ms).map((h) => h.reaches[TOUCHES.indexOf(gesture)]);
  return Math.max(...reaches) - Math.min(...reaches) < STRAY.rise;
}

/** Chỗ con trỏ ngay trước khi ngón bắt đầu động đậy là chỗ đang ngắm. Bàn tay đi quá `stillPalms` là đang dời con trỏ chứ không phải bấm tại chỗ. */
const AIM = { beforeMs: 66, answerMs: 200, watchMs: 450, stillPalms: 0.15 };
/** Bàn tay đứng yên mà ngón khép hay búng: con trỏ trôi bao nhiêu px trước khi bấm, bấm lệch bao nhiêu, bấm rồi còn trôi bao nhiêu. */
export const driftsOf = (presses, hands, steps, events) => presses.filter(({ kind }) => Number.isInteger(kind)).flatMap(({ from, to }) => {
  const aimAt = hands.slice(0, from).findLastIndex((h) => h && hands[from].t - h.t >= AIM.beforeMs);
  if (steps[aimAt]?.view.phase !== 'move') return [];
  const after = steps.findIndex((s) => s.t > hands[to].t + AIM.watchMs);
  const end = after < 0 ? steps.length : after;
  const [start, ...rest] = hands.slice(aimAt, end);
  if (rest.some((h) => !h || flat(rigid(h), rigid(start)) >= AIM.stillPalms * start.palm)) return [];
  const event = events.find((e) => TOUCHES.includes(e.gesture) && e.t >= hands[from].t && e.t <= hands[to].t + AIM.answerMs);
  const farthest = (list, { cursor }) => Math.max(...list.map((s) => flat(s.cursor, cursor)));
  const pressAt = event ? steps.findIndex((s) => s.t === event.t) : null;
  return [{
    before: farthest(steps.slice(aimAt, to + 1), steps[aimAt]),
    miss: event ? flat(steps[pressAt].cursor, steps[aimAt].cursor) : null,
    after: event ? farthest(steps.slice(pressAt, end), steps[pressAt]) : null,
  }];
});
