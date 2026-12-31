/**
 * Chống khuỷu tay thì cẳng tay chỉ ngả tới lui được: trong hình bàn tay gần như không lên xuống, nhưng to ra khi tới gần và nhỏ lại khi ngả ra sau.
 * Phần này đổi cỡ bàn tay thành quãng lên xuống, cộng vào chỗ bàn tay. Chỉ bật khi lúc hiệu chỉnh người dùng đã làm vậy (`range.lean`).
 * Cỡ tính bằng logarit: to lên bao nhiêu phần thì ở gần hay xa camera cũng như nhau.
 */
export interface LeanState {
  /** Lần cuối thấy tay. */
  t: number;
  /** Cỡ lòng bàn tay đã làm mượt. null khi chưa thấy tay. */
  size: number | null;
  /** Cỡ ứng với lúc chưa ngả. */
  from: number;
  /** Đã ngả bao nhiêu, sau vùng chết. */
  steady: number;
  slack: number;
  /** Lòng bàn tay lúc đặt tay. Nhân với cỡ của từng khung hình thì cỡ nhảy vì khép ngón vẫn lọt vào con trỏ. */
  unit: number;
}
export const initialLean = (): LeanState => ({ t: 0, size: null, from: 0, steady: 0, slack: 0, unit: 0 });

/** Cỡ tay đổi `e` lần thì tính là đi chừng này lòng bàn tay. Người dùng ngả hết tầm quen tay làm cỡ đổi 1,3 lần, tức khoảng 1,1 lòng bàn tay. */
export const LEAN_PALMS = 4;
/** Cỡ tay rung gấp hơn hai lần chỗ bàn tay, nên phải làm mượt thêm. */
const SMOOTHING_S = 0.1;
/** Vắng tay lâu hơn mức này thì con trỏ cũng quên chỗ đặt tay. */
const FORGET_MS = 2500;
/**
 * Cỡ đổi chưa quá chừng này thì chưa phải ngả. `aiming` nuốt rung lúc tay yên. `pressed` rộng hơn nhiều, vì đang nhấn mà cỡ tay tự đổi tới 0,08 thì
 * sẽ thành kéo nhầm. `tapping`: khép và mở ngón làm cỡ nhảy, nên không tính gì cả.
 */
export const LEAN_SLACK = { aiming: 0.03, pressed: 0.1, tapping: Infinity };
/** Bấm hay thả xong chừng này thì ngón mới mở hết. */
export const LEAN_HOLD_MS = 300;

/** `palm` là lòng bàn tay theo chiều cao khung hình, `slack` là một mức trong `LEAN_SLACK`. */
export function stepLean(state: LeanState, palm: number, t: number, slack: number): LeanState {
  const raw = Math.log(palm);
  if (state.size === null || t - state.t > FORGET_MS) return { t, size: raw, from: raw, steady: 0, slack, unit: palm };
  const size = state.size + (raw - state.size) * (1 - Math.exp(-(t - state.t) / 1000 / SMOOTHING_S));
  // Đổi vùng chết thì tính lại từ chỗ đang đứng, để con trỏ không nhảy.
  if (slack !== state.slack || slack === Infinity) return { ...state, t, size, from: size - state.steady, slack };
  const away = size - state.from - state.steady;
  return { ...state, t, size, steady: state.steady + Math.sign(away) * Math.max(0, Math.abs(away) - slack), slack };
}
