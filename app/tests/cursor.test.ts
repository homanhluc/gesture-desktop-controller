import { describe, expect, it } from 'vitest';
import { initialCursor, lookAhead, stepCursor, type CursorContext, type CursorState } from '../src/engines/pointer/cursor';
import { settle, type Trail } from '../src/engines/pointer/settle';
import { usable, type Display } from '../src/engines/pointer/topology';
import type { Range } from '../src/shared/config';
import { contains, distance, type Point, type Rect } from '../src/shared/geometry';
import { LAYOUTS } from './displays';

const FRAME_MS = 33;
const PALM = { x: 0.1, y: 0.18 };
/** Tầm tay phủ hết màn hình, theo lòng bàn tay. Tay nghỉ ở giữa khung hình. */
const RANGE: Range = { right: { x: 2, y: 0 }, down: { x: 0, y: 1.3 }, rest: { x: 0.5, y: 0.5 } };
/** Chỗ tay ở phần (u, v) của tầm tay. */
const at = (u: number, v: number): Point => ({ x: 0.5 + (u - 0.5) * RANGE.right.x * PALM.x, y: 0.5 + (v - 0.5) * RANGE.down.y * PALM.y });
const on = (display: Display): CursorContext => ({ screen: display.pixels, range: RANGE, speed: 1 });

/** Đưa tay theo `path`, bắt đầu từ trạng thái `start`. */
function run(path: Point[], ctx: CursorContext, start = initialCursor()) {
  const positions: Point[] = [];
  let state = start;
  path.forEach((control, i) => {
    state = stepCursor(state, { t: start.t + (i + 1) * FRAME_MS, control, palm: PALM, isFrozen: false, follow: 1, isDragging: false }, ctx);
    positions.push(state.position!);
  });
  return { state, positions };
}
const hold = (p: Point, frames = 30) => Array.from({ length: frames }, () => p);
const line = (a: Point, b: Point, frames: number) => Array.from({ length: frames }, (_, i) => ({ x: a.x + ((b.x - a.x) * (i + 1)) / frames, y: a.y + ((b.y - a.y) * (i + 1)) / frames }));
const EVERY = Object.entries(LAYOUTS).flatMap(([name, displays]) => usable(displays).map((d) => [name, d.id, d] as const));
const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;

describe.each(EVERY)('[C3][C5] %s, màn %s', (_name, _id, display) => {
  const ctx = on(display);
  const { x, y, width, height } = display.pixels;

  it('[C2] quét khắp khung hình: con trỏ không bao giờ ra khỏi màn đang điều khiển', () => {
    const rows = Array.from({ length: 13 }, (_, i) => i / 12);
    const { positions } = run([...hold(at(0.5, 0.5)), ...rows.flatMap((v, i) => line(at(i % 2, v), at(1 - (i % 2), v), 40))], ctx);
    expect(positions.every((p) => contains(display.pixels, p))).toBe(true);
  });

  it('tới đúng pixel cuối ở cả bốn góc, dù lúc đặt tay con trỏ đang đứng ở đâu', () => {
    for (const [from, to] of CORNERS.flatMap((a) => CORNERS.map((b) => [a, b] as const))) {
      const start = initialCursor({ x: x + from[0] * (width - 1), y: y + from[1] * (height - 1) });
      const beyond = at(to[0] * 1.2 - 0.1, to[1] * 1.2 - 0.1);
      const { state } = run([...hold(at(0.5, 0.5), 5), ...line(at(0.5, 0.5), beyond, 20), ...hold(beyond)], ctx, start);
      expect(state.position, `từ góc ${from} tới góc ${to}`).toEqual({ x: x + to[0] * (width - 1), y: y + to[1] * (height - 1) });
    }
  });
});

describe('độ mượt', () => {
  const display = LAYOUTS['bố cục máy thật']![0]!;
  const ctx = on(display);

  it('tay rung nhẹ khi đứng yên: con trỏ đứng im', () => {
    const jitter = Array.from({ length: 120 }, (_, i) => ({ x: 0.5 + 0.0012 * Math.sin(i * 2.1), y: 0.45 + 0.0012 * Math.cos(i * 1.7) }));
    const settled = run(jitter, ctx).positions.slice(40);
    expect(Math.max(...settled.map((p) => distance(p, settled[0]!)))).toBeLessThan(2);
  });

  it('model bắt nhầm thứ khác trong một khung hình: con trỏ không văng qua cả màn', () => {
    const { state } = run([...hold(at(0.5, 0.5)), ...line(at(0.5, 0.5), at(0.4, 0.5), 8)], ctx);
    const { positions } = run([at(1, 0.5)], ctx, state);
    expect(distance(positions[0]!, state.position!)).toBeLessThan(320);
  });

  it('xa hay gần camera, cùng một quãng tay thật cho cùng một quãng con trỏ', () => {
    const travel = (palm: Point) => {
      let state = initialCursor();
      const path = [...hold({ x: 0.5, y: 0.5 }, 20), ...line({ x: 0.5, y: 0.5 }, { x: 0.5 + palm.x * 0.5, y: 0.5 }, 12), ...hold({ x: 0.5 + palm.x * 0.5, y: 0.5 })];
      const xs = path.map((control, i) => (state = stepCursor(state, { t: (i + 1) * FRAME_MS, control, palm, isFrozen: false, follow: 1, isDragging: false }, ctx)).position!.x);
      return xs.at(-1)! - xs[0]!;
    };
    expect(travel({ x: 0.16, y: 0.28 }) / travel({ x: 0.08, y: 0.14 })).toBeCloseTo(1, 1);
  });
});

describe('vẽ con trỏ đi trước để bù trễ', () => {
  const screen: Rect = { x: 0, y: 0, width: 1920, height: 1080 };
  /** Con trỏ lần lượt ở các chỗ trong `path`; trả về phần đi trước ở khung hình cuối. */
  const aheadAfter = (path: Point[], isLeading = true) => {
    let state: CursorState = initialCursor(path[0]!);
    for (const position of path.slice(1)) state = { ...state, position, ...lookAhead(state, position, isLeading, screen) };
    return state.ahead;
  };

  it('đi đều thì trước đúng một khung hình', () => {
    expect(aheadAfter([{ x: 100, y: 100 }, { x: 120, y: 90 }, { x: 140, y: 80 }])).toEqual({ x: 20, y: -10 });
  });

  it('vừa bắt đầu đi thì chưa vẽ trước, chậm lại thì trước ít đi, dừng hay quay đầu thì thôi', () => {
    expect(aheadAfter([{ x: 100, y: 0 }, { x: 140, y: 0 }])).toEqual({ x: 0, y: 0 });
    expect(aheadAfter([{ x: 100, y: 0 }, { x: 140, y: 0 }, { x: 150, y: 0 }])).toEqual({ x: 10, y: 0 });
    expect(aheadAfter([{ x: 100, y: 0 }, { x: 140, y: 0 }, { x: 140, y: 0 }])).toEqual({ x: 0, y: 0 });
    expect(aheadAfter([{ x: 100, y: 0 }, { x: 140, y: 0 }, { x: 120, y: 0 }])).toEqual({ x: 0, y: 0 });
  });

  it('không vẽ ra ngoài màn hình, và lúc bấm thì ở đúng chỗ thật', () => {
    expect(aheadAfter([{ x: 1860, y: 5 }, { x: 1885, y: 5 }, { x: 1910, y: 5 }])).toEqual({ x: 9, y: 0 });
    expect(aheadAfter([{ x: 100, y: 0 }, { x: 140, y: 0 }, { x: 180, y: 0 }], false)).toEqual({ x: 0, y: 0 });
  });
});

describe('bấm trúng chỗ đang ngắm', () => {
  const PALM_PIXELS = 2000;
  const trail = (steps: [x: number, gap: number][]): Trail[] => steps.map(([x, gap], i) => ({ t: i * FRAME_MS, at: { x, y: 500 }, gaps: [gap, 1] }));
  const pressAt = (steps: [x: number, gap: number][]) => settle(trail(steps), (steps.length - 1) * FRAME_MS, { cause: 'start', finger: 0 }, PALM_PIXELS)!.x;

  it('khép ngón kéo con trỏ lệch đi thì trả về chỗ trước lúc khép', () => {
    expect(pressAt([[700, 0.6], [700, 0.6], [700, 0.6], [706, 0.5], [720, 0.35], [740, 0.2], [745, 0.15]])).toBe(700);
  });

  it('khép chậm rãi, mỗi khung hình chỉ gần thêm một chút, vẫn lùi về tận lúc bắt đầu', () => {
    expect(pressAt([[700, 0.45], [700, 0.45], [702, 0.435], [705, 0.42], [709, 0.4], [716, 0.37], [725, 0.32], [735, 0.25], [740, 0.18]])).toBe(700);
  });

  it('con trỏ đã đi xa hơn mức ngón kéo nổi thì là tay đi thật: bấm tại chỗ đang đứng', () => {
    expect(pressAt([[100, 0.6], [100, 0.6], [250, 0.5], [400, 0.35], [550, 0.2], [700, 0.15]])).toBe(700);
  });
});
