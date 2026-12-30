import type { Action, Button, Mapping, Profile } from '../../shared/config';
import type { Point } from '../../shared/geometry';
import { isSwipe, type Gesture, type Swipe } from '../../shared/gestures';
import type { MediaKey } from '../../shared/keys';
import type { GestureFrame, HandFeatures } from '../gesture';

export type Phase = 'idle' | 'recovery' | 'tracking' | 'move' | 'pressed' | 'dragging' | 'scrolling' | 'switching' | 'paused';
/** Bảng chọn ứng dụng: mở ra là đã trỏ vào ứng dụng dùng ngay trước đó, đóng lại là chuyển sang ứng dụng đang được trỏ. */
export type SwitchStep = 'open' | 'next' | 'previous' | 'close';

export type Intent =
  | { type: 'press'; button: Button; count: number }
  | { type: 'release'; button: Button }
  | { type: 'click'; button: Button; count: number }
  | { type: 'scroll'; dx: number; dy: number }
  | { type: 'keys'; keys: string }
  | { type: 'media'; key: MediaKey }
  | Extract<Action, { type: 'display' }>
  | { type: 'switchApp'; step: SwitchStep }
  | { type: 'togglePause' };

type Held =
  | { type: 'button'; gesture: Gesture; button: Button; origin: Point; isDragging: boolean }
  | { type: 'scroll'; gesture: Gesture; origin: Point }
  /** `origin` là chỗ tay lúc bảng chọn vừa mở hoặc vừa nhảy sang ứng dụng đang được trỏ. */
  | { type: 'switcher'; gesture: Gesture; origin: Point }
  | { type: 'repeat'; gesture: Gesture; key: MediaKey; nextAt: number };

/** Phần trạng thái mà một sự kiện cử chỉ có thể đổi. */
interface Doing {
  held: Held | null;
  lastPress: { t: number; button: Button; at: Point } | null;
  recent: readonly { gesture: Gesture; t: number }[];
  /** Phần còn phải cuộn theo đà của cú vuốt vừa rồi, tính bằng nấc con lăn. */
  coasting: Point | null;
}

export interface InteractionState extends Doing {
  phase: Phase;
  /** Lúc ngón thôi ra hiệu hoặc nhả nút gần nhất, Infinity khi còn đang giữ. Ngón còn đang trở lại thì cử động của riêng nó chưa phải là di con trỏ. */
  releasedAt: number;
  t: number;
}

export interface InteractionResult {
  state: InteractionState;
  intents: Intent[];
  isFrozen: boolean;
  /** Phần cử động của tay được chuyển thành cử động con trỏ, nhỏ dần khi ngón sắp ra hiệu. */
  follow: number;
}

export const DOUBLE_CLICK_MS = 500;
const DOUBLE_CLICK_PALMS = 0.5;
/** Tay lệch dưới mức này khi đang nhấn vẫn là một cú click, chưa phải kéo. */
const DRAG_PALMS = 0.15;
const RETURN_MS = 130;
const SEQUENCE_MS = 1500;
const REPEAT_MS = 200;
/** Hai ngón chưa rời chỗ bắt đầu quá mức này thì chưa cuộn. */
const SCROLL_DEAD_PALMS = 0.25;
/** Trong lúc chọn ứng dụng, đưa tay ngang chừng này lòng bàn tay là nhảy một ứng dụng. */
const SWITCH_PALMS = 0.25;
/** Cuộn như cần gạt: hai ngón rời chỗ bắt đầu càng xa thì cuộn càng nhanh. Đầu ngón nhanh hơn maxSpeed (lòng bàn tay/giây) là đang đổi thế. */
const SCROLL = { notchesPerSecond: 16, exponent: 1.4, axisLock: 0.6, maxSpeed: 4 };
/** Một cú vuốt cuộn chừng này nấc con lăn, khoảng nửa tới cả trang tuỳ ứng dụng. */
export const SWIPE_NOTCHES = 10;
const COAST = { slowingS: 0.12, restNotches: 0.3 };
const SWIPE_TO: Record<Swipe, Point> = { Swipe_Left: { x: -1, y: 0 }, Swipe_Right: { x: 1, y: 0 }, Swipe_Up: { x: 0, y: -1 }, Swipe_Down: { x: 0, y: 1 } };

export const initialInteraction = (): InteractionState => ({ phase: 'idle', held: null, lastPress: null, recent: [], coasting: null, releasedAt: -Infinity, t: 0 });

const palmsFrom = (origin: Point, p: Point, palm: Point): Point => ({ x: (p.x - origin.x) / palm.x, y: (p.y - origin.y) / palm.y });
const length = (p: Point) => Math.hypot(p.x, p.y);
/** Lệnh để buông thao tác đang giữ, dù kết thúc bình thường hay bị cắt ngang. */
export function releaseHeld(held: Held | null): Intent[] {
  if (held?.type === 'button') return [{ type: 'release', button: held.button }];
  return held?.type === 'switcher' ? [{ type: 'switchApp', step: 'close' }] : [];
}

function scrollIntent(origin: Point, hand: HandFeatures, profile: Profile, dt: number): Intent[] {
  const d = palmsFrom(origin, hand.points.index, hand.palm);
  const rate = (v: number) => Math.sign(v) * Math.max(0, Math.abs(v) - SCROLL_DEAD_PALMS) ** SCROLL.exponent * SCROLL.notchesPerSecond * profile.scroll.speed * dt;
  // Khoá theo trục chính để cuộn dọc không trôi ngang.
  const isVertical = Math.abs(d.y) >= Math.abs(d.x) * SCROLL.axisLock;
  const sign = profile.scroll.invert ? -1 : 1;
  const [dx, dy] = isVertical ? [0, rate(d.y) * sign] : [rate(d.x) * sign, 0];
  return dx === 0 && dy === 0 ? [] : [{ type: 'scroll', dx, dy }];
}

/** Cuộn theo đà sau một cú vuốt: nhanh lúc đầu, chậm dần rồi dừng hẳn. */
function coast(left: Point | null, dt: number): { coasting: Point | null; intents: Intent[] } {
  if (!left) return { coasting: null, intents: [] };
  const share = length(left) <= COAST.restNotches ? 1 : 1 - Math.exp(-dt / COAST.slowingS);
  const [dx, dy] = [left.x * share, left.y * share];
  return { coasting: share === 1 ? null : { x: left.x - dx, y: left.y - dy }, intents: [{ type: 'scroll', dx, dy }] };
}

const matches = (mapping: Mapping, recent: Doing['recent'], t: number): boolean => {
  const tail = recent.slice(-mapping.trigger.length);
  return tail.length === mapping.trigger.length
    && tail.every((r, i) => r.gesture === mapping.trigger[i] && t - r.t <= SEQUENCE_MS * (mapping.trigger.length - 1));
};

interface Moment { t: number; hand: HandFeatures; control: Point; scroll: Profile['scroll'] }
interface Started { held: Held | null; lastPress: Doing['lastPress']; intents: Intent[]; coasting?: Point }

function begin(gesture: Gesture, action: Action, lastPress: Doing['lastPress'], { t, hand, control, scroll }: Moment): Started {
  switch (action.type) {
    case 'mouseHold': {
      const { button } = action;
      const isDouble = lastPress !== null && lastPress.button === button && t - lastPress.t <= DOUBLE_CLICK_MS
        && length(palmsFrom(lastPress.at, control, hand.palm)) <= DOUBLE_CLICK_PALMS;
      return {
        held: { type: 'button', gesture, button, origin: control, isDragging: false },
        lastPress: isDouble ? null : { t, button, at: control },
        intents: [{ type: 'press', button, count: isDouble ? 2 : 1 }],
      };
    }
    case 'scroll': {
      if (!isSwipe(gesture)) return { held: { type: 'scroll', gesture, origin: hand.points.index }, lastPress, intents: [] };
      const notches = SWIPE_NOTCHES * scroll.speed * (scroll.invert ? -1 : 1);
      return { held: null, lastPress, intents: [], coasting: { x: SWIPE_TO[gesture].x * notches, y: SWIPE_TO[gesture].y * notches } };
    }
    case 'media': {
      // Giữ cử chỉ để tăng/giảm âm lượng liên tục; các phím khác chỉ phát một lần mỗi cử chỉ.
      const isRepeating = (action.key === 'volumeUp' || action.key === 'volumeDown') && !isSwipe(gesture);
      return { held: isRepeating ? { type: 'repeat', gesture, key: action.key, nextAt: t + REPEAT_MS * 2 } : null, lastPress, intents: [action] };
    }
    case 'switchApp': return { held: { type: 'switcher', gesture, origin: control }, lastPress, intents: [{ type: 'switchApp', step: 'open' }] };
    default:
      return { held: null, lastPress, intents: [action] };
  }
}

/** Sự kiện cử chỉ của khung hình này bắt đầu hoặc kết thúc thao tác nào. */
function applyEvents(state: Doing, frame: GestureFrame, profile: Profile, isPaused: boolean, moment: Moment): { doing: Doing; intents: Intent[] } {
  const { t } = moment;
  const intents: Intent[] = isPaused ? releaseHeld(state.held) : [];
  let doing: Doing = { held: isPaused ? null : state.held, lastPress: state.lastPress, recent: state.recent, coasting: isPaused ? null : state.coasting };
  for (const { type, gesture } of frame.events) {
    if (type === 'end') {
      if (doing.held?.gesture !== gesture) continue;
      intents.push(...releaseHeld(doing.held));
      doing = { ...doing, held: null };
      continue;
    }
    if (doing.held) continue;
    const recent = [...doing.recent.slice(-2), { gesture, t }];
    const mapping = profile.mappings.find((m) => m.enabled && (!isPaused || m.action.type === 'togglePause') && matches(m, recent, t));
    if (!mapping) {
      doing = { ...doing, recent };
      continue;
    }
    const { intents: started, ...next } = begin(gesture, mapping.action, doing.lastPress, moment);
    intents.push(...started);
    doing = { coasting: doing.coasting, ...next, recent: [] };
  }
  return { doing, intents };
}

function stepSwitcher(held: Extract<Held, { type: 'switcher' }>, { hand, control }: Moment): { held: Held; intents: Intent[] } {
  const steps = Math.trunc(palmsFrom(held.origin, control, hand.palm).x / SWITCH_PALMS);
  const step = steps > 0 ? 'next' : 'previous';
  return {
    held: { ...held, origin: { ...held.origin, x: held.origin.x + steps * SWITCH_PALMS * hand.palm.x } },
    intents: Array.from({ length: Math.abs(steps) }, () => ({ type: 'switchApp', step })),
  };
}

/** Thao tác đang giữ tiếp diễn theo thời gian: thành kéo, cuộn thêm, trỏ sang ứng dụng khác, hoặc lặp lại phím. */
function continueHeld(held: Held | null, frame: GestureFrame, profile: Profile, moment: Moment, dt: number): { held: Held | null; intents: Intent[] } {
  const { t, hand, control } = moment;
  if (held?.type === 'button' && !held.isDragging && length(palmsFrom(held.origin, control, hand.palm)) > DRAG_PALMS) return { held: { ...held, isDragging: true }, intents: [] };
  if (held?.type === 'scroll' && frame.speed < SCROLL.maxSpeed) return { held, intents: scrollIntent(held.origin, hand, profile, dt) };
  if (held?.type === 'switcher') return stepSwitcher(held, moment);
  if (held?.type === 'repeat' && t >= held.nextAt) return { held: { ...held, nextAt: t + REPEAT_MS }, intents: [{ type: 'media', key: held.key }] };
  return { held, intents: [] };
}

function phaseOf(held: Held | null, isPaused: boolean, tracking: GestureFrame['state']['tracking'], canMove: boolean): Phase {
  if (isPaused) return 'paused';
  if (tracking === 'recovering') return 'recovery';
  if (held?.type === 'button') return held.isDragging ? 'dragging' : 'pressed';
  if (held?.type === 'scroll') return 'scrolling';
  if (held?.type === 'switcher') return 'switching';
  return canMove ? 'move' : 'tracking';
}

/** Ngón đang ra hiệu, hoặc vừa thôi và còn đang trở lại. */
export const isGripping = ({ releasedAt }: InteractionState, { finger, state: { t } }: GestureFrame): boolean => finger !== null || t - releasedAt < RETURN_MS;

/**
 * Biến sự kiện cử chỉ thành ý định thao tác. Mỗi lúc chỉ giữ một thao tác nên hai chế độ không thể cùng phát lệnh.
 * `control` là chỗ điều khiển con trỏ trong khung hình đã lật gương, null khi đã mất tay.
 */
export function stepInteraction(state: InteractionState, frame: GestureFrame, control: Point | null, profile: Profile, isPaused: boolean): InteractionResult {
  const { hand, tracking, lastSeen, isPointing, t } = frame.state;
  if (!hand || !control || frame.isLost) return { state: initialInteraction(), intents: releaseHeld(state.held), isFrozen: true, follow: 0 };
  // Model bỏ sót một khung hình: giữ nguyên trạng thái, không phát lệnh mới.
  if (lastSeen !== t) return { state, intents: [], isFrozen: true, follow: 0 };

  const dt = Math.min(0.1, Math.max(0.001, (t - state.t) / 1000));
  const moment: Moment = { t, hand, control, scroll: profile.scroll };
  const { doing, intents } = applyEvents(state, frame, profile, isPaused, moment);
  const { held, intents: continued } = continueHeld(doing.held, frame, profile, moment, dt);
  // Dẫn con trỏ hoặc bắt đầu thao tác khác thì trang đang trôi dừng lại ngay.
  const { coasting, intents: scrolled } = coast(held || isPointing ? null : doing.coasting, dt);
  const isHeld = frame.finger !== null || held?.type === 'button';
  const isReleasing = !isHeld && state.releasedAt === Infinity;
  // Ngón đang ra hiệu thì con trỏ đứng yên, trừ lúc kéo. Nhả một cú bấm phải đúng chỗ đã nhấn: lệch vài px là ứng dụng hiểu thành kéo.
  const canMove = profile.pointer.enabled && !isPaused && tracking === 'ready' && (held ? held.type === 'button' && held.isDragging : isPointing && !isHeld && !isReleasing);
  return {
    state: { ...doing, held, coasting, phase: phaseOf(held, isPaused, tracking, canMove), releasedAt: isHeld ? Infinity : isReleasing ? t : state.releasedAt, t },
    intents: [...intents, ...continued, ...scrolled], isFrozen: !canMove, follow: held ? 1 : 1 - frame.starting,
  };
}
