import { describe, expect, it } from 'vitest';
import { handZone, initialCursor, stepCursor, type CursorContext, type CursorState } from '../src/engines/pointer/cursor';
import { DEFAULT_RANGE, evened } from '../src/engines/pointer/range';
import type { Range } from '../src/shared/config';
import { center, distance, type Point } from '../src/shared/geometry';
import { LAYOUTS } from './displays';
import { random } from './random';

/** Con trỏ đi theo tay trong một màn hình, và vùng tay tự nằm ở chỗ tay đặt. */
const FRAME_MS = 33;
const PALM = { x: 0.1, y: 0.18 };
/** Ngón cái nằm dưới ngón trỏ. */
const DOWN = { x: 0, y: 1 };
const SCREEN = LAYOUTS['bố cục máy thật']![0]!.pixels;
const MIDDLE = center(SCREEN);
/** Tầm tay cân đối quanh chỗ nghỉ, để đi về phía nào cũng như nhau. */
const EVEN: Range = { right: { x: 1.4, y: 0 }, down: { x: 0, y: 0.8 }, rest: { x: 0.5, y: 0.5 } };
const context = (range: Range = EVEN): CursorContext => ({ screen: SCREEN, range, speed: 1 });

/** Bàn tay di trước camera, tính bằng lòng bàn tay quanh chỗ đặt tay ban đầu. `start` là chỗ con trỏ đang đứng. */
class Hand {
  state: CursorState;
  readonly path: Point[] = [];
  /** Vừa bấm xong, ngón còn đung đưa. */
  isAfterAct = false;
  private at: Point = { x: 0, y: 0 };
  private t = 1000;
  private readonly next = random(11);
  constructor(private readonly ctx = context(), start: Point | null = MIDDLE, private readonly noise = 0) { this.state = initialCursor(start); }

  go(x: number, y: number, ms: number, state: 'free' | 'frozen' | 'dragging' = 'free'): this {
    const [from, frames] = [this.at, Math.max(1, Math.round(ms / FRAME_MS))];
    for (let i = 1; i <= frames; i++) this.feed({ x: from.x + ((x - from.x) * i) / frames, y: from.y + ((y - from.y) * i) / frames }, state);
    this.at = { x, y };
    return this;
  }
  hold(ms: number, state: 'free' | 'frozen' | 'dragging' = 'free'): this { return this.go(this.at.x, this.at.y, ms, state); }
  /** Không thấy tay một lúc. */
  away(ms: number): this {
    this.t += ms;
    return this;
  }
  get position(): Point { return this.state.position!; }

  private feed(p: Point, state: 'free' | 'frozen' | 'dragging'): void {
    const shake = () => (this.next() + this.next() + this.next() - 1.5) * 2 * this.noise;
    const control = { x: 0.5 + (p.x + shake()) * PALM.x, y: 0.5 + (p.y + shake()) * PALM.y };
    this.t += FRAME_MS;
    this.state = stepCursor(this.state, { t: this.t, control, tip: null, palm: PALM, isFrozen: state === 'frozen', follow: 1, isTapping: false, isOpening: false, isAfterAct: this.isAfterAct, toThumb: DOWN, isDragging: state === 'dragging' }, this.ctx);
    this.path.push(this.state.position!);
  }
}
const PLACES = [{ x: 5, y: SCREEN.y + 5 }, { x: 1900, y: SCREEN.y + 1180 }, { x: 400, y: SCREEN.y + 900 }];

describe('[B1] tay không đi thì con trỏ không đi', () => {
  it.each(PLACES)('giơ tay lên: con trỏ ở yên chỗ đang đứng %o', (start) => {
    expect(new Hand(context(), start).hold(2000).position).toEqual(start);
  });

  it('chưa biết con trỏ đang ở đâu thì bắt đầu từ chỗ nghỉ', () => {
    expect(new Hand(context(DEFAULT_RANGE), null).hold(300).position).toEqual({ x: SCREEN.x + DEFAULT_RANGE.rest.x * SCREEN.width, y: SCREEN.y + DEFAULT_RANGE.rest.y * SCREEN.height });
  });

  it('tay còn đang giơ lên thì con trỏ chờ, không bay lên mép', () => {
    const hand = new Hand().go(0, 2.4, 33, 'frozen').go(0, 1.6, 300, 'frozen').go(0, 0, 350).hold(300);
    expect(distance(hand.position, MIDDLE)).toBeLessThan(120);
  });

  it('tay không chịu đứng yên thì cũng chỉ chờ tối đa nửa giây rồi đi theo', () => {
    const hand = new Hand().hold(33);
    for (let i = 0; i < 8; i++) hand.go(i % 2 === 0 ? 0.5 : -0.5, 0, 200);
    expect(Math.max(...hand.path.map((p) => Math.abs(p.x - MIDDLE.x)))).toBeGreaterThan(200);
  });

  it('nắm tay dời sang chỗ khác rồi mở ra: con trỏ ở yên', () => {
    const hand = new Hand().hold(300).go(0.4, -0.2, 400).hold(300);
    const before = hand.position;
    expect(distance(hand.go(-0.3, 0.3, 400, 'frozen').hold(800, 'frozen').hold(1000).position, before)).toBeLessThan(1);
    expect(distance(hand.go(0.2, 2.5, 400, 'frozen').hold(300, 'frozen').hold(1000).position, before)).toBeLessThan(1);
  });

  it('mất tay thoáng qua hay nghỉ hẳn vài giây rồi đặt tay chỗ khác: con trỏ ở yên', () => {
    const hand = new Hand().hold(300).go(0.5, 0.2, 400).hold(600);
    const before = hand.position;
    expect(distance(hand.away(400).hold(400).position, before)).toBeLessThan(1);
    expect(distance(hand.away(4000).go(1.4, 0.9, 33, 'frozen').hold(500).position, before)).toBeLessThan(1);
  });

  it('tay dừng thì con trỏ dừng theo ngay, dù còn lệch xa chỗ tay đang chỉ', () => {
    const hand = new Hand(context(), PLACES[0]!).hold(600).go(0.1, 0.05, 200).hold(500);
    const before = hand.position;
    expect(distance(hand.hold(2000).position, before)).toBeLessThan(1);
  });
});

/** Nhịp chậm lại ở cuối cố ý đi thiếu một chút để dễ ngắm. */
const NEAR_EDGE = SCREEN.width * 0.04;

describe('[B1] trả phần lệch trong lúc tay đi', () => {
  it.each(PLACES)('từ %o: đang ngắm thì con trỏ đi đúng hướng tay, và đi về phía nào cũng cùng một quãng', (start) => {
    const travels = ([[0.06, 0.03], [-0.06, 0.03], [0.06, -0.03]] as const).map(([dx, dy]) => {
      const hand = new Hand(context(), { x: MIDDLE.x + (start.x - MIDDLE.x) / 2, y: MIDDLE.y + (start.y - MIDDLE.y) / 2 }).hold(700);
      const from = hand.position;
      const { x, y } = hand.go(dx, dy, 400).hold(400).position;
      return { x: (x - from.x) / dx, y: (y - from.y) / dy };
    });
    for (const { x, y } of travels) {
      expect(x / travels[0]!.x).toBeCloseTo(1, 1);
      expect(y / travels[0]!.y).toBeCloseTo(1, 1);
      expect(y / x / (SCREEN.height / 0.8) * (SCREEN.width / 1.4)).toBeCloseTo(1, 1);
    }
  });

  it.each(PLACES)('từ %o: tay đi hướng nào con trỏ đi hướng đó, không bao giờ ngược', (start) => {
    for (const [dx, dy] of [[0.5, 0], [-0.5, 0], [0, 0.3], [0, -0.3], [0.4, -0.2]] as const) {
      const hand = new Hand(context(), start).hold(600);
      hand.path.length = 0;
      hand.go(dx, dy, 400).hold(300);
      const steps = hand.path.slice(1).map((p, i) => ({ x: p.x - hand.path[i]!.x, y: p.y - hand.path[i]!.y }));
      expect(Math.min(...steps.map((s) => s.x * dx)), `ngang ${dx}`).toBeGreaterThanOrEqual(-1e-9);
      expect(Math.min(...steps.map((s) => s.y * dy)), `dọc ${dy}`).toBeGreaterThanOrEqual(-1e-9);
      if (dy === 0) expect(steps.every((s) => s.y === 0)).toBe(true);
    }
  });

  it('con trỏ còn ở tận mép trái: đưa tay nhanh hết tầm sang phải là tới mép phải', () => {
    expect(new Hand(context(), { x: 0, y: MIDDLE.y }).hold(600).go(0.8, 0, 500).hold(200).position.x).toBeGreaterThan(1919 - NEAR_EDGE);
  });

  it('con trỏ chỉ lệch tay một ít thì đi y như tay, đưa chéo không bị bẻ hướng', () => {
    const start = { x: MIDDLE.x - 200, y: MIDDLE.y + 100 };
    const { x, y } = new Hand(context(), start).hold(600).go(0.3, 0.15, 250).hold(300).position;
    expect((y - start.y) / (x - start.x)).toBeCloseTo((0.15 * SCREEN.height / 0.8) / (0.3 * SCREEN.width / 1.4), 1);
  });

  it('đẩy quá mép rồi quay lại thì con trỏ rời mép ngay, không phải kéo tay về giữa', () => {
    const hand = new Hand().hold(300).go(3, 0, 500).hold(200);
    expect(hand.position.x).toBe(1919);
    expect(hand.go(2.75, 0, 200).position.x).toBeLessThan(1919 - 100);
  });

  it('vung nhanh sang phải rồi đưa tay về chậm, lặp mãi: con trỏ chỉ lệch tới một mức rồi thôi, không trôi dần ra rìa', () => {
    const after = (times: number) => {
      const hand = new Hand().hold(300);
      for (let i = 0; i < times; i++) hand.go(0.5, 0, 100).hold(200).go(0, 0, 900).hold(200);
      return hand.position.x - MIDDLE.x;
    };
    expect(Math.abs(after(40))).toBeLessThan(SCREEN.width * 0.36);
    expect(Math.abs(after(40) - after(10))).toBeLessThan(SCREEN.width * 0.03);
  });
});

describe('[B1] vừa bấm xong', () => {
  const pressed = () => Object.assign(new Hand().hold(600).go(0.04, 0.03, 100, 'frozen').hold(100, 'frozen'), { isAfterAct: true });

  it('ngón mở ra kéo tay nhúc nhích thì con trỏ vẫn ở chỗ vừa bấm, để bấm tiếp cú nữa', () => {
    const hand = pressed();
    const before = hand.position;
    expect(distance(hand.go(0, 0, 130).hold(300).position, before)).toBeLessThan(2);
  });

  it('tay đang vung mà con trỏ được đi lại thì đi tiếp từ chỗ nó đứng, khung hình đầu không vọt', () => {
    const hand = new Hand().hold(600).go(0.4, 0, 130, 'frozen');
    const before = hand.position;
    hand.path.length = 0;
    hand.go(0.8, 0, 130);
    const steps = hand.path.map((p, i) => distance(p, hand.path[i - 1] ?? before));
    expect(steps.find((s) => s > 0)!).toBeLessThan(Math.max(...steps) / 2);
  });

  it('muốn đi chỗ khác thì đi được ngay', () => {
    const hand = pressed();
    const before = hand.position;
    expect(hand.go(0.3, 0.03, 200).position.x - before.x).toBeGreaterThan(80);
  });

  it('đang kéo thì tay nhích là đi', () => {
    const [free, dragging] = (['free', 'dragging'] as const).map((state) => pressed().go(0.1, 0.03, 100, state).position.x);
    expect(free).toBe(MIDDLE.x);
    expect(dragging).toBeGreaterThan(MIDDLE.x + 10);
  });

  it('model hụt một khung hình giữa lúc tay đang đi thì không bị giữ lại', () => {
    const steps = (blink: number) => {
      const hand = new Hand().hold(600).go(0.2, 0, 200).away(blink);
      const from = hand.position.x;
      return hand.go(0.3, 0, 100).position.x - from;
    };
    expect(steps(FRAME_MS)).toBeGreaterThan(steps(0) * 0.7);
  });
});

describe('[B1] mượt và ngắm được', () => {
  /** Nhiễu của tâm bàn tay đo trên tay thật: 3,5 phần nghìn lòng bàn tay mỗi khung hình, mức xấu 7. */
  const REAL_NOISE = 0.0035;

  it('tay thật giữ yên: con trỏ rung trong nửa cái nút 24 px', () => {
    const hand = new Hand(context(DEFAULT_RANGE), MIDDLE, REAL_NOISE).hold(1200);
    hand.path.length = 0;
    hand.hold(3000);
    const spread = (axis: 'x' | 'y') => Math.max(...hand.path.map((p) => p[axis])) - Math.min(...hand.path.map((p) => p[axis]));
    expect(Math.max(spread('x'), spread('y'))).toBeLessThan(12);
  });

  it('nhích tay thật chậm thì con trỏ đi ít hơn hẳn để ngắm nút nhỏ', () => {
    const travel = (ms: number) => new Hand().hold(700).go(0.15, 0, ms).hold(300).position.x - MIDDLE.x;
    expect(travel(1500)).toBeLessThan(travel(120) * 0.65);
    expect(travel(1500)).toBeGreaterThan(20);
  });

  it('di tay đều thì con trỏ đi đều: không khựng, không giật lùi', () => {
    const hand = new Hand(context(), { x: 300, y: MIDDLE.y }, REAL_NOISE).hold(700);
    hand.path.length = 0;
    hand.go(0.6, 0, 600);
    const steps = hand.path.slice(5).map((p, i) => p.x - hand.path[i + 4]!.x);
    const usual = steps.reduce((a, b) => a + b, 0) / steps.length;
    expect(Math.min(...steps)).toBeGreaterThan(usual * 0.5);
    expect(Math.max(...steps)).toBeLessThan(usual * 1.6);
  });
});

describe('[D3] con trỏ theo đúng tầm tay đã đo', () => {
  /** Lúc bắt đầu và lúc chậm lại con trỏ cố ý đi thiếu để dễ ngắm, nên đưa tay một mạch tới trong khoảng này là đạt. */
  const NEAR = SCREEN.width * 0.06;
  /** Tay người dùng nằm nghiêng: đưa ngang thì hơi chếch lên, chỗ nghỉ lệch về bên trái và phía dưới. */
  const tilted: Range = { right: { x: 1.2, y: -0.3 }, down: { x: 0.2, y: 0.7 }, rest: { x: 0.3, y: 0.7 } };
  const placed = () => new Hand(context(tilted), null).hold(700);
  const reach = (hand: Hand, u: number, v: number) => {
    const { right, down, rest } = tilted;
    return hand.go(right.x * (u - rest.x) + down.x * (v - rest.y), right.y * (u - rest.x) + down.y * (v - rest.y), 350).hold(400).position;
  };
  const corner = (u: number, v: number): Point => ({ x: SCREEN.x + u * (SCREEN.width - 1), y: SCREEN.y + v * (SCREEN.height - 1) });

  it.each([[0, 0], [1, 0], [1, 1], [0, 1]] as const)('đưa tay tới góc (%d, %d) của tầm tay là con trỏ tới đúng góc màn', (u, v) => {
    expect(distance(reach(placed(), u, v), corner(u, v))).toBeLessThan(NEAR);
  });

  it('đưa tay theo chiều ngang đã đo thì con trỏ đi ngang, dù tay chếch lên', () => {
    const hand = placed();
    const from = hand.position;
    const to = reach(hand, 0.6, 0.7);
    expect(to.x - from.x).toBeGreaterThan(SCREEN.width * 0.2);
    expect(Math.abs(to.y - from.y)).toBeLessThan(SCREEN.height * 0.02);
  });

  it('vùng tay báo cho giao diện: đưa tay tới góc nào của vùng thì con trỏ ở đúng góc đó', () => {
    const zone = handZone(placed().state, context(tilted))!;
    ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).forEach(([u, v], i) => {
      const [dx, dy] = [(zone[i]!.x - 0.5) / PALM.x, (zone[i]!.y - 0.5) / PALM.y];
      expect(distance(placed().go(dx, dy, 350).hold(400).position, corner(u, v)), `góc ${u},${v}`).toBeLessThan(NEAR);
    });
  });

  it('chưa đặt tay thì không có vùng tay', () => {
    expect(handZone(initialCursor(), context())).toBeNull();
  });
});

describe('cân hai trục', () => {
  const pixels = { right: ({ right }: Range) => SCREEN.width / Math.hypot(right.x, right.y), down: ({ down }: Range) => SCREEN.height / Math.hypot(down.x, down.y) };
  const wide: Range = { right: { x: 2.1, y: -0.2 }, down: { x: 0.17, y: 0.75 }, rest: { x: 0.4, y: 0.6 } };

  it('hai trục bớt chênh nhau, và không trục nào phải với xa hơn chỗ đã đo', () => {
    const even = evened(wide, SCREEN);
    expect(pixels.down(even) / pixels.right(even)).toBeCloseTo(Math.sqrt(pixels.down(wide) / pixels.right(wide)), 5);
    expect(Math.hypot(even.right.x, even.right.y)).toBeLessThan(Math.hypot(wide.right.x, wide.right.y));
    expect(even.down).toEqual(wide.down);
    expect(even.right.y / even.right.x).toBeCloseTo(wide.right.y / wide.right.x, 5);
  });

  it('hai trục đã đều thì giữ nguyên', () => {
    const range: Range = { right: { x: 1.6, y: 0 }, down: { x: 0, y: (1.6 * SCREEN.height) / SCREEN.width }, rest: { x: 0.5, y: 0.5 } };
    expect(evened(range, SCREEN).down.y).toBeCloseTo(range.down.y, 5);
    expect(evened(range, SCREEN).right.x).toBeCloseTo(range.right.x, 5);
  });
});
