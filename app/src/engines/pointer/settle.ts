import { distance, type Point } from '../../shared/geometry';
import type { Pair } from '../gesture';

/** Độ dài đoạn quá khứ cần nhớ để lùi về trước một lần đổi thế ngón tay. */
export const TRAIL_MS = 450;

/** Con trỏ và khoảng cách từ ngón cái tới hai ngón ở một khung hình đã qua. */
export interface Trail { t: number; at: Point; gaps: Pair }
/** Việc đổi thế ngón vừa được nhận ra: ngón chạm, mở ra để thả, hay bàn tay thôi dẫn con trỏ. `finger` là 0 cho trỏ, 1 cho giữa. */
export interface Shift { cause: 'start' | 'drop' | 'stop'; finger: 0 | 1 }

/** Bàn tay đổi thế mất chừng này trước khi engine nhận ra là thôi dẫn con trỏ. */
const SHAPE_LAG_MS = 130;
const STILL_HELD = 0.15;
/** Khoảng cách dao động chừng này giữa hai khung hình là nhiễu, chưa phải đang khép. */
const NOISE = 0.01;
/** Xa hơn mức này (lòng bàn tay) là người dùng đang di tay thật, không phải bị việc đổi thế ngón kéo lệch. */
const MAX_REWIND: Readonly<Record<Shift['cause'], number>> = { start: 0.12, drop: 0.15, stop: 0.2 };

/** Ngón trỏ đã lại gần ngón cái thêm chừng này (lòng bàn tay) là đang co xuống để bấm. */
const CLOSING_PALMS = 0.05;
/** Ngón trỏ đang khép về phía ngón cái, dù chưa chạm: lúc đó đầu ngón đi xuống vì ngón co, không phải vì tay đi. */
export const isClosing = (trail: readonly Trail[], gaps: Pair): boolean => trail.some((p) => p.gaps[0] - gaps[0] > CLOSING_PALMS);

/** Khung hình ngay trước lúc ngón bắt đầu khép. */
function beforeStart(trail: readonly Trail[], finger: 0 | 1): Trail | undefined {
  const gaps = trail.map((p) => p.gaps[finger]);
  const halfway = (Math.max(...gaps) + Math.min(...gaps)) / 2;
  let start = gaps.findLastIndex((gap) => gap >= halfway);
  while (start > 0 && gaps[start - 1]! - gaps[start]! > NOISE) start -= 1;
  // Bàn tay nhúc nhích trước khi khoảng cách thay đổi thấy được, nên lùi thêm một khung hình.
  return trail[Math.max(0, start - 1)];
}

/** Khung hình cuối cùng mà ngón đó còn chạm chắc, trước khi mở ra để thả. */
function beforeRelease(trail: readonly Trail[], finger: 0 | 1): Trail | undefined {
  const gaps = trail.map((p) => p.gaps[finger]);
  const lowest = Math.min(...gaps);
  return trail[gaps.findLastIndex((gap) => gap <= lowest + (gaps.at(-1)! - lowest) * STILL_HELD)];
}

/** Chỗ con trỏ trước khi bàn tay đổi thế để thôi dẫn. Từ trước đó con trỏ đã đang chạy thì là tay di thật: dừng tại chỗ, không giật lùi. */
function beforeStopping(trail: readonly Trail[], t: number): Trail | undefined {
  const before = trail.findLast((p) => t - p.t >= SHAPE_LAG_MS);
  const earlier = before && trail.findLast((p) => before.t - p.t >= SHAPE_LAG_MS);
  const isTravelling = earlier && distance(earlier.at, before.at) > distance(before.at, trail.at(-1)!.at) / 2;
  return isTravelling ? undefined : before;
}

/**
 * Đổi thế ngón tay kéo điểm dẫn con trỏ lệch đi trước khi engine nhận ra người dùng muốn bấm, thả hay dừng.
 * Lúc đó trả con trỏ về chỗ ngay trước khi bàn tay bắt đầu đổi thế.
 */
export function settle(trail: readonly Trail[], t: number, { cause, finger }: Shift, palmPixels: number): Point | null {
  const now = trail.at(-1);
  if (!now) return null;
  const before = cause === 'start' ? beforeStart(trail, finger) : cause === 'drop' ? beforeRelease(trail, finger) : beforeStopping(trail, t);
  return before && distance(before.at, now.at) <= MAX_REWIND[cause] * palmPixels ? before.at : now.at;
}
