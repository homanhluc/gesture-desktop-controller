import type { Button } from '../../shared/config';
import { clamp, palmsBetween, type Point } from '../../shared/geometry';
import { CLOSE_HOLD, HOLD_HIDDEN_MS, POSED, type Hold, type Posed, type Swappable, type Touch } from '../../shared/gestures';
import type { GestureFrame } from '../gesture';

/** `closing` là chữ V hay bốn ngón đang giơ, chờ đủ giờ để ra việc của nó. Tên có từ lúc chữ V chỉ dùng để đóng ứng dụng, giữ lại vì các bản ghi cũ cũng ghi vậy. `choosing` là vòng chọn nhanh đang mở. */
export type Phase = 'idle' | 'recovery' | 'tracking' | 'move' | 'pressed' | 'dragging' | 'scrolling' | 'closing' | 'choosing' | 'paused';

export type Intent =
  | { type: 'press'; button: Button; count: number }
  | { type: 'release'; button: Button; count: number }
  | { type: 'click'; button: Button }
  /** Cuộn trang, tính bằng nấc con lăn: số dương là cuộn xuống. */
  | { type: 'scroll'; notches: number }
  /** Người dùng vừa làm xong một thao tác đổi được việc. Việc đó là gì thì do cài đặt. */
  | { type: 'job'; gesture: Swappable }
  /** Chạm ngón giữa và giữ quá `TAP_MS`: mở hoặc đóng kính lúp. */
  | { type: 'lens' };

/**
 * Cú chạm đang diễn ra. `waiting`: chưa gửi gì, vì còn chưa biết là bấm nhanh hay giữ, một ngón hay cả hai. `pressed`: đang đè chuột trái.
 * `dragging`: đang kéo. `done`: đã bỏ, chỉ còn chờ ngón mở ra.
 */
interface Contact {
  touch: Touch;
  since: number;
  /** Tâm bàn tay lúc bắt đầu chạm. */
  origin: Point;
  /** Chỗ hai ngón chụm và khe giữa chúng, lấy khi đã giữ đủ lâu để ngón khép xong. */
  grip: { at: Point; gap: number } | null;
  count: number;
  stage: 'waiting' | 'pressed' | 'dragging' | 'done';
}

/** Lần nhấn chuột trái gần nhất và là lần thứ mấy liền nhau, để cú chạm kế tiếp thành double click như chuột thật. */
interface Click { t: number; at: Point; count: number }

/** Chữ V hay bốn ngón đang giơ: đứng yên quanh `origin` từ lúc `since`. Ra việc rồi thì phải hạ tay xuống giơ lại mới ra lần nữa. `how` xét đúng lúc thế đó hiện ra, vì gập ngón lại để thôi cũng giống vừa bật lên. */
interface Closing { gesture: Posed; how: Exclude<keyof Hold, 'still'>; since: number; origin: Point; isDone: boolean }
/** Từng thế phải giơ bao lâu, null là thế đó không có việc nào. */
export type Holds = Readonly<Record<Posed, Hold | null>>;

/** Ngón cái đang giơ để cuộn. */
interface Swipe {
  raisedAt: number;
  /** Lần cuối ngón còn đang đi. */
  movedAt: number;
  /** Đã giơ đủ lâu, vuốt là có hiệu lực. */
  isArmed: boolean;
  /** Quãng vuốt tính từ đây: chỗ ngón cái xa nhất theo chiều đang vuốt. */
  y: number;
  /** Ngón cái đang ở đâu. */
  now: number;
  /** 1 là đang vuốt lên, -1 là xuống, 0 là chưa vuốt. */
  direction: 0 | 1 | -1;
  /** Chiều cú vuốt gần nhất, giữ tới khi ngón dừng hẳn. */
  last: 0 | 1 | -1;
  /** Lòng bàn tay mỗi giây, đã làm mượt, đi lên là số dương. */
  speed: number;
  /** Đà của trang, nấc mỗi giây, số dương là cuộn xuống. */
  coast: number;
}

export interface InteractionState {
  phase: Phase;
  contact: Contact | null;
  swipe: Swipe | null;
  closing: Closing | null;
  lastClick: Click | null;
  /** Lần cuối gửi một việc gì đó. */
  actedAt: number;
  /** Trước lúc này thì bàn tay mở ra là để nhả cú chạm vừa làm xong việc, chưa phải bung hay bật chữ V, bật bốn ngón. */
  burstFrom: number;
  /** Trước lúc này thì chữ V và bốn ngón đang giơ là thế còn lại từ vòng vừa đóng, chưa phải giơ lại. Còn giơ thì còn lùi. */
  posedFrom: number;
  /** Vừa bung tay: trước lúc này thì ngón chạm nhau là tay đang khép lại, không phải bấm. */
  touchFrom: number;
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
/** Chuột phải chỉ nhận khi ngón giữa nhấc lên trong khoảng này; giữ lâu hơn là mở hay đóng kính lúp, máy không có kính lúp thì coi như đang nghỉ tay. Hai việc chung một mốc nên không cú chuột phải nào thành kính lúp được. */
export const TAP_MS = 800;
export const DOUBLE_CLICK_MS = 500;
const LETTING_GO_MS = 500;
/** Vòng đang mở, hoặc vừa đóng: thế đã mở nó phải hạ xuống ít nhất một lúc rồi giơ lại mới mở lần nữa. Bấm trong vòng mà ba ngón kia vẫn duỗi thì lúc nhấc ngón lên trông y như vừa giơ bốn ngón. */
export const restedFrom = (t: number): number => t + LETTING_GO_MS;
/** Tính từ lúc tay thôi xoè. Trong bản ghi thật, cú dính lúc khép tay bắt đầu sau 166 tới 304 ms, cú bấm có chủ ý từ 435 ms. */
const CLOSING_HAND_MS = 350;
const DOUBLE_CLICK_PALMS = 0.5;
/**
 * Tay lệch dưới mức này trong lúc chạm vẫn là bấm tại chỗ, chưa phải kéo. Xét cả tâm bàn tay lẫn chỗ hai ngón chụm, vì tay tựa yên mà chỉ xoay cổ tay hay đưa ngón
 * thì tâm bàn tay không đi. Trong bản ghi thật, giữ yên thì chỗ chụm nhúc nhích dưới 0,13 ở 95% số lần.
 */
const DRAG_PALMS = 0.15;
/**
 * Chạm lúc tay còn yên rồi kéo vụt đi thì tay cũng lao như lúc hạ tay nghỉ. Hạ tay thì bàn tay xuống quá chừng này: bỏ. Còn lại thì đợi tay chậm lại mà
 * ngón vẫn chụm mới nhấn, vì có người hạ tay chéo, đưa ngang trước rồi mới xuống.
 */
const LOWERED_PALMS = 0.1;
/** Trong chừng này sau cú chạm mà cả hai ngón cuộn vào lòng thì nhiều khả năng là nắm tay nghỉ: chỗ chụm đi theo ngón vào lòng bàn tay, trông y như đang kéo. Con trỏ đứng yên, và quãng đó không tính. */
const CURLING_IN_MS = 700;
/** Khe ngón rộng thêm chừng này so với lúc đang chụm là ngón đang mở ra để nhả: chỗ chụm dịch đi vì vậy chứ không phải vì tay kéo. */
const LETTING_GO_PALMS = 0.1;
/**
 * Cuộn bằng ngón cái, quãng tính theo lòng bàn tay. Giơ ngón cái `armMs`, ngón khựng lại `settleMs`, rồi vuốt quá `start` thì trang bắt đầu đi theo.
 * Quay ngược quá `back` là đang đưa ngón về nên trang đứng yên; từ đó vuốt tiếp cùng chiều quá `again` là trang đi ngay.
 * Đổi chiều thì phải dừng ngón `turnMs` (chậm hơn `still` lòng bàn tay mỗi giây). Trong bản ghi thật, ngón được đưa về
 * trong vòng 480 ms sau cú vuốt, còn trước cú vuốt mới thì tay nghỉ lâu hơn. Tay giơ yên vẫn trôi chậm, nên lúc chưa vuốt thì chỗ bắt đầu trôi theo tay trong chừng `driftS`.
 */
const SWIPE = { armMs: 100, settleMs: 60, still: 0.2, start: 0.12, driftS: 1, back: 0.1, again: 0.06, turnMs: 450, notchesPerPalm: 12, smoothingS: 0.05 };
/** Vuốt nhanh hơn `palmsPerSecond` thì trang bắt đà, càng nhanh đà càng lớn: ngón chậm lại mà trang vẫn trôi và chậm dần, còn dưới `slowest` nấc mỗi giây thì dừng. */
const COAST = { palmsPerSecond: 1.5, fastest: 25, fadeS: 0.35, slowest: 2 };
/** Hai khung hình cách nhau lâu hơn mức này thì chỉ tính chừng này, để trang không nhảy vọt khi máy khựng. */
const LONGEST_FRAME_S = 0.1;

export const initialInteraction = (): InteractionState => ({ phase: 'idle', contact: null, swipe: null, closing: null, lastClick: null, actedAt: -Infinity, burstFrom: 0, posedFrom: 0, touchFrom: 0, t: 0 });

const isDown = (contact: Contact | null): contact is Contact => contact?.stage === 'pressed' || contact?.stage === 'dragging';
/** Lệnh để buông nút đang đè, dù kết thúc bình thường hay bị cắt ngang. */
export const releaseHeld = ({ contact }: Pick<InteractionState, 'contact'>): Intent[] => (isDown(contact) ? [{ type: 'release', button: 'left', count: contact.count }] : []);

interface Moment { t: number; control: Point; pinch: Point; gap: number; palm: Point }

/** Bấm trái xong mà chạm lại ngay tại chỗ là cú kế tiếp của double click. */
function begin(touch: Touch, lastClick: Click | null, { t, control, palm }: Moment): Contact {
  const isAgain = touch === 'index' && lastClick !== null && t - lastClick.t <= DOUBLE_CLICK_MS && palmsBetween(lastClick.at, control, palm) <= DOUBLE_CLICK_PALMS;
  return { touch, since: t, origin: control, grip: null, count: isAgain ? lastClick.count + 1 : 1, stage: 'waiting' };
}

/** Tay đã đi bao xa (lòng bàn tay) kể từ lúc chạm, trừ quãng mà cú nào cũng phải đi mới thành kéo. Kéo từ từ thì gần bằng 0; chạm rồi vụt đi ngay thì đây là quãng con trỏ đã đứng chờ. */
export function travelled({ origin }: Contact, control: Point, palm: Point): Point {
  const [x, y] = [(control.x - origin.x) / palm.x, (control.y - origin.y) / palm.y];
  const beyond = Math.max(0, 1 - DRAG_PALMS / Math.max(Math.hypot(x, y), DRAG_PALMS));
  return { x: x * beyond, y: y * beyond };
}

type Held = { contact: Contact; intents: Intent[] };
const wait = (contact: Contact, stage: Contact['stage'] = contact.stage): Held => ({ contact: { ...contact, stage }, intents: [] });

type Swiped = { swipe: Swipe; notches: number };
const raise = (t: number, y: number): Swipe => ({ raisedAt: t, movedAt: t, isArmed: false, y, now: y, direction: 0, last: 0, speed: 0, coast: 0 });

/** Ngón cái đang giơ vừa đi tới `y`. Trả về số nấc trang phải đi ở khung hình này, số dương là cuộn xuống. */
function stepSwipe(before: Swipe, y: number, palm: number, t: number, seconds: number): Swiped {
  const speed = before.speed + ((before.now - y) / palm / seconds - before.speed) * (1 - Math.exp(-seconds / SWIPE.smoothingS));
  const movedAt = Math.abs(speed) < SWIPE.still ? before.movedAt : t;
  const faded = before.coast * Math.exp(-seconds / COAST.fadeS);
  const was: Swipe = { ...before, now: y, speed, movedAt, coast: Math.abs(faded) < COAST.slowest ? 0 : faded };
  const glide = (change: Partial<Swipe>): Swiped => ({ swipe: { ...was, ...change }, notches: was.coast * seconds });
  if (!was.isArmed) return glide({ y, isArmed: t - was.raisedAt >= SWIPE.armMs && t - movedAt >= SWIPE.settleMs });
  if (was.last !== 0 && t - movedAt >= SWIPE.turnMs) return glide({ y, direction: 0, last: 0 });
  // Ngón đi lên là số dương, và cũng là cuộn xuống.
  const moved = (was.y - y) / palm;
  if (was.direction !== 0) return moved * was.direction < -SWIPE.back ? glide({ y, direction: 0 }) : follow(was, was.direction, moved, seconds);
  // Đang đưa ngón về: chỗ bắt đầu lùi theo ngón, để vuốt lại từ đâu cũng ăn ngay.
  if (was.last !== 0) return moved * was.last < SWIPE.again ? glide(moved * was.last < 0 ? { y } : {}) : follow(was, was.last, moved - was.last * SWIPE.again, seconds);
  if (Math.abs(moved) < SWIPE.start) return glide({ y: was.y + (y - was.y) * (1 - Math.exp(-seconds / SWIPE.driftS)) });
  const direction = moved > 0 ? 1 : -1;
  // Trừ phần ngưỡng, để trang không nhảy một phát lúc bắt đầu.
  return follow(was, direction, moved - direction * SWIPE.start, seconds);
}

/** Trang đi theo ngón, hoặc theo đà nếu đà nhanh hơn. Vuốt ngược chiều đà thì đà cũ mất ngay. */
function follow(was: Swipe, direction: 1 | -1, moved: number, seconds: number): Swiped {
  const forward = Math.max(0, moved * direction);
  const push = clamp((was.speed * direction - COAST.palmsPerSecond) * SWIPE.notchesPerPalm, 0, COAST.fastest);
  const running = Math.max(push, was.coast * direction);
  return {
    swipe: { ...was, y: forward > 0 ? was.now : was.y, direction, last: direction, coast: running * direction },
    notches: direction * Math.max(forward * SWIPE.notchesPerPalm, running * seconds),
  };
}

const isCurlingIn = (contact: Contact | null, { isFolding }: GestureFrame, t: number): boolean => isFolding && isDown(contact) && t - contact.since <= CURLING_IN_MS;

/** Cú chạm còn đang giữ: tới lúc phải làm ngay chưa, hay chờ tới khi ngón mở ra. */
function hold(was: Contact, frame: GestureFrame, { t, control, pinch, gap, palm }: Moment, hasLens: boolean): Held {
  const held = isCurlingIn(was, frame, t) ? { ...was, origin: control, grip: null } : was;
  const grip = held.grip ?? (t - held.since >= HOLD_MS ? { at: pinch, gap } : null);
  const contact: Contact = { ...held, grip };
  const isMoved = palmsBetween(contact.origin, control, palm) > DRAG_PALMS;
  const isPulled = grip !== null && gap - grip.gap < LETTING_GO_PALMS && palmsBetween(grip.at, pinch, palm) > DRAG_PALMS;
  if (contact.stage === 'pressed') return wait(contact, isMoved || isPulled ? 'dragging' : 'pressed');
  if (contact.stage === 'dragging' || contact.stage === 'done') return wait(contact);
  if (frame.isAccidental) return wait(contact, 'done');
  const now: Contact = { ...contact, touch: frame.touch ?? contact.touch };
  const isLowered = (control.y - now.origin.y) / palm.y > LOWERED_PALMS;
  if (now.touch === 'both' || (frame.isRushing && (now.touch === 'middle' || frame.isNew || isLowered))) return wait(now, 'done');
  if (frame.isRushing || frame.isFolding) return wait(now);
  // Chuột phải không kéo được, nên tay dời đi là đang hạ tay hay đổi thế chứ không phải bấm.
  if (now.touch === 'middle') {
    if (isMoved || t - now.since <= TAP_MS) return wait(now, isMoved ? 'done' : 'waiting');
    // Kính mở ngay lúc còn đang chạm, để người dùng thấy là nhận rồi thì nhả.
    return { contact: { ...now, stage: 'done' }, intents: hasLens ? [{ type: 'lens' }] : [] };
  }
  // Từ cú thứ hai của double click thì nhấn ngay, vì hệ điều hành tính nhịp từ lần nhấn trước.
  if (t - now.since < HOLD_MS && (!isMoved || frame.isUnsure) && now.count === 1) return wait(now);
  return { contact: { ...now, stage: isMoved ? 'dragging' : 'pressed' }, intents: [{ type: 'press', button: 'left', count: now.count }] };
}

/** Thế phải giữ còn đang giơ: đứng yên đủ lâu thì ra việc của nó, đúng một lần. */
function stepClosing(before: Closing | null, gesture: Posed, { t, control, palm }: Moment, raised: Closing['how'], holds: Hold): { closing: Closing; intents: Intent[] } {
  const was = before?.gesture === gesture ? before : null;
  if (was?.isDone) return { closing: was, intents: [] };
  const how = was?.how ?? raised;
  const closing = was && palmsBetween(was.origin, control, palm) <= holds.still ? was : { gesture, how, since: t, origin: control, isDone: false };
  return t - closing.since >= holds[how] ? { closing: { ...closing, isDone: true }, intents: [{ type: 'job', gesture }] } : { closing, intents: [] };
}

/** Ngón vừa nhấc lên: bấm nếu là chạm nhanh, buông nếu đang đè. */
function lift(contact: Contact, isAccidental: boolean): Intent[] {
  if (contact.stage !== 'waiting' || isAccidental) return releaseHeld({ contact });
  return [contact.touch === 'index' ? { type: 'click', button: 'left' } : { type: 'job', gesture: 'middle' }];
}

/** Lần nhấn trái còn nối tiếp được sau khung hình này. Kéo xong, bấm thứ khác hay bỏ dở thì tính lại từ đầu. */
function clickAfter({ lastClick, contact: lifted }: InteractionState, isLifted: boolean, sent: readonly Intent[], t: number): Click | null {
  if (!isLifted || !lifted) return lastClick;
  if (sent.some((i) => i.type === 'click' && i.button === 'left')) return { t, at: lifted.origin, count: 1 };
  return lifted.stage === 'pressed' ? lastClick : null;
}

function phaseOf(contact: Contact | null, swipe: Swipe | null, closing: Closing | null, tracking: GestureFrame['state']['tracking'], canMove: boolean, t: number): Phase {
  if (tracking === 'recovering') return 'recovery';
  if (contact && contact.stage !== 'done') return contact.stage === 'waiting' ? 'pressed' : contact.stage;
  if (swipe && (swipe.isArmed || swipe.coast !== 0)) return 'scrolling';
  if (closing && !closing.isDone && t - closing.since >= HOLD_HIDDEN_MS) return 'closing';
  return canMove ? 'move' : 'tracking';
}

/**
 * Biến cú chạm thành ý định của chuột. `control` là chỗ điều khiển con trỏ trong khung hình đã lật gương, null khi đã mất tay.
 * Bấm nhanh thì gửi lúc ngón mở ra: tới lúc đó mới chắc là một ngón hay cả hai, và nắm tay nghỉ giữa chừng thì không gửi gì.
 */
export function stepInteraction(state: InteractionState, frame: GestureFrame, control: Point | null, isPaused: boolean, holds: Holds = { victory: CLOSE_HOLD, four: null }, hasLens = false): InteractionResult {
  const { hand, tracking, lastSeen, aiming, t } = frame.state;
  if (!hand || !control || frame.isLost || isPaused) return { state: { ...initialInteraction(), phase: isPaused ? 'paused' : 'idle' }, intents: releaseHeld(state), isFrozen: true, follow: 0 };
  // Model bỏ sót một khung hình: giữ nguyên trạng thái, không gửi gì mới.
  if (lastSeen !== t) return { state, intents: [], isFrozen: true, follow: 0 };

  const moment: Moment = { t, control, pinch: hand.pinch, gap: hand.gaps[0], palm: hand.palm };
  const isLifted = state.contact !== null && (frame.touch === null || frame.isNew);
  const lifted = isLifted ? lift(state.contact!, frame.isAccidental || frame.isRushing || frame.isFolding) : [];
  const clicked = clickAfter(state, isLifted, lifted, t);
  const begun = (touch: Touch): Contact => ({ ...begin(touch, clicked, moment), ...(t < state.touchFrom && { stage: 'done' }) });
  const current = frame.isNew && frame.touch ? begun(frame.touch) : isLifted ? null : state.contact;
  const { contact, intents } = current ? hold(current, frame, moment, hasLens) : { contact: null, intents: [] };
  const lastClick = contact && intents.some((i) => i.type === 'press') ? { t, at: contact.origin, count: contact.count } : clicked;

  const hasActed = isLifted && (lifted.length > 0 || state.actedAt >= state.contact!.since);
  const how = t < state.burstFrom ? 'raised' : frame.isFromRest ? 'flicked' : frame.isSprung ? 'sprung' : 'raised';
  const raisedPose = POSED.find((id) => frame.state[id].isOn);
  const isLeftover = t < state.posedFrom;
  const posedFrom = isLeftover && raisedPose ? restedFrom(t) : state.posedFrom;
  const posed = contact || isLeftover ? undefined : POSED.find((id) => frame.state[id].isOn && holds[id]);
  const held = posed && holds[posed];
  const { closing, intents: raised } = posed && held ? stepClosing(state.closing, posed, moment, how, held) : { closing: null, intents: [] };
  // Thế đó ra việc rồi thì mở cả bàn tay ra là để nghỉ, chưa phải bung.
  const burstFrom = hasActed || closing?.isDone ? t + LETTING_GO_MS : state.burstFrom;
  const opened: Intent[] = frame.isBurst && t >= burstFrom ? [{ type: 'job', gesture: 'burst' }] : [];
  const touchFrom = opened.length > 0 || (t < state.touchFrom && frame.state.splayed.isOn) ? t + CLOSING_HAND_MS : state.touchFrom;
  const seconds = clamp((t - state.t) / 1000, 0.001, LONGEST_FRAME_S);
  const { swipe, notches } = frame.state.thumbing.isOn && !contact ? stepSwipe(state.swipe ?? raise(t, hand.thumb.height), hand.thumb.height, hand.palm.y, t, seconds) : { swipe: null, notches: 0 };
  const scrolled: Intent[] = notches === 0 ? [] : [{ type: 'scroll', notches }];
  const sent = [...lifted, ...intents, ...scrolled, ...raised, ...opened];

  // Cú chạm đã bỏ thì con trỏ đi tiếp được, trừ khi ba ngón còn chụm.
  const isFree = contact ? contact.stage === 'done' && contact.touch !== 'both' : frame.touch === null && !isLifted;
  const canMove = tracking === 'ready' && ((contact?.stage === 'dragging' && !isCurlingIn(contact, frame, t)) || (isFree && aiming.isOn && swipe === null));
  return { state: { phase: phaseOf(contact, swipe, closing, tracking, canMove, t), contact, swipe, closing, lastClick, actedAt: sent.length > 0 ? t : state.actedAt, burstFrom, posedFrom, touchFrom, t }, intents: sent, isFrozen: !canMove, follow: contact ? 1 : 1 - frame.starting };
}
