// Những lần người dùng thật sự khép một ngón vào ngón cái, tìm thẳng trong landmark, không hỏi engine.
import { TOUCHES } from './hand.mjs';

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
