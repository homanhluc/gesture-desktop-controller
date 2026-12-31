import type { Range } from '../../shared/config';
import type { Point } from '../../shared/geometry';

/**
 * Quãng tay chuẩn để con trỏ đi hết một màn, theo lòng bàn tay. Các thông số của con trỏ đều tính theo quãng chuẩn, nên đổi tầm tay
 * chỉ là đổi phép quy về quãng chuẩn.
 */
export const REACH: Point = { x: 1.8, y: 1.15 };

/** Tầm tay khi chưa đo: tì khuỷu tay và chỉ xoay cổ tay. Tay nghỉ thì nằm thấp, nên lúc nghỉ con trỏ ở phần dưới màn hình. */
export const DEFAULT_RANGE: Range = { right: { x: 1.31, y: 0 }, down: { x: 0, y: 0.46 }, rest: { x: 0.5, y: 0.85 } };

/** Bù chừng này phần chênh lệch giữa hai trục. Bù hết thì trục ngang nhạy ngang trục dọc và rung theo. */
const EVENNESS = 0.5;
/**
 * Cổ tay đưa ngang xa hơn đưa dọc nhiều, nên cứ theo tầm tay đo được thì dọc nhạy gần gấp đôi ngang: đưa chéo thì con trỏ bị bẻ dốc.
 * Rút ngắn trục kém nhạy hơn; trục kia giữ nguyên nên không bao giờ phải với xa hơn chỗ đã đo.
 */
export function evened({ right, down, rest }: Range, screen: { width: number; height: number }): Range {
  const [across, along] = [screen.width / Math.hypot(right.x, right.y), screen.height / Math.hypot(down.x, down.y)];
  const [x, y] = [across / along, along / across].map((ratio) => Math.min(1, ratio ** EVENNESS)) as [number, number];
  return { right: { x: right.x * x, y: right.y * x }, down: { x: down.x * y, y: down.y * y }, rest };
}

/** Quãng `d` bằng mấy phần chiều ngang và mấy phần chiều dọc của tầm tay. */
export function shareOf({ right, down }: Pick<Range, 'right' | 'down'>, d: Point): Point {
  const area = right.x * down.y - right.y * down.x;
  return { x: (d.x * down.y - d.y * down.x) / area, y: (right.x * d.y - right.y * d.x) / area };
}

/** Quãng tay thật đổi ra quãng chuẩn. */
export function toStandard(range: Range, d: Point): Point {
  const share = shareOf(range, d);
  return { x: share.x * REACH.x, y: share.y * REACH.y };
}
/** Quãng chuẩn đổi ngược về quãng tay thật. */
export function fromStandard({ right, down }: Range, d: Point): Point {
  const [u, v] = [d.x / REACH.x, d.y / REACH.y];
  return { x: u * right.x + v * down.x, y: u * right.y + v * down.y };
}
