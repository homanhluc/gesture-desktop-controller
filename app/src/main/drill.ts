import type { Cue } from '../shared/lesson';

/**
 * Một lượt ra đề. Đề đổi theo giờ chứ không chờ app nhận ra: chờ thì cú nào app bỏ sót sẽ được làm lại và nhãn mất đúng những cú khó nhất.
 */
const TIMES: Record<Cue, number> = { index: 1700, middle: 1700, drag: 2400, move: 1700, rest: 1700, chin: 3500, head: 3500 };
const MIXED: readonly (readonly [Cue, number])[] = [['index', 14], ['middle', 9], ['drag', 4], ['move', 3], ['rest', 2]];
/** Chống cằm và gãi đầu ở cuối, xen cú bấm, để biết tay rời đầu rồi có bấm lại được ngay không. */
const TAIL: readonly Cue[] = ['chin', 'index', 'head', 'index'];
export const LEAD_MS = 3000;

export interface CueCall { cue: Cue; n: number; of: number; ms: number }

/** `random` trả về số trong [0, 1). */
export function makeRound(random: () => number): Cue[] {
  const mixed = MIXED.flatMap(([cue, count]) => Array.from({ length: count }, () => ({ cue, order: random() })));
  return [...mixed.toSorted((a, b) => a.order - b.order).map(({ cue }) => cue), ...TAIL];
}

/** Đề đang ra sau `elapsed` mili giây, null khi đã hết lượt. */
export function cueAt(round: readonly Cue[], elapsed: number): CueCall | null {
  if (elapsed < LEAD_MS) return { cue: round[0]!, n: 0, of: round.length, ms: LEAD_MS };
  let end = LEAD_MS;
  const at = round.findIndex((cue) => (end += TIMES[cue]) > elapsed);
  return at < 0 ? null : { cue: round[at]!, n: at + 1, of: round.length, ms: TIMES[round[at]!] };
}
