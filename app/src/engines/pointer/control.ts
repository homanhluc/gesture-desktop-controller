import type { Point } from '../../shared/geometry';
import type { PointerPoint } from '../../shared/points';
import type { Fingers, GestureFrame, HandFeatures } from '../gesture';

/** Độ dài đoạn quá khứ cần nhớ để lùi về trước một lần đổi thế ngón tay. */
export const TRAIL_MS = 450;

interface Past { t: number; signals: Fingers; reach: Point }

/** Điểm trên bàn tay mà con trỏ đi theo. `reach` và `lag` theo lòng bàn tay, trong hệ trục gắn với bàn tay. */
export interface ControlState {
  /** Chỗ điều khiển con trỏ, trong khung hình đã lật gương. */
  at: Point;
  /** Từ giữa các khớp gốc ngón tới điểm được theo, đang được dùng để đặt con trỏ. */
  reach: Point;
  /** Phần `reach` còn lệch so với vị trí thật sau một lần ghìm. */
  lag: Point;
  past: readonly Past[];
}

/** Ghìm nhầm thì trả lại phần lệch trong chừng này giây: con trỏ chỉ chậm một nhịp chứ không mất quãng. */
const RETURN_S = 0.05;
const DT_S = { min: 0.001, max: 0.1 };
/**
 * Dẫn bằng đầu ngón cái: nó tham gia mọi cú chạm, nên nó tự co duỗi khi bàn tay đứng yên gần như luôn là để chạm chứ không phải để di chuột.
 * Vì vậy con trỏ theo cả bàn tay như thể ngón cái gắn cứng vào đó. Phần ngón cái lệch đi chỉ được trả lại dần theo quãng bàn
 * tay đi (`palms`), nên lúc ngắm và bấm con trỏ đứng yên, còn di xa thì vẫn tới đúng chỗ. Đi chậm hơn `still` lòng bàn tay mỗi
 * giây là rung, chưa phải đi.
 */
const FLEX = { palms: 0.25, still: 0.4 };
/** Tín hiệu của ngón dao động chừng này giữa hai khung hình là nhiễu, chưa phải đang ra hiệu. */
const NOISE = 0.02;

/** Khung hình ngay trước lúc ngón đó bắt đầu ra hiệu. */
export function beforeStart<T extends { signals: Fingers }>(trail: readonly T[], finger: number): T | undefined {
  const signals = trail.map((p) => p.signals[finger]!);
  const halfway = (Math.max(...signals) + Math.min(...signals)) / 2;
  let start = signals.findLastIndex((signal) => signal >= halfway);
  while (start > 0 && signals[start - 1]! - signals[start]! > NOISE) start -= 1;
  // Bàn tay nhúc nhích trước khi tín hiệu của ngón thay đổi thấy được, nên lùi thêm một khung hình.
  return trail[Math.max(0, start - 1)];
}

const palmsBetween = (a: Point, b: Point, palm: Point) => Math.hypot((a.x - b.x) / palm.x, (a.y - b.y) / palm.y);

/** Trục dọc bàn tay, từ cổ tay tới các khớp gốc ngón. */
function axisOf({ wrist, knuckles, palm }: HandFeatures): Point {
  const [x, y] = [(knuckles.x - wrist.x) / palm.x, (knuckles.y - wrist.y) / palm.y];
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}

/**
 * Chỗ điều khiển con trỏ ở khung hình này, null khi đã mất tay. Ngón ra hiệu thì điểm được theo bị ghìm lại nên không kéo con trỏ
 * đi, còn xoay cổ tay hay di cả bàn tay thì con trỏ vẫn đi như thường. Ra hiệu rồi thì phần ngón lùi về trước lúc đó, để lúc ngón
 * trở lại con trỏ không trôi. `isGripping`: ngón đang ra hiệu, hoặc vừa thôi và còn đang trở lại.
 */
export function trackControl(last: ControlState | null, frame: GestureFrame, point: PointerPoint, isGripping: boolean): ControlState | null {
  const { hand, t, lastSeen, isPointing } = frame.state;
  if (!hand || frame.isLost) return null;
  // Model bỏ sót một khung hình: coi như tay chưa đi đâu.
  if (lastSeen !== t) return last;
  const state = isPointing || isGripping || frame.starting > 0 ? last : null;
  const { points: { [point]: target }, knuckles, palm } = hand;
  const axis = axisOf(hand);
  const place = (reach: Point): Point => ({ x: knuckles.x + (reach.x * axis.x - reach.y * axis.y) * palm.x, y: knuckles.y + (reach.x * axis.y + reach.y * axis.x) * palm.y });
  const [x, y] = [(target.x - knuckles.x) / palm.x, (target.y - knuckles.y) / palm.y];
  const actual = { x: x * axis.x + y * axis.y, y: y * axis.x - x * axis.y };
  const seconds = Math.min(DT_S.max, Math.max(DT_S.min, (t - (state?.past.at(-1)?.t ?? t)) / 1000));
  const before = state && frame.started !== null ? (beforeStart(state.past, frame.started)?.reach ?? state.reach) : state?.reach;
  const flexed = state && point === 'thumb' ? Math.exp(-Math.max(0, palmsBetween(place(state.reach), state.at, palm) - FLEX.still * seconds) / FLEX.palms) : 0;
  const hold = isGripping ? 1 : Math.max(frame.starting, flexed);
  const kept = Math.exp(-seconds / RETURN_S);
  const lagOn = (side: 'x' | 'y') => (state && before ? hold * (before[side] - actual[side]) + (1 - hold) * state.lag[side] * kept : 0);
  const lag = { x: lagOn('x'), y: lagOn('y') };
  const reach = { x: actual.x + lag.x, y: actual.y + lag.y };
  return { at: place(reach), reach, lag, past: [...(state?.past.filter((p) => t - p.t <= TRAIL_MS) ?? []), { t, signals: frame.signals, reach }] };
}
