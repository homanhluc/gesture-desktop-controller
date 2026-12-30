import type { Config } from '../../shared/config';
import { distance, palmsBetween } from '../../shared/geometry';
import type { Touch } from '../../shared/gestures';
import { extractFeatures, type HandFeatures, type HandSample } from './landmarks';
import { isOpen, isRushing, touching, touchOf, type Finger, type HandTrace } from './touch';

interface Contact { finger: Finger; touch: Touch; since: number }

export interface GestureState {
  tracking: 'none' | 'recovering' | 'ready';
  t: number;
  since: number;
  /** Khung hình gần nhất còn thấy tay. */
  lastSeen: number;
  hand: HandFeatures | null;
  trail: readonly HandTrace[];
  /** Cú chạm đang diễn ra. */
  contact: Contact | null;
  /** Ngón phải tách ra kể từ lúc này rồi mới được chạm: lần nhả trước, hoặc lúc vừa giơ tay lên xong, vì khi giơ các ngón còn khép mở lung tung. */
  openSince: number;
  /** Ngón vừa chạm tới, còn chờ thêm một khung hình cho chắc. */
  candidate: Finger | null;
  /** Bàn tay đang ở thế dẫn con trỏ: giơ lên và không nắm lại. */
  isPointing: boolean;
  pointingSince: number;
}

export interface GestureFrame {
  state: GestureState;
  /** Mất tay đủ lâu để coi là mất dấu: phải nhả mọi thứ đang giữ. */
  isLost: boolean;
  /** Ngón đang chạm ngón cái. Cùng một cú chạm có thể đổi từ một ngón thành cả hai. */
  touch: Touch | null;
  /** Đúng khung hình nhận ra một cú chạm mới, kể cả khi cú trước vừa mở ra đã chạm lại ngay. */
  isNew: boolean;
  /** Bàn tay nắm lại, buông xuống để nghỉ hoặc đang lao đi: cú chạm đang dở không phải là ý định bấm. */
  isResting: boolean;
  /** Ngón sắp chạm: 0 là không, 1 là chắc chắn. Con trỏ được ghìm lại theo mức này. */
  starting: number;
}

/** Thiếu tay ngắn hơn mức này chỉ là model bỏ sót khung hình, chưa phải mất dấu. */
export const LOST_MS = 150;
export const RECOVERY_MS = 250;
const TRAIL_MS = 1000;
/** Thế tay phải đổi hẳn chừng này mới tính, để ngón co lại thoáng qua không làm con trỏ khựng. */
const POINTING_DEBOUNCE_MS = { start: 50, stop: 80 };
/** Ngón trỏ và ngón giữa cùng cuộn sâu hơn mức này là đang nắm tay lại. */
const FIST = { on: 0.78, off: 0.86 };
/** Tay không thể đi xa chừng này giữa hai khung hình: model vừa bắt nhầm sang tay hoặc vật khác. */
const JUMP_PALMS = 2.5;

export const initialGesture = (): GestureState => ({
  tracking: 'none', t: 0, since: 0, lastSeen: -Infinity, hand: null, trail: [], contact: null, openSince: 0, candidate: null, isPointing: false, pointingSince: 0,
});

/** Đang bám tay nào thì giữ tay đó, kể cả khi nhãn trái/phải chập chờn; chỉ dùng nhãn lúc bắt đầu. */
function chooseHand(hands: readonly HandFeatures[], previous: HandFeatures | null, side: Config['hand']): HandFeatures | null {
  if (previous) {
    const nearest = [...hands].sort((a, b) => distance(a.center, previous.center) - distance(b.center, previous.center))[0];
    return nearest && palmsBetween(previous.center, nearest.center, previous.palm) <= JUMP_PALMS ? nearest : null;
  }
  return hands.filter((h) => h.side.toLowerCase() === side).sort((a, b) => b.palm.y - a.palm.y)[0] ?? null;
}

type Step = Pick<GestureState, 'contact' | 'openSince' | 'candidate'> & { isNew: boolean };

/** Cú chạm sau thêm một khung hình: chạm mới, giữ tiếp, thành cả hai ngón, hay đã nhả. */
function stepContact({ contact, openSince, candidate }: GestureState, hand: HandFeatures, trail: readonly HandTrace[], t: number): Step {
  const fingers = contact?.touch === 'both' ? ([0, 1] as const) : contact ? [contact.finger] : [];
  if (contact && !fingers.some((finger) => isOpen(finger, contact.since, trail))) {
    const touch = contact.touch === 'both' ? 'both' : touchOf(contact.finger, hand);
    return { contact: { ...contact, touch }, openSince, candidate: null, isNew: false };
  }
  // Nhả rồi thì ngón nào cũng phải tách ra lại mới được chạm tiếp: chụm cả ba thì hai ngón mở ra lệch nhau một hai khung hình.
  const from = contact ? t : openSince;
  const finger = touching(hand, trail, from);
  if (finger === null || finger !== candidate) return { contact: null, openSince: from, candidate: finger, isNew: false };
  return { contact: { finger, touch: touchOf(finger, hand), since: t }, openSince: from, candidate: null, isNew: true };
}

/** Bước của máy trạng thái cử chỉ cho một khung hình. Hàm thuần: cùng đầu vào cho cùng đầu ra. */
export function stepGesture(state: GestureState, hands: readonly HandSample[], t: number, aspect: number, side: Config['hand']): GestureFrame {
  const hand = chooseHand(hands.map((h) => extractFeatures(h, aspect)), state.tracking === 'none' ? null : state.hand, side);
  const quiet = { isLost: false, touch: state.contact?.touch ?? null, isNew: false, isResting: false, starting: 0 };
  if (!hand) {
    const isLost = state.tracking !== 'none' && t - state.lastSeen >= LOST_MS;
    return isLost ? { ...quiet, state: { ...initialGesture(), t }, isLost, touch: null } : { ...quiet, state: { ...state, t } };
  }
  if (state.tracking === 'none') return { ...quiet, state: { ...initialGesture(), tracking: 'recovering', t, since: t, lastSeen: t, hand } };

  const isReady = state.tracking === 'ready' || t - state.since >= RECOVERY_MS;
  const trail = [...state.trail.filter((p) => t - p.t <= TRAIL_MS), { t, center: hand.center, gaps: hand.gaps, reaches: hand.reaches }];
  const isFist = Math.max(...hand.reaches) < (state.isPointing ? FIST.on : FIST.off);
  const wantsPointing = hand.isRaised && !isFist;
  const isSettled = t - state.pointingSince >= POINTING_DEBOUNCE_MS[state.isPointing ? 'stop' : 'start'];
  const isPointing = isSettled ? wantsPointing : state.isPointing;
  const { isNew, ...step } = isReady ? stepContact(state, hand, trail, t) : { contact: null, openSince: t, candidate: null, isNew: false };
  return {
    state: {
      tracking: isReady ? 'ready' : 'recovering', t, since: state.since, lastSeen: t, hand, trail, ...step, isPointing,
      pointingSince: wantsPointing === state.isPointing || isPointing !== state.isPointing ? t : state.pointingSince,
    },
    isLost: false, touch: step.contact?.touch ?? null, isNew, isResting: !isPointing || isRushing(hand, trail), starting: step.candidate === null ? 0 : 1,
  };
}
