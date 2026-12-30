import { clamp } from '../../shared/geometry';
import type { Contact, FingerTrace, Motion, Release, Start } from './contact';
import { except, perFinger, type Fingers, type HandFeatures } from './landmarks';

/**
 * Điều kiện để một lần khép ngón được coi là cố ý, đo trên tay thật: ngón đó duỗi và tách khỏi ngón cái ngay trước đó,
 * ba ngón kia đứng yên và tay gần như không di chuyển. Người dùng bấm theo hai kiểu: mở hẳn ngón rồi khép, hoặc để tay
 * thả lỏng và chỉ nhấp nhẹ. Kiểu sau quãng khép ngắn, dễ lẫn với lúc tay nhúc nhích, nên đòi khép nhanh và tay yên hơn.
 */
const WIDE = { apart: 0.45, drop: 0.14, maxClosingMs: 800, othersChange: 0.35, maxSpeed: 6, maxPalmSpeed: 3 };
const LIGHT = { apart: 0.3, drop: 0.14, maxClosingMs: 300, othersChange: 0.3, maxSpeed: 4, maxPalmSpeed: 2 };
const APART = { reach: 0.95, forMs: 60 };
/** Cả ba ngón kia cùng gập từng này ngay trước đó là đang nắm tay lại để nghỉ: ngón này chỉ khép sau cùng nên lướt qua ngón cái. */
const FIST = { fold: 0.35, beforeMs: 200 };
/**
 * Khép một ngón thì ngón bên cạnh cũng bị kéo theo, và trên đường tới ngón xa hơn thì ngón cái đi ngang sát ngón gần. Nên
 * ngoài khoảng cách lúc này (`gap`) còn so cả chỗ các ngón sẽ tới sau `AHEAD_MS` nữa nếu cứ khép như vừa rồi (`ahead`).
 * Ngón trỏ được bấm nhiều nhất nên được ưu tiên, kể cả khi xa hơn chừng đó. Ba ngón kia phải gần hơn hẳn mọi ngón khác,
 * và bàn tay phải đang thả lỏng: giơ hai ngón cũng gập ngón áp út và út vào ngón cái.
 */
const LEAD = { index: { gap: 0.08, ahead: 0.16 }, other: { gap: -0.05, ahead: 0.05 } };
const AHEAD_MS = 100;
const RELAXED = 0.9;
/**
 * Đoán ngón sẽ cách ngón cái bao nhiêu sau `windowMs` nữa nếu cứ khép như vừa rồi: từ `unsure` trở lên là chưa chắc chạm,
 * tới `sure` là chắc. Chỉ xét khoảng cách hiện tại thì ngón lướt ngang qua ngón cái cũng bị ghìm.
 */
const CLOSING = { windowMs: 60, minDrop: 0.08, stillClosing: 0.03, unsure: 0.35, sure: 0 };
/** Đã khép tới gần chạm thì giữ mức ghìm thêm một nhịp, vì sát lúc chạm hai ngón chậm lại. */
const NEARLY_TOUCHING = { gap: 0.35, forMs: 100 };
/** Nhấp nhẹ thì mở lại được sáu phần quãng đã khép là đã nhả. */
export const RELEASE: Release = { share: 0.6, limit: 0.364 };

/** Kiểu chạm: đầu ngón chạm vào đầu ngón cái, bàn tay thả lỏng. Tín hiệu là khoảng cách giữa hai đầu ngón. */
export const signalsOf = ({ gaps }: HandFeatures): Fingers => gaps;
export const confidenceOf = ({ touches }: HandFeatures, finger: number): number => touches[finger]!;

function closingAs(trail: readonly FingerTrace[], finger: number, { speed, palmSpeed }: Motion, rule: typeof WIDE): Start | null {
  const now = trail.at(-1)!;
  const limit = Math.max(rule.apart, now.signals[finger]! + rule.drop);
  const isApart = (p: FingerTrace) => p.signals[finger]! > limit && p.reaches[finger]! > APART.reach;
  const last = trail.findLastIndex(isApart);
  if (last < 0 || speed > rule.maxSpeed || palmSpeed > rule.maxPalmSpeed) return null;
  const first = trail.slice(0, last).findLastIndex((p) => !isApart(p)) + 1;
  const elapsed = now.t - trail[last]!.t;
  if (elapsed > rule.maxClosingMs || trail[last]!.t - trail[first]!.t < APART.forMs) return null;
  const folding = trail.filter((p) => trail[last]!.t - p.t <= FIST.beforeMs).map((p) => except(p.reaches, finger));
  if ([0, 1, 2].every((other) => Math.max(...folding.map((r) => r[other]!)) - folding.at(-1)![other]! > FIST.fold)) return null;
  // Tính từ lúc còn tách tới giờ, nên nắm tay rồi giữ nguyên cũng không thành chạm muộn.
  const path = trail.slice(Math.max(first, last - 2)).map((p) => except(p.reaches, finger));
  const change = Math.max(...[0, 1, 2].map((other) => Math.max(...path.map((r) => r[other]!)) - Math.min(...path.map((r) => r[other]!))));
  return change <= rule.othersChange ? { elapsed, from: trail[last]!.signals[finger]! } : null;
}

/** Lần khép vừa rồi của ngón đó, hoặc null nếu không phải một cú chạm cố ý: chưa từng tách ra, cả bàn tay cùng nắm, hay tay đang vung. */
export function begin(trail: readonly FingerTrace[], finger: number, motion: Motion, last: Contact | null): Start | null {
  // Ngón này bị kéo theo khi ngón khác chạm thì không phải cú chạm mới: nó phải tách ra kể từ lúc ngón kia chạm.
  const fresh = last && last.finger !== finger ? trail.filter((p) => p.t >= last.since) : trail;
  if (fresh.length === 0) return null;
  return closingAs(fresh, finger, motion, LIGHT) ?? closingAs(fresh, finger, motion, WIDE);
}

/** Ngón đang chạm hoặc gần chạm nhất, null nếu chưa rõ là ngón nào. */
export function choose(trail: readonly FingerTrace[], usable: readonly number[]): number | null {
  const { t, signals: gaps, reaches } = trail.at(-1)!;
  const before = trail.findLast((p) => t - p.t >= AHEAD_MS) ?? trail[0]!;
  const ahead = perFinger((finger) => gaps[finger]! - Math.max(0, before.signals[finger]! - gaps[finger]!));
  const canTouch = (finger: number) => finger === 0 || except(reaches, finger).every((r) => r > RELAXED);
  const leads = (finger: number) => {
    const margin = finger === 0 ? LEAD.index : LEAD.other;
    const rivals = [0, 1, 2, 3].filter((other) => other !== finger && canTouch(other));
    return canTouch(finger) && rivals.every((other) => gaps[finger]! <= gaps[other]! + margin.gap && ahead[finger]! <= ahead[other]! + margin.ahead);
  };
  return usable.find(leads) ?? null;
}

function closingAt(trail: readonly FingerTrace[], finger: number, i: number): number {
  const { t, signals: gaps } = trail[i]!;
  const gap = gaps[finger]!;
  const [previous, before] = [trail[i - 1]?.signals[finger] ?? gap, trail.slice(0, i).findLast((p) => t - p.t >= CLOSING.windowMs)?.signals[finger] ?? gap];
  const drop = before - gap;
  if (drop < CLOSING.minDrop || previous - gap < CLOSING.stillClosing) return 0;
  return clamp((CLOSING.unsure - (gap - drop)) / (CLOSING.unsure - CLOSING.sure), 0, 1);
}

/** Mức chắc chắn ngón đó đang khép để chạm, 0..1. */
export function starting(trail: readonly FingerTrace[], finger: number): number {
  const last = trail.length - 1;
  // Ngón chưa từng tách khỏi ngón cái thì không chạm được, nên cũng không có gì để ghìm.
  if (!trail.some((p) => p.signals[finger]! > LIGHT.apart && p.reaches[finger]! > APART.reach)) return 0;
  if (trail[last]!.signals[finger]! >= NEARLY_TOUCHING.gap) return closingAt(trail, finger, last);
  return Math.max(...trail.flatMap((p, i) => (trail[last]!.t - p.t <= NEARLY_TOUCHING.forMs ? [closingAt(trail, finger, i)] : [])));
}
