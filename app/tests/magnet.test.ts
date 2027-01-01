import { describe, expect, it } from 'vitest';
import { findTarget, landOn, NO_AIM, stepAim, type Picture } from '../src/engines/pointer';
import type { Point, Rect } from '../src/shared/geometry';
import { Desk } from './desk';
import type { Player } from './player';

const SIZE = { width: 1920, height: 1080 };
/** Một màn hình trắng có vài thứ màu đen đặt lên. */
function paint(...rects: readonly Rect[]): Picture {
  const data = new Uint8Array(SIZE.width * SIZE.height).fill(255);
  for (const { x, y, width, height } of rects) for (let row = y; row < y + height; row++) data.fill(0, row * SIZE.width + x, row * SIZE.width + x + width);
  return { data, ...SIZE, stride: SIZE.width, step: 1 };
}
const box = (x: number, y: number, width = 24, height = 24): Rect => ({ x, y, width, height });
/** Khung rỗng nét 1 px. */
const outline = ({ x, y, width, height }: Rect): Rect[] => [box(x, y, width, 1), box(x, y + height - 1, width, 1), box(x, y, 1, height), box(x + width - 1, y, 1, height)];
const near = (found: Rect | null, wanted: Rect) => { for (const key of ['x', 'y', 'width', 'height'] as const) expect(Math.abs((found?.[key] ?? Infinity) - wanted[key]), key).toBeLessThanOrEqual(2); };

describe('[F1] tìm vật gần con trỏ nhất', () => {
  const BUTTON = box(1000, 500);
  it('con trỏ lệch ra ngoài một nút đứng riêng, phía nào cũng tìm ra nút đó', () => {
    for (const at of [{ x: 985, y: 512 }, { x: 1040, y: 512 }, { x: 1012, y: 480 }, { x: 1012, y: 545 }]) near(findTarget(paint(BUTTON), at), BUTTON);
  });
  it('đã nằm trên nút, ở quá xa, hay màn hình trống thì thôi', () => {
    expect(findTarget(paint(BUTTON), { x: 1000, y: 510 })).toBeNull();
    expect(findTarget(paint(BUTTON), { x: 940, y: 512 })).toBeNull();
    expect(findTarget(paint(), { x: 940, y: 512 })).toBeNull();
  });
  it('hai nút xa gần ngang nhau thì không đoán; gần hẳn một cái thì lấy cái đó', () => {
    const picture = paint(BUTTON, box(1044, 500));
    expect(findTarget(picture, { x: 1034, y: 512 })).toBeNull();
    near(findTarget(picture, { x: 1028, y: 512 }), BUTTON);
  });
  it('chữ nằm trong khung nút thì cả cái nút là một vật, và trỏ vào chỗ trống trong nút là đã trúng', () => {
    const frame = box(1000, 500, 90, 34);
    const picture = paint(...outline(frame), box(1030, 510, 30, 12));
    near(findTarget(picture, { x: 1100, y: 516 }), frame);
    expect(findTarget(picture, { x: 1012, y: 517 })).toBeNull();
  });
  it('đang ở trên dòng chữ dài thì không bị kéo sang nút bên dưới', () => {
    const letters = Array.from({ length: 90 }, (_, i) => box(600 + i * 10, 470, 6, 14));
    expect(findTarget(paint(...letters, BUTTON), { x: 1012, y: 486 })).toBeNull();
  });
  it('đường kẻ và hình do chính app vẽ không phải là vật', () => {
    expect(findTarget(paint(box(1000, 500, 60, 1)), { x: 1020, y: 512 })).toBeNull();
    expect(findTarget(paint(BUTTON), { x: 985, y: 512 }, [box(996, 496, 32, 32)])).toBeNull();
  });
  it('hình màu đọc một kênh cũng ra đúng vật đó', () => {
    const gray = paint(BUTTON);
    const color = new Uint8Array(gray.data.length * 4).fill(7);
    gray.data.forEach((shade, i) => { color[i * 4 + 1] = shade; });
    near(findTarget({ ...SIZE, data: color.subarray(1), stride: SIZE.width * 4, step: 4 }, { x: 985, y: 512 }), BUTTON);
  });
  it('sát góc màn hình vẫn chạy', () => { for (const at of [{ x: 0, y: 0 }, { x: 1919, y: 1079 }]) expect(findTarget(paint(BUTTON), at)).toBeNull(); });
  it('bấm vào giữa nút vuông; nút dài thì chỉ vào vừa đủ sâu, không kéo sang đầu kia', () => {
    expect(landOn(BUTTON, { x: 985, y: 512 })).toEqual({ x: 1012, y: 512 });
    expect(landOn(box(1000, 500, 200, 20), { x: 1230, y: 530 })).toEqual({ x: 1190, y: 510 });
  });
});

describe('[F3] viền đứng vững', () => {
  const [A, B, REACH] = [box(100, 100), box(140, 100), 32];
  /** Mỗi khung hình thấy một vật; trả về viền ở từng khung hình. */
  const show = (seen: readonly (Rect | null)[], at: Point = { x: 130, y: 110 }, from = NO_AIM) => {
    let aim = from;
    return seen.map((rect, i) => (aim = stepAim(aim, rect, at, 1000 + i * 33, REACH)).shown);
  };
  const times = <T>(n: number, value: T): T[] => Array.from({ length: n }, () => value);
  const ON_A = { shown: A, next: A, since: 1000 };

  it('vật gần nhất đổi qua đổi lại theo ngón run thì viền vẫn ở nguyên vật cũ', () => {
    expect(new Set(show(Array.from({ length: 60 }, (_, i) => [A, B, null][i % 3]!), undefined, ON_A))).toEqual(new Set([A]));
  });
  it('chỉ thấy thoáng qua thì không có viền; thấy liền một lúc mới có', () => {
    expect(show([...times(4, A), ...times(4, null)]).every((shown) => shown === null)).toBe(true);
    expect(show(times(8, A)).at(-1)).toEqual(A);
  });
  it('nhắm hẳn sang vật khác thì viền dời sang; không còn gì thì viền tắt', () => {
    expect(show(times(8, B), undefined, ON_A).at(-1)).toEqual(B);
    expect(show(times(12, null), undefined, ON_A).at(-1)).toBeNull();
  });
  it('hình xê dịch vài px thì viền không nhích; con trỏ vào hẳn trong vật thì viền vẫn còn', () => {
    expect(new Set(show(Array.from({ length: 30 }, (_, i) => box(100 + (i % 3), 100, 24 - (i % 3))), undefined, ON_A))).toEqual(new Set([A]));
    expect(show(times(60, null), { x: 110, y: 110 }, ON_A).at(-1)).toEqual(A);
  });
  it('đưa con trỏ đi xa thì viền tắt ngay', () => { expect(show([null], { x: 400, y: 400 }, ON_A)).toEqual([null]); });
});

describe('[F2] tự động focus trong cả phiên', () => {
  const aim = (p: Player) => p.to('point').hold(1500);
  /** Vật nằm cách con trỏ `by`. */
  const beside = (desk: Desk, by: Point, size = 24) => { desk.targetAt = (at) => box(Math.round(at.x + by.x), Math.round(at.y + by.y), size, size); };
  const pointer = (desk: Desk) => desk.state.cursor.position!;

  it('dừng tay gần một nút thì nút có viền, và cú bấm rơi vào đúng nút đang có viền', () => {
    const desk = new Desk([]);
    beside(desk, { x: 15, y: 0 });
    desk.play(aim);
    const focus = desk.state.focus.shown!;
    expect(focus).not.toBeNull();
    desk.targetAt = () => focus;
    desk.play((p) => p.to('pinch', 90).hold(60).to('point', 90).hold(60));
    expect(desk.done).toEqual(['left xuống', 'left lên']);
    expect(desk.commands.filter((c) => c.type === 'move').at(-1)).toMatchObject({ at: landOn(focus, pointer(desk)) });
  });
  it('giữ để đè hay kéo thì nhấn đúng chỗ con trỏ, không nhảy vào nút', () => {
    const desk = new Desk([]);
    beside(desk, { x: 15, y: 0 });
    desk.play(aim);
    const before = pointer(desk);
    desk.play((p) => p.to('pinch', 90).hold(500));
    expect(desk.done).toEqual(['left xuống']);
    expect(Math.hypot(pointer(desk).x - before.x, pointer(desk).y - before.y)).toBeLessThan(6);
    expect(desk.state.focus.shown).toBeNull();
  });
  it('nắm tay hay mất tay thì viền mất; không bật thì không bao giờ có viền', () => {
    const desk = new Desk([]);
    beside(desk, { x: 15, y: 0 });
    desk.play((p) => aim(p).to('fist').hold(300));
    expect(desk.state.focus.shown).toBeNull();
    expect(new Desk([]).play(aim).state.focus.shown).toBeNull();
  });
});
