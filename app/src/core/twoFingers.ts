import { LIMITS } from '../shared/config';
import type { Point } from '../shared/geometry';
import type { HandFeatures } from './landmarks';

/**
 * Chạm hai ngón như trên touchpad: đang chỉ thì giơ ngón giữa lên cạnh ngón trỏ rồi gập lại ngay, tay không di.
 * Trên bản ghi thật, thế hai ngón do nhận nhầm kéo dài dưới 100 ms, còn cố ý thì từ 300 ms.
 */
const TAP = { minMs: 120, maxMs: LIMITS.tapMaxMs };
/** Di quá mức này (lòng bàn tay) là đang cuộn. Dùng chung với vùng chết của cuộn nên một lần giơ không thể vừa cuộn vừa bấm. */
export const SCROLL_DEAD_PALMS = 0.25;
/** Phải quay lại thế chỉ và giữ được một nhịp; lâu quá chưa quay lại thì bỏ, ví dụ hai ngón đang khép dần để chụm. */
const RETURN_MS = 200;
const SETTLE_MS = 80;
const SHAPE = { on: 0.55, off: 0.4 };

/** Một lần giơ hai ngón đang diễn ra, cùng khung bao quãng đầu ngón trỏ đã đi. */
export interface TwoFingers { since: number; lastSeen: number; min: Point; max: Point }

interface Input { hand: HandFeatures; t: number; isPointingShape: boolean; wasPointing: boolean }

/** Theo dõi một lần giơ hai ngón. Chỉ tính những lần bắt đầu từ thế chỉ, nên khép dần cả bàn tay không thành chạm. */
export function stepTap(state: TwoFingers | null, { hand, t, isPointingShape, wasPointing }: Input): { state: TwoFingers | null; isTap: boolean } {
  const isShown = hand.poses.Victory >= (state ? SHAPE.off : SHAPE.on);
  const { tip, palm } = hand;
  if (!state) return { state: isShown && wasPointing ? { since: t, lastSeen: t, min: tip, max: tip } : null, isTap: false };
  if (isShown) {
    const [min, max] = [{ x: Math.min(state.min.x, tip.x), y: Math.min(state.min.y, tip.y) }, { x: Math.max(state.max.x, tip.x), y: Math.max(state.max.y, tip.y) }];
    return { state: { ...state, lastSeen: t, min, max }, isTap: false };
  }
  const [elapsed, heldMs] = [t - state.lastSeen, state.lastSeen - state.since];
  if (elapsed > RETURN_MS || heldMs < TAP.minMs) return { state: null, isTap: false };
  if (elapsed < SETTLE_MS || !isPointingShape) return { state, isTap: false };
  const travel = Math.hypot((state.max.x - state.min.x) / palm.x, (state.max.y - state.min.y) / palm.y);
  return { state: null, isTap: heldMs <= TAP.maxMs && travel <= SCROLL_DEAD_PALMS };
}
