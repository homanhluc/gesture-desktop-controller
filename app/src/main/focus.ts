import { Sight, type InputController } from '../engines/device';
import { findTarget } from '../engines/pointer';
import type { Point, Rect } from '../shared/geometry';

/** Tìm nút hay chữ ở gần con trỏ bằng cách nhìn màn hình. */
export class Focus {
  private readonly sight: Sight;
  /** `marks` là những gì app đang tự vẽ lên màn, kể cả vừa dời đi: hình tới trễ một chút nên còn thấy chỗ cũ. */
  constructor(private readonly input: Pick<InputController, 'viewAt'>, private readonly marks: () => readonly Rect[], log: (message: string) => void) {
    this.sight = new Sight(log);
  }

  /** Theo điểm ảnh của cả desktop. */
  targetAt(at: Point): Rect | null {
    const view = this.input.viewAt(at);
    const picture = this.sight.look(view);
    if (!view || !picture) return null;
    const { x, y } = view.pixels;
    const shift = (r: Rect, by: 1 | -1): Rect => ({ ...r, x: r.x + by * x, y: r.y + by * y });
    const found = findTarget(picture, { x: at.x - x, y: at.y - y }, this.marks().map((r) => shift(r, -1)));
    return found && shift(found, 1);
  }

  /** Thôi nhìn màn hình. */
  stop(): void { this.sight.look(null); }
}
