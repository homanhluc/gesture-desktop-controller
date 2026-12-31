import type { Range } from '../../shared/config';
import { clamp, clampToRect, contains, type Point, type Rect } from '../../shared/geometry';
import { oneEuro, type OneEuroState } from './oneEuro';
import { fromStandard, REACH, toStandard } from './range';

export interface CursorContext {
  /** Màn đang điều khiển. */
  screen: Rect;
  /** Mọi màn con trỏ được đi qua. Bỏ trống là chỉ ở trong `screen`. */
  screens?: readonly Rect[];
  /** Tầm tay phủ vừa màn đó. Vùng tay đi theo chỗ đặt tay, nên tay ở đâu trước camera cũng dùng được. */
  range: Range;
  speed: number;
}

export interface CursorInput {
  t: number;
  /** Tâm bàn tay trong khung hình đã lật gương, 0..1. */
  control: Point;
  /** Đầu ngón trỏ. null khi tay không ở thế dẫn hoặc ngón đang co: lúc bấm và kéo ngón đã gập nên điểm dẫn giữ nguyên chỗ cũ so với bàn tay. */
  tip: Point | null;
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
  /** Tâm bàn tay đã lọc rung. */
  center: Point | null;
  /** Điểm dẫn con trỏ đang cách tâm bàn tay bao xa. null khi chưa vào thế dẫn lần nào. */
  lead: Point | null;
  /** Điểm dẫn con trỏ. */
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
  /** Tốc độ tay đã làm mượt, theo lòng bàn tay/giây. */
  pace: number;
  /** Đã đẩy vào mép giáp màn khác bao xa, theo quãng chuẩn. */
  push: number;
}

const NOWHERE: Point = { x: 0, y: 0 };
export const initialCursor = (position: Point | null = null): CursorState => ({
  t: 0, filter: null, center: null, lead: null, steady: null, palm: null, position, origin: null, landingSince: null, isFrozen: true, held: null, pace: 0, push: 0,
});

const FILTER = { cutoffHz: 1, beta: 12 };
const FIRST_DT_S = 1 / 30;
const MAX_DT_S = 0.1;
const MAX_SPEED = 9000;
/** Cỡ bàn tay đo được dao động vài phần trăm mỗi khung; làm mượt để nó không kéo con trỏ theo. */
const PALM_SMOOTHING_S = 0.5;
/** Bán kính vùng chết, theo chiều dài lòng bàn tay. */
const DEAD_ZONE_PALMS = 0.006;
/** Bàn tay đi chừng này lòng bàn tay thì điểm dẫn trượt được gần hai phần ba quãng về đầu ngón trỏ. Ngắn hơn thì con trỏ lắc theo ngón. */
const LEAD_PALMS = 0.3;
/** Không thấy tay quá mức đầu thì bỏ số liệu làm mượt cũ; quá mức sau thì coi như lần đặt tay mới. */
const STALE_MS = 200;
const FORGET_MS = 2500;
/** Từ đây trở xuống, quãng tay đều là quãng chuẩn (xem range.ts). Giơ tay lại ở ngoài vùng cũ quá chừng này là đã đổi chỗ đặt tay. */
const MOVED_PALMS = 0.5;
/** Tay còn nhanh hơn mức này (lòng bàn tay/giây) là đang giơ lên, chưa tới chỗ nó sẽ nằm. */
const LANDING = { speed: 1, maxMs: 500 };

/** Ngón vừa mở ra hay bàn tay vừa mở nắm còn kéo điểm dẫn đi một chút. Trong bán kính này, nhỏ dần tới hết, con trỏ vẫn ở chỗ cũ. */
const HOLD = { palms: 0.09, ms: 300 };
/**
 * Nhích chậm thì con trỏ chỉ đi một phần để ngắm nút nhỏ và để nhiễu của model không hiện lên màn, rồi tăng đều tới `fullSpeed` (lòng bàn
 * tay/giây) là đi đủ. Cả hai trục chung một hệ số, nên tay đi hướng nào con trỏ đi đúng hướng đó.
 */
const PRECISION = { slowest: 0.12, fullSpeed: 1 };
/** Hệ số đi theo tốc độ đã làm mượt: theo tốc độ từng khung hình thì nhiễu của tốc độ bị nhân đôi và con trỏ giật. */
const PACE_SMOOTHING_S = 0.12;
/**
 * Con trỏ đi y như tay. Chỉ khi nó còn xa mép hơn hẳn tay (quá `1 + slack` lần) và tay đi nhanh thì trục đó mới đi nhanh hơn, tối đa `fastest` lần:
 * đặt tay xuống lúc con trỏ ở tận đầu kia thì đưa tay hết tầm vẫn tới mép. Không bao giờ đi chậm hơn tay, và lệch ít thì để yên, vì bù là bẻ hướng.
 */
const CATCH_UP = { slack: 0.5, fastest: 2 };

/** Đẩy quá mép chừng này thì con trỏ mới sang màn bên cạnh: nút và thanh cuộn sát mép vẫn dễ bấm, và lỡ tay không bị lạc màn. */
const CROSS_PALMS = 0.1;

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

/** Bàn tay đi tới đâu thì điểm dẫn trượt về đầu ngón trỏ tới đó. Bàn tay đứng yên thì ngón run hay gập xuống để bấm cũng không kéo con trỏ. */
function leadOf(state: CursorState, center: Point, { control, tip }: CursorInput, palm: Point, isStale: boolean): Point | null {
  if (!tip) return state.lead;
  const whole = subtract(tip, control);
  if (!state.lead || !state.center || isStale) return whole;
  const walked = over(subtract(center, state.center), palm);
  return add(state.lead, subtract(whole, state.lead), 1 - Math.exp(-Math.hypot(walked.x, walked.y) / LEAD_PALMS));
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
  pace: number;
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
  const catchUp = clamp(Math.abs(edge - position) / Math.max(left, 1) - CATCH_UP.slack, 1, CATCH_UP.fastest);
  return move * (1 + (catchUp - 1) * pace * pace);
}

/** Con trỏ dừng ở mép màn, hoặc sang màn bên kia mép nếu đã đẩy đủ xa. */
function land(pushed: number, wanted: Point, { screen, screens = [] }: CursorContext, scale: Point): Pick<CursorState, 'position' | 'push'> {
  const position = clampToRect(screen, wanted);
  const beyond = subtract(wanted, position);
  // Dò thêm một pixel: pixel cuối của màn này còn cách pixel đầu của màn kia đúng một pixel.
  const probe = add(wanted, { x: Math.sign(beyond.x), y: Math.sign(beyond.y) });
  const next = contains(screen, probe) ? undefined : screens.find((s) => contains(s, probe));
  if (!next) return { position, push: 0 };
  const away = over(beyond, scale);
  const push = pushed + Math.hypot(away.x, away.y);
  return push < CROSS_PALMS ? { position, push } : { position: clampToRect(next, wanted), push: 0 };
}

function followHand(state: CursorState, m: Motion, ctx: CursorContext): Pick<CursorState, 'position' | 'origin' | 'landingSince' | 'held'> & Partial<Pick<CursorState, 'push'>> {
  const { target, ...placed } = aim(state, m, ctx);
  const { scale, home } = placementOf(ctx);
  const position = clampToRect(ctx.screen, state.position ?? home);
  if (!target) return { ...placed, position, held: { at: m.steady, since: m.t } };
  const held = m.isDragging ? null : state.held;
  const away = held && over(subtract(m.steady, held.at), m.palm);
  if (held && away && Math.hypot(away.x, away.y) <= HOLD.palms * (1 - (m.t - held.since) / HOLD.ms)) return { ...placed, position, held };

  const { x, y, width, height } = ctx.screen;
  const pace = Math.min(1, m.pace / PRECISION.fullSpeed);
  const byHand = times(m.move, scale);
  const full = { x: travel(pace, byHand.x, position.x, target.x, x, x + width - 1), y: travel(pace, byHand.y, position.y, target.y, y, y + height - 1) };
  const share = (PRECISION.slowest + (1 - PRECISION.slowest) * pace) * m.follow;
  const fastest = (MAX_SPEED * m.dt) / Math.max(Math.hypot(full.x, full.y), 1);
  return { ...placed, ...land(state.push, add(position, full, Math.min(share, fastest)), ctx, scale), held: null };
}

export function stepCursor(state: CursorState, input: CursorInput, ctx: CursorContext): CursorState {
  const absent = input.t - state.t;
  const isStale = state.filter === null || absent > STALE_MS;
  const dt = isStale ? FIRST_DT_S : clamp(absent / 1000, 0.001, MAX_DT_S);
  const palm = isStale || !state.palm ? input.palm : add(state.palm, subtract(input.palm, state.palm), 1 - Math.exp(-dt / PALM_SMOOTHING_S));
  const filter = oneEuro(isStale ? null : state.filter, input.control, palm, dt, FILTER.cutoffHz, FILTER.beta);
  const center = deadZone(isStale ? null : state.center, filter.value, { x: palm.x * DEAD_ZONE_PALMS, y: palm.y * DEAD_ZONE_PALMS });
  const lead = leadOf(state, center, input, palm, isStale);
  const steady = add(center, lead ?? NOWHERE);
  const isFirstLead = lead !== null && state.lead === null;
  // Vắng lâu thì quên chỗ đặt tay cũ ngay cả khi tay chưa chỉ, để lúc chỉ mới lấy chỗ mới.
  const base: CursorState = { ...state, t: input.t, palm, filter, center, lead, steady, origin: absent > FORGET_MS || isFirstLead ? null : state.origin };
  if (input.isFrozen) return { ...base, isFrozen: true, held: { at: steady, since: input.t } };
  const move = isStale || isFirstLead || !state.steady ? NOWHERE : toStandard(ctx.range, over(subtract(steady, state.steady), palm));
  const speed = Math.hypot(filter.speed.x, filter.speed.y);
  // Vừa được đi lại thì tăng tốc từ đầu: tay đang vung mà đổi thế thì con trỏ không vọt đi ngay khung hình đầu.
  const pace = isStale || state.isFrozen ? 0 : state.pace + (speed - state.pace) * (1 - Math.exp(-dt / PACE_SMOOTHING_S));
  const motion: Motion = { t: input.t, dt, move, steady, palm, speed, pace, follow: input.follow, isDragging: input.isDragging, wasFrozen: state.isFrozen };
  return { ...base, isFrozen: false, pace, ...followHand(base, motion, ctx) };
}
