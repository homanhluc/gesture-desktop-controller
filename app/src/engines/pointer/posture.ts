import type { Posture, Range } from '../../shared/config';
import { distance, type Point, type Rect } from '../../shared/geometry';

/**
 * Nằm hay ngồi thì tầm tay khác nhau, nên mỗi lần hiệu chỉnh nhớ kèm chỗ của đầu trong hình. Đầu về gần chỗ nào thì dùng lại tầm tay đã đo ở đó.
 * Nhìn đầu chứ không nhìn tay: trong cùng một tư thế đầu gần như đứng yên, còn tay thì đổi chỗ, đổi hướng, đổi cỡ liên tục.
 */

/** Theo chiều cao khung hình. Ngồi yên một chỗ thì đầu cũng xê dịch tới chừng này, nên đo lại ở trong đó là thay số cũ. */
const SAME = 0.2;
/** Xa mọi chỗ đã đo hơn mức này là tư thế lạ, hoặc camera đã dời: giữ tầm tay đang dùng chứ không đoán. */
const NEAR = 0.3;
/** Phải gần chỗ mới hơn hẳn chỗ đang dùng, để đầu ở giữa hai chỗ thì tầm tay không đổi qua đổi lại. */
const CLEARER = 0.1;
const MAX_POSTURES = 6;

/** Giữa khuôn mặt, theo chiều cao khung hình. */
export const headAt = ({ x, y, width, height }: Rect, aspect: number): Point => ({ x: (x + width / 2) * aspect, y: y + height / 2 });

/** Thêm lần đo vừa xong. Nhiều quá thì bỏ lần cũ nhất. */
export const remember = (known: readonly Posture[], now: Posture): Posture[] => [now, ...known.filter(({ head }) => distance(head, now.head) > SAME)].slice(0, MAX_POSTURES);

const isSame = (a: Range, b: Range): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Tầm tay nên đổi sang khi đầu ở `head`, null là giữ nguyên. Tầm đang dùng mà không biết đo ở tư thế nào thì không đụng tới. */
export function rangeFor(known: readonly Posture[], current: Range | null, head: Point): Range | null {
  const used = known.find(({ range }) => current && isSame(range, current));
  if (!used) return null;
  const nearest = known.reduce((best, p) => (distance(p.head, head) < distance(best.head, head) ? p : best));
  const away = distance(nearest.head, head);
  return away <= NEAR && away + CLEARER < distance(used.head, head) ? nearest.range : null;
}
