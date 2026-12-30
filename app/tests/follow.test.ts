import { describe, expect, it } from 'vitest';
import { handZone, initialCursor, stepCursor, type CursorContext, type CursorState } from '../src/engines/pointer/cursor';
import { rangeFor, type Range } from '../src/engines/pointer/range';
import { usable, type Display } from '../src/engines/pointer/topology';
import { createProfiles } from '../src/shared/defaults';
import { center, distance, type Point } from '../src/shared/geometry';
import { LAYOUTS } from './displays';
import { random } from './player';

/** Cách di mặc định: trong một màn hình, con trỏ đi theo tay đúng tỉ lệ và vùng điều khiển tự nằm ở chỗ tay đặt. */
const FRAME_MS = 33;
const PALM = { x: 0.1, y: 0.18 };
const POINTER = createProfiles('linux')[0]!.pointer;
const SCREEN = LAYOUTS['bố cục máy thật']![0]!;
const MIDDLE = center(SCREEN.pixels);
/** Tầm tay của đầu ngón trỏ là quãng chuẩn, nên các số trong file này đều theo lòng bàn tay. */
const context = (display: Display = SCREEN, range: Range = rangeFor([], 'index')): CursorContext => ({ region: usable([display]), gap: 'nearest', range, displaySensitivity: {} });

/** Bàn tay di trước camera, tính bằng lòng bàn tay quanh chỗ đặt tay ban đầu. */
class Hand {
  state: CursorState;
  readonly path: Point[] = [];
  private at: Point = { x: 0, y: 0 };
  private t = 1000;
  private readonly next = random(11);
  constructor(private readonly ctx = context(), private readonly home: Point = { x: 0.5, y: 0.5 }, private readonly noise = 0, start: Point | null = null) { this.state = initialCursor(start); }

  go(x: number, y: number, ms: number, isFrozen = false): this {
    const [from, frames] = [this.at, Math.max(1, Math.round(ms / FRAME_MS))];
    for (let i = 1; i <= frames; i++) {
      const k = i / frames;
      this.feed({ x: from.x + (x - from.x) * k, y: from.y + (y - from.y) * k }, isFrozen);
    }
    this.at = { x, y };
    return this;
  }
  hold(ms: number, isFrozen = false): this { return this.go(this.at.x, this.at.y, ms, isFrozen); }
  /** Không thấy tay một lúc. */
  away(ms: number): this {
    this.t += ms;
    return this;
  }
  get position(): Point { return this.state.position!; }

  private feed(p: Point, isFrozen: boolean): void {
    const shake = () => (this.next() + this.next() + this.next() - 1.5) * 2 * this.noise;
    const control = { x: this.home.x + (p.x + shake()) * PALM.x, y: this.home.y + (p.y + shake()) * PALM.y };
    this.t += FRAME_MS;
    this.state = stepCursor(this.state, { t: this.t, control, palm: PALM, isFrozen, follow: 1 }, POINTER, this.ctx);
    if (this.state.position) this.path.push(this.state.position);
  }
}

describe('[B1] con trỏ không trôi ra rìa', () => {
  it('vung nhanh sang phải rồi đưa tay về chậm, lặp mười lần: con trỏ vẫn ở quanh giữa màn', () => {
    const hand = new Hand().hold(300);
    for (let i = 0; i < 10; i++) hand.go(0.6, 0, 100).hold(200).go(0, 0, 900).hold(200);
    expect(Math.abs(hand.position.x - MIDDLE.x)).toBeLessThan(SCREEN.pixels.width * 0.12);
  });

  it('giơ tay ở bất kỳ đâu trong khung hình, con trỏ cũng bắt đầu ở giữa màn', () => {
    for (const home of [{ x: 0.2, y: 0.75 }, { x: 0.5, y: 0.5 }, { x: 0.8, y: 0.3 }]) {
      const hand = new Hand(context(), home, 0, { x: 5, y: 2800 }).hold(500);
      expect(distance(hand.position, MIDDLE), JSON.stringify(home)).toBeLessThan(20);
    }
  });

  it('ngón đã chỉ sẵn trong lúc tay còn đang giơ lên: con trỏ chờ ở giữa màn tới khi tay dừng, không bay lên mép', () => {
    const hand = new Hand(context(), undefined, 0, { x: 5, y: 2800 }).go(0, 2.4, 33, true).go(0, 1.6, 300, true).go(0, 0, 350).hold(300);
    expect(distance(hand.position, MIDDLE)).toBeLessThan(120);
  });

  it('tay không chịu đứng yên thì cũng chỉ chờ tối đa nửa giây rồi đi theo', () => {
    const hand = new Hand().go(0, 0, 33);
    for (let i = 0; i < 8; i++) hand.go(i % 2 === 0 ? 0.5 : -0.5, 0, 200);
    expect(Math.max(...hand.path.map((p) => Math.abs(p.x - MIDDLE.x)))).toBeGreaterThan(200);
  });

  it('đẩy quá mép rồi quay lại thì con trỏ rời mép ngay, không phải kéo tay về giữa', () => {
    const hand = new Hand().hold(300).go(3, 0, 500).hold(200);
    expect(hand.position.x).toBeGreaterThan(1915);
    hand.go(2.75, 0, 200);
    expect(hand.position.x).toBeLessThan(1919 - 120);
  });

  it('nắm tay hạ xuống nghỉ rồi giơ lại chỗ cũ thì con trỏ về lại chỗ cũ', () => {
    const hand = new Hand().hold(300).go(0.4, -0.2, 400).hold(300);
    const before = hand.position;
    hand.go(0.4, 2.5, 400, true).hold(800, true).go(0.4, -0.2, 400, true).hold(400);
    expect(distance(hand.position, before)).toBeLessThan(SCREEN.pixels.width * 0.05);
  });

  it('mất dấu tay thoáng qua thì con trỏ không nhảy về giữa', () => {
    const hand = new Hand().hold(300).go(0.5, 0.2, 400).hold(300);
    const before = hand.position;
    hand.hold(100, true).away(400).hold(400);
    expect(distance(hand.position, before)).toBeLessThan(40);
  });

  it('nghỉ hẳn vài giây rồi đặt tay ở chỗ khác thì bắt đầu lại từ giữa màn', () => {
    const hand = new Hand().hold(300).go(0.5, 0.2, 400).hold(100, true).away(4000);
    hand.go(1.4, 0.9, 33, true).hold(500);
    expect(distance(hand.position, MIDDLE)).toBeLessThan(20);
  });
});

describe('[B1] với tới cả màn hình mà không phải dịch tay xa', () => {
  it.each(Object.values(LAYOUTS).flat().map((d) => [`${d.pixels.width}x${d.pixels.height} *${d.scale}`, d] as const))('%s: bốn góc nằm trong tầm một lòng bàn tay quanh chỗ đặt tay', (_, display) => {
    const { x, y, width, height } = display.pixels;
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const hand = new Hand(context(display)).hold(300).go(u * 1, v * 0.7, 500).hold(300);
      expect(Math.abs(hand.position.x - (u < 0 ? x : x + width - 1))).toBeLessThan(3);
      expect(Math.abs(hand.position.y - (v < 0 ? y : y + height - 1))).toBeLessThan(3);
    }
  });
});

describe('[B1] mượt và ngắm được', () => {
  /** Nhiễu landmark đo trên tay thật: 6–9 phần nghìn lòng bàn tay mỗi khung hình. */
  const REAL_NOISE = 0.009;

  it('tay thật giữ yên: con trỏ rung dưới 4 px', () => {
    const hand = new Hand(context(), undefined, REAL_NOISE).hold(1200);
    hand.path.length = 0;
    hand.hold(3000);
    const spread = (axis: 'x' | 'y') => Math.max(...hand.path.map((p) => p[axis])) - Math.min(...hand.path.map((p) => p[axis]));
    expect(Math.max(spread('x'), spread('y'))).toBeLessThan(8);
  });

  it('nhích tay thật chậm thì con trỏ đi ít hơn hẳn để ngắm nút nhỏ', () => {
    const travel = (ms: number) => {
      const hand = new Hand().hold(300);
      const from = hand.position.x;
      return hand.go(0.15, 0, ms).hold(300).position.x - from;
    };
    expect(travel(1500)).toBeLessThan(travel(120) * 0.65);
    expect(travel(1500)).toBeGreaterThan(20);
  });

  it('di tay đều thì con trỏ đi đều: không khựng, không giật lùi', () => {
    const hand = new Hand(context(), undefined, REAL_NOISE).hold(500);
    hand.path.length = 0;
    hand.go(0.8, 0, 700);
    const steps = hand.path.slice(4).map((p, i) => p.x - hand.path[i + 3]!.x);
    const usual = steps.reduce((a, b) => a + b, 0) / steps.length;
    expect(Math.min(...steps)).toBeGreaterThan(usual * 0.4);
    expect(Math.max(...steps)).toBeLessThan(usual * 1.8);
  });
});

describe('[D3] con trỏ theo đúng tầm tay đã đo', () => {
  const { x, y, width, height } = SCREEN.pixels;
  /** Lúc tay chậm lại con trỏ cố ý đi thiếu một chút để dễ ngắm, nên tới góc trong khoảng này là đạt. */
  const NEAR = width * 0.03;
  /** Tay người dùng nằm nghiêng: đưa ngang thì hơi chếch lên, chỗ nghỉ lệch về bên trái và phía dưới. */
  const tilted: Range = { right: { x: 1.2, y: -0.3 }, down: { x: 0.2, y: 0.7 }, rest: { x: 0.3, y: 0.7 } };
  const reach = (hand: Hand, { right, down, rest }: Range, u: number, v: number) => hand.go(right.x * (u - rest.x) + down.x * (v - rest.y), right.y * (u - rest.x) + down.y * (v - rest.y), 700).hold(400).position;

  it('đặt tay là con trỏ đứng ở chỗ nghỉ đã đo, không phải lúc nào cũng giữa màn', () => {
    const { position } = new Hand(context(SCREEN, tilted)).hold(300);
    expect(distance(position, { x: x + 0.3 * width, y: y + 0.7 * height })).toBeLessThan(5);
  });

  it.each([[0, 0], [1, 0], [1, 1], [0, 1]] as const)('đưa tay tới góc (%d, %d) của tầm tay là con trỏ tới đúng góc màn', (u, v) => {
    const position = reach(new Hand(context(SCREEN, tilted)).hold(300), tilted, u, v);
    expect(distance(position, { x: x + u * (width - 1), y: y + v * (height - 1) })).toBeLessThan(NEAR);
  });

  it('đưa tay theo chiều ngang đã đo thì con trỏ đi ngang, dù tay chếch lên', () => {
    const hand = new Hand(context(SCREEN, tilted)).hold(300);
    const from = hand.position;
    const to = reach(hand, tilted, 0.6, 0.7);
    expect(to.x - from.x).toBeGreaterThan(width * 0.25);
    expect(Math.abs(to.y - from.y)).toBeLessThan(height * 0.02);
  });

  it('vùng tay báo cho giao diện: đưa tay tới góc nào của vùng thì con trỏ ở đúng góc đó', () => {
    const ctx = context(SCREEN, tilted);
    const zone = handZone(new Hand(ctx).hold(300).state, POINTER, ctx)!;
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;
    corners.forEach(([u, v], i) => {
      const hand = new Hand(ctx).hold(300);
      const [dx, dy] = [(zone[i]!.x - 0.5) / PALM.x, (zone[i]!.y - 0.5) / PALM.y];
      expect(distance(hand.go(dx, dy, 700).hold(400).position, { x: x + u * (width - 1), y: y + v * (height - 1) }), `góc ${u},${v}`).toBeLessThan(NEAR);
    });
  });

  it('kiểu touchpad, hoặc chưa đặt tay, thì không có vùng tay', () => {
    const ctx = context();
    expect(handZone(initialCursor(), POINTER, ctx)).toBeNull();
    expect(handZone(new Hand(ctx).hold(300).state, { ...POINTER, mode: 'relative' }, ctx)).toBeNull();
  });
});
