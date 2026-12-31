import { describe, expect, it } from 'vitest';
import { initialCursor, stepCursor, type CursorContext, type CursorInput } from '../src/engines/pointer/cursor';
import { isReaching, isTapping, settle, type Finger, type Trail } from '../src/engines/pointer/settle';
import { usable, type Display } from '../src/engines/pointer/topology';
import type { Range } from '../src/shared/config';
import { contains, distance, type Point } from '../src/shared/geometry';
import { LAYOUTS } from './displays';

const FRAME_MS = 33;
const PALM = { x: 0.1, y: 0.18 };
/** Con trỏ được đi thoải mái: không bấm, không kéo, ngón cái nằm dưới ngón trỏ. */
const FREE = { isFrozen: false, follow: 1, isOpening: false, toThumb: { x: 0, y: 1 }, isDragging: false };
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
    state = stepCursor(state, { t: start.t + (i + 1) * FRAME_MS, control, tip: null, palm: PALM, ...FREE }, ctx);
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
      const xs = path.map((control, i) => (state = stepCursor(state, { t: (i + 1) * FRAME_MS, control, tip: null, palm, ...FREE }, ctx)).position!.x);
      return xs.at(-1)! - xs[0]!;
    };
    expect(travel({ x: 0.16, y: 0.28 }) / travel({ x: 0.08, y: 0.14 })).toBeCloseTo(1, 1);
  });
});

describe('con trỏ theo đầu ngón trỏ', () => {
  const ctx = on(LAYOUTS['bố cục máy thật']![0]!);
  /** Đầu ngón nằm trên tâm bàn tay một lòng bàn tay. */
  const above = ({ x, y }: Point): Point => ({ x, y: y - PALM.y });
  const play = (frames: ({ control: Point; tip: Point | null } & Partial<CursorInput>)[], start = initialCursor()) => {
    let state = start;
    const positions = frames.map((frame) => {
      state = stepCursor(state, { t: state.t + FRAME_MS, palm: PALM, ...FREE, ...frame }, ctx);
      return state.position!;
    });
    return { state, positions };
  };
  const spanX = (positions: Point[]) => positions.at(-1)!.x - positions[0]!.x;
  const rest = at(0.5, 0.5);
  const ready = () => play(hold(rest).map((control) => ({ control, tip: above(control) }))).state;
  const swing = line(rest, at(0.7, 0.5), 15);

  /** Bàn tay ở yên, riêng đầu ngón đi sang phải 0,3 lòng bàn tay rồi dừng. */
  const flick = line(above(rest), { x: above(rest).x + PALM.x * 0.3, y: above(rest).y }, 9).map((tip) => ({ control: rest, tip }));
  const settled = hold(flick.at(-1)!.tip, 30).map((tip) => ({ control: rest, tip }));

  it('bàn tay ở yên, chỉ đầu ngón đi: con trỏ đi theo', () => {
    expect(spanX(play([...flick, ...settled], ready()).positions)).toBeGreaterThan(150);
  });

  it('ngón có thể sắp bấm thì con trỏ chờ, hoá ra không bấm thì đi bù đủ quãng', () => {
    const waiting = play(flick.map((frame) => ({ ...frame, follow: 0 })), ready());
    expect(Math.max(...waiting.positions.map((p) => distance(p, waiting.positions[0]!)))).toBeLessThan(1);
    const late = play(settled, waiting.state).positions.at(-1)!;
    expect(distance(late, play([...flick, ...settled], ready()).positions.at(-1)!)).toBeLessThan(5);
  });

  it('đầu ngón đi về phía ngón cái thì con trỏ theo trễ đúng một khung hình, để kịp nhận ra là bấm; đi ngang thì theo ngay', () => {
    const to = (dx: number, dy: number) => line(above(rest), { x: above(rest).x + PALM.x * dx, y: above(rest).y + PALM.y * dy }, 6).map((tip) => ({ control: rest, tip }));
    const start = ready();
    const firstMove = (frames: { control: Point; tip: Point }[], toThumb: Point) => play(frames.map((f) => ({ ...f, toThumb })), start).positions.findIndex((p) => distance(p, start.position!) > 1);
    expect(firstMove(to(0, 0.4), { x: 0, y: 1 })).toBe(firstMove(to(0, 0.4), { x: 1, y: 0 }) + 1);
    expect(firstMove(to(0.4, 0), { x: 0, y: 1 })).toBe(firstMove(to(0.4, 0), { x: -1, y: 0 }));
  });

  it('ngón chạm thật thì quãng đang nợ bị bỏ, con trỏ không trượt khỏi chỗ vừa bấm', () => {
    const waiting = play(flick.map((frame) => ({ ...frame, follow: 0 })), ready());
    const touched = play(hold(rest, 3).map((control) => ({ control, tip: null, isFrozen: true })), waiting.state);
    const { positions } = play(hold(rest, 20).map((control) => ({ control, tip: above(control) })), touched.state);
    expect(Math.max(...positions.map((p) => distance(p, waiting.state.position!)))).toBeLessThan(1);
  });

  it('model đặt đầu ngón sai chỗ một hai khung hình: con trỏ ở yên, ngón về chỗ cũ là đi tiếp', () => {
    const start = ready();
    const wrong = play(hold({ x: rest.x, y: rest.y - PALM.y * 0.2 }, 2).map((tip) => ({ control: rest, tip })), start);
    wrong.positions.forEach((p) => expect(p).toEqual(start.position));
    expect(distance(play(hold(above(rest), 5).map((tip) => ({ control: rest, tip })), wrong.state).state.position!, start.position!)).toBeLessThan(1);
  });

  it('xoay cổ tay làm đầu ngón đi xa hơn bàn tay thì con trỏ cũng đi xa hơn', () => {
    const turned = play(swing.map((control) => ({ control, tip: { x: control.x + (control.x - rest.x) * 0.4, y: above(control).y } })), ready());
    const straight = play(swing.map((control) => ({ control, tip: above(control) })), ready());
    expect(spanX(turned.positions) / spanX(straight.positions)).toBeGreaterThan(1.15);
  });

  it('ngón đổi thế giữa lúc cả tay đang đi: con trỏ đi tiếp như bàn tay đi, hụt không tới một khung hình', () => {
    const palmLed = play(swing.map((control) => ({ control, tip: null })), ready());
    const tipLed = play(swing.map((control) => ({ control, tip: above(control) })), ready());
    palmLed.positions.forEach((p, i) => expect(distance(p, tipLed.positions[i]!)).toBeLessThan((0.2 * ctx.screen.width) / swing.length));
  });

  it('vừa vào thế dẫn thì con trỏ ở yên chỗ nó đang đứng', () => {
    const start = play(hold(rest).map((control) => ({ control, tip: null }))).state;
    const { positions } = play(hold(rest, 10).map((control) => ({ control, tip: above(control) })), start);
    positions.forEach((p) => expect(distance(p, start.position!)).toBeLessThan(1));
  });
});

describe('bấm trúng chỗ đang ngắm', () => {
  /** Con trỏ ở `x` lúc khe ngón là `gap`; cả bàn tay đã đi `walked` lòng bàn tay. */
  type Step = [x: number, gap: number, walked?: number];
  const trail = (steps: Step[]): Trail[] => steps.map(([x, gap, walked = 0], i) => {
    const center = { x: 0.5 + walked * PALM.x, y: 0.5 };
    return { t: i * FRAME_MS, at: { x, y: 500 }, steady: center, center, gaps: [gap, 1], straight: 0.95, knuckle: { at: { x: 0, y: -0.7 }, toThumb: { x: 0, y: 1 } } };
  });
  const pressAt = (steps: Step[]) => settle(trail(steps), (steps.length - 1) * FRAME_MS, { cause: 'start', finger: 0 }, PALM)!.at.x;

  it('khép ngón kéo con trỏ lệch đi thì trả về chỗ trước lúc khép', () => {
    expect(pressAt([[700, 0.6], [700, 0.6], [700, 0.6], [706, 0.5], [720, 0.35], [740, 0.2], [745, 0.15]])).toBe(700);
  });

  it('khép chậm rãi, mỗi khung hình chỉ gần thêm một chút, vẫn lùi về tận lúc bắt đầu', () => {
    expect(pressAt([[700, 0.45], [700, 0.45], [702, 0.435], [705, 0.42], [709, 0.4], [716, 0.37], [725, 0.32], [735, 0.25], [740, 0.18]])).toBe(700);
  });

  it('cả bàn tay đang đi mà bấm: chỉ lùi về lúc tay còn ở gần đây, không giật lại từ đầu quãng', () => {
    expect(pressAt([[100, 0.6], [100, 0.6], [250, 0.5, 0.15], [400, 0.35, 0.3], [550, 0.2, 0.45], [700, 0.15, 0.6]])).toBe(550);
  });
});

describe('đoán ngón sắp bấm hay chỉ đang đưa con trỏ đi', () => {
  /** Ngón cái nằm dưới ngón trỏ. `lowered` là khớp giữa đã đi xuống bao xa, tính bằng lòng bàn tay như hai khe ngón. */
  const finger = (frame: number, { gap = 0.8, middle = 1, straight = 0.97, lowered = 0 }): Finger & Trail => {
    const center = { x: 0.5, y: 0.5 };
    return { t: frame * FRAME_MS, at: { x: 0, y: 0 }, steady: center, center, gaps: [gap, middle], straight, knuckle: { at: { x: 0, y: lowered - 0.7 }, toThumb: { x: 0, y: 1 } } };
  };
  const before = [finger(0, {}), finger(1, {})];

  it('đầu ngón cong về phía ngón cái mà khớp giữa ở yên là sắp bấm', () => {
    expect(isTapping(before, finger(2, { gap: 0.74, straight: 0.95 }))).toBe(true);
  });

  it('hạ cả ngón thẳng để đưa con trỏ xuống: khe hẹp lại y như vậy nhưng không phải bấm', () => {
    expect(isTapping(before, finger(2, { gap: 0.7, lowered: 0.08 }))).toBe(false);
  });

  it('ngón yên, chỉ có nhiễu của model thì không phải bấm', () => {
    expect(isTapping(before, finger(2, { gap: 0.78, straight: 0.96 }))).toBe(false);
  });

  it('ngón giữa duỗi ra lấy đà hay khép lại đều là sắp bấm chuột phải, ngón trỏ bị nó kéo theo', () => {
    expect(isReaching(before, finger(2, { middle: 1.15 }))).toBe(true);
    expect(isReaching(before, finger(2, { middle: 0.85 }))).toBe(true);
    expect(isReaching(before, finger(2, { middle: 1.05 }))).toBe(false);
  });
});

describe('sang màn bên cạnh', () => {
  const [left, right] = [{ x: 0, y: 0, width: 1920, height: 1080 }, { x: 1920, y: 0, width: 1920, height: 1080 }];
  const ctx: CursorContext = { screen: left, screens: [left, right], range: RANGE, speed: 1 };
  /** Con trỏ ở ngay mép phải, tay đẩy tiếp sang phải `palms` lòng bàn tay: nó đi xa nhất tới đâu. */
  const push = (palms: number) => Math.max(...run([...hold(at(0.5, 0.5), 20), ...line(at(0.5, 0.5), { x: 0.5 + palms * PALM.x, y: 0.5 }, 6), ...hold({ x: 0.5 + palms * PALM.x, y: 0.5 }, 10)], ctx, initialCursor({ x: 1919, y: 500 })).positions.map((p) => p.x));

  it('đẩy nhẹ vào mép thì vẫn ở pixel cuối, đẩy thêm thì sang', () => {
    expect(push(0.1)).toBe(1919);
    expect(push(0.6)).toBeGreaterThanOrEqual(1920);
  });

  it('bên kia mép không có màn thì đẩy bao nhiêu cũng ở lại', () => {
    const lower = { ...right, y: 800 };
    const { state } = run([...hold(at(0.5, 0.5), 20), ...line(at(0.5, 0.5), at(1, 0.5), 10)], { ...ctx, screens: [left, lower] }, initialCursor({ x: 1919, y: 300 }));
    expect(state.position!.x).toBe(1919);
  });
});
