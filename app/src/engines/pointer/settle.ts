import { distance, type Point } from '../../shared/geometry';
import type { Fingers } from '../gesture';
import { beforeClosing } from './control';

/** Con trỏ và khoảng cách các ngón ở một khung hình đã qua. */
export interface Trail { t: number; at: Point; gaps: Fingers }
/** Việc đổi thế ngón vừa được nhận ra: chạm, mở ra để thả, hay thôi dẫn con trỏ. */
export interface Shift { cause: 'touch' | 'drop' | 'stop'; finger: number }

/** Bàn tay đổi thế mất chừng này trước khi engine nhận ra là thôi dẫn con trỏ. */
const SHAPE_LAG_MS = 130;
const STILL_CLOSED = 0.15;
/** Xa hơn mức này (lòng bàn tay) là người dùng đang di tay thật, không phải bị việc đổi thế ngón kéo lệch. */
const MAX_REWIND: Readonly<Record<Shift['cause'], number>> = { touch: 0.6, drop: 0.15, stop: 0.2 };

/** Khung hình cuối cùng mà ngón đó còn chạm chặt ngón cái, trước khi mở ra để thả. */
function beforeOpening(trail: readonly Trail[], finger: number): Trail | undefined {
  const gaps = trail.map((p) => p.gaps[finger]!);
  const narrowest = Math.min(...gaps);
  return trail[gaps.findLastIndex((gap) => gap <= narrowest + (gaps.at(-1)! - narrowest) * STILL_CLOSED)];
}

/** Chỗ con trỏ trước khi bàn tay đổi thế để thôi dẫn. Từ trước đó con trỏ đã đang chạy thì là tay di thật: dừng tại chỗ, không giật lùi. */
function beforeStopping(trail: readonly Trail[], t: number): Trail | undefined {
  const before = trail.findLast((p) => t - p.t >= SHAPE_LAG_MS);
  const earlier = before && trail.findLast((p) => before.t - p.t >= SHAPE_LAG_MS);
  const isTravelling = earlier && distance(earlier.at, before.at) > distance(before.at, trail.at(-1)!.at) / 2;
  return isTravelling ? undefined : before;
}

/**
 * Đổi thế ngón tay kéo điểm dẫn con trỏ lệch đi trước khi engine nhận ra người dùng muốn chạm, thả hay dừng.
 * Lúc đó trả con trỏ về chỗ ngay trước khi bàn tay bắt đầu đổi thế.
 */
export function settle(trail: readonly Trail[], t: number, { cause, finger }: Shift, palmPixels: number): Point | null {
  const now = trail.at(-1);
  if (!now) return null;
  const before = cause === 'touch' ? beforeClosing(trail, finger) : cause === 'drop' ? beforeOpening(trail, finger) : beforeStopping(trail, t);
  return before && distance(before.at, now.at) <= MAX_REWIND[cause] * palmPixels ? before.at : now.at;
}
