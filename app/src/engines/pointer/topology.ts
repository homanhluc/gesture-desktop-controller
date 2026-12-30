import { center, clampToRect, contains, distance, type Point, type Rect } from '../../shared/geometry';

export interface Display {
  id: string;
  name: string;
  /** Toạ độ logic (DIP) của desktop. */
  bounds: Rect;
  /** Toạ độ vật lý. Trên macOS trùng với toạ độ logic vì hệ điều hành nhận input theo point. */
  pixels: Rect;
  scale: number;
  rotation: number;
  isPrimary: boolean;
  isInternal: boolean;
  /** ID màn hình gốc nếu màn này đang nhân bản màn khác. */
  mirrorOf: string | null;
}

export type Direction = 'left' | 'right' | 'up' | 'down';

/** Màn nhân bản trỏ vào cùng một vùng desktop nên chỉ giữ màn gốc. */
export const usable = (displays: readonly Display[]): Display[] => displays.filter((d) => d.mirrorOf === null);

export function markMirrors(displays: readonly Display[]): Display[] {
  return displays.map((d, i) => {
    const original = displays.slice(0, i).find((o) => o.pixels.x === d.pixels.x && o.pixels.y === d.pixels.y);
    return { ...d, mirrorOf: original?.id ?? null };
  });
}

/** Đổi khi bất kỳ điều gì ảnh hưởng tới ánh xạ toạ độ thay đổi. */
export const layoutSignature = (displays: readonly Display[]): string =>
  displays
    .map((d) => `${d.id}@${d.pixels.x},${d.pixels.y},${d.pixels.width}x${d.pixels.height}*${d.scale}/${d.rotation}${d.mirrorOf ? `=${d.mirrorOf}` : ''}`)
    .sort()
    .join('|');

export const displayAt = (displays: readonly Display[], p: Point): Display | undefined => displays.find((d) => contains(d.pixels, p));

export const nearestDisplay = (displays: readonly Display[], p: Point): Display | undefined =>
  [...displays].sort((a, b) => distance(clampToRect(a.pixels, p), p) - distance(clampToRect(b.pixels, p), p))[0];

/** Hai màn được coi là sát nhau dù lệch vài phần trăm khi người dùng kéo thả trong Settings. */
const EDGE_TOLERANCE = 0.1;

/**
 * Các màn nằm về một hướng, suy ra từ vị trí thật chứ không từ thứ tự ID.
 * Xếp màn gần cạnh nhất lên đầu, rồi tới màn chung cạnh dài nhất.
 */
function neighbors(displays: readonly Display[], fromId: string, direction: Direction): { display: Display; isSharingEdge: boolean }[] {
  const from = displays.find((d) => d.id === fromId);
  if (!from) return [];
  const horizontal = direction === 'left' || direction === 'right';
  const sign = direction === 'right' || direction === 'down' ? 1 : -1;
  const span = (r: Rect) => (horizontal ? { start: r.x, end: r.x + r.width } : { start: r.y, end: r.y + r.height });
  const cross = (r: Rect) => (horizontal ? { start: r.y, end: r.y + r.height } : { start: r.x, end: r.x + r.width });
  const a = span(from.pixels);
  const aCross = cross(from.pixels);

  return usable(displays)
    .filter((d) => d.id !== from.id)
    .map((d) => {
      const b = span(d.pixels);
      const bCross = cross(d.pixels);
      const gap = sign > 0 ? b.start - a.end : a.start - b.end;
      const overlap = Math.min(aCross.end, bCross.end) - Math.max(aCross.start, bCross.start);
      return { d, gap, overlap };
    })
    .filter(({ gap }) => gap >= -EDGE_TOLERANCE * (a.end - a.start))
    // Màn chỉ chạm góc hoặc nằm chéo vẫn chọn được, nhưng xếp sau màn chung cạnh.
    .sort((p, q) => Number(q.overlap > 0) - Number(p.overlap > 0) || p.gap - q.gap || q.overlap - p.overlap)
    .map(({ d, overlap }) => ({ display: d, isSharingEdge: overlap > 0 }));
}

export const neighbor = (displays: readonly Display[], fromId: string, direction: Direction): Display | undefined => neighbors(displays, fromId, direction)[0]?.display;

/** Chuyển tuần tự theo thứ tự nhìn: trái sang phải, rồi trên xuống dưới. */
export function nextDisplay(displays: readonly Display[], fromId: string, step: 1 | -1 = 1): Display | undefined {
  const ordered = usable(displays).sort((a, b) => center(a.pixels).x - center(b.pixels).x || center(a.pixels).y - center(b.pixels).y);
  const index = ordered.findIndex((d) => d.id === fromId);
  return ordered.at((index + step) % ordered.length);
}

const OPPOSITE: Record<Direction, Direction> = { left: 'right', right: 'left', up: 'down', down: 'up' };

/** Phía đó có nhiều màn thì ưu tiên màn vừa rời, nên vuốt ngược lại là quay về. */
function facing(displays: readonly Display[], fromId: string, direction: Direction, previousId: string | null): Display | undefined {
  const found = neighbors(displays, fromId, direction);
  return (found.find((n) => n.isSharingEdge && n.display.id === previousId) ?? found[0])?.display;
}

/**
 * Màn sẽ tới khi vuốt về một phía. Phía đó không có màn nào thì đi vòng, và tránh màn mà cú vuốt ngược chiều đã tới,
 * nên với ba màn, từ màn nào cũng chỉ một cú vuốt trái hoặc phải là sang được màn mình muốn.
 */
export function switchTarget(displays: readonly Display[], fromId: string, direction: Direction, previousId: string | null): Display | undefined {
  const found = facing(displays, fromId, direction, previousId);
  if (found) return found;
  const step = direction === 'right' || direction === 'down' ? 1 : -1;
  const next = nextDisplay(displays, fromId, step);
  const isTaken = next && next.id === facing(displays, fromId, OPPOSITE[direction], previousId)?.id;
  return [isTaken ? nextDisplay(displays, next.id, step) : next, next].find((d) => d && d.id !== fromId);
}
