import type { Button } from '../../shared/config';
import { palmsBetween, type Point } from '../../shared/geometry';
import { CLOSE_HOLD_MS, type Touch } from '../../shared/gestures';
import type { GestureFrame } from '../gesture';

export type Phase = 'idle' | 'recovery' | 'tracking' | 'move' | 'pressed' | 'dragging' | 'scrolling' | 'paused';

export type Intent =
  | { type: 'press'; button: Button; count: number }
  | { type: 'release'; button: Button; count: number }
  | { type: 'click'; button: Button }
  /** Cuộn trang, tính bằng nấc con lăn: số dương là cuộn xuống. */
  | { type: 'scroll'; notches: number }
  /** Mở chỗ chọn ứng dụng của hệ điều hành. */
  | { type: 'apps' }
  /** Đóng ứng dụng đang dùng. */
  | { type: 'close' };

/**
 * Cú chạm đang diễn ra. `waiting`: chưa gửi gì, vì còn chưa biết là bấm nhanh hay giữ, một ngón hay cả hai. `pressed`: đang đè chuột trái.
 * `dragging`: đang kéo. `scrolling`: đang cuộn. `done`: đã bỏ, chỉ còn chờ ngón mở ra.
 */
interface Contact { touch: Touch; since: number; origin: Point; count: number; stage: 'waiting' | 'pressed' | 'dragging' | 'scrolling' | 'done' }

/** Lần nhấn chuột trái gần nhất và là lần thứ mấy liền nhau, để cú chạm kế tiếp thành double click như chuột thật. */
interface Click { t: number; at: Point; count: number }

export interface InteractionState {
  phase: Phase;
  contact: Contact | null;
  lastClick: Click | null;
  /** Lần cuối gửi một việc gì đó. */
  actedAt: number;
  /** Trước lúc này thì bàn tay mở ra là để nhả cú chạm vừa làm xong việc, chưa phải bung để chọn ứng dụng. */
  burstFrom: number;
  /** Khung hình gần nhất đã xét. */
  t: number;
}

export interface InteractionResult {
  state: InteractionState;
  intents: Intent[];
  isFrozen: boolean;
  /** Phần cử động của tay được chuyển thành cử động con trỏ, nhỏ dần khi ngón sắp chạm. */
  follow: number;
}

/** Giữ ngón trỏ lâu hơn mức này là muốn đè chứ không phải bấm nhanh. */
export const HOLD_MS = 250;
/** Chuột phải chỉ nhận khi ngón giữa nhấc lên trong khoảng này; để lâu hơn là đang nghỉ tay. */
export const TAP_MS = 800;
export const DOUBLE_CLICK_MS = 500;
const LETTING_GO_MS = 500;
const DOUBLE_CLICK_PALMS = 0.5;
/** Tay lệch dưới mức này trong lúc chạm vẫn là bấm tại chỗ, chưa phải kéo. */
const DRAG_PALMS = 0.15;
/**
 * Cuộn như cần gạt: chụm ba ngón rồi kéo tay lên hay xuống quá `startPalms`, càng xa càng nhanh, đưa về chỗ cũ là dừng.
 * Tay giữ yên 2 giây vẫn trôi tới 0,12 lòng bàn tay, nên bắt đầu sớm hơn thì không giữ yên để đóng ứng dụng được.
 */
const SCROLL = { startPalms: 0.12, notchesPerSecond: 60, exponent: 1.3, fastest: 25 };
/** Hai khung hình cách nhau lâu hơn mức này thì chỉ tính chừng này, để trang không nhảy vọt khi máy khựng. */
const LONGEST_FRAME_S = 0.1;

export const initialInteraction = (): InteractionState => ({ phase: 'idle', contact: null, lastClick: null, actedAt: -Infinity, burstFrom: 0, t: 0 });

const isDown = (contact: Contact | null): contact is Contact => contact?.stage === 'pressed' || contact?.stage === 'dragging';
/** Lệnh để buông nút đang đè, dù kết thúc bình thường hay bị cắt ngang. */
export const releaseHeld = ({ contact }: Pick<InteractionState, 'contact'>): Intent[] => (isDown(contact) ? [{ type: 'release', button: 'left', count: contact.count }] : []);

interface Moment { t: number; control: Point; palm: Point }

/** Bấm trái xong mà chạm lại ngay tại chỗ là cú kế tiếp của double click. */
function begin(touch: Touch, lastClick: Click | null, { t, control, palm }: Moment): Contact {
  const isAgain = touch === 'index' && lastClick !== null && t - lastClick.t <= DOUBLE_CLICK_MS && palmsBetween(lastClick.at, control, palm) <= DOUBLE_CLICK_PALMS;
  return { touch, since: t, origin: control, count: isAgain ? lastClick.count + 1 : 1, stage: 'waiting' };
}

type Held = { contact: Contact; intents: Intent[] };
const wait = (contact: Contact, stage: Contact['stage'] = contact.stage): Held => ({ contact: { ...contact, stage }, intents: [] });

function scroll(contact: Contact, palms: number, seconds: number): Held {
  const rate = Math.min(SCROLL.notchesPerSecond * Math.max(0, Math.abs(palms) - SCROLL.startPalms) ** SCROLL.exponent, SCROLL.fastest);
  const notches = Math.sign(palms) * rate * Math.min(seconds, LONGEST_FRAME_S);
  return { contact: { ...contact, stage: 'scrolling' }, intents: notches === 0 ? [] : [{ type: 'scroll', notches }] };
}

/** Cú chạm còn đang giữ: tới lúc phải làm ngay chưa, hay chờ tới khi ngón mở ra. */
function hold(contact: Contact, frame: GestureFrame, { t, control, palm }: Moment, seconds: number): Held {
  const isMoved = palmsBetween(contact.origin, control, palm) > DRAG_PALMS;
  if (contact.stage === 'pressed') return wait(contact, isMoved ? 'dragging' : 'pressed');
  if (contact.stage === 'dragging' || contact.stage === 'done') return wait(contact);
  if (frame.isAccidental) return wait(contact, 'done');
  const now: Contact = { ...contact, touch: frame.touch ?? contact.touch };
  if (now.touch === 'both') {
    // Tính từ lúc đủ ba ngón và tay đã dừng. Đang cuộn mà tay lao đi là đang hạ tay: đứng chờ.
    if (now.stage === 'scrolling' ? frame.isRushing : frame.isRushing || contact.touch !== 'both') return wait(now.stage === 'scrolling' ? now : { ...now, since: t, origin: control });
    const down = (control.y - now.origin.y) / palm.y;
    if (now.stage === 'scrolling' || Math.abs(down) > SCROLL.startPalms) return scroll(now, down, seconds);
    return t - now.since >= CLOSE_HOLD_MS ? { contact: { ...now, stage: 'done' }, intents: [{ type: 'close' }] } : wait(now);
  }
  if (frame.isRushing) return wait(now, 'done');
  // Chuột phải không kéo được, nên tay dời đi là đang hạ tay hay đổi thế chứ không phải bấm.
  if (now.touch === 'middle') return wait(now, isMoved || t - now.since > TAP_MS ? 'done' : 'waiting');
  // Từ cú thứ hai của double click thì nhấn ngay, vì hệ điều hành tính nhịp từ lần nhấn trước.
  if (t - now.since < HOLD_MS && (!isMoved || frame.isUnsure) && now.count === 1) return wait(now);
  return { contact: { ...now, stage: isMoved ? 'dragging' : 'pressed' }, intents: [{ type: 'press', button: 'left', count: now.count }] };
}

/** Ngón vừa nhấc lên: bấm nếu là chạm nhanh, buông nếu đang đè. Chụm ba ngón rồi thả sớm thì không làm gì. */
const lift = (contact: Contact, isAccidental: boolean): Intent[] =>
  (contact.stage === 'waiting' && !isAccidental && contact.touch !== 'both' ? [{ type: 'click', button: contact.touch === 'index' ? 'left' : 'right' }] : releaseHeld({ contact }));

/** Lần nhấn trái còn nối tiếp được sau khung hình này. Kéo xong, bấm thứ khác hay bỏ dở thì tính lại từ đầu. */
function clickAfter({ lastClick, contact: lifted }: InteractionState, isLifted: boolean, sent: readonly Intent[], t: number): Click | null {
  if (!isLifted || !lifted) return lastClick;
  if (sent.some((i) => i.type === 'click' && i.button === 'left')) return { t, at: lifted.origin, count: 1 };
  return lifted.stage === 'pressed' ? lastClick : null;
}

function phaseOf(contact: Contact | null, tracking: GestureFrame['state']['tracking'], canMove: boolean, t: number): Phase {
  if (tracking === 'recovering') return 'recovery';
  // Chụm ba vừa tính lại từ đầu: để vòng đếm 2 giây trên màn hình cũng chạy lại.
  if (contact?.stage === 'waiting' && contact.touch === 'both' && contact.since === t) return 'tracking';
  if (contact && contact.stage !== 'done') return contact.stage === 'waiting' ? 'pressed' : contact.stage;
  return canMove ? 'move' : 'tracking';
}

/**
 * Biến cú chạm thành ý định của chuột. `control` là chỗ điều khiển con trỏ trong khung hình đã lật gương, null khi đã mất tay.
 * Bấm nhanh thì gửi lúc ngón mở ra: tới lúc đó mới chắc là một ngón hay cả hai, và nắm tay nghỉ giữa chừng thì không gửi gì.
 */
export function stepInteraction(state: InteractionState, frame: GestureFrame, control: Point | null, isPaused: boolean): InteractionResult {
  const { hand, tracking, lastSeen, aiming, t } = frame.state;
  if (!hand || !control || frame.isLost || isPaused) return { state: { ...initialInteraction(), phase: isPaused ? 'paused' : 'idle' }, intents: releaseHeld(state), isFrozen: true, follow: 0 };
  // Model bỏ sót một khung hình: giữ nguyên trạng thái, không gửi gì mới.
  if (lastSeen !== t) return { state, intents: [], isFrozen: true, follow: 0 };

  const moment: Moment = { t, control, palm: hand.palm };
  const isLifted = state.contact !== null && (frame.touch === null || frame.isNew);
  const lifted = isLifted ? lift(state.contact!, frame.isAccidental || frame.isRushing) : [];
  const clicked = clickAfter(state, isLifted, lifted, t);
  const current = frame.isNew && frame.touch ? begin(frame.touch, clicked, moment) : isLifted ? null : state.contact;
  const { contact, intents } = current ? hold(current, frame, moment, (t - state.t) / 1000) : { contact: null, intents: [] };
  const lastClick = contact && intents.some((i) => i.type === 'press') ? { t, at: contact.origin, count: contact.count } : clicked;

  const hasActed = isLifted && (lifted.length > 0 || state.actedAt >= state.contact!.since);
  const burstFrom = hasActed ? t + LETTING_GO_MS : state.burstFrom;
  const opened: Intent[] = frame.isBurst && t >= burstFrom ? [{ type: 'apps' }] : [];
  const sent = [...lifted, ...intents, ...opened];

  // Cú chạm đã bỏ thì con trỏ đi tiếp được, trừ khi ba ngón còn chụm.
  const isFree = contact ? contact.stage === 'done' && contact.touch !== 'both' : frame.touch === null && !isLifted;
  const canMove = tracking === 'ready' && (contact?.stage === 'dragging' || (isFree && aiming.isOn));
  return { state: { phase: phaseOf(contact, tracking, canMove, t), contact, lastClick, actedAt: sent.length > 0 ? t : state.actedAt, burstFrom, t }, intents: sent, isFrozen: !canMove, follow: contact ? 1 : 1 - frame.starting };
}
