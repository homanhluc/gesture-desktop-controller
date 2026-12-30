import type { Point } from '../shared/geometry';
import type { HandFeatures } from './landmarks';

/** Độ dài đoạn quá khứ cần nhớ để lùi về trước một lần đổi thế ngón tay. */
export const TRAIL_MS = 450;

interface Past { t: number; pinch: number; reach: Point }

/** Điểm trên bàn tay mà con trỏ đi theo. `reach` và `lag` theo lòng bàn tay, trong hệ trục gắn với bàn tay. */
export interface ControlState {
  /** Từ khớp gốc ngón trỏ tới đầu ngón, đang được dùng để đặt con trỏ. */
  reach: Point;
  /** Phần `reach` còn lệch so với đầu ngón thật sau một lần ghìm. */
  lag: Point;
  past: readonly Past[];
}

export interface Grip {
  t: number;
  dt: number;
  /** 0..1: mức ghìm riêng cử động của ngón, khi đang khép để bấm hoặc đang chụm. */
  hold: number;
  /** Đúng khung hình nhận ra cú bấm. */
  isPress: boolean;
}

/** Ghìm nhầm thì trả lại phần lệch trong chừng này giây: con trỏ chỉ chậm một nhịp chứ không mất quãng. */
const RETURN_S = 0.05;
/** Khoảng cách hai ngón dao động chừng này giữa hai khung hình là nhiễu, chưa phải đang khép. */
const PINCH_NOISE = 0.02;

/** Khung hình ngay trước lúc hai ngón bắt đầu khép để bấm. */
export function beforeClosing<T extends { pinch: number }>(trail: readonly T[]): T | undefined {
  const pinches = trail.map((p) => p.pinch);
  const halfway = (Math.max(...pinches) + Math.min(...pinches)) / 2;
  let start = pinches.findLastIndex((p) => p >= halfway);
  while (start > 0 && pinches[start - 1]! - pinches[start]! > PINCH_NOISE) start -= 1;
  // Đầu ngón nhúc nhích trước khi khoảng cách hai ngón thay đổi thấy được, nên lùi thêm một khung hình.
  return trail[Math.max(0, start - 1)];
}

/** Trục dọc bàn tay, từ cổ tay tới các khớp gốc ngón. */
function axisOf({ wrist, knuckles, palm }: HandFeatures): Point {
  const [x, y] = [(knuckles.x - wrist.x) / palm.x, (knuckles.y - wrist.y) / palm.y];
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}

/**
 * Con trỏ đi theo đầu ngón trỏ. Khép ngón để bấm thì ngón bị ghìm nên không kéo con trỏ đi, còn xoay cổ tay hay di cả bàn tay
 * thì con trỏ vẫn đi như thường. Bấm thì phần ngón lùi về trước lúc khép, để lúc mở ngón ra con trỏ không trôi.
 */
export function trackControl(state: ControlState | null, hand: HandFeatures, { t, dt, hold, isPress }: Grip): { state: ControlState; control: Point } {
  const { tip, knuckle, palm, pinch } = hand;
  const axis = axisOf(hand);
  const [x, y] = [(tip.x - knuckle.x) / palm.x, (tip.y - knuckle.y) / palm.y];
  const actual = { x: x * axis.x + y * axis.y, y: y * axis.x - x * axis.y };
  const before = state && isPress ? (beforeClosing(state.past)?.reach ?? state.reach) : state?.reach;
  const kept = Math.exp(-dt / RETURN_S);
  const lagOn = (side: 'x' | 'y') => (state && before ? hold * (before[side] - actual[side]) + (1 - hold) * state.lag[side] * kept : 0);
  const lag = { x: lagOn('x'), y: lagOn('y') };
  const reach = { x: actual.x + lag.x, y: actual.y + lag.y };
  return {
    state: { reach, lag, past: [...(state?.past.filter((p) => t - p.t <= TRAIL_MS) ?? []), { t, pinch, reach }] },
    control: { x: knuckle.x + (reach.x * axis.x - reach.y * axis.y) * palm.x, y: knuckle.y + (reach.x * axis.y + reach.y * axis.x) * palm.y },
  };
}
