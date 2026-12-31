import { isUsableRange, type Range } from '../../shared/config';
import { clamp, distance, type Point } from '../../shared/geometry';
import { LEAN_PALMS } from './lean';
import { shareOf } from './range';

/** Các bước hiệu chỉnh: tay nghỉ, rồi đưa tay về bốn phía tới chỗ còn dễ chịu. */
export const CALIBRATION_STEPS = ['rest', 'left', 'right', 'up', 'down'] as const;
export type CalibrationStep = (typeof CALIBRATION_STEPS)[number];
/** Vì sao chỗ tay đang giữ yên chưa ghi được: chưa đủ xa, hoặc không theo hướng được yêu cầu. */
export type CalibrationProblem = 'tooClose' | 'wrongWay';

/** Chỗ tay đang ở và cỡ lòng bàn tay, trong khung hình đã lật gương. */
export interface HandAt { control: Point; palm: Point }
/** Một chỗ so với chỗ nghỉ, theo lòng bàn tay. `size` là logarit của việc bàn tay to lên mấy lần. */
interface Place extends Point { size: number }
/** Quãng thời gian tay đứng yên quanh `anchor`. */
interface Still { since: number; anchor: HandAt; recent: readonly (HandAt & { t: number })[] }

export interface CalibrationState {
  rest: HandAt | null;
  /** Các chỗ đã ghi, tính từ chỗ nghỉ, theo lòng bàn tay. */
  reached: Partial<Record<CalibrationStep, Place>>;
  /** Người dùng ngả cẳng tay thay vì nâng tay: thấy ở bước lên, rồi áp dụng cho mọi chỗ. 0 là không ngả. */
  lean: number;
  still: Still | null;
  /** Tay đang ở đâu, cùng thước đo với `reached`. */
  hand: Point | null;
  progress: number;
  problem: CalibrationProblem | null;
  /** Có khi đã đo xong. */
  range: Range | null;
}

const STILL_PALMS = 0.1;
/** Giữ tay yên mà cỡ đo được vẫn đổi tới chừng này, còn ngả tay thì từ 0,2. Chặt hơn thì ba lần hiệu chỉnh thật kẹt ngay bước đầu. */
const STILL_SIZE = 0.12;
const HOLD_MS = 800;
/** Bước đầu cho thời gian đọc lời hướng dẫn và đặt tay lại: lúc bấm nút hiệu chỉnh tay thường đang giữ yên ở chỗ khác. */
const REST_HOLD_MS = 2500;
/** Chưa rời chỗ cũ quá mức này thì người dùng còn đang đọc lời hướng dẫn, chưa phải đang làm bước mới. */
const LEAVE_PALMS = 0.15;
/** Đứng mãi ở chỗ cũ quá chừng này thì mới nhắc. */
const REMIND_MS = 3000;
/** Ngón đã duỗi thẳng lên từ lúc nghỉ thì không lên thêm được. Nhắc rồi mà vẫn ở yên tới chừng này thì chỗ nghỉ chính là chỗ cao nhất, không bắt nâng cả tay. */
const AT_TOP_MS = 6000;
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

export const startCalibration = (): CalibrationState => ({ rest: null, reached: {}, lean: 0, still: null, hand: null, progress: 0, problem: null, range: null });
export const calibrationStep = ({ reached }: CalibrationState): CalibrationStep | null => CALIBRATION_STEPS.find((step) => !reached[step]) ?? null;

const offset = (from: HandAt, to: HandAt): Place => ({ x: (to.control.x - from.control.x) / to.palm.x, y: (to.control.y - from.control.y) / to.palm.y, size: Math.log(to.palm.y / from.palm.y) });
const leaned = (p: Place, lean: number): Place => ({ ...p, y: p.y + lean * p.size });
/** Ở bước lên, tay đang được nâng hay đang ngả. Nâng tay cũng làm cỡ đổi chút ít, nên ngả phải lấn át hẳn. */
function leanAt(step: CalibrationStep, known: number, { y, size }: Place): number {
  if (step !== 'up') return known;
  return LEAN_PALMS * Math.abs(size) > Math.max(LEAVE_PALMS, 2 * -y) ? -Math.sign(size) * LEAN_PALMS : 0;
}
const median = (values: readonly number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
const middle = (hands: readonly HandAt[]): HandAt => {
  const point = (of: (h: HandAt) => Point): Point => ({ x: median(hands.map((h) => of(h).x)), y: median(hands.map((h) => of(h).y)) });
  return { control: point((h) => h.control), palm: point((h) => h.palm) };
};

/** Ngả tay thì chỗ bàn tay gần như không đổi, nên phải xem cả cỡ. */
const isAway = ({ x, y, size }: Place) => Math.hypot(x, y) > STILL_PALMS || Math.abs(size) > STILL_SIZE;

function stay(still: Still | null, hand: HandAt, t: number): Still {
  const now = { ...hand, t };
  if (!still || isAway(offset(still.anchor, hand))) return { since: t, anchor: hand, recent: [now] };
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

function fitRange({ left, right, up, down }: Record<CalibrationStep, Point>, lean: number): Range {
  const full = { right: { x: right.x - left.x, y: right.y - left.y }, down: { x: down.x - up.x, y: down.y - up.y } };
  const shrink = (p: Point): Point => ({ x: p.x * EASE, y: p.y * EASE });
  const ease = (share: number) => clamp(0.5 + (share - 0.5) / EASE, 0, 1);
  return { right: shrink(full.right), down: shrink(full.down), rest: { x: ease(-shareOf(full, left).x), y: ease(-shareOf(full, up).y) }, ...(lean !== 0 && { lean }) };
}

/** Ghi chỗ tay đang giữ yên cho bước đang làm. Chỗ đó chưa dùng được thì chỉ nhắc: tay đi tiếp là đo tiếp, không phải làm lại từ đầu. */
function record(state: CalibrationState, step: CalibrationStep, still: Still): CalibrationState {
  const held = middle(still.recent);
  const rest = state.rest ?? held;
  const place = offset(rest, held);
  const lean = leanAt(step, state.lean, place);
  const at = leaned(place, lean);
  // Vừa biết là ngả tay thì tính lại cả những chỗ đã ghi, để mọi chỗ cùng một thước đo.
  const before = Object.fromEntries(Object.entries(state.reached).map(([name, p]) => [name, leaned(p, lean - state.lean)]));
  const reached = { ...before, [step]: at };
  const range = step === 'down' ? fitRange(reached as Record<CalibrationStep, Place>, lean) : null;
  const problem = problemAt(step, before, at) ?? (range && !isUsableRange(range) ? 'wrongWay' : null);
  if (problem) return { ...state, still, hand: at, progress: 0, problem };
  return { rest, reached, lean, still: null, hand: at, progress: 0, problem: null, range };
}

/** Nhận chỗ tay mỗi khung hình, null khi không thấy tay hoặc tay chưa ở thế dẫn con trỏ. */
export function stepCalibration(state: CalibrationState, hand: HandAt | null, t: number): CalibrationState {
  const step = calibrationStep(state);
  if (!step) return state;
  if (!hand) return { ...state, still: null, hand: null, progress: 0, problem: null };
  const still = stay(state.still, hand, t);
  const place = state.rest ? offset(state.rest, hand) : { x: 0, y: 0, size: 0 };
  const at = leaned(place, leanAt(step, state.lean, place));
  const held = t - still.since;
  const previous = Object.values(state.reached).at(-1);
  if (step === 'up' && held >= AT_TOP_MS && Math.hypot(at.x, at.y) < LEAVE_PALMS) return { ...state, reached: { ...state.reached, up: at }, still: null, hand: at, progress: 0, problem: null };
  const isWaiting = previous !== undefined && Math.min(distance(at, previous), Math.hypot(at.x, at.y)) < LEAVE_PALMS;
  if (isWaiting) return { ...state, still, hand: at, progress: 0, problem: held >= REMIND_MS ? 'tooClose' : null };
  const progress = held / (step === 'rest' ? REST_HOLD_MS : HOLD_MS);
  return progress < 1 ? { ...state, still, hand: at, progress, problem: null } : record(state, step, still);
}
