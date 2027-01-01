import { distance, palmsBetween, type Point } from '../../shared/geometry';
import type { HandFeatures, Pair } from '../gesture';

/** Độ dài đoạn quá khứ cần nhớ để lùi về trước một lần đổi thế ngón tay. */
export const TRAIL_MS = 700;

/** Con trỏ, điểm dẫn nó, tâm bàn tay, khoảng cách từ ngón cái tới hai ngón, độ duỗi (1 là thẳng băng) và góc gập của ngón trỏ ở một khung hình đã qua. */
export interface Trail extends Pick<HandFeatures, 'center' | 'gaps' | 'middleGap' | 'bend' | 'knuckle'> { t: number; at: Point; steady: Point; straight: number }
/** Việc đổi thế ngón vừa được nhận ra: ngón chạm, mở ra để thả, hay bàn tay thôi dẫn con trỏ. `finger` là 0 cho trỏ, 1 cho giữa. */
export interface Shift { cause: 'start' | 'drop' | 'stop'; finger: 0 | 1 }

/** Bàn tay đổi thế mất chừng này trước khi engine nhận ra là thôi dẫn con trỏ. */
const SHAPE_LAG_MS = 130;
const STILL_HELD = 0.15;
/** Khoảng cách dao động chừng này giữa hai khung hình là nhiễu, chưa phải đang khép. */
const NOISE = 0.01;
/**
 * Chỉ lùi trong lúc cả bàn tay đi chưa quá mức này (lòng bàn tay): xa hơn là người dùng di tay thật, không phải bị việc đổi thế ngón kéo lệch. Xét bàn tay chứ
 * không xét con trỏ: con trỏ theo đầu ngón, mà khép ngón thì đầu ngón đi tới nửa lòng bàn tay.
 */
const MAX_WALK = 0.2;

/** Ngón trỏ đã lại gần ngón cái thêm chừng này (lòng bàn tay) là đang co xuống để bấm. */
const CLOSING_PALMS = 0.05;
const CLOSING_MS = 420;
/** Ngón trỏ đang khép về phía ngón cái, dù chưa chạm: lúc đó đầu ngón đi xuống vì ngón co, không phải vì tay đi. */
export const isClosing = (trail: readonly Trail[], gaps: Pair): boolean => trail.some((p) => trail.at(-1)!.t - p.t <= CLOSING_MS && p.gaps[0] - gaps[0] > CLOSING_PALMS);

/**
 * Có thể sắp bấm: trong `withinMs` vừa rồi, khe trỏ–cái hẹp lại cộng phần ngón cong đi nhiều hơn `palms`, sau khi trừ phần mà việc hạ cả ngón giải thích được.
 * Hạ ngón để đưa con trỏ xuống thì khớp giữa cũng đi về phía ngón cái; bấm thì khớp giữa gần như ở yên, đầu ngón cong xuống còn ngón cái đi lên.
 */
const TAPPING = { withinMs: 75, palms: 0.05 };
/** Ngón còn thẳng, còn xa ngón cái mà khớp giữa cũng đang đi xuống thì gần như chắc là hạ ngón để trỏ xuống: phải khép nhiều hơn, tới `palms`, mới ngờ là bấm. */
const LOWERING = { gap: 0.33, straight: 0.9, knuckle: 0.02, palms: 0.07 };
export type Finger = Omit<Trail, 'at' | 'steady' | 'center'>;
export function isTapping(trail: readonly Trail[], { t, gaps, straight, knuckle: { at, toThumb } }: Finger): boolean {
  const before = trail.find((p) => t - p.t <= TAPPING.withinMs);
  if (!before) return false;
  const lowered = Math.max(0, (at.x - before.knuckle.at.x) * toThumb.x + (at.y - before.knuckle.at.y) * toThumb.y);
  const isLowering = gaps[0] > LOWERING.gap && straight > LOWERING.straight && lowered > LOWERING.knuckle;
  return before.gaps[0] - gaps[0] + (before.straight - straight) - lowered > (isLowering ? LOWERING : TAPPING).palms;
}

/**
 * Ngón giữa đang duỗi ra lấy đà hay đang khép lại để bấm chuột phải. Nó kéo ngón trỏ theo, mà nó thì không bao giờ dùng để trỏ.
 * Khe phải đổi cả trên hình lẫn trong không gian: xoay cổ tay để trỏ thì khe trên hình cũng đổi, tới 0,4 lòng bàn tay khi xoay 30°.
 */
const REACHING = { withinMs: 130, palms: 0.13 };
export const isReaching = (trail: readonly Trail[], { t, gaps, middleGap }: Finger): boolean =>
  trail.some((p) => t - p.t <= REACHING.withinMs && Math.min(Math.abs(p.gaps[1] - gaps[1]), Math.abs(p.middleGap - middleGap)) > REACHING.palms);

/** Vừa bấm xong, ngón trỏ còn đang rời ngón cái hoặc còn đang duỗi ra. */
const OPENING = { palms: 0.04, straight: 0.03, withinMs: 100 };
export const isOpening = (trail: readonly Trail[], { t, gaps, straight }: Finger): boolean =>
  trail.some((p) => t - p.t <= OPENING.withinMs && (gaps[0] - p.gaps[0] > OPENING.palms || straight - p.straight > OPENING.straight));

/**
 * Nghỉ xong, khớp ngón trỏ còn đang mở: so với khung hình trước, góc gập giảm nhanh hơn `bend` độ mỗi giây hoặc độ thẳng tăng nhanh hơn `straight` mỗi giây.
 * Xét khớp trong không gian: đưa hay xoay cả bàn tay thì khớp không đổi, nên không bị tưởng là còn duỗi. Tính theo giây để trời tối, webcam còn 15 khung hình mỗi giây, vẫn đúng.
 */
const EXTENDING = { bend: 60, straight: 0.3, withinMs: 100 };
export function isExtending(trail: readonly Trail[], { t, straight, bend }: Finger): boolean {
  const before = trail.at(-1);
  if (!before || t - before.t > EXTENDING.withinMs) return false;
  const seconds = (t - before.t) / 1000;
  return before.bend - bend > EXTENDING.bend * seconds || straight - before.straight > EXTENDING.straight * seconds;
}

/** Ngay trước lúc một số đo của ngón bắt đầu tụt xuống mức thấp như bây giờ. `hasWindUp`: trước khi tụt nó còn tăng lên lấy đà, lùi qua cả đoạn đó. */
function beforeFalling(trail: readonly Trail[], of: (p: Trail) => number, hasWindUp = false): number {
  const values = trail.map(of);
  const halfway = (Math.max(...values) + Math.min(...values)) / 2;
  let start = values.findLastIndex((v) => v >= halfway);
  while (start > 0 && values[start - 1]! - values[start]! > NOISE) start -= 1;
  while (hasWindUp && start > 0 && values[start]! - values[start - 1]! > NOISE) start -= 1;
  // Bàn tay nhúc nhích trước khi số đo thay đổi thấy được, nên lùi thêm một khung hình.
  return Math.max(0, start - 1);
}

/** Lần cuối cùng mà ngón đó còn chạm chắc, trước khi mở ra để thả. */
function beforeRelease(trail: readonly Trail[], finger: 0 | 1): number {
  const gaps = trail.map((p) => p.gaps[finger]);
  const lowest = Math.min(...gaps);
  return gaps.findLastIndex((gap) => gap <= lowest + (gaps.at(-1)! - lowest) * STILL_HELD);
}

/** Ngón trỏ cong lại tới mức này là co ngón để nghỉ, hoặc bấm quá sâu, nên engine thôi dẫn trước khi kịp thấy chạm. */
const CURLED = 0.12;
/** Trước khi bàn tay đổi thế để thôi dẫn. Từ trước đó con trỏ đã đang chạy thì là tay di thật: dừng tại chỗ, không giật lùi. */
function beforeStopping(trail: readonly Trail[], t: number): number {
  if (Math.max(...trail.map((p) => p.straight)) - trail.at(-1)!.straight > CURLED) return beforeFalling(trail, (p) => Math.min(1, p.gaps[0]) + p.straight);
  const before = trail.findLastIndex((p) => t - p.t >= SHAPE_LAG_MS);
  const earlier = before < 0 ? undefined : trail.findLast((p) => trail[before]!.t - p.t >= SHAPE_LAG_MS);
  const isTravelling = earlier && distance(earlier.at, trail[before]!.at) > distance(trail[before]!.at, trail.at(-1)!.at) / 2;
  return isTravelling || before < 0 ? trail.length - 1 : before;
}

/**
 * Đổi thế ngón tay kéo điểm dẫn con trỏ lệch đi trước khi engine nhận ra người dùng muốn bấm, thả hay dừng.
 * Trả về khung hình ngay trước khi bàn tay bắt đầu đổi thế: con trỏ quay về đó.
 */
export function settle(trail: readonly Trail[], t: number, { cause, finger }: Shift, palm: Point): Trail | undefined {
  const now = trail.at(-1);
  if (!now) return undefined;
  const before = cause === 'start' ? beforeFalling(trail, (p) => p.gaps[finger], finger === 1) : cause === 'drop' ? beforeRelease(trail, finger) : beforeStopping(trail, t);
  return trail.slice(Math.max(0, before)).find((p) => palmsBetween(p.center, now.center, palm) <= MAX_WALK);
}
