import type { Point } from '../../shared/geometry';
import { SLOT_DEGREES, SLOTS, slotAngle } from '../../shared/wheel';

/** Vòng đang mở, dùng như vòng đổi súng trong game: chỉ về ô nào thì ô đó sáng và sáng luôn, buông ngón về cũng không tắt; bấm một cái là lấy. */
export interface Wheel {
  openedAt: number;
  /** Ô đang sáng. null là chưa chỉ vào đâu, hoặc đang chỉ vào ô trống. */
  lit: number | null;
  /** Lần cuối đổi ô hay chạm ngón. */
  usedAt: number;
  /** Tay đã nắm nghỉ hay buông xuống từ lúc nào. */
  restsSince: number | null;
}

export interface WheelInput {
  t: number;
  /** Ngón đang chỉ về đâu tính từ giữa vòng, theo lòng bàn tay. null là ngón đang khép để bấm hay đang đổi thế: ô sáng giữ nguyên. */
  pull: Point | null;
  /** Vừa thành một cú bấm: chạm nhanh rồi nhấc lên, hoặc đã giữ đủ lâu. */
  isClicked: boolean;
  /** Ngón đang chạm ngón cái từ lúc nào. */
  pressedSince: number | null;
  /** Nắm tay nghỉ. */
  isFist: boolean;
  /** Bàn tay buông thõng, không còn dựng lên. */
  isLowered: boolean;
  /** Phải giữ cú chạm bao lâu mới lấy được từng ô: 0 là bấm là lấy, null là ô trống. */
  slots: readonly (number | null)[];
}

/** `wheel` null là vòng vừa đóng: lấy ô `picked`, hoặc thôi nếu `picked` cũng null. */
export interface WheelStep { wheel: Wheel | null; picked: number | null }

/**
 * Lệch từ `palms` lòng bàn tay là đã chỉ. Sang ô khác thì phải vượt ranh giới thêm `crossing`, tính theo quãng chứ không theo góc: ngón còn gần giữa vòng thì nhiễu làm góc lệch nhiều hơn.
 * Cùng bộ lọc ở `pointer/stick.ts`, hai mức này giảm số lần ô sáng nháy qua nháy lại trên bản ghi thật từ 169 xuống 8. Đo bằng `tooling/research/cues/wheel.mjs`.
 */
export const LIT = { palms: 0.15, crossing: 0.05 };
/** Buông tay xuống lâu chừng này là thôi. Nắm tay thì chờ lâu hơn, vì từ bốn ngón đổi sang chỉ một ngón có lúc cả bàn tay co lại. */
const LEAVE_MS = { lowered: 300, fist: 800 };
/** Để đó không làm gì thì vòng tự đóng, vì trong lúc nó mở thì con trỏ thật đứng yên. */
const IDLE_MS = 8000;

export const openedWheel = (t: number): Wheel => ({ openedAt: t, lit: null, usedAt: t, restsSince: null });

function litBy({ x, y }: Point, was: number | null, slots: WheelInput['slots']): number | null {
  const length = Math.hypot(x, y);
  if (length < LIT.palms) return was;
  const degrees = (Math.atan2(y, x) * 180) / Math.PI;
  const offBy = (slot: number) => Math.abs((((degrees - slotAngle(slot)) % 360) + 540) % 360 - 180);
  if (was !== null) {
    const past = offBy(was) - SLOT_DEGREES / 2;
    if (past < 90 && length * Math.sin((past * Math.PI) / 180) < LIT.crossing) return was;
  }
  const nearest = SLOTS.reduce((a, b) => (offBy(b) < offBy(a) ? b : a));
  return (slots[nearest] ?? null) === null ? null : nearest;
}

/** Một khung hình của vòng đang mở. */
export function stepWheel(was: Wheel, { t, pull, isClicked, pressedSince, isFist, isLowered, slots }: WheelInput): WheelStep {
  const holdMs = was.lit === null ? null : slots[was.lit]!;
  if (holdMs === 0 && isClicked) return { wheel: null, picked: was.lit };
  if (holdMs && pressedSince !== null && t - pressedSince >= holdMs) return { wheel: null, picked: was.lit };
  const restsSince = isFist || isLowered ? (was.restsSince ?? t) : null;
  const isLeaving = restsSince !== null && t - restsSince >= LEAVE_MS[isLowered ? 'lowered' : 'fist'];
  const lit = pull && restsSince === null ? litBy(pull, was.lit, slots) : was.lit;
  const usedAt = lit !== was.lit || pressedSince !== null ? t : was.usedAt;
  return { wheel: isLeaving || t - usedAt >= IDLE_MS ? null : { ...was, lit, usedAt, restsSince }, picked: null };
}
