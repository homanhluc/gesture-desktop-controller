import { calibrationFor, type Calibration } from '../../shared/config';
import type { Point } from '../../shared/geometry';
import type { PointerPoint } from '../../shared/points';

/** Tầm tay phủ vừa vùng điều khiển, theo lòng bàn tay: quãng đi hết chiều ngang, hết chiều dọc, và chỗ con trỏ đứng lúc tay nghỉ (0..1). */
export type Range = Pick<Calibration, 'right' | 'down' | 'rest'>;

/**
 * Quãng tay chuẩn để con trỏ đi hết một màn: đầu ngón trỏ đi chừng này khi tì khuỷu tay và chỉ xoay cổ tay. Các thông số của
 * con trỏ đều tính theo quãng chuẩn, nên đổi điểm tracking hay đổi tầm tay chỉ là đổi phép quy về quãng chuẩn.
 */
export const REACH: Point = { x: 1.8, y: 1.15 };
/** Cùng một lần xoay cổ tay, điểm đó đi được bao nhiêu phần quãng của đầu ngón trỏ. Đo trên tay thật. */
const TRAVEL: Readonly<Record<PointerPoint, Point>> = {
  thumb: { x: 0.8, y: 0.75 }, index: { x: 1, y: 1 }, middle: { x: 0.8, y: 0.72 }, ring: { x: 0.78, y: 0.64 }, pinky: { x: 0.79, y: 0.63 },
  knuckle: { x: 0.74, y: 0.46 }, palm: { x: 0.73, y: 0.4 },
};

const defaultRange = (point: PointerPoint): Range => ({ right: { x: REACH.x * TRAVEL[point].x, y: 0 }, down: { x: 0, y: REACH.y * TRAVEL[point].y }, rest: { x: 0.5, y: 0.5 } });
/** Điểm chưa đo thì suy từ lần đo gần nhất của điểm khác: tay vẫn là tay đó, nên đổi điểm dẫn không phải hiệu chỉnh lại từ đầu. */
export function rangeFor(calibrations: readonly Calibration[], point: PointerPoint): Range {
  const measured = calibrationFor({ calibrations }, point) ?? calibrations.at(-1);
  if (!measured) return defaultRange(point);
  const [to, from] = [TRAVEL[point], TRAVEL[measured.point]];
  const converted = (p: Point): Point => ({ x: (p.x * to.x) / from.x, y: (p.y * to.y) / from.y });
  return { right: converted(measured.right), down: converted(measured.down), rest: measured.rest };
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
