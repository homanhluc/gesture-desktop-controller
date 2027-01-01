import { Sight, type InputController } from '../engines/device';
import { displayAt, findTarget, type Display, type Picture } from '../engines/pointer';
import type { Point, Rect } from '../shared/geometry';
import { Shots } from './shots';

/** Cách nhìn màn hình trên máy này: hình mới nhất của màn chứa điểm `at`, và màn đó nằm đâu trên desktop. */
export interface Eyes { look(at: Point): { picture: Picture; pixels: Rect } | null; stop(): void }

/** Wayland: luồng hình đi kèm quyền điều khiển chuột. */
export function streamEyes(input: Pick<InputController, 'viewAt'>, log: (message: string) => void): Eyes {
  const sight = new Sight(log);
  return {
    look(at) {
      const view = input.viewAt(at);
      const picture = sight.look(view);
      return view && picture && { picture, pixels: view.pixels };
    },
    stop: () => { sight.look(null); },
  };
}

/** Windows, macOS và X11: chụp từng tấm. */
export function shotEyes(displays: () => readonly Display[], log: (message: string) => void): Eyes {
  const shots = new Shots(log);
  return {
    look(at) {
      const display = displayAt(displays(), at);
      const picture = display ? shots.look(display) : null;
      return display && picture && { picture, pixels: display.pixels } || null;
    },
    stop: () => shots.stop(),
  };
}

/** Tìm nút hay chữ ở gần con trỏ bằng cách nhìn màn hình. */
export class Focus {
  /** `marks` là những gì app đang tự vẽ lên màn, kể cả vừa dời đi: hình tới trễ một chút nên còn thấy chỗ cũ. */
  constructor(private readonly eyes: Eyes, private readonly marks: () => readonly Rect[]) {}

  /** Theo điểm ảnh của cả desktop. */
  targetAt(at: Point): Rect | null {
    const seen = this.eyes.look(at);
    if (!seen) return null;
    const { picture, pixels: { x, y } } = seen;
    const shift = (r: Rect, by: 1 | -1): Rect => ({ ...r, x: r.x + by * x, y: r.y + by * y });
    const found = findTarget(picture, { x: at.x - x, y: at.y - y }, this.marks().map((r) => shift(r, -1)));
    return found && shift(found, 1);
  }

  /** Thôi nhìn màn hình. */
  stop(): void { this.eyes.stop(); }
}
