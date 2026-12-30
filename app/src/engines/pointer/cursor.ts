import type { Range } from '../../shared/config';
import { clamp, clampToRect, type Point, type Rect } from '../../shared/geometry';
import { oneEuro, type OneEuroState } from './oneEuro';
import { fromStandard, REACH, toStandard } from './range';

export interface CursorContext {
  /** Màn đang điều khiển. */
  screen: Rect;
  /** Tầm tay phủ vừa màn đó. Vùng tay đi theo chỗ đặt tay, nên tay ở đâu trước camera cũng dùng được. */
  range: Range;
  speed: number;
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
  /** Đang kéo thứ gì đó: tay đi là con trỏ đi ngay. */
  isDragging: boolean;
}

export interface CursorState {
  /** Lần cuối còn thấy tay. */
  t: number;
  filter: OneEuroState | null;
  steady: Point | null;
  palm: Point | null;
  position: Point | null;
  /** Chỗ nghỉ của tay trong khung hình, ứng với `range.rest` trên màn hình. */
  origin: Point | null;
  /** Đang chờ tay dừng lại để lấy chỗ đặt tay; con trỏ đứng yên trong lúc chờ. */
  landingSince: number | null;
  isFrozen: boolean;
  /** Chỗ tay lần cuối con trỏ còn bị giữ. Tay còn quanh đó thì con trỏ chưa đi. */
  held: { at: Point; since: number } | null;
  /** Quãng con trỏ vừa đi ở khung hình này, và phần được vẽ đi trước để bù trễ. */
  step: Point;
  ahead: Point;
}

const NOWHERE: Point = { x: 0, y: 0 };
export const initialCursor = (position: Point | null = null): CursorState => ({
  t: 0, filter: null, steady: null, palm: null, position, origin: null, landingSince: null, isFrozen: true, held: null, step: NOWHERE, ahead: NOWHERE,
});

const FILTER = { cutoffHz: 1, beta: 6 };
const FIRST_DT_S = 1 / 30;
const MAX_DT_S = 0.1;
const MAX_SPEED = 9000;
/** Cỡ bàn tay đo được dao động vài phần trăm mỗi khung; làm mượt để nó không kéo con trỏ theo. */
const PALM_SMOOTHING_S = 0.5;
/** Bán kính vùng chết, theo chiều dài lòng bàn tay. */
const DEAD_ZONE_PALMS = 0.006;
/** Không thấy tay quá mức đầu thì bỏ số liệu làm mượt cũ; quá mức sau thì coi như lần đặt tay mới. */
const STALE_MS = 200;
const FORGET_MS = 2500;
/** Từ đây trở xuống, quãng tay đều là quãng chuẩn (xem range.ts). Giơ tay lại ở ngoài vùng cũ quá chừng này là đã đổi chỗ đặt tay. */
const MOVED_PALMS = 0.5;
/** Tay còn nhanh hơn mức này (lòng bàn tay/giây) là đang giơ lên, chưa tới chỗ nó sẽ nằm. */
const LANDING = { speed: 1, maxMs: 500 };

/** Ngón vừa mở ra hay bàn tay vừa mở nắm còn kéo điểm dẫn đi một chút. Trong bán kính này, nhỏ dần tới hết, con trỏ vẫn ở chỗ cũ. */
const HOLD = { palms: 0.09, ms: 600 };
/**
 * Nhích chậm thì con trỏ chỉ đi một phần để ngắm nút nhỏ và để nhiễu của model không hiện lên màn, rồi tăng đều tới `fullSpeed` (lòng bàn
 * tay/giây) là đi đủ. Cả hai trục chung một hệ số, nên tay đi hướng nào con trỏ đi đúng hướng đó.
 */
const PRECISION = { slowest: 0.12, fullSpeed: 1 };
/**
 * Con trỏ lệch khỏi chỗ tay đang chỉ thì phần lệch chỉ được trả lúc tay đi nhanh: mỗi trục đi nhanh hơn hoặc chậm hơn tay một chút, sao
 * cho tay tới hết tầm thì con trỏ cũng vừa tới mép. Tay chậm là đang ngắm, lúc đó hướng và quãng phải y như tay.
 */
const CATCH_UP = { slowest: 0.3, fastest: 2 };

const add = (a: Point, b: Point, k = 1): Point => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const subtract = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const times = (a: Point, b: Point): Point => ({ x: a.x * b.x, y: a.y * b.y });
const over = (a: Point, b: Point): Point => ({ x: a.x / b.x, y: a.y / b.y });

/** Vùng chết mềm: rung trong bán kính bị nuốt, vượt ra thì trôi theo phần dư nên không giật. */
function deadZone(steady: Point | null, p: Point, radius: Point): Point {
  if (!steady) return p;
  const n = Math.hypot((p.x - steady.x) / radius.x, (p.y - steady.y) / radius.y);
  return n <= 1 ? steady : add(steady, subtract(p, steady), 1 - 1 / n);
}

interface Placement { /** Pixel cho một lòng bàn tay chuẩn. */ scale: Point; /** Chỗ con trỏ đứng lúc tay nghỉ. */ home: Point }
function placementOf({ screen, range, speed }: CursorContext): Placement {
  const own = { x: screen.width / REACH.x, y: screen.height / REACH.y };
  // Màn dọc cần trục đứng dốc hơn hẳn. Kéo trục kia lại gần để vẽ vòng tròn không thành bầu dục quá dẹt.
  const steepest = Math.max(own.x, own.y);
  return {
    scale: { x: Math.sqrt(own.x * steepest) * speed, y: Math.sqrt(own.y * steepest) * speed },
    home: { x: screen.x + range.rest.x * screen.width, y: screen.y + range.rest.y * screen.height },
  };
}

/** Tay đi một lòng bàn tay thì con trỏ đi xa nhất bao nhiêu pixel. */
export function pixelsPerPalm(ctx: CursorContext): number {
  const { scale } = placementOf(ctx);
  return Math.max(...[{ x: 1, y: 0 }, { x: 0, y: 1 }].map((d) => Math.hypot(...Object.values(times(toStandard(ctx.range, d), scale)))));
}

/** Vùng trong khung hình mà tay đi hết là con trỏ đi hết màn hình: bốn góc theo chiều kim đồng hồ, từ góc trên trái. */
export function handZone({ origin, palm }: CursorState, ctx: CursorContext): Point[] | null {
  if (!origin || !palm) return null;
  const { x, y, width, height } = ctx.screen;
  const { scale, home } = placementOf(ctx);
  const corners = [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }];
  return corners.map((corner) => add(origin, times(fromStandard(ctx.range, over(subtract(corner, home), scale)), palm)));
}

interface Motion {
  t: number;
  dt: number;
  /** Quãng tay vừa đi, đã đổi ra quãng chuẩn. */
  move: Point;
  steady: Point;
  palm: Point;
  /** Tốc độ tay, theo lòng bàn tay/giây. */
  speed: number;
  follow: number;
  isDragging: boolean;
  wasFrozen: boolean;
}

type Aim = Pick<CursorState, 'origin' | 'landingSince'> & { /** Chỗ tay đang chỉ trên màn hình, null khi vừa đặt tay. */ target: Point | null };

/** Tay ra khỏi tầm thì kéo cả vùng theo, nên quay lại là con trỏ đi ngay. */
function aim(state: CursorState, m: Motion, ctx: CursorContext): Aim {
  const { scale, home } = placementOf(ctx);
  const locate = (origin: Point) => add(home, times(toStandard(ctx.range, over(subtract(m.steady, origin), m.palm)), scale));
  const outside = (p: Point) => over(subtract(p, clampToRect(ctx.screen, p)), scale);
  const beyond = state.origin ? outside(locate(state.origin)) : NOWHERE;
  const isNewPlace = !state.origin || (m.wasFrozen && Math.hypot(beyond.x, beyond.y) > MOVED_PALMS);
  if (isNewPlace || state.landingSince !== null) {
    const since = state.landingSince ?? m.t;
    const isLanding = m.speed > LANDING.speed && m.t - since < LANDING.maxMs;
    return { target: null, origin: m.steady, landingSince: isLanding ? since : null };
  }
  return { target: clampToRect(ctx.screen, locate(state.origin!)), origin: add(state.origin!, times(fromStandard(ctx.range, beyond), m.palm)), landingSince: null };
}

/** Quãng con trỏ đi trên một trục khi tay vừa đưa chỗ chỉ tới `target` một quãng `move`. `last` là pixel cuối của trục, `pace` là tay nhanh cỡ nào, 0..1. */
function travel(pace: number, move: number, position: number, target: number, first: number, last: number): number {
  const edge = move > 0 ? last : first;
  const left = Math.abs(edge - (target - move));
  const catchUp = clamp(Math.abs(edge - position) / Math.max(left, 1), CATCH_UP.slowest, CATCH_UP.fastest);
  return move * (1 + (catchUp - 1) * pace * pace);
}

function followHand(state: CursorState, m: Motion, ctx: CursorContext): Pick<CursorState, 'position' | 'origin' | 'landingSince' | 'held'> {
  const { target, ...placed } = aim(state, m, ctx);
  const { scale, home } = placementOf(ctx);
  const position = clampToRect(ctx.screen, state.position ?? home);
  if (!target) return { ...placed, position, held: { at: m.steady, since: m.t } };
  const held = m.isDragging ? null : state.held;
  const away = held && over(subtract(m.steady, held.at), m.palm);
  if (held && away && Math.hypot(away.x, away.y) <= HOLD.palms * (1 - (m.t - held.since) / HOLD.ms)) return { ...placed, position, held };

  const { x, y, width, height } = ctx.screen;
  const pace = Math.min(1, m.speed / PRECISION.fullSpeed);
  const byHand = times(m.move, scale);
  const full = { x: travel(pace, byHand.x, position.x, target.x, x, x + width - 1), y: travel(pace, byHand.y, position.y, target.y, y, y + height - 1) };
  const share = (PRECISION.slowest + (1 - PRECISION.slowest) * pace) * m.follow;
  const fastest = (MAX_SPEED * m.dt) / Math.max(Math.hypot(full.x, full.y), 1);
  return { ...placed, position: clampToRect(ctx.screen, add(position, full, Math.min(share, fastest))), held: null };
}

const smaller = (a: number, b: number) => (a * b <= 0 ? 0 : Math.sign(a) * Math.min(Math.abs(a), Math.abs(b)));
/**
 * Con trỏ hiện ra luôn sau tay chừng một khung hình, nên vẽ nó đi trước đúng chừng đó. Lấy quãng ngắn hơn trong hai khung hình gần nhất:
 * tay chậm lại là phần đi trước co lại theo, tay đổi hướng hay dừng là hết. `isLeading` là false khi con trỏ phải ở đúng chỗ thật.
 */
export function lookAhead(before: CursorState, position: Point | null, isLeading: boolean, screen: Rect): Pick<CursorState, 'step' | 'ahead'> {
  const step = position && before.position ? subtract(position, before.position) : NOWHERE;
  if (!position || !isLeading) return { step, ahead: NOWHERE };
  const ahead = { x: smaller(step.x, before.step.x), y: smaller(step.y, before.step.y) };
  return { step, ahead: subtract(clampToRect(screen, add(position, ahead)), position) };
}

export function stepCursor(state: CursorState, input: CursorInput, ctx: CursorContext): CursorState {
  const absent = input.t - state.t;
  const isStale = state.filter === null || absent > STALE_MS;
  const dt = isStale ? FIRST_DT_S : clamp(absent / 1000, 0.001, MAX_DT_S);
  const palm = isStale || !state.palm ? input.palm : add(state.palm, subtract(input.palm, state.palm), 1 - Math.exp(-dt / PALM_SMOOTHING_S));
  const filter = oneEuro(isStale ? null : state.filter, input.control, palm, dt, FILTER.cutoffHz, FILTER.beta);
  const steady = deadZone(isStale ? null : state.steady, filter.value, { x: palm.x * DEAD_ZONE_PALMS, y: palm.y * DEAD_ZONE_PALMS });
  // Vắng lâu thì quên chỗ đặt tay cũ ngay cả khi tay chưa chỉ, để lúc chỉ mới lấy chỗ mới.
  const base: CursorState = { ...state, t: input.t, palm, filter, steady, origin: absent > FORGET_MS ? null : state.origin };
  if (input.isFrozen) return { ...base, isFrozen: true, held: { at: steady, since: input.t } };
  const move = isStale || !state.steady ? NOWHERE : toStandard(ctx.range, over(subtract(steady, state.steady), palm));
  const motion: Motion = { t: input.t, dt, move, steady, palm, speed: Math.hypot(filter.speed.x, filter.speed.y), follow: input.follow, isDragging: input.isDragging, wasFrozen: state.isFrozen };
  return { ...base, isFrozen: false, ...followHand(base, motion, ctx) };
}
