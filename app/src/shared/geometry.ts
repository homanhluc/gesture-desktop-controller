export interface Point { x: number; y: number }
export interface Vec3 extends Point { z: number }
export interface Rect extends Point { width: number; height: number }

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
/** Khoảng cách tính bằng lòng bàn tay: tay gần hay xa camera vẫn ra cùng một số. */
export const palmsBetween = (a: Point, b: Point, palm: Point): number => Math.hypot((a.x - b.x) / palm.x, (a.y - b.y) / palm.y);
export const center = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

export const contains = (r: Rect, p: Point): boolean =>
  p.x >= r.x && p.y >= r.y && p.x < r.x + r.width && p.y < r.y + r.height;

/** Điểm hợp lệ gần nhất trong màn hình. Pixel cuối cùng là x + width - 1. */
export const clampToRect = (r: Rect, p: Point): Point => ({
  x: clamp(p.x, r.x, r.x + r.width - 1),
  y: clamp(p.y, r.y, r.y + r.height - 1),
});

export function boundingBox(rects: readonly Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    width: Math.max(...rects.map((r) => r.x + r.width)) - x,
    height: Math.max(...rects.map((r) => r.y + r.height)) - y,
  };
}
/** Đổi một khung sang hệ toạ độ khác, qua hai góc của nó. */
export function convert({ x, y, width, height }: Rect, to: (p: Point) => Point): Rect {
  const [from, end] = [to({ x, y }), to({ x: x + width, y: y + height })];
  return { x: from.x, y: from.y, width: end.x - from.x, height: end.y - from.y };
}
