import { describe, expect, it } from 'vitest';
import { findTarget, landOn, NO_AIM, objectsAround, stepAim, type Picture } from '../src/engines/pointer';
import type { Point, Rect } from '../src/shared/geometry';
import { Focus } from '../src/main/focus';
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
/** Nhìn một hình rồi chọn vật, như app làm. */
const find = (picture: Picture, at: Point, own: readonly Rect[] = []): Rect | null => findTarget(objectsAround(picture, at, own), at, picture);
/** Một hàng chữ: mỗi chữ cái là một khối 6×12, cách nhau 2 px, từ cách nhau 6 px. */
const letters = (x: number, y: number, words: readonly number[]): Rect[] => { let at = x; return words.flatMap((n) => { const word = Array.from({ length: n }, (_, i) => box(at + i * 8, y, 6, 12)); at += n * 8 + 4; return word; }); };
const near = (found: Rect | null, wanted: Rect) => { for (const key of ['x', 'y', 'width', 'height'] as const) expect(Math.abs((found?.[key] ?? Infinity) - wanted[key]), key).toBeLessThanOrEqual(2); };

describe('[F1] tìm vật gần con trỏ nhất', () => {
  const BUTTON = box(1000, 500);
  it('con trỏ lệch ra ngoài một nút đứng riêng, phía nào cũng tìm ra nút đó', () => {
    for (const at of [{ x: 985, y: 512 }, { x: 1040, y: 512 }, { x: 1012, y: 480 }, { x: 1012, y: 545 }]) near(find(paint(BUTTON), at), BUTTON);
  });
  it('nằm trên nút thì nút đó vẫn có viền; ở quá xa hay màn hình trống thì thôi', () => {
    near(find(paint(BUTTON), { x: 1005, y: 510 }), BUTTON);
    expect(find(paint(BUTTON), { x: 960, y: 512 })).toBeNull();
    expect(find(paint(), { x: 940, y: 512 })).toBeNull();
  });
  it('hai nút xa gần ngang nhau thì không đoán; gần hẳn một cái thì lấy cái đó', () => {
    const picture = paint(BUTTON, box(1044, 500));
    expect(find(picture, { x: 1034, y: 512 })).toBeNull();
    near(find(picture, { x: 1027, y: 512 }), BUTTON);
  });
  it('chữ nằm trong khung nút thì cả cái nút là một vật, kể cả nút rộng và lúc trỏ vào chỗ trống trong nút', () => {
    for (const frame of [box(1000, 500, 90, 34), box(800, 500, 400, 40)]) {
      const picture = paint(...outline(frame), ...letters(frame.x + 30, 510, [4]));
      const middle = frame.x + frame.width / 2;
      near(find(picture, { x: middle, y: frame.y + frame.height + 10 }), frame);
      near(find(picture, { x: middle, y: 517 }), frame);
    }
  });
  it('mục trong danh sách có đường kẻ ngăn: lấy chữ của mục, không lấy đường kẻ', () => {
    const row = letters(1000, 510, [4, 5]);
    near(find(paint(box(600, 495, 900, 1), ...row, box(600, 535, 900, 1)), { x: 1030, y: 529 }), box(1000, 510, 74, 12));
  });
  it('link khác màu nằm giữa câu là một vật riêng', () => {
    const [before, link, after] = [letters(900, 510, [5, 3]), letters(972, 510, [6]), letters(1024, 510, [4, 4])];
    const picture = paint(...before, ...after);
    for (const r of link) for (let row = r.y; row < r.y + r.height; row++) picture.data.fill(110, row * SIZE.width + r.x, row * SIZE.width + r.x + r.width);
    near(find(picture, { x: 990, y: 516 }), box(972, 510, 46, 12));
  });
  it('chữ có dấu thì dấu đi cùng chữ; dòng dưới không dính vào dòng trên', () => {
    const line = letters(1000, 510, [5]);
    near(find(paint(...line, box(1001, 505, 4, 3), ...letters(1000, 530, [5])), { x: 1020, y: 515 }), box(1000, 505, 38, 17));
  });
  it('đang ở trên dòng chữ dài thì không bị kéo sang nút bên dưới, và dòng đó không có viền', () => {
    const long = letters(600, 470, Array.from({ length: 16 }, () => 5));
    for (const at of [{ x: 1012, y: 484 }, { x: 1012, y: 476 }]) expect(find(paint(...long, BUTTON), at)).toBeNull();
  });
  it('đường kẻ không phải là vật; viền do chính app vẽ không biến chữ bên trong thành nút', () => {
    expect(find(paint(box(1000, 500, 60, 1)), { x: 1020, y: 512 })).toBeNull();
    const word = letters(1000, 510, [5]);
    const frame = [box(993, 503, 52, 5), box(993, 524, 52, 5), box(993, 503, 5, 26), box(1040, 503, 5, 26)];
    near(find(paint(...word, ...outline(box(994, 504, 50, 24))), { x: 1020, y: 516 }, frame), box(1000, 510, 38, 12));
  });
  it('hình màu đọc một kênh cũng ra đúng vật đó', () => {
    const gray = paint(BUTTON);
    const color = new Uint8Array(gray.data.length * 4).fill(7);
    gray.data.forEach((shade, i) => { color[i * 4 + 1] = shade; });
    near(find({ ...SIZE, data: color.subarray(1), stride: SIZE.width * 4, step: 4 }, { x: 985, y: 512 }), BUTTON);
  });
  it('sát góc màn hình vẫn chạy', () => { for (const at of [{ x: 0, y: 0 }, { x: 1919, y: 1079 }]) expect(find(paint(BUTTON), at)).toBeNull(); });
  it('bấm vào giữa nút vuông; nút dài thì chỉ vào vừa đủ sâu, không kéo sang đầu kia', () => {
    expect(landOn(BUTTON, { x: 985, y: 512 })).toEqual({ x: 1012, y: 512 });
    expect(landOn(box(1000, 500, 200, 20), { x: 1230, y: 530 })).toEqual({ x: 1190, y: 510 });
  });
  it('đã ở trong vật thì bấm đúng chỗ con trỏ, để còn đặt được con trỏ gõ vào giữa hai chữ cái', () => {
    for (const at of [{ x: 1001.4, y: 501 }, { x: 1023, y: 520.2 }]) expect(landOn(BUTTON, at)).toEqual(at);
  });
});

describe('[F1] nhìn màn hình đang mở', () => {
  it('cùng một hình thì nhớ các vật đã thấy; hình mới tới hay con trỏ đi xa thì nhìn lại', () => {
    const [A, B] = [box(300, 200), box(700, 200)];
    let picture = paint(A, B);
    const pixels = { x: 1920, y: 0, ...SIZE };
    const focus = new Focus({ look: () => ({ picture, pixels }), stop: () => {} }, () => []);
    const at = (x: number, y: number) => focus.targetAt({ x: x + pixels.x, y: y + pixels.y });
    near(at(310, 210), { ...A, x: A.x + pixels.x });
    near(at(710, 210), { ...B, x: B.x + pixels.x });
    picture = paint(A);
    expect(at(710, 210)).toBeNull();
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
    expect(show([...times(3, A), ...times(4, null)]).every((shown) => shown === null)).toBe(true);
    expect(show(times(8, A)).at(-1)).toEqual(A);
  });
  it('nhắm hẳn sang vật khác thì viền dời sang; không còn gì thì viền tắt', () => {
    expect(show(times(8, B), { x: 146, y: 110 }, ON_A).at(-1)).toEqual(B);
    expect(show(times(12, null), undefined, ON_A).at(-1)).toBeNull();
  });
  it('hình xê dịch vài px thì viền không nhích', () => {
    expect(new Set(show(Array.from({ length: 30 }, (_, i) => box(100 + (i % 3), 100, 24 - (i % 3))), undefined, ON_A))).toEqual(new Set([A]));
  });
  it('hai mục sát nhau: ngón run ngay ranh giới thì viền ở nguyên, sang hẳn mục bên thì viền sang', () => {
    const next = box(124, 100);
    expect(new Set(show(times(20, next), { x: 126, y: 110 }, ON_A))).toEqual(new Set([A]));
    expect(show(times(8, next), { x: 134, y: 110 }, ON_A).at(-1)).toEqual(next);
  });
  it('vật biến mất, như vừa sang trang khác, thì viền tắt dù con trỏ còn ở đó', () => {
    expect(show(times(12, null), { x: 110, y: 110 }, ON_A).at(-1)).toBeNull();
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
