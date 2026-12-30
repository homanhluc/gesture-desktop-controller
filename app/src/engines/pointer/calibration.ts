import { isUsableRange } from '../../shared/config';
import { clamp, distance, type Point } from '../../shared/geometry';
import { shareOf, type Range } from './range';

/** Các bước hiệu chỉnh: tay nghỉ, rồi đưa tay về bốn phía tới chỗ còn dễ chịu. */
export const CALIBRATION_STEPS = ['rest', 'left', 'right', 'up', 'down'] as const;
export type CalibrationStep = (typeof CALIBRATION_STEPS)[number];
/** Vì sao chỗ tay đang giữ yên chưa ghi được: chưa đủ xa, hoặc không theo hướng được yêu cầu. */
export type CalibrationProblem = 'tooClose' | 'wrongWay';

/** Chỗ tay đang ở và cỡ lòng bàn tay, trong khung hình đã lật gương. */
export interface HandAt { control: Point; palm: Point }
/** Quãng thời gian tay đứng yên quanh `anchor`. */
interface Still { since: number; anchor: HandAt; recent: readonly (HandAt & { t: number })[] }

export interface CalibrationState {
  rest: HandAt | null;
  /** Các chỗ đã ghi, tính từ chỗ nghỉ, theo lòng bàn tay. */
  reached: Partial<Record<CalibrationStep, Point>>;
  still: Still | null;
  /** Tay đang ở đâu, cùng thước đo với `reached`. */
  hand: Point | null;
  progress: number;
  problem: CalibrationProblem | null;
  /** Có khi đã đo xong. */
  range: Range | null;
}

const STILL_PALMS = 0.1;
const HOLD_MS = 800;
/** Bước đầu cho thời gian đọc lời hướng dẫn và đặt tay lại: lúc bấm nút hiệu chỉnh tay thường đang giữ yên ở chỗ khác. */
const REST_HOLD_MS = 2500;
/** Chưa rời chỗ cũ quá mức này thì người dùng còn đang đọc lời hướng dẫn, chưa phải đang làm bước mới. */
const LEAVE_PALMS = 0.15;
/** Đứng mãi ở chỗ cũ quá chừng này thì mới nhắc. */
const REMIND_MS = 3000;
/** Hướng đi lệch hướng được yêu cầu tối đa 50°: cổ tay xoay theo vòng cung chứ không đi thẳng. */
const MIN_ALIGNMENT = Math.cos((50 * Math.PI) / 180);
const AIM: Readonly<Record<Exclude<CalibrationStep, 'rest'>, { from: CalibrationStep; towards: Point; least: number }>> = {
  left: { from: 'rest', towards: { x: -1, y: 0 }, least: LEAVE_PALMS },
  right: { from: 'left', towards: { x: 1, y: 0 }, least: 0.5 },
  up: { from: 'rest', towards: { x: 0, y: -1 }, least: LEAVE_PALMS },
  down: { from: 'up', towards: { x: 0, y: 1 }, least: 0.3 },
};
/** Con trỏ tới mép màn hình sớm hơn chỗ tay đã với tới, nên dùng hằng ngày không bao giờ phải đi hết tầm. */
const EASE = 0.9;

export const startCalibration = (): CalibrationState => ({ rest: null, reached: {}, still: null, hand: null, progress: 0, problem: null, range: null });
export const calibrationStep = ({ reached }: CalibrationState): CalibrationStep | null => CALIBRATION_STEPS.find((step) => !reached[step]) ?? null;

const offset = (from: HandAt, to: HandAt): Point => ({ x: (to.control.x - from.control.x) / to.palm.x, y: (to.control.y - from.control.y) / to.palm.y });
const median = (values: readonly number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
const middle = (hands: readonly HandAt[]): HandAt => {
  const point = (of: (h: HandAt) => Point): Point => ({ x: median(hands.map((h) => of(h).x)), y: median(hands.map((h) => of(h).y)) });
  return { control: point((h) => h.control), palm: point((h) => h.palm) };
};

function stay(still: Still | null, hand: HandAt, t: number): Still {
  const now = { ...hand, t };
  if (!still || Math.hypot(...Object.values(offset(still.anchor, hand))) > STILL_PALMS) return { since: t, anchor: hand, recent: [now] };
  return { ...still, recent: [...still.recent.filter((p) => t - p.t < HOLD_MS), now] };
}

function problemAt(step: CalibrationStep, reached: CalibrationState['reached'], at: Point): CalibrationProblem | null {
  if (step === 'rest') return null;
  const { from, towards, least } = AIM[step];
  const start = reached[from]!;
  const length = distance(at, start);
  if (length < least) return 'tooClose';
  return (at.x - start.x) * towards.x + (at.y - start.y) * towards.y < length * MIN_ALIGNMENT ? 'wrongWay' : null;
}

function fitRange({ left, right, up, down }: Record<CalibrationStep, Point>): Range {
  const full = { right: { x: right.x - left.x, y: right.y - left.y }, down: { x: down.x - up.x, y: down.y - up.y } };
  const shrink = (p: Point): Point => ({ x: p.x * EASE, y: p.y * EASE });
  const ease = (share: number) => clamp(0.5 + (share - 0.5) / EASE, 0, 1);
  return { right: shrink(full.right), down: shrink(full.down), rest: { x: ease(-shareOf(full, left).x), y: ease(-shareOf(full, up).y) } };
}

/** Ghi chỗ tay đang giữ yên cho bước đang làm. Chỗ đó chưa dùng được thì chỉ nhắc: tay đi tiếp là đo tiếp, không phải làm lại từ đầu. */
function record(state: CalibrationState, step: CalibrationStep, still: Still): CalibrationState {
  const held = middle(still.recent);
  const rest = state.rest ?? held;
  const at = offset(rest, held);
  const reached = { ...state.reached, [step]: at };
  const range = step === 'down' ? fitRange(reached as Record<CalibrationStep, Point>) : null;
  const problem = problemAt(step, state.reached, at) ?? (range && !isUsableRange(range) ? 'wrongWay' : null);
  if (problem) return { ...state, still, hand: at, progress: 0, problem };
  return { rest, reached, still: null, hand: at, progress: 0, problem: null, range };
}

/** Nhận chỗ tay mỗi khung hình, null khi không thấy tay hoặc tay chưa ở thế dẫn con trỏ. */
export function stepCalibration(state: CalibrationState, hand: HandAt | null, t: number): CalibrationState {
  const step = calibrationStep(state);
  if (!step) return state;
  if (!hand) return { ...state, still: null, hand: null, progress: 0, problem: null };
  const still = stay(state.still, hand, t);
  const at = state.rest ? offset(state.rest, hand) : { x: 0, y: 0 };
  const held = t - still.since;
  const previous = Object.values(state.reached).at(-1);
  const isWaiting = previous !== undefined && Math.min(distance(at, previous), Math.hypot(at.x, at.y)) < LEAVE_PALMS;
  if (isWaiting) return { ...state, still, hand: at, progress: 0, problem: held >= REMIND_MS ? 'tooClose' : null };
  const progress = held / (step === 'rest' ? REST_HOLD_MS : HOLD_MS);
  return progress < 1 ? { ...state, still, hand: at, progress, problem: null } : record(state, step, still);
}
