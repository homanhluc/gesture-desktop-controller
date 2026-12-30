import type { Button } from '../../shared/config';
import { palmsBetween, type Point } from '../../shared/geometry';
import type { Touch } from '../../shared/gestures';
import type { GestureFrame } from '../gesture';

export type Phase = 'idle' | 'recovery' | 'tracking' | 'move' | 'pressed' | 'dragging' | 'scrolling' | 'paused';

export type Intent =
  | { type: 'press'; button: Button; count: number }
  | { type: 'release'; button: Button; count: number }
  | { type: 'click'; button: Button }
  /** Cuộn trang, tính bằng nấc con lăn: số dương là cuộn xuống. */
  | { type: 'scroll'; notches: number }
  /** Mở chỗ chọn ứng dụng của hệ điều hành. */
  | { type: 'apps' };

/**
 * Cú chạm đang diễn ra. `waiting`: chưa gửi gì, vì còn chưa biết là bấm nhanh hay giữ, một ngón hay cả hai. `pressed`: đang đè chuột trái.
 * `dragging`: đang kéo. `done`: đã làm xong việc hoặc đã bỏ, chỉ còn chờ ngón mở ra.
 */
interface Contact { touch: Touch; since: number; origin: Point; count: number; stage: 'waiting' | 'pressed' | 'dragging' | 'done' }

interface Click { t: number; at: Point; count: number }

export interface InteractionState {
  phase: Phase;
  contact: Contact | null;
  /** Lần nhấn chuột trái gần nhất và là lần thứ mấy liền nhau, để cú chạm kế tiếp thành double click như chuột thật. */
  lastClick: Click | null;
}

export interface InteractionResult {
  state: InteractionState;
  intents: Intent[];
  isFrozen: boolean;
  /** Phần cử động của tay được chuyển thành cử động con trỏ, nhỏ dần khi ngón sắp chạm. */
  follow: number;
}

/** Giữ lâu hơn mức này là muốn đè chứ không phải bấm nhanh. */
export const HOLD_MS = 250;
export const DOUBLE_CLICK_MS = 500;
const DOUBLE_CLICK_PALMS = 0.5;
/** Tay lệch dưới mức này trong lúc chạm vẫn là bấm tại chỗ, chưa phải kéo. */
const DRAG_PALMS = 0.15;

export const initialInteraction = (): InteractionState => ({ phase: 'idle', contact: null, lastClick: null });

const isDown = (contact: Contact | null): contact is Contact => contact?.stage === 'pressed' || contact?.stage === 'dragging';
/** Lệnh để buông nút đang đè, dù kết thúc bình thường hay bị cắt ngang. */
export const releaseHeld = ({ contact }: Pick<InteractionState, 'contact'>): Intent[] => (isDown(contact) ? [{ type: 'release', button: 'left', count: contact.count }] : []);
const tapOf = (touch: Touch): Intent => (touch === 'both' ? { type: 'apps' } : { type: 'click', button: touch === 'index' ? 'left' : 'right' });

interface Moment { t: number; control: Point; palm: Point }

/** Bấm trái xong mà chạm lại ngay tại chỗ là cú kế tiếp của double click. */
function begin(touch: Touch, lastClick: Click | null, { t, control, palm }: Moment): Contact {
  const isAgain = touch === 'index' && lastClick !== null && t - lastClick.t <= DOUBLE_CLICK_MS && palmsBetween(lastClick.at, control, palm) <= DOUBLE_CLICK_PALMS;
  return { touch, since: t, origin: control, count: isAgain ? lastClick.count + 1 : 1, stage: 'waiting' };
}

/** Cú chạm còn đang giữ: tới lúc phải làm ngay chưa, hay chờ tới khi ngón mở ra. */
function hold(contact: Contact, frame: GestureFrame, { t, control, palm }: Moment): { contact: Contact; intents: Intent[] } {
  const isMoved = palmsBetween(contact.origin, control, palm) > DRAG_PALMS;
  if (contact.stage === 'pressed') return { contact: isMoved ? { ...contact, stage: 'dragging' } : contact, intents: [] };
  if (contact.stage !== 'waiting') return { contact, intents: [] };
  if (frame.isResting) return { contact: { ...contact, stage: 'done' }, intents: [] };
  const now: Contact = { ...contact, touch: frame.touch ?? contact.touch };
  const isLong = t - now.since >= HOLD_MS;
  // Chuột phải và phím Win không kéo được, nên tay dời đi là đang hạ tay hay đổi thế chứ không phải bấm.
  if (now.touch !== 'index') return isMoved || isLong ? { contact: { ...now, stage: 'done' }, intents: isMoved ? [] : [tapOf(now.touch)] } : { contact: now, intents: [] };
  // Từ cú thứ hai của double click thì nhấn ngay, vì hệ điều hành tính nhịp từ lần nhấn trước.
  if (!isLong && !isMoved && now.count === 1) return { contact: now, intents: [] };
  return { contact: { ...now, stage: isMoved ? 'dragging' : 'pressed' }, intents: [{ type: 'press', button: 'left', count: now.count }] };
}

const lift = (contact: Contact, isResting: boolean): Intent[] => (contact.stage === 'waiting' && !isResting ? [tapOf(contact.touch)] : releaseHeld({ contact }));

/** Lần nhấn trái còn nối tiếp được sau khung hình này. Kéo xong, bấm thứ khác hay bỏ dở thì tính lại từ đầu. */
function clickAfter({ lastClick, contact: lifted }: InteractionState, isLifted: boolean, sent: readonly Intent[], t: number): Click | null {
  if (!isLifted || !lifted) return lastClick;
  if (sent.some((i) => i.type === 'click' && i.button === 'left')) return { t, at: lifted.origin, count: 1 };
  return lifted.stage === 'pressed' ? lastClick : null;
}

function phaseOf(contact: Contact | null, tracking: GestureFrame['state']['tracking'], canMove: boolean): Phase {
  if (tracking === 'recovering') return 'recovery';
  if (contact && contact.stage !== 'done') return contact.stage === 'dragging' ? 'dragging' : 'pressed';
  return canMove ? 'move' : 'tracking';
}

/**
 * Biến cú chạm thành ý định của chuột. `control` là chỗ điều khiển con trỏ trong khung hình đã lật gương, null khi đã mất tay.
 * Bấm nhanh thì gửi lúc ngón mở ra: tới lúc đó mới chắc là một ngón hay cả hai, và nắm tay nghỉ giữa chừng thì không gửi gì.
 */
export function stepInteraction(state: InteractionState, frame: GestureFrame, control: Point | null, isPaused: boolean): InteractionResult {
  const { hand, tracking, lastSeen, isPointing, t } = frame.state;
  if (!hand || !control || frame.isLost || isPaused) return { state: { ...initialInteraction(), phase: isPaused ? 'paused' : 'idle' }, intents: releaseHeld(state), isFrozen: true, follow: 0 };
  // Model bỏ sót một khung hình: giữ nguyên trạng thái, không gửi gì mới.
  if (lastSeen !== t) return { state, intents: [], isFrozen: true, follow: 0 };

  const moment: Moment = { t, control, palm: hand.palm };
  const isLifted = state.contact !== null && (frame.touch === null || frame.isNew);
  const lifted = isLifted ? lift(state.contact!, frame.isResting) : [];
  const clicked = clickAfter(state, isLifted, lifted, t);
  const current = frame.isNew && frame.touch ? begin(frame.touch, clicked, moment) : isLifted ? null : state.contact;
  const { contact, intents } = current ? hold(current, frame, moment) : { contact: null, intents: [] };
  const lastClick = contact && intents.some((i) => i.type === 'press') ? { t, at: contact.origin, count: contact.count } : clicked;

  const canMove = tracking === 'ready' && (contact ? contact.stage === 'dragging' : isPointing && frame.touch === null && !isLifted);
  return { state: { phase: phaseOf(contact, tracking, canMove), contact, lastClick }, intents: [...lifted, ...intents], isFrozen: !canMove, follow: contact ? 1 : 1 - frame.starting };
}
