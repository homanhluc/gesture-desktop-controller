import { clamp, type Point, type Rect } from '../../shared/geometry';
import { LARGEST, unitOf, type Seen } from './objects';

/** Con trỏ lệch ra ngoài vật tối đa chừng này mà vẫn được giúp, theo điểm ảnh của màn cao 1080. Xa hơn thì gần như không cứu thêm cú nào mà kéo nhầm nhiều hơn. */
const REACH = 24;
/** Con trỏ nằm ngoài mọi vật thì vật gần nhất phải gần hơn hẳn thứ khác mới chắc là người dùng nhắm nó: hai nút sát nhau mà đoán thì có lần đóng nhầm tab. */
const CLEAR = { times: 1.6, px: 2 };

export const reachOn = (screen: Pick<Rect, 'width' | 'height'>): number => REACH * unitOf(screen);
export const distanceTo = ({ x, y, width, height }: Rect, p: Point): number => Math.hypot(Math.max(x - p.x, 0, p.x - (x + width - 1)), Math.max(y - p.y, 0, p.y - (y + height - 1)));
/**
 * Chỗ bấm vào một vật. Đã ở trong thì giữ nguyên: đặt con trỏ vào giữa hai chữ cái thì phải đúng chỗ đó. Ở ngoài thì vào chỗ gần nhất mà vẫn nằm gọn bên trong:
 * nút vuông là chính giữa, dòng chữ dài thì không kéo người dùng sang chữ khác.
 */
export function landOn(rect: Rect, p: Point): Point {
  if (distanceTo(rect, p) === 0) return p;
  const { x, y, width, height } = rect;
  const inset = Math.min(width, height) / 2;
  return { x: Math.round(clamp(p.x, x + inset, x + width - inset)), y: Math.round(clamp(p.y, y + inset, y + height - inset)) };
}

const isTarget = ({ isButton, isCut, width, height }: Seen, unit: number): boolean => !isCut && height <= LARGEST.height * unit && width <= (isButton ? LARGEST.button : LARGEST.text) * unit;

/** Vật mà cú bấm ở `at` sẽ rơi vào: vật con trỏ đang nằm trên, không thì vật gần nhất. null là quanh đó trống, vật đó to quá (dòng chữ dài, tấm hình), hoặc có hai thứ xa gần ngang nhau. */
export function findTarget(objects: readonly Seen[], at: Point, screen: Pick<Rect, 'width' | 'height'>): Rect | null {
  const unit = unitOf(screen);
  const areaOf = ({ width, height }: Rect): number => width * height;
  const [first, second] = objects.map((o) => ({ o, away: distanceTo(o, at) })).toSorted((a, b) => a.away - b.away || areaOf(a.o) - areaOf(b.o));
  if (!first || first.away > reachOn(screen) || !isTarget(first.o, unit)) return null;
  if (first.away > 0 && second && second.away <= first.away * CLEAR.times + CLEAR.px * unit) return null;
  const { x, y, width, height } = first.o;
  return { x, y, width, height };
}

/** Vật đang có viền (`shown`), và vật đang thấy mà chưa đủ lâu để đổi sang (`next`, từ lúc `since`). */
export interface Aim { shown: Rect | null; next: Rect | null; since: number }
export const NO_AIM: Aim = { shown: null, next: null, since: 0 };
/** Thấy vật khác liền chừng `switchMs` mới dời viền, không thấy gì liền chừng `dropMs` mới tắt. Lệch không quá `px` vẫn là vật cũ, và phải gần vật mới hơn vật cũ chừng đó mới đổi. */
const STEADY = { switchMs: 90, dropMs: 200, px: 4 };
const isSame = (a: Rect | null, b: Rect | null): boolean => a === b || (a !== null && b !== null && (['x', 'y', 'width', 'height'] as const).every((key) => Math.abs(a[key] - b[key]) <= STEADY.px));

/** Viền bám vật đang có. Ngón lúc nào cũng run vài px nên ở ranh giới hai vật thì vật gần nhất đổi qua đổi lại liên tục, mà viền đổi theo từng khung hình thì nhìn như rung. */
export function stepAim({ shown, next, since }: Aim, seen: Rect | null, at: Point, t: number, reach: number): Aim {
  const isLeaving = !shown || !seen || distanceTo(shown, at) > distanceTo(seen, at) + STEADY.px;
  if (isSame(shown, seen) || !isLeaving) return { shown, next: shown, since: t };
  const from = isSame(next, seen) ? since : t;
  if (t - from >= (seen ? STEADY.switchMs : STEADY.dropMs)) return { shown: seen, next: seen, since: t };
  return { shown: shown && distanceTo(shown, at) <= reach ? shown : null, next: seen, since: from };
}
