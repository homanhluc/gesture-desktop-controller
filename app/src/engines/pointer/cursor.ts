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
  /** Chỗ người dùng đang trỏ: đầu ngón trỏ lúc chỉ, chỗ hai ngón chụm lúc kéo. null khi ngón đang đổi thế: điểm dẫn giữ nguyên chỗ cũ so với bàn tay. */
  tip: Point | null;
  /** Chiều dài lòng bàn tay theo đơn vị khung hình, tách x/y vì khung hình không vuông. */
  palm: Point;
  isFrozen: boolean;
  /** 1 là con trỏ đi theo tay; nhỏ hơn 1 là ngón có thể sắp chạm nên con trỏ đứng chờ. Quãng chưa đi được trả lại khi về 1, hoặc bỏ nếu ngón chạm thật. */
  follow: number;
  /** Ngón trỏ có vẻ đang khép để bấm. Phần ngón tự đi thì chờ, còn bàn tay đang đi thật thì con trỏ vẫn đi theo. */
  isTapping: boolean;
  /** Ngón trỏ còn đang duỗi ra sau khi bấm hay nghỉ: đầu ngón đi vì ngón mở, chưa phải vì muốn trỏ chỗ khác. */
  isOpening: boolean;
  /** Vừa bấm, cuộn hay làm việc gì xong: ngón còn đung đưa quanh chỗ vừa bấm. */
  isAfterAct: boolean;
  /** Hướng từ đầu ngón trỏ tới đầu ngón cái, dài bằng 1. Ngón tự đi về hướng đó có thể là bắt đầu bấm. */
  toThumb: Point;
  /** Đang kéo thứ gì đó: tay đi là con trỏ đi ngay. */
  isDragging: boolean;
  /** Quãng tay (lòng bàn tay) đã đi trong lúc con trỏ còn phải đứng chờ xem có đúng là kéo không: giờ đi bù. */
  missed?: Point;
}

export interface CursorState {
  /** Lần cuối còn thấy tay. */
  t: number;
  /** Bộ lọc rung của điểm đang dẫn: chỗ đang trỏ, hoặc tâm bàn tay. */
  filter: OneEuroState | null;
  /** Điểm đang dẫn, sau vùng chết. */
  guide: Point | null;
  isTipLed: boolean;
  /** Chỗ đang trỏ cách tâm bàn tay bao xa, nhớ lại để dùng khi ngón đổi thế. null khi chưa trỏ lần nào. */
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
  /** Điểm dẫn lúc con trỏ còn ở đúng chỗ người dùng để nó, và lần cuối nó còn bị giữ. Ngón về lại quanh đó thì con trỏ chưa đi. */
  held: { at: Point; since: number } | null;
  /** Tốc độ tay đã làm mượt, theo lòng bàn tay/giây. */
  pace: number;
  /** Đã đẩy vào mép giáp màn khác bao xa, theo quãng chuẩn. */
  push: number;
  /** Số pixel con trỏ còn nợ tay, vì phải chờ xem ngón đang khép để bấm hay chỉ đưa đi. */
  owed: Point;
  /** Phần của khung hình vừa rồi chưa hiện ra vì ngón đi về phía ngón cái. Khung hình sau vẫn không giống bấm thì hiện. */
  fresh: Point;
  /** Khung hình trước vừa bị bỏ vì đầu ngón nhảy vô lý (`LEAP`). */
  hasSkipped: boolean;
}

const NOWHERE: Point = { x: 0, y: 0 };
export const initialCursor = (position: Point | null = null): CursorState => ({
  t: 0, filter: null, guide: null, isTipLed: false, lead: null, steady: null, palm: null, position, origin: null, landingSince: null, isFrozen: true, held: null, pace: 0, push: 0, owed: NOWHERE, fresh: NOWHERE, hasSkipped: false,
});

const FILTER = { cutoffHz: 1, beta: 12 };
const FIRST_DT_S = 1 / 30;
const MAX_DT_S = 0.1;
/** Con trỏ không đi nhanh hơn chừng này (pixel/giây), kể cả lúc đi bù: nhanh hơn thì mắt thấy là nhảy. */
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
/**
 * Ngón thật không đi nhanh hơn chừng này so với bàn tay (lòng bàn tay, cộng thêm theo thời gian giữa hai khung hình). Nhanh hơn là model nhận sai một hai khung hình, hoặc ngón
 * đang gập thật nhanh để bấm: cả hai đều không phải trỏ, nên coi như không thấy khung hình đó. Kéo dài quá `STALE_MS` thì lấy chỗ mới làm mốc, con trỏ vẫn ở yên.
 */
const LEAP = { palms: 0.25, palmsPerSecond: 4.5 };
/** Tay còn nhanh hơn mức này (lòng bàn tay/giây) là đang giơ lên, chưa tới chỗ nó sẽ nằm. */
const LANDING = { speed: 1, maxMs: 500 };

/**
 * Bấm hay nghỉ xong, con trỏ ở yên trong lúc ngón còn đang duỗi về chỗ cũ, tối đa `openingMs`. Bấm xong thì ngón còn đung đưa, nên con trỏ ở yên thêm trong lúc ngón còn
 * quanh chỗ cũ (bán kính `palms`, nhỏ dần tới hết sau `ms`). Nghỉ xong thì không: duỗi xong là người dùng đã muốn trỏ.
 */
const HOLD = { openingMs: 300, palms: 0.2, ms: 600 };
/**
 * Nhích chậm thì con trỏ chỉ đi một phần để ngắm nút nhỏ và để nhiễu của model không hiện lên màn, rồi tăng đều tới `fullSpeed` (lòng bàn
 * tay/giây) là đi đủ. `curve` trên 1 thì lúc chậm càng chính xác mà lúc lia không đổi. Cả hai trục chung một hệ số, nên tay đi hướng nào con trỏ đi đúng hướng đó.
 */
const PRECISION = { slowest: 0.08, fullSpeed: 1, curve: 1.5 };
/**
 * Hệ số đi theo tốc độ đã làm mượt: theo tốc độ từng khung hình thì nhiễu của tốc độ bị nhân đôi và con trỏ giật.
 * Chậm lại thì theo nhanh gấp đôi, để ngón vừa dừng là con trỏ hết trôi.
 */
const PACE_SMOOTHING_S = { faster: 0.06, slower: 0.03 };
/** Đang ngờ là bấm mà cả bàn tay đi nhanh hơn mức này (lòng bàn tay chuẩn/giây) là đang đưa con trỏ đi: theo dần, tới gấp đôi mức này thì theo đủ. Bấm lúc tay tựa thì bàn tay gần như yên. */
const TRAVELLING_SPEED = 1.3;
/**
 * Con trỏ đi y như tay. Chỉ khi nó còn xa mép hơn hẳn tay (quá `1 + slack` lần) và tay đi nhanh thì mới đi nhanh hơn, tối đa `fastest` lần: đặt tay xuống lúc con trỏ
 * ở tận đầu kia thì đưa tay hết tầm vẫn tới mép. Cả hai trục chung một hệ số: mỗi trục một hệ số thì con trỏ bị bẻ hướng, phải chỉnh lại nhiều hơn.
 */
const CATCH_UP = { slack: 0.5, fastest: 2 };

/** Chờ xong mà ngón không bấm thì con trỏ đi bù phần còn nợ trong chừng này: đủ nhanh để không thấy dính, đủ êm để không thấy nhảy. */
const REPAY_S = 0.1;

/** Đẩy quá mép chừng này thì con trỏ mới sang màn bên cạnh: nút và thanh cuộn sát mép vẫn dễ bấm, và lỡ tay không bị lạc màn. */
const CROSS_PALMS = 0.1;

const add = (a: Point, b: Point, k = 1): Point => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const subtract = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const times = (a: Point, b: Point): Point => ({ x: a.x * b.x, y: a.y * b.y });
const over = (a: Point, b: Point): Point => ({ x: a.x / b.x, y: a.y / b.y });

/** Ngón tự đi về phía ngón cái nhanh từ mức này (lòng bàn tay/giây) là ngờ hết. Nhích chậm và nhiễu thì gần như không ngờ, để con trỏ không rung thêm. */
const DOUBTFUL_SPEED = 1;
const doubtOf = (own: Point, toThumb: Point, dt: number): number => clamp((own.x * toThumb.x + own.y * toThumb.y) / dt / DOUBTFUL_SPEED, 0, 1);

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
  /** Phần trong `move` mà ngón tự đi về phía ngón cái. */
  doubtful: Point;
  /** Phần trong `move` mà cả bàn tay cùng đi, không tính ngón tự đi. */
  byPalm: Point;
  steady: Point;
  palm: Point;
  /** Tốc độ tay, theo lòng bàn tay/giây. */
  speed: number;
  pace: number;
  wasFrozen: boolean;
}

type Aim = Pick<CursorState, 'origin' | 'landingSince'> & { /** Chỗ tay đang chỉ trên màn hình, null khi vừa đặt tay. */ target: Point | null };

/**
 * Tay ra khỏi tầm thì kéo cả vùng theo, nên quay lại là con trỏ đi ngay. Đang kéo thì không phải vừa đặt tay sang chỗ mới, dù điểm dẫn nhảy từ đầu ngón xuống
 * chỗ hai ngón chụm: hiểu nhầm chỗ này thì ở gần mép dưới, con trỏ đứng im cả nửa giây đầu của cú kéo.
 */
function aim(state: CursorState, m: Motion, isDragging: boolean, ctx: CursorContext): Aim {
  const { scale, home } = placementOf(ctx);
  const locate = (origin: Point) => add(home, times(toStandard(ctx.range, over(subtract(m.steady, origin), m.palm)), scale));
  const outside = (p: Point) => over(subtract(p, clampToRect(ctx.screen, p)), scale);
  const beyond = state.origin ? outside(locate(state.origin)) : NOWHERE;
  const isNewPlace = state.landingSince !== null || (m.wasFrozen && Math.hypot(beyond.x, beyond.y) > MOVED_PALMS);
  if (!state.origin || (isNewPlace && !isDragging)) {
    const since = state.landingSince ?? m.t;
    const isLanding = m.speed > LANDING.speed && m.t - since < LANDING.maxMs;
    return { target: null, origin: m.steady, landingSince: isLanding ? since : null };
  }
  return { target: clampToRect(ctx.screen, locate(state.origin!)), origin: add(state.origin!, times(fromStandard(ctx.range, beyond), m.palm)), landingSince: null };
}

/** Con trỏ phải đi nhanh hơn tay mấy lần để tay đi hết tầm là tới mép, khi tay vừa đưa chỗ chỉ tới `target` một quãng `move`. Trục đi nhiều hơn thì nặng hơn, trục đã sát mép thì thôi tính. */
function catchUp(move: Point, position: Point, target: Point, { x, y, width, height }: Rect): number {
  const axes = [[move.x, position.x, target.x, x, x + width - 1], [move.y, position.y, target.y, y, y + height - 1]] as const;
  const wanted = axes.map(([by, at, to, first, last]) => {
    const edge = by > 0 ? last : first;
    const room = Math.abs(edge - at);
    return { weight: room < 1 ? 0 : by * by, times: clamp(room / Math.max(Math.abs(edge - (to - by)), 1) - CATCH_UP.slack, 1, CATCH_UP.fastest) };
  });
  const weight = wanted.reduce((sum, w) => sum + w.weight, 0);
  return weight === 0 ? 1 : wanted.reduce((sum, w) => sum + w.times * w.weight, 0) / weight;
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

/** Phần nợ còn trả được. Tay đã đẩy quá mép ngoài cùng thì phần quá mép không bao giờ đi được: giữ lại thì tay quay về rồi mà con trỏ vẫn dính mép. */
function payable(owed: Point, { x, y }: Point, { screen, screens = [] }: CursorContext): Point {
  const all = [screen, ...screens];
  const [left, top] = [Math.min(...all.map((s) => s.x)), Math.min(...all.map((s) => s.y))];
  const [right, bottom] = [Math.max(...all.map((s) => s.x + s.width)) - 1, Math.max(...all.map((s) => s.y + s.height)) - 1];
  return { x: clamp(owed.x, left - x, right - x), y: clamp(owed.y, top - y, bottom - y) };
}

function followHand(state: CursorState, m: Motion, { follow, isTapping, isOpening, isAfterAct, isDragging }: CursorInput, ctx: CursorContext): Pick<CursorState, 'position' | 'origin' | 'landingSince' | 'held'> & Partial<Pick<CursorState, 'push' | 'owed' | 'fresh'>> {
  const { target, ...placed } = aim(state, m, isDragging, ctx);
  const { scale, home } = placementOf(ctx);
  const position = clampToRect(ctx.screen, state.position ?? home);
  if (!target) return { ...placed, position, held: { at: m.steady, since: m.t } };
  const held = isDragging ? null : state.held;
  if (held) {
    const [away, ms] = [over(subtract(m.steady, held.at), m.palm), m.t - held.since];
    const isSwaying = isAfterAct && Math.hypot(away.x, away.y) <= HOLD.palms * (1 - ms / HOLD.ms);
    if ((isOpening && ms < HOLD.openingMs) || isSwaying) return { ...placed, position, held };
  }

  const pace = Math.min(1, m.pace / PRECISION.fullSpeed);
  const byHand = times(m.move, scale);
  const boost = 1 + (catchUp(byHand, position, target, ctx.screen) - 1) * pace * pace;
  const share = PRECISION.slowest + (1 - PRECISION.slowest) * pace ** PRECISION.curve;
  const fastest = (MAX_SPEED * m.dt) / Math.max(Math.hypot(byHand.x, byHand.y) * boost, 1);
  const gain = boost * Math.min(share, fastest);
  const step = add(NOWHERE, byHand, gain);
  if (follow < 1 || isTapping) {
    const going = Math.hypot(m.byPalm.x, m.byPalm.y);
    // Bấm mạnh thì bàn tay bật ngược chiều ngón. Phần của bàn tay chỉ hiện ra tới mức đầu ngón cũng đi về hướng đó.
    const agreed = clamp((m.move.x * m.byPalm.x + m.move.y * m.byPalm.y) / Math.max(going ** 2, 1e-12), 0, 1);
    const travelling = follow < 1 ? 0 : agreed * clamp(going / m.dt / TRAVELLING_SPEED - 1, 0, 1);
    const shown = add(NOWHERE, times(m.byPalm, scale), gain * travelling);
    const landed = land(state.push, add(position, shown), ctx, scale);
    return { ...placed, ...landed, held: null, owed: payable(subtract(add(add(state.owed, state.fresh), step), shown), landed.position ?? position, ctx), fresh: NOWHERE };
  }
  const fresh = isDragging ? NOWHERE : times(add(NOWHERE, m.doubtful, gain), scale);
  const own = add(add(step, fresh, -1), state.fresh);
  const wanted = add(own, state.owed, 1 - Math.exp(-m.dt / REPAY_S));
  const shown = add(NOWHERE, wanted, Math.min(1, (MAX_SPEED * m.dt) / Math.max(Math.hypot(wanted.x, wanted.y), 1)));
  const landed = land(state.push, add(position, shown), ctx, scale);
  return { ...placed, ...landed, held: null, owed: payable(subtract(add(own, state.owed), shown), landed.position ?? position, ctx), fresh };
}

export function stepCursor(state: CursorState, input: CursorInput, ctx: CursorContext): CursorState {
  const absent = input.t - state.t;
  const isStale = state.filter === null || absent > STALE_MS;
  const dt = isStale ? FIRST_DT_S : clamp(absent / 1000, 0.001, MAX_DT_S);
  const palm = isStale || !state.palm ? input.palm : add(state.palm, subtract(input.palm, state.palm), 1 - Math.exp(-dt / PALM_SMOOTHING_S));
  const isTipLed = input.tip !== null;
  const strayed = input.tip && state.isTipLed && state.lead && !isStale ? over(subtract(subtract(input.tip, input.control), state.lead), palm) : NOWHERE;
  if (!input.isDragging && Math.hypot(strayed.x, strayed.y) > LEAP.palms + LEAP.palmsPerSecond * dt) return { ...state, hasSkipped: true };
  // Đổi điểm dẫn thì con trỏ ở yên, từ khung hình sau mới đi theo điểm mới. Nhờ vậy co ngón rồi duỗi ra chỗ khác giống như nhấc chuột lên đặt lại.
  const isNewGuide = isStale || isTipLed !== state.isTipLed;
  const filter = oneEuro(isNewGuide ? null : state.filter, input.tip ?? input.control, palm, dt, FILTER.cutoffHz, FILTER.beta);
  const guide = deadZone(isNewGuide ? null : state.guide, filter.value, { x: palm.x * DEAD_ZONE_PALMS, y: palm.y * DEAD_ZONE_PALMS });
  const lead = isTipLed ? subtract(guide, input.control) : state.lead;
  const steady = isTipLed ? guide : add(guide, state.lead ?? NOWHERE);
  // Vắng lâu thì quên chỗ đặt tay cũ ngay cả khi tay chưa chỉ, để lúc chỉ mới lấy chỗ mới.
  const isNewPlace = absent > FORGET_MS || (lead !== null && state.lead === null);
  const base: CursorState = { ...state, t: input.t, palm, filter, guide, isTipLed, lead, steady, hasSkipped: false, origin: isNewPlace ? null : state.origin };
  if (input.isFrozen) return { ...base, isFrozen: true, held: { at: state.isFrozen && state.held ? state.held.at : steady, since: input.t }, owed: NOWHERE, fresh: NOWHERE };
  const move = isNewGuide || !state.steady ? NOWHERE : toStandard(ctx.range, over(subtract(steady, state.steady), palm));
  const own = isNewGuide || !lead || !state.lead ? NOWHERE : over(subtract(lead, state.lead), palm);
  const doubtful = toStandard(ctx.range, add(NOWHERE, own, doubtOf(own, input.toThumb, dt)));
  const speed = Math.hypot(filter.speed.x, filter.speed.y);
  // Vừa được đi lại thì tăng tốc từ đầu: tay đang vung mà đổi thế thì con trỏ không vọt đi ngay khung hình đầu.
  const pace = isStale || state.isFrozen ? 0 : state.pace + (speed - state.pace) * (1 - Math.exp(-dt / PACE_SMOOTHING_S[speed < state.pace ? 'slower' : 'faster']));
  const motion: Motion = { t: input.t, dt, move, doubtful, byPalm: subtract(move, toStandard(ctx.range, own)), steady, palm, speed, pace, wasFrozen: state.isFrozen };
  const owed = input.missed ? add(base.owed, times(toStandard(ctx.range, input.missed), placementOf(ctx).scale)) : base.owed;
  // Vừa bỏ một khung hình mà ngón còn nhảy tiếp thì thường là ngón đang đổi thế: chờ thêm một khung hình, kẻo trả nợ xong lại phải quay về.
  const follow = state.hasSkipped && !input.isDragging ? 0 : input.follow;
  return { ...base, isFrozen: false, pace, ...followHand({ ...base, owed }, motion, { ...input, follow }, ctx) };
}
