import type { Point } from '../../shared/geometry';
import { SLOT_DEGREES, SLOTS, slotAngle } from '../../shared/wheel';

/** Vòng đang mở, dùng như vòng đổi súng trong game: chỉ về ô nào thì ô đó sáng và sáng luôn, buông ngón về cũng không tắt; bấm một cái là lấy. */
export interface Wheel {
  openedAt: number;
  /** Ô đang sáng. null là chưa chỉ vào đâu, hoặc đang chỉ vào ô trống. */
  lit: number | null;
  /** Ô đó sáng từ lúc nào, và ô gần nhất trước nó đã sáng đủ lâu để mắt kịp thấy. */
  litAt: number;
  seen: number | null;
  /** Lần cuối đổi ô hay chạm ngón. */
  usedAt: number;
  /** Tay đã nắm nghỉ hay buông xuống từ lúc nào. */
  restsSince: number | null;
}

export interface WheelInput {
  t: number;
  /** Ngón đang chỉ về đâu tính từ giữa vòng, theo lòng bàn tay. null là ngón đang khép để bấm hay vừa bấm xong: ô sáng giữ nguyên. */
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
/**
 * Ô mới sáng chưa được chừng này thì mắt chưa kịp thấy, nên không ai bấm vì nó. Chụm ngón kéo đầu ngón xuống 0,2 tới 0,4 lòng bàn tay trước cả lúc chạm, đủ để sáng nhầm sang ô bên dưới:
 * 77 cú bấm thật thì 7 cú bị đổi ô kiểu đó, đổi từ 68 tới 206 ms trước lúc chạm. Dài hơn thì người sửa hướng xong bấm luôn lại bị trả về ô cũ. Đo bằng `tooling/research/cues/ring.mjs`.
 */
const SEEN_MS = 250;
/** Để đó không làm gì thì vòng tự đóng, vì trong lúc nó mở thì con trỏ thật đứng yên. */
const IDLE_MS = 8000;

export const openedWheel = (t: number): Wheel => ({ openedAt: t, lit: null, litAt: t, seen: null, usedAt: t, restsSince: null });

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

/** Ngón vừa chạm: trả ô sáng về ô mà người dùng đã thấy lúc quyết định bấm. */
const aimed = (wheel: Wheel, pressedSince: number | null): Wheel =>
  (pressedSince === null || wheel.seen === null || pressedSince - wheel.litAt >= SEEN_MS ? wheel : { ...wheel, lit: wheel.seen, litAt: pressedSince - SEEN_MS });

/** Một khung hình của vòng đang mở. */
export function stepWheel(wheel: Wheel, { t, pull, isClicked, pressedSince, isFist, isLowered, slots }: WheelInput): WheelStep {
  const was = aimed(wheel, pressedSince);
  const holdMs = was.lit === null ? null : slots[was.lit]!;
  if (holdMs === 0 && isClicked) return { wheel: null, picked: was.lit };
  if (holdMs && pressedSince !== null && t - pressedSince >= holdMs) return { wheel: null, picked: was.lit };
  const restsSince = isFist || isLowered ? (was.restsSince ?? t) : null;
  const isLeaving = restsSince !== null && t - restsSince >= LEAVE_MS[isLowered ? 'lowered' : 'fist'];
  const lit = pull && restsSince === null ? litBy(pull, was.lit, slots) : was.lit;
  const usedAt = lit !== was.lit || pressedSince !== null ? t : was.usedAt;
  // Đã sang ô trống thì quên ô trước: bấm ở chỗ trống phải là không làm gì.
  const change = lit === was.lit ? {} : { litAt: t, seen: lit === null ? null : t - was.litAt >= SEEN_MS ? was.lit : was.seen };
  return { wheel: isLeaving || t - usedAt >= IDLE_MS ? null : { ...was, lit, ...change, usedAt, restsSince }, picked: null };
}
