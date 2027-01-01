import { palmsBetween, type Point } from '../../shared/geometry';
import everyday from './everyday.json';
import type { GestureFrame } from './gesture';
import type { HandFeatures } from './landmarks';
import { averageShape, shapeGap, turnBetween, type HandShape } from './shape';
import { isOnFinger } from './touch';

/** Thế tay người dùng tự đặt, giơ yên một nhịp là ra một phím tắt. */
export interface Sign {
  id: string;
  /** Các lần giơ mẫu. Giống một lần là đủ. */
  takes: readonly HandShape[];
  /** Giữ tiếp thì làm lại đều đều, như giữ phím âm lượng. */
  repeats: boolean;
  /** Phải giơ yên bao lâu. Không có thì là SIGN_HOLD_MS. */
  holdMs?: number;
}

/** Ngưỡng đo bằng `node tooling/research/signs/measure.mjs`; số liệu ở knowledge/gesture.md. */
const MATCH = { gap: 0.26, turn: 55 };
/** Giơ yên chừng này mới nhận: đưa tay ngang qua thế đó thì không sao. */
export const SIGN_HOLD_MS = 500;
/** Giữ quá chừng này nữa thì mới bắt đầu làm lại, rồi cứ mỗi nhịp một lần. */
export const REPEAT = { afterMs: 700, everyMs: 200 };
/** Model hụt vài khung hình giữa chừng thì chưa tính là đã hạ tay. */
const DROPOUT_MS = 100;
const STILL_PALMS = 0.15;
/** Con trỏ đứng lại từ lúc này, để không trôi trong lúc chờ. */
const FREEZE_MS = 150;
const { four, ...older } = everyday;
const EVERYDAY: readonly HandShape[] = Object.values(everyday);
const EVERYDAY_BUT_FOUR: readonly HandShape[] = Object.values(older);
/** Trong đó, thế nào là một thao tác có sẵn mà người dùng đổi được việc. */
const BUILT_IN: readonly HandShape[] = [everyday.victory, everyday.touchMiddle, four];
/** Gần một thế thường ngày tới mức này thì lúc dùng sẽ lẫn. */
const EVERYDAY_GAP = 0.2;
/** Thế bốn ngón có sau khi nhiều người đã tự đặt cử chỉ: ai đã đặt đúng thế đó thì cử chỉ của họ vẫn chạy. */
const everydayBeside = (signs: readonly Sign[]) => (signs.some(({ takes }) => takes.some((take) => shapeGap(take, four) < EVERYDAY_GAP)) ? EVERYDAY_BUT_FOUR : EVERYDAY);

const nearest = (shapes: readonly HandShape[], shape: HandShape) => Math.min(...shapes.map((s) => shapeGap(s, shape)));

/** Thế tay này là mẫu nào. Gần một thế thường ngày hơn thì không là mẫu nào cả. */
export function signAt(signs: readonly Sign[], shape: HandShape): string | null {
  const near = signs.map((sign) => ({ id: sign.id, gap: Math.min(...sign.takes.filter((take) => turnBetween(take, shape) <= MATCH.turn).map((take) => shapeGap(take, shape))) }));
  const best = near.reduce((a, b) => (b.gap < a.gap ? b : a), { id: '', gap: Infinity });
  return best.gap <= MATCH.gap && best.gap < nearest(everydayBeside(signs), shape) ? best.id : null;
}

export interface SignState {
  /** Mẫu đang giơ, từ lúc `since`, quanh chỗ `origin`. */
  held: { id: string; since: number; seenAt: number; origin: Point; firedAt: number | null } | null;
}
export interface SignFrame { state: SignState; fired: string | null; held: string | null; isFrozen: boolean }
export const initialSigns = (): SignState => ({ held: null });
const NOTHING: SignFrame = { state: initialSigns(), fired: null, held: null, isFrozen: false };

/** Tay đang làm việc của chuột thì việc đó được ưu tiên. */
const isBusy = ({ state: { tracking, contact, victory, thumbing, splayed, hand } }: GestureFrame) =>
  tracking !== 'ready' || !hand?.isRaised || contact !== null || victory.isOn || thumbing.isOn || splayed.isOn;

function dueAt({ since, firedAt }: NonNullable<SignState['held']>, { repeats, holdMs = SIGN_HOLD_MS }: Sign): number {
  if (firedAt === null) return since + holdMs;
  return repeats ? Math.max(since + holdMs + REPEAT.afterMs, firedAt + REPEAT.everyMs) : Infinity;
}

/** Xét một khung hình. `shape` là null khi khung hình này không thấy tay. */
export function stepSigns({ held }: SignState, frame: GestureFrame, shape: HandShape | null, signs: readonly Sign[], t: number): SignFrame {
  if (signs.length === 0 || frame.isLost) return NOTHING;
  const { hand } = frame.state;
  const id = shape && hand && !isBusy(frame) ? signAt(signs, shape) : null;
  if (!id || !hand) return held && t - held.seenAt <= DROPOUT_MS ? { ...NOTHING, state: { held }, held: held.id, isFrozen: t - held.since >= FREEZE_MS } : NOTHING;

  // Đã ra lệnh rồi thì tay trôi đi đâu cũng vẫn là lần giơ đó, không bấm thêm lần nữa.
  const isSame = held?.id === id && (held.firedAt !== null || palmsBetween(held.origin, hand.center, hand.palm) <= STILL_PALMS);
  const now = isSame ? { ...held, seenAt: t } : { id, since: t, seenAt: t, origin: hand.center, firedAt: null };
  const isDue = t >= dueAt(now, signs.find((s) => s.id === id)!);
  return { state: { held: isDue ? { ...now, firedAt: t } : now }, fired: isDue ? id : null, held: id, isFrozen: t - now.since >= FREEZE_MS };
}

/** Lúc ghi mẫu: giơ yên một giây là xong một lần, ba lần là đủ. */
export const SAMPLE_HOLD_MS = 1000;
export const SAMPLE_TAKES = 3;
/** Lệch dưới mức này trong lúc giơ vẫn là một thế; đổi quá mức này đủ lâu là đã thả tay ra. */
const STEADY_GAP = 0.15;
const RELEASED_MS = 150;

/** Vì sao lần giơ vừa rồi không dùng được: giống một thế thường ngày, là một thao tác có sẵn, trùng một cử chỉ đã có, hay khác những lần giơ trước. */
export type SamplingProblem = 'everyday' | 'builtin' | 'taken' | 'different';
export interface Sampling {
  takes: readonly HandShape[];
  problem: SamplingProblem | null;
  /** Đang giơ yên. */
  hold: { since: number; origin: Point; shapes: readonly HandShape[] } | null;
  /** Thế vừa ghi hoặc vừa bị từ chối: phải thả ra rồi mới tính lần sau. */
  last: { shape: HandShape; seenAt: number } | null;
}
type SampledHand = Pick<HandFeatures, 'center' | 'palm' | 'gaps' | 'reaches'> & { shape: HandShape };
export const startSampling = (): Sampling => ({ takes: [], problem: null, hold: null, last: null });

function problemOf(shape: HandShape, hand: SampledHand, takes: readonly HandShape[], signs: readonly Sign[]): SamplingProblem | null {
  const gap = nearest(EVERYDAY, shape);
  if (gap < EVERYDAY_GAP) return gap === nearest(BUILT_IN, shape) ? 'builtin' : 'everyday';
  if (isOnFinger(hand)) return 'everyday';
  if (signAt(signs, shape)) return 'taken';
  return takes[0] && (shapeGap(takes[0], shape) > MATCH.gap || turnBetween(takes[0], shape) > MATCH.turn) ? 'different' : null;
}

/** `hand` là null khi không thấy tay. `signs` là những cử chỉ đã có. */
export function stepSampling(state: Sampling, hand: SampledHand | null, signs: readonly Sign[], t: number): Sampling {
  if (!hand) return { ...state, hold: null, last: null };
  const { shape, center, palm } = hand;
  if (state.last) {
    if (shapeGap(state.last.shape, shape) <= STEADY_GAP) return { ...state, hold: null, last: { ...state.last, seenAt: t } };
    if (t - state.last.seenAt < RELEASED_MS) return state;
  }
  const { hold } = state;
  const isSteady = hold !== null && shapeGap(hold.shapes[0]!, shape) <= STEADY_GAP && palmsBetween(hold.origin, center, palm) <= STILL_PALMS;
  if (!isSteady) return { ...state, last: null, hold: { since: t, origin: center, shapes: [shape] } };
  const shapes = [...hold.shapes, shape];
  if (t - hold.since < SAMPLE_HOLD_MS) return { ...state, last: null, hold: { ...hold, shapes } };
  const taken = averageShape(shapes);
  const problem = problemOf(taken, hand, state.takes, signs);
  return { takes: problem ? state.takes : [...state.takes, taken], problem, hold: null, last: { shape: taken, seenAt: t } };
}
