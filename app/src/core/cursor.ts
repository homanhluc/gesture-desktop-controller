import type { Profile } from '../shared/config';
import { boundingBox, center, clamp, clampToRect, contains, distance, type Point, type Rect } from '../shared/geometry';
import { oneEuro, type OneEuroState } from './oneEuro';
import { displayAt, nearestDisplay, type Display } from './topology';

export const DEFAULT_GAIN = 900;

export interface CursorContext {
  /** Các màn được phép tới: toàn desktop, hoặc chỉ màn đang điều khiển. */
  region: readonly Display[];
  gap: Profile['displays']['gap'];
  /** Ánh xạ đã hiệu chỉnh từ khung hình lên vùng điều khiển. null: dùng vùng thoải mái, tự đi theo chỗ đặt tay. */
  matrix: readonly number[] | null;
  gain: number;
  /** Độ nhạy riêng từng màn, nhân thêm vào độ nhạy của profile. */
  displaySensitivity: Readonly<Record<string, number>>;
}

export interface CursorInput {
  t: number;
  /** Điểm điều khiển trong khung hình đã lật gương, 0..1. */
  control: Point;
  /** Chiều dài lòng bàn tay theo đơn vị khung hình, tách x/y vì khung hình không vuông. */
  palm: Point;
  isFrozen: boolean;
  /** 0..1: con trỏ đi theo bao nhiêu phần cử động của tay. Phần chưa đi được trả lại sau. */
  follow: number;
}

export interface CursorState {
  /** Lần cuối còn thấy tay. */
  t: number;
  filter: OneEuroState | null;
  steady: Point | null;
  palm: Point | null;
  position: Point | null;
  /** Điểm trong khung hình ứng với giữa vùng điều khiển, tức là chỗ người dùng đang đặt tay. */
  origin: Point | null;
  /** Đang chờ tay dừng lại để lấy chỗ đặt tay; con trỏ đứng ở giữa màn trong lúc chờ. */
  landingSince: number | null;
  isFrozen: boolean;
}

export const initialCursor = (position: Point | null = null): CursorState => ({ t: 0, filter: null, steady: null, palm: null, position, origin: null, landingSince: null, isFrozen: true });

const BETA = 1.6;
const FIRST_DT_S = 1 / 30;
const MAX_DT_S = 0.1;
/** Cỡ bàn tay đo được dao động vài phần trăm mỗi khung; làm mượt để nó không kéo con trỏ theo. */
const PALM_SMOOTHING_S = 0.5;
/** Bán kính vùng chết tối đa, theo chiều dài lòng bàn tay. */
const DEAD_ZONE_PALMS = 0.02;
/** Không thấy tay quá mức đầu thì bỏ số liệu làm mượt cũ; quá mức sau thì coi như lần đặt tay mới. */
const STALE_MS = 200;
const FORGET_MS = 2500;
/** Giơ tay lại ở ngoài vùng cũ quá chừng này là người dùng đã đổi chỗ đặt tay. */
const MOVED_PALMS = 0.5;
/** Tay còn nhanh hơn mức này (lòng bàn tay/giây) là đang giơ lên, chưa tới chỗ nó sẽ nằm. */
const LANDING = { speed: 1, maxMs: 500 };

/** Tầm với thoải mái khi tì khuỷu tay và chỉ xoay cổ tay, theo lòng bàn tay. Cả màn hình nằm gọn trong đó. */
const REACH = { x: 1.8, y: 1.15 };
/**
 * Nhích chậm thì con trỏ chỉ đi một phần để ngắm nút nhỏ; phần thiếu được trả lại dần khi tay di nhanh.
 * Nhờ vậy con trỏ ngắm mịn mà không bao giờ trôi khỏi chỗ tay đang chỉ. Tốc độ theo lòng bàn tay/giây.
 */
const PRECISION = { slowest: 0.4, slowSpeed: 0.15, fullSpeed: 0.9, maxOffsetPalms: 0.2, absorbPalms: 0.5, catchUpS: 0.08 };

/** Chế độ như touchpad: di chậm đi ít, vung nhanh đi xa. */
const ACCELERATION = { slowest: 0.35, fastest: 2.6, fullSpeed: 6 };

const cutoffFor = (smoothing: number) => 6 * 0.08 ** smoothing;
const ramp = (v: number, from: number, to: number) => clamp((v - from) / (to - from), 0, 1);
const add = (a: Point, b: Point, k = 1): Point => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const subtract = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const times = (a: Point, b: Point): Point => ({ x: a.x * b.x, y: a.y * b.y });
const over = (a: Point, b: Point): Point => ({ x: a.x / b.x, y: a.y / b.y });

/** Vùng chết mềm: rung trong bán kính bị nuốt, vượt ra thì trôi theo phần dư nên không giật. */
function deadZone(steady: Point | null, p: Point, radius: Point): Point {
  if (!steady || radius.x === 0) return p;
  const n = Math.hypot((p.x - steady.x) / radius.x, (p.y - steady.y) / radius.y);
  return n <= 1 ? steady : add(steady, subtract(p, steady), 1 - 1 / n);
}

/** Một lòng bàn tay ứng với bao nhiêu pixel trong vùng thoải mái. */
export function comfortScale(box: Rect, sensitivity: number): Point {
  const own = { x: box.width / REACH.x, y: box.height / REACH.y };
  // Màn dọc cần trục đứng dốc hơn hẳn. Kéo trục kia lại gần để vẽ vòng tròn không thành bầu dục quá dẹt.
  const steepest = Math.max(own.x, own.y);
  return { x: Math.sqrt(own.x * steepest) * sensitivity, y: Math.sqrt(own.y * steepest) * sensitivity };
}

const regionBox = (ctx: CursorContext): Rect => boundingBox(ctx.region.map((r) => r.pixels));
/** Nhiều màn thì mỗi điểm tay ứng với đúng một điểm desktop, nên không nhân độ nhạy riêng của từng màn. */
const sensitivityOf = (pointer: Profile['pointer'], ctx: CursorContext) =>
  pointer.sensitivity * (ctx.region.length === 1 ? (ctx.displaySensitivity[ctx.region[0]!.id] ?? 1) : 1);

/** Ánh xạ đã hiệu chỉnh: điểm trong khung hình lên khung bao của vùng điều khiển. Vùng trống xử lý ở advance(). */
export function toDesktop(control: Point, sensitivity: number, matrix: readonly number[], box: Rect): Point {
  const [a, b, c, d, e, f] = matrix as [number, number, number, number, number, number];
  const u = clamp(0.5 + (a * control.x + b * control.y + c - 0.5) * sensitivity, 0, 1);
  const v = clamp(0.5 + (d * control.x + e * control.y + f - 0.5) * sensitivity, 0, 1);
  return { x: box.x + u * (box.width - 1), y: box.y + v * (box.height - 1) };
}

/** Một lòng bàn tay dài bao nhiêu pixel trên desktop, theo cách di đang dùng. */
export function pixelsPerPalm(pointer: Profile['pointer'], ctx: CursorContext, palm: Point): Point {
  const sensitivity = sensitivityOf(pointer, ctx);
  if (pointer.mode === 'relative') return { x: ctx.gain * sensitivity, y: ctx.gain * sensitivity };
  const box = regionBox(ctx);
  if (!ctx.matrix) return comfortScale(box, sensitivity);
  return { x: Math.abs(ctx.matrix[0]!) * palm.x * box.width * sensitivity, y: Math.abs(ctx.matrix[4]!) * palm.y * box.height * sensitivity };
}

/**
 * Đi từ `from` về phía `to`, không bao giờ ra ngoài các màn hình.
 * Đích rơi vào vùng trống: trượt dọc cạnh màn hiện tại, hoặc đứng yên nếu chọn "hold".
 */
export function advance(from: Point, to: Point, maxStep: number, region: readonly Display[], gap: CursorContext['gap']): Point {
  const length = distance(from, to);
  const step = length > maxStep ? { x: from.x + ((to.x - from.x) * maxStep) / length, y: from.y + ((to.y - from.y) * maxStep) / length } : to;
  if (displayAt(region, step)) return step;

  const goal = displayAt(region, to);
  const current = displayAt(region, from) ?? nearestDisplay(region, from);
  if (!current) return from;
  if (!goal && gap === 'hold' && contains(current.pixels, from)) return from;
  const slid = clampToRect(current.pixels, step);
  // Trượt không tiến thêm được mà đích ở màn khác: bước qua khe tới điểm gần nhất của màn đó.
  const isStuck = goal && goal !== current && distance(slid, from) < 1;
  return isStuck ? clampToRect(goal.pixels, from) : slid;
}

interface Motion {
  t: number;
  dt: number;
  /** Tay vừa trở lại sau khi vắng mặt lâu, hoặc lần đầu được thấy. */
  isNew: boolean;
  /** Quãng tay vừa đi, theo lòng bàn tay. */
  move: Point;
  steady: Point;
  palm: Point;
  /** Tốc độ tay, theo lòng bàn tay/giây. */
  speed: number;
  follow: number;
  wasFrozen: boolean;
}
type Placed = Pick<CursorState, 'position' | 'origin' | 'landingSince'>;

/** Chỗ tay đang chỉ. Tay ra khỏi vùng thoải mái thì kéo cả vùng theo, nên quay lại là con trỏ đi ngay. */
function aim(state: CursorState, m: Motion, pointer: Profile['pointer'], ctx: CursorContext): { target: Point; origin: Point | null; landingSince: number | null; isPlaced: boolean } {
  const box = regionBox(ctx);
  const sensitivity = sensitivityOf(pointer, ctx);
  if (ctx.matrix) return { target: toDesktop(m.steady, sensitivity, ctx.matrix, box), origin: null, landingSince: null, isPlaced: false };
  const scale = comfortScale(box, sensitivity);
  const locate = (origin: Point) => add(center(box), times(over(subtract(m.steady, origin), m.palm), scale));
  const outside = (p: Point) => over(subtract(p, clampToRect(box, p)), scale);
  const beyond = state.origin ? outside(locate(state.origin)) : { x: 0, y: 0 };
  const isNewPlace = !state.origin || m.isNew || (m.wasFrozen && Math.hypot(beyond.x, beyond.y) > MOVED_PALMS);
  if (isNewPlace || state.landingSince !== null) {
    const since = state.landingSince ?? m.t;
    const isLanding = m.speed > LANDING.speed && m.t - since < LANDING.maxMs;
    return { target: center(box), origin: m.steady, landingSince: isLanding ? since : null, isPlaced: true };
  }
  return { target: clampToRect(box, locate(state.origin!)), origin: add(state.origin!, times(beyond, m.palm)), landingSince: null, isPlaced: false };
}

function followHand(state: CursorState, m: Motion, pointer: Profile['pointer'], ctx: CursorContext): Placed {
  const { target, origin, landingSince, isPlaced } = aim(state, m, pointer, ctx);
  if (isPlaced || !state.position) return { origin, landingSince, position: advance(target, target, Infinity, ctx.region, ctx.gap) };
  const scale = pixelsPerPalm(pointer, ctx, m.palm);
  const length = Math.hypot(m.move.x, m.move.y);
  const pace = ramp(length / m.dt, PRECISION.slowSpeed, PRECISION.fullSpeed);
  const share = (PRECISION.slowest + (1 - PRECISION.slowest) * pace) ** pointer.acceleration;
  const moved = add(state.position, times(m.move, scale), share * m.follow);
  const offset = subtract(target, moved);
  const offsetPalms = Math.hypot(offset.x / scale.x, offset.y / scale.y);
  const absorbed = pace * (1 - Math.exp(-length / PRECISION.absorbPalms));
  // Tay chỉ ra tận mép thì con trỏ phải chạm đúng pixel cuối, nơi có góc nóng và thanh ẩn.
  const { x, y, width, height } = regionBox(ctx);
  const isAtEdge = target.x <= x || target.y <= y || target.x >= x + width - 1 || target.y >= y + height - 1;
  const allowed = isAtEdge ? 0 : PRECISION.maxOffsetPalms;
  const excess = Math.max(0, 1 - allowed / Math.max(offsetPalms, 1e-9)) * (1 - Math.exp(-m.dt / PRECISION.catchUpS));
  return { origin, landingSince, position: advance(state.position, add(moved, offset, Math.max(absorbed, excess) * m.follow), pointer.maxSpeed * m.dt, ctx.region, ctx.gap) };
}

function pushLikeMouse(state: CursorState, m: Motion, pointer: Profile['pointer'], ctx: CursorContext): Placed {
  const from = state.position ?? center((ctx.region.find((d) => d.isPrimary) ?? ctx.region[0]!).pixels);
  const speed = Math.hypot(m.move.x, m.move.y) / m.dt;
  const acceleration = (ACCELERATION.slowest + (ACCELERATION.fastest - ACCELERATION.slowest) * clamp(speed / ACCELERATION.fullSpeed, 0, 1)) ** pointer.acceleration;
  const display = displayAt(ctx.region, from) ?? nearestDisplay(ctx.region, from)!;
  const perPalm = m.follow * ctx.gain * pointer.sensitivity * acceleration * (ctx.displaySensitivity[display.id] ?? 1) * (display.pixels.width / display.bounds.width);
  return { origin: null, landingSince: null, position: advance(from, add(from, m.move, perPalm), pointer.maxSpeed * m.dt, ctx.region, ctx.gap) };
}

export function stepCursor(state: CursorState, input: CursorInput, pointer: Profile['pointer'], ctx: CursorContext): CursorState {
  const absent = input.t - state.t;
  const isStale = state.filter === null || absent > STALE_MS;
  const dt = isStale ? FIRST_DT_S : clamp(absent / 1000, 0.001, MAX_DT_S);
  const palm = isStale || !state.palm ? input.palm : add(state.palm, subtract(input.palm, state.palm), 1 - Math.exp(-dt / PALM_SMOOTHING_S));
  const filter = oneEuro(isStale ? null : state.filter, input.control, palm, dt, cutoffFor(pointer.smoothing), BETA);
  const steady = deadZone(isStale ? null : state.steady, filter.value, times(palm, { x: pointer.deadZone * DEAD_ZONE_PALMS, y: pointer.deadZone * DEAD_ZONE_PALMS }));
  const isNew = absent > FORGET_MS;
  // Vắng lâu thì quên chỗ đặt tay cũ ngay cả khi tay chưa chỉ, để lúc chỉ mới lấy chỗ mới.
  const base: CursorState = { ...state, t: input.t, palm, filter, steady, origin: isNew ? null : state.origin };
  if (input.isFrozen || ctx.region.length === 0) return { ...base, isFrozen: true };
  const move = isStale || !state.steady ? { x: 0, y: 0 } : over(subtract(steady, state.steady), palm);
  const motion: Motion = { t: input.t, dt, isNew, move, steady, palm, speed: Math.hypot(filter.speed.x, filter.speed.y), follow: input.follow, wasFrozen: state.isFrozen };
  return { ...base, isFrozen: false, ...(pointer.mode === 'relative' ? pushLikeMouse : followHand)(base, motion, pointer, ctx) };
}
