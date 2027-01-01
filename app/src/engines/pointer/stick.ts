import { palmsBetween, type Point } from '../../shared/geometry';
import { oneEuro, type OneEuroState } from './oneEuro';

/** Bàn tay ở một khung hình lúc vòng đang mở. */
export interface StickInput {
  t: number;
  /** Đầu ngón trỏ và tâm bàn tay, trong khung hình đã lật gương. */
  tip: Point;
  center: Point;
  palm: Point;
  /** Khe giữa ngón cái và ngón trỏ. */
  gap: number;
  /** Độ duỗi của ngón giữa. */
  middle: number;
  /** Ngón đang chạm ngón cái. */
  isTouching: boolean;
}

/** Ngón trỏ làm cần gạt: lệch khỏi `neutral` về đâu là đang chỉ về đó. Cùng một chỗ của ngón luôn ra cùng một hướng, nhanh hay chậm cũng vậy. */
export interface StickState {
  t: number;
  filter: OneEuroState;
  /** Đầu ngón đang cách tâm bàn tay bao xa. */
  lead: Point;
  palm: Point;
  neutral: Point;
  /** Ngón đã lệch bao xa, theo lòng bàn tay. */
  pull: Point;
  /** Tay còn đang giơ lên tới chỗ thì giữa vòng đi theo ngón, muộn nhất tới lúc này. null là đã tới nơi. */
  landsBy: number | null;
  isFolded: boolean;
  /** Ngón đang đổi thế tới lúc này. Xong thì chỗ ngón lúc đó vẫn là hướng cũ. */
  foldsUntil: number;
  /** Ngón đang khép để bấm hay vừa bấm xong: hướng giữ nguyên tới lúc này. */
  holdsUntil: number;
  gaps: readonly { t: number; gap: number }[];
}

/** Chỉ để yên mà đầu ngón vẫn nhúc nhích mỗi khung hình tới 0,06 lòng bàn tay. Chậm thì lọc mạnh, đưa đi thì bám ngay. */
const FILTER = { cutoffHz: 1.2, beta: 6 };
const FIRST_DT_S = 1 / 30;
const MAX_DT_S = 0.1;
/** Model nhận lẫn ngón trỏ với ngón giữa thì đầu ngón nhảy xa hơn mức này so với bàn tay: bỏ khung hình đó, lâu quá `ms` thì tin chỗ mới. */
const LEAP = { palms: 0.25, palmsPerSecond: 4.5, ms: 200 };
const LANDING = { speed: 0.7, ms: 400 };
/** Gập ngón giữa để đổi sang chỉ một ngón thì đầu ngón trỏ cũng trôi theo 0,1 tới 0,25 lòng bàn tay trong chừng `ms`. */
const FOLD = { folded: 0.95, straight: 1.15, ms: 260 };
/** Khe hẹp đi `palms` trong `withinMs` là ngón đang khép để bấm: đầu ngón sắp lao xuống tới 0,7 lòng bàn tay mà không phải để chỉ. */
const CLOSING = { palms: 0.1, withinMs: 300, afterMs: 300 };
/** Cả bàn tay đi xa hơn mức này thì giữa vòng bị kéo theo, để quay lại không phải đi hết quãng. Ngắn hơn thì ngón vừa buông về đã thành chỉ sang phía đối diện. */
const LEASH_PALMS = 0.45;

const NOWHERE: Point = { x: 0, y: 0 };
const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
/** Quãng từ `from` tới `to`, theo lòng bàn tay. */
const between = (from: Point, to: Point, palm: Point): Point => ({ x: (to.x - from.x) / palm.x, y: (to.y - from.y) / palm.y });
/** Giữa vòng phải ở đâu để ngón đang ở `tip` là đang lệch `pull`. */
const neutralFor = (tip: Point, pull: Point, palm: Point): Point => ({ x: tip.x - pull.x * palm.x, y: tip.y - pull.y * palm.y });

export const startStick = ({ t, tip, center, palm, gap, middle }: StickInput): StickState => ({
  t, filter: oneEuro(null, tip, palm, FIRST_DT_S, FILTER.cutoffHz, FILTER.beta), lead: minus(tip, center), palm, neutral: tip, pull: NOWHERE,
  landsBy: t + LANDING.ms, isFolded: middle < FOLD.folded, foldsUntil: t, holdsUntil: t, gaps: [{ t, gap }],
});

export const isStickHeld = ({ t, foldsUntil, holdsUntil }: StickState): boolean => t < Math.max(foldsUntil, holdsUntil);

export function stepStick(was: StickState, { t, tip, center, palm, gap, middle, isTouching }: StickInput): StickState {
  const dt = Math.min(MAX_DT_S, Math.max(0.001, (t - was.t) / 1000));
  const lead = minus(tip, center);
  if (!isTouching && t - was.t < LEAP.ms && palmsBetween(was.lead, lead, palm) > LEAP.palms + LEAP.palmsPerSecond * dt) return was;
  const gaps = [...was.gaps.filter((p) => t - p.t <= CLOSING.withinMs), { t, gap }];
  const isClosing = Math.max(...gaps.map((p) => p.gap)) - gap >= CLOSING.palms;
  const isFolded = middle < (was.isFolded ? FOLD.straight : FOLD.folded);
  const filter = oneEuro(was.filter, tip, palm, dt, FILTER.cutoffHz, FILTER.beta);
  const next: StickState = {
    ...was, t, filter, lead, palm, gaps, isFolded,
    foldsUntil: isFolded && !was.isFolded ? t + FOLD.ms : was.foldsUntil,
    holdsUntil: isTouching ? t + CLOSING.afterMs : isClosing ? Math.max(was.holdsUntil, t + 1) : was.holdsUntil,
  };
  if (t < next.foldsUntil) return { ...next, landsBy: null, neutral: neutralFor(filter.value, was.pull, palm) };
  if (isStickHeld(next)) return next;
  const isLanding = was.landsBy !== null && t < was.landsBy && Math.hypot(filter.speed.x, filter.speed.y) > LANDING.speed;
  if (isLanding) return { ...next, neutral: filter.value };
  const far = between(was.neutral, filter.value, palm);
  const share = Math.min(1, LEASH_PALMS / Math.max(Math.hypot(far.x, far.y), LEASH_PALMS));
  const pull = { x: far.x * share, y: far.y * share };
  return { ...next, landsBy: null, pull, neutral: neutralFor(filter.value, pull, palm) };
}

/** Vòng vừa đóng mà ngón còn lệch về phía ô vừa chỉ: ngón sắp tự buông về `neutral`, lúc đó không phải là đưa con trỏ đi. */
export interface HomingState {
  neutral: Point;
  /** Ngón rời ngón cái từ lúc nào. */
  since: number;
  /** Từ lúc đó, ngón đã về gần `neutral` nhất tới đâu, theo lòng bàn tay. */
  nearest: number;
}

/** Nhấc ngón mất chừng `liftMs`, lúc đó đầu ngón đi đâu cũng chưa tính. Về cách giữa `arrived` lòng bàn tay là đã về, đi ra xa thêm `away` là muốn trỏ tiếp, quá `ms` thì thôi chờ. */
const HOMING = { liftMs: 250, arrived: 0.1, away: 0.08, ms: 1000 };

export const startHoming = ({ t, neutral, pull }: StickState): HomingState | null => (Math.hypot(pull.x, pull.y) > HOMING.arrived ? { neutral, since: t, nearest: Infinity } : null);

/** null là ngón đã về, hoặc đang được đưa đi thật: con trỏ lại theo ngón. */
export function stepHoming(was: HomingState, { t, tip, palm, isTouching }: Pick<StickInput, 't' | 'tip' | 'palm' | 'isTouching'>): HomingState | null {
  if (isTouching) return { ...was, since: t, nearest: Infinity };
  if (t - was.since < HOMING.liftMs) return was;
  const far = palmsBetween(was.neutral, tip, palm);
  const isDone = far <= HOMING.arrived || far > was.nearest + HOMING.away || t - was.since > HOMING.ms;
  return isDone ? null : { ...was, nearest: Math.min(was.nearest, far) };
}
