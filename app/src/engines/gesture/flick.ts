import { clamp } from '../../shared/geometry';
import type { Contact, FingerTrace, Motion, Release, Start } from './contact';
import { EXTENDED, perFinger, type Fingers, type HandFeatures } from './landmarks';

/**
 * Kiểu búng: bàn tay nắm hờ, một ngón duỗi ra còn ba ngón kia ở nguyên. Đo trên 694 lần ngón tay thật duỗi ra từ tay nắm: búng một
 * ngón thì ngón nhô theo nhiều nhất thường chỉ được một phần mười quãng, còn xoè cả tay hay giơ hai ngón thì khoảng bảy phần.
 * Bàn tay ngả ra như lúc nằm thì mọi ngón đều đo ra duỗi hơn thật, nên chỉ so với chính bàn tay đó ngay trước lúc búng: `rise` là
 * quãng ngón đó phải duỗi thêm.
 */
const FLICK = { rise: 0.15, maxMs: 400, maxPalmSpeed: 3 };
/**
 * Mỗi hàng là một ngón búng, mỗi số là phần quãng đó mà từng ngón được nhô theo. Gân nối áp út với giữa và út nên ba ngón này kéo
 * nhau; những cặp còn lại chỉ được nhô ít (tới `LOOSE`) và không ngón nào được duỗi hẳn, vì trỏ đi với giữa là giơ hai ngón.
 */
const SHARE: readonly Fingers[] = [[1, 0.45, 0.45, 0.45], [0.5, 1, 0.8, 0.5], [0.5, 0.85, 1, 0.95], [0.45, 0.45, 0.8, 1]];
const LOOSE = 0.5;
/** Duỗi hơn mức này là chưa nắm, nên chưa có gì để búng. */
const CLOSED = 1.12;
/** Mốc lấy ở khung hình cuối cùng mà ngón còn chưa đi quá phần này của quãng duỗi. */
const FOOT = 0.25;
/** Độ duỗi ứng với độ tin cậy 0 và 1. */
const OUT = { from: 0.93, to: 1.2 };
/** Ngón thẳng nhất cũng chưa tới mức này, nên tín hiệu luôn dương. */
const STRAIGHT = 1.5;
/** Đoán ngón sẽ duỗi tới đâu sau `windowMs` nữa nếu cứ đi như vừa rồi: tới `unsure` là có thể sắp búng, tới `sure` là chắc. */
const RISING = { windowMs: 60, minRise: 0.08, stillRising: 0.03, unsure: 1, sure: 1.2 };

export const RELEASE: Release = { share: 0.5, limit: STRAIGHT - 0.98 };

export const signalsOf = ({ reaches }: HandFeatures): Fingers => perFinger((finger) => STRAIGHT - reaches[finger]!);

export const confidenceOf = ({ reaches }: HandFeatures, finger: number): number => clamp((reaches[finger]! - OUT.from) / (OUT.to - OUT.from), 0, 1);

interface Rise { finger: number; rises: Fingers; base: Fingers; elapsed: number }

/** Ngón vừa duỗi thêm nhiều nhất, cùng quãng mà cả bốn ngón đã duỗi từ lúc nó bắt đầu. null là lúc đó bàn tay chưa nắm. */
function riseOf(trail: readonly FingerTrace[]): Rise | null {
  const now = trail.at(-1)!;
  const recent = trail.filter((p) => now.t - p.t <= FLICK.maxMs);
  const climbs = perFinger((finger) => now.reaches[finger]! - Math.min(...recent.map((p) => p.reaches[finger]!)));
  const climb = Math.max(...climbs);
  const finger = climbs.indexOf(climb);
  const foot = recent.findLast((p) => now.reaches[finger]! - p.reaches[finger]! >= climb * (1 - FOOT))!;
  if (climb <= 0 || foot.reaches.some((reach) => reach > CLOSED)) return null;
  return { finger, rises: perFinger((i) => now.reaches[i]! - foot.reaches[i]!), base: foot.reaches, elapsed: now.t - foot.t };
}

/** Ngón đang duỗi ra, null nếu không có hoặc ngón đó không được gán việc. */
export function choose(trail: readonly FingerTrace[], usable: readonly number[]): number | null {
  const found = riseOf(trail);
  return found && usable.includes(found.finger) ? found.finger : null;
}

/** Cú búng vừa rồi của ngón đó, hoặc null nếu không cố ý: cả bàn tay đang mở, giơ hai ngón, hay tay đang vung. */
export function begin(trail: readonly FingerTrace[], finger: number, { palmSpeed }: Motion, last: Contact | null): Start | null {
  // Ngón phải co lại rồi mới là cú búng mới.
  const fresh = last ? trail.filter((p) => p.t >= last.since) : trail;
  const found = palmSpeed > FLICK.maxPalmSpeed || fresh.length === 0 ? null : riseOf(fresh);
  if (found?.finger !== finger) return null;
  const { rises, base, elapsed } = found;
  const { reaches } = trail.at(-1)!;
  const isAlone = SHARE[finger]!.every((share, other) => rises[other]! <= share * rises[finger]! && (share > LOOSE || reaches[other]! <= EXTENDED));
  return rises[finger]! >= FLICK.rise && isAlone ? { elapsed, from: STRAIGHT - base[finger]! } : null;
}

/** Mức chắc chắn ngón đó sắp được búng ra, 0..1. */
export function starting(trail: readonly FingerTrace[], finger: number): number {
  const { t, reaches } = trail.at(-1)!;
  const reach = reaches[finger]!;
  const rise = reach - (trail.findLast((p) => t - p.t >= RISING.windowMs)?.reaches[finger] ?? reach);
  if (rise < RISING.minRise || reach - (trail.at(-2)?.reaches[finger] ?? reach) < RISING.stillRising) return 0;
  return clamp((reach + rise - RISING.unsure) / (RISING.sure - RISING.unsure), 0, 1);
}
