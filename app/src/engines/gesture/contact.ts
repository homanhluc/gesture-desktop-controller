import { closeness, type Fingers, type HandFeatures } from './landmarks';
import type { Point } from '../../shared/geometry';

/**
 * Những gì cần nhớ về các ngón ở một khung hình. Ngón đánh số từ 0 là trỏ tới 3 là út. Tín hiệu càng nhỏ là ngón càng gần lúc
 * ra hiệu: với kiểu chạm là khoảng cách tới ngón cái, với kiểu búng là phần còn thiếu để duỗi thẳng.
 */
export interface FingerTrace { t: number; signals: Fingers; reaches: Fingers }

/** Một lần ngón ra hiệu. `from` là tín hiệu ngay trước đó. */
export interface Start { elapsed: number; from: number }

/** Lần ra hiệu gần nhất, đang giữ hoặc đã thôi. `lowest` là tín hiệu nhỏ nhất từ lúc đó, `at` là chỗ lòng bàn tay. */
export interface Contact { finger: number; since: number; from: number; lowest: number; at: Point; isMoved: boolean }

export interface Motion {
  /** Tốc độ đầu ngón và lòng bàn tay, theo lòng bàn tay mỗi giây. */
  speed: number;
  palmSpeed: number;
}

/** Ngón trở lại được `share` quãng đã đi là thôi ra hiệu. Đang kéo thì ngón rung mạnh hơn nhiều, nên phải về tới `limit`. */
export interface Release { share: number; limit: number }

/** Tay đã đi quá chừng này lòng bàn tay từ lúc ra hiệu là đang kéo. */
const MOVED_PALMS = 0.15;
/** `closeness` của số này đúng bằng mức nhả ứng với ngưỡng mặc định. */
const RELEASED = 0.364;

/** Lần ra hiệu đó sau thêm một khung hình. */
export function followContact(contact: Contact, { points, palm }: HandFeatures, signals: Fingers): Contact {
  const moved = Math.hypot((points.palm.x - contact.at.x) / palm.x, (points.palm.y - contact.at.y) / palm.y);
  return { ...contact, lowest: Math.min(contact.lowest, signals[contact.finger]!), isMoved: contact.isMoved || moved > MOVED_PALMS };
}

/** Còn đang ra hiệu tới mức nào, cùng thang với `closeness`. */
export function holdLevel(signal: number, { from, lowest, isMoved }: Pick<Contact, 'from' | 'lowest' | 'isMoved'>, { share, limit }: Release): number {
  const released = isMoved ? limit : Math.min(limit, lowest + (from - lowest) * share);
  return closeness(signal - released + RELEASED);
}
