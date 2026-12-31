import { contains, type Point, type Rect } from '../../shared/geometry';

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

/** Màn được điều khiển: màn đã chọn, hoặc màn có con trỏ (`at`) nếu dùng mọi màn. Không có, hay màn đó đã rút, thì là màn chính. */
export function targetOf(displays: readonly Display[], wanted: string | null, at: Point | null = null): Display | undefined {
  const all = usable(displays);
  return all.find((d) => d.id === wanted) ?? (wanted === null && at ? displayAt(all, at) : undefined) ?? all.find((d) => d.isPrimary) ?? all[0];
}
