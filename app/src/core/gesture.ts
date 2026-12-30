import type { Config, Mapping } from '../shared/config';
import { clamp, distance, type Point } from '../shared/geometry';
import { GESTURES, isMomentary, isPose, TAP, type Gesture, type Label, type Swipe } from '../shared/gestures';
import { EXTENDED, extractFeatures, type HandFeatures, type HandSample } from './landmarks';
import { detectSwipe, type HandTrace } from './swipe';
import { stepTap, type TwoFingers } from './twoFingers';

/** Ngưỡng cho một cử chỉ, lấy từ mapping của profile đang dùng. */
export interface Rule { confidence: number; holdMs: number; cooldownMs: number }
export type Rules = Partial<Record<Gesture, Rule>>;
export interface GestureEvent { type: 'begin' | 'end'; gesture: Gesture }

interface Gate { isActive: boolean; since: number | null; lastSeen: number; readyAt: number; isArmed: boolean }
interface Trace extends HandTrace { others: HandFeatures['others']; pinch: number; isPinchOpen: boolean }

export interface GestureState {
  tracking: 'none' | 'recovering' | 'ready';
  t: number;
  since: number;
  lastSeen: number;
  hand: HandFeatures | null;
  gates: Partial<Record<Gesture, Gate>>;
  trail: readonly Trace[];
  /** Cú vuốt gần nhất đã phát lệnh, và nhịp gạt gần nhất kể cả khi bị bỏ qua. */
  lastSwipe: { gesture: Swipe; t: number } | null;
  lastStroke: { gesture: Swipe; t: number } | null;
  twoFingers: TwoFingers | null;
  lastTap: number;
  isPointing: boolean;
  pointingSince: number;
}

export interface GestureFrame {
  state: GestureState;
  events: GestureEvent[];
  /** Mất tay đủ lâu để coi là mất tracking: phải nhả mọi thứ đang giữ. */
  isLost: boolean;
  label: Label | null;
  confidence: number;
  /** Tiến độ giữ cử chỉ 0..1 để hiển thị. */
  hold: { gesture: Gesture; progress: number } | null;
  /** Tốc độ các đầu ngón, theo lòng bàn tay mỗi giây. */
  speed: number;
  /** Hai ngón đang khép để bấm: 0 là không, 1 là chắc chắn sắp chạm. Con trỏ được ghìm lại theo mức này. */
  closing: number;
}

/** Thấp hơn ngưỡng bật chừng này mới coi là đã thôi cử chỉ, tránh bật/tắt liên tục quanh ngưỡng. */
export const HYSTERESIS = 0.15;
const PINCH_HYSTERESIS = 0.2;
/** Thiếu tay ngắn hơn mức này chỉ là model bỏ sót khung hình, chưa phải mất tracking. */
export const LOST_MS = 150;
export const RECOVERY_MS = 250;
const END_MS = 50;
const POINTING_DEBOUNCE_MS = 50;
/**
 * Độ duỗi để bắt đầu chỉ và để còn được coi là đang chỉ. Khoảng đệm giữa hai mức giữ cho ngón trỏ hơi co
 * hoặc ngón giữa hơi nhấc lên không làm con trỏ khựng.
 */
const POINTING = { indexOn: EXTENDED, indexOff: 1, middleOn: 1.05, middleOff: EXTENDED };
const TRAIL_MS = 1000;
const SPEED_WINDOW_MS = 100;
/** Tốc độ tính theo lòng bàn tay mỗi giây. */
const STEADY_SPEED = 1.5;
/** Tay không thể đi xa chừng này giữa hai khung hình: model vừa bắt nhầm sang tay hoặc vật khác. */
const JUMP_PALMS = 2.5;

/**
 * Điều kiện để một lần khép ngón được coi là cố ý, đo trên video tay thật:
 * bấm thật có ngón trỏ duỗi mở ngay trước đó, ba ngón kia đứng yên và tay gần như không di chuyển.
 */
const PINCH = { openRatio: 0.45, openMs: 60, maxClosingMs: 800, othersChange: 0.35, maxSpeed: 6, maxPalmSpeed: 3 };
/**
 * Đoán hai ngón sẽ cách nhau bao nhiêu sau `windowMs` nữa nếu cứ khép như vừa rồi: từ `unsure` trở lên là chưa chắc bấm,
 * tới `sure` là chắc. Chỉ xét khoảng cách hiện tại thì ngón trỏ vẽ vòng ngang qua ngón cái cũng bị ghìm.
 */
const CLOSING = { windowMs: 60, minDrop: 0.08, stillClosing: 0.03, unsure: 0.35, sure: 0 };
/** Đã khép tới gần chạm thì giữ mức ghìm thêm một nhịp, vì sát lúc chạm hai ngón chậm lại. */
const NEARLY_TOUCHING = { pinch: 0.35, forMs: 100 };
/** Bấm thật khép trong 66–198 ms. Khép chậm hơn hẳn thường là tay thả lỏng, nên đòi hai ngón sát nhau hơn. */
const SLOW_CLOSING = { afterMs: 300, extraConfidence: 0.1 };
const SWIPE_RETURN_MS = 700;
const OPPOSITE: Record<Swipe, Swipe> = { Swipe_Left: 'Swipe_Right', Swipe_Right: 'Swipe_Left', Swipe_Up: 'Swipe_Down', Swipe_Down: 'Swipe_Up' };

const NEW_GATE: Gate = { isActive: false, since: null, lastSeen: 0, readyAt: 0, isArmed: true };

export const initialGesture = (): GestureState => ({
  tracking: 'none', t: 0, since: 0, lastSeen: -Infinity, hand: null, gates: {}, trail: [], lastSwipe: null, lastStroke: null, twoFingers: null, lastTap: -Infinity, isPointing: false, pointingSince: 0,
});

export function rulesFor(mappings: readonly Mapping[], isPaused: boolean): Rules {
  const active = mappings.filter((m) => m.enabled && (!isPaused || m.action.type === 'togglePause'));
  return Object.fromEntries(active.flatMap((m) => m.trigger.map((g) => [g, { confidence: m.confidence, holdMs: m.holdMs, cooldownMs: m.cooldownMs }])));
}

const hasPointingShape = (hand: HandFeatures, was: boolean): boolean =>
  hand.canPoint && hand.index > (was ? POINTING.indexOff : POINTING.indexOn) && hand.others[0] < (was ? POINTING.middleOff : POINTING.middleOn);

const palmsBetween = (a: Point, b: Point, palm: Point) => Math.hypot((a.x - b.x) / palm.x, (a.y - b.y) / palm.y);

/** Đang bám tay nào thì giữ tay đó, kể cả khi nhãn trái/phải chập chờn; chỉ dùng nhãn lúc bắt đầu. */
function chooseHand(hands: readonly HandFeatures[], previous: HandFeatures | null, side: Config['hand']): HandFeatures | null {
  if (previous) {
    const nearest = [...hands].sort((a, b) => distance(a.center, previous.center) - distance(b.center, previous.center))[0];
    return nearest && palmsBetween(previous.center, nearest.center, previous.palm) <= JUMP_PALMS ? nearest : null;
  }
  const wanted = hands.filter((h) => side === 'any' || h.side.toLowerCase() === side);
  return [...wanted].sort((a, b) => b.palm.y - a.palm.y)[0] ?? null;
}

interface GateInput {
  confidence: number;
  /** Tín hiệu để biết đã nhả; với chụm ngón khác tín hiệu nhấn vì nắm chặt hơn khi đang kéo không phải là nhả. */
  release: number;
  hysteresis: number;
  /** Tay đang ở tư thế cho phép bắt đầu. */
  canBegin: boolean;
  /** null: chỉ cần tụt dưới ngưỡng là sẵn sàng cho lần sau. */
  isArmed: boolean | null;
}

function stepGate(gate: Gate, input: GateInput, rule: Rule, t: number): { gate: Gate; event: GestureEvent['type'] | null } {
  const isBelow = input.release < rule.confidence - input.hysteresis;
  if (gate.isActive) {
    if (!isBelow) return { gate: { ...gate, lastSeen: t }, event: null };
    if (t - gate.lastSeen < END_MS) return { gate, event: null };
    return { gate: { ...gate, isActive: false, since: null, isArmed: input.isArmed ?? true, readyAt: t + rule.cooldownMs }, event: 'end' };
  }
  const isArmed = input.isArmed ?? (gate.isArmed || isBelow);
  // Đã bắt đầu đếm thì chịu được một khung hình tụt điểm nhẹ, miễn chưa xuống dưới mức nhả.
  const isHeld = input.confidence >= rule.confidence || (gate.since !== null && !isBelow);
  if (!isArmed || !isHeld || !input.canBegin || t < gate.readyAt) return { gate: { ...gate, isArmed, since: null }, event: null };
  const since = gate.since ?? t;
  if (t - since < rule.holdMs) return { gate: { ...gate, isArmed, since }, event: null };
  return { gate: { ...gate, isArmed, since: null, lastSeen: t, isActive: true }, event: 'begin' };
}

/**
 * Thời gian khép tính từ lúc ngón trỏ còn duỗi mở, hoặc null nếu không phải một cú bấm cố ý:
 * chưa từng mở, cả bàn tay cùng khép (nắm), hay tay đang vung.
 */
function closingTime(trail: readonly Trace[], t: number, speed: number, palmSpeed: number): number | null {
  const lastOpen = trail.findLastIndex((p) => p.isPinchOpen);
  if (lastOpen < 0 || speed > PINCH.maxSpeed || palmSpeed > PINCH.maxPalmSpeed) return null;
  const firstOpen = trail.slice(0, lastOpen).findLastIndex((p) => !p.isPinchOpen) + 1;
  const elapsed = t - trail[lastOpen]!.t;
  if (elapsed > PINCH.maxClosingMs || trail[lastOpen]!.t - trail[firstOpen]!.t < PINCH.openMs) return null;
  // Tính từ lúc còn mở tới giờ, nên nắm tay rồi giữ nguyên cũng không thành chụm muộn.
  const path = trail.slice(Math.max(firstOpen, lastOpen - 2)).map((p) => p.others);
  const change = Math.max(...[0, 1, 2].map((finger) => Math.max(...path.map((o) => o[finger]!)) - Math.min(...path.map((o) => o[finger]!))));
  return change <= PINCH.othersChange ? elapsed : null;
}

function closingAt(trail: readonly Trace[], i: number): number {
  const { t, pinch } = trail[i]!;
  const [previous, before] = [trail[i - 1]?.pinch ?? pinch, trail.slice(0, i).findLast((p) => t - p.t >= CLOSING.windowMs)?.pinch ?? pinch];
  const drop = before - pinch;
  if (drop < CLOSING.minDrop || previous - pinch < CLOSING.stillClosing) return 0;
  return clamp((CLOSING.unsure - (pinch - drop)) / (CLOSING.unsure - CLOSING.sure), 0, 1);
}

function closingLevel(trail: readonly Trace[]): number {
  const last = trail.length - 1;
  if (trail[last]!.pinch >= NEARLY_TOUCHING.pinch) return closingAt(trail, last);
  return Math.max(...trail.flatMap((p, i) => (trail[last]!.t - p.t <= NEARLY_TOUCHING.forMs ? [closingAt(trail, i)] : [])));
}

/** Đưa cả bàn tay về chỗ cũ sau khi vuốt không phải là một cú vuốt ngược chiều. */
const isReturn = (found: Swipe, last: GestureState['lastStroke'], t: number) => last !== null && found === OPPOSITE[last.gesture] && t - last.t < SWIPE_RETURN_MS;

/**
 * Bước của máy trạng thái cử chỉ cho một khung hình. Hàm thuần: cùng đầu vào cho cùng đầu ra.
 * Không sự kiện nào sinh ra từ một khung hình đơn lẻ, vì mọi cổng đều đòi giữ ít nhất holdMs.
 */
export function stepGesture(state: GestureState, hands: readonly HandSample[], t: number, aspect: number, rules: Rules, side: Config['hand']): GestureFrame {
  const hand = chooseHand(hands.map((h) => extractFeatures(h, aspect)), state.tracking === 'none' ? null : state.hand, side);
  const quiet = { events: [], isLost: false, label: null, confidence: 0, hold: null, speed: 0, closing: 0 };
  if (!hand) {
    const isLost = state.tracking !== 'none' && t - state.lastSeen >= LOST_MS;
    return { ...quiet, state: isLost ? { ...initialGesture(), t } : { ...state, t }, isLost };
  }
  if (state.tracking === 'none') return { ...quiet, state: { ...initialGesture(), tracking: 'recovering', t, since: t, lastSeen: t, hand } };

  const isPinchOpen = hand.isIndexExtended && hand.pinch > PINCH.openRatio;
  const { center, tips, knuckles, wrist, palm, others, pinch, isOpen } = hand;
  const trace: Trace = { t, center, tips, knuckles, wrist, palm, others, pinch, isOpen, isPinchOpen, extension: (others[0] + others[1] + others[2]) / 3 };
  const trail = [...state.trail.filter((p) => t - p.t <= TRAIL_MS), trace];
  const reference = trail.findLast((p) => t - p.t >= SPEED_WINDOW_MS) ?? trail[0]!;
  const seconds = Math.max(t - reference.t, 1) / 1000;
  const speed = palmsBetween(trace.tips, reference.tips, hand.palm) / seconds;
  const palmSpeed = palmsBetween(trace.center, reference.center, hand.palm) / seconds;
  const isReady = state.tracking === 'ready' || t - state.since >= RECOVERY_MS;

  // Đang chụm hoặc sắp chụm thì không xét thế tay: khép ngón đi qua các hình dạng giống nắm tay.
  const blocksPoses = (state.gates.Pinch?.isActive ?? false) || (rules.Pinch !== undefined && hand.pinchConfidence >= rules.Pinch.confidence - HYSTERESIS);
  const closing = closingTime(trail, t, speed, palmSpeed);
  const inputFor = (g: Gesture): GateInput => {
    if (g === 'Pinch') {
      const penalty = closing !== null && closing > SLOW_CLOSING.afterMs ? SLOW_CLOSING.extraConfidence : 0;
      return { confidence: hand.pinchConfidence - penalty, release: hand.closeness, hysteresis: PINCH_HYSTERESIS, canBegin: isReady, isArmed: closing !== null };
    }
    const confidence = isPose(g) && !blocksPoses ? hand.poses[g] : 0;
    return { confidence, release: confidence, hysteresis: HYSTERESIS, canBegin: isReady && palmSpeed < STEADY_SPEED, isArmed: null };
  };

  const stepped = GESTURES.filter((g) => rules[g] && !isMomentary(g)).map((g) => ({ gesture: g, ...stepGate(state.gates[g] ?? NEW_GATE, inputFor(g), rules[g]!, t) }));
  const gates = Object.fromEntries(stepped.map((s) => [s.gesture, s.gate])) as GestureState['gates'];
  const isPressing = gates.Pinch?.isActive ?? false;
  const found = isReady && !isPressing ? detectSwipe(trail, (g) => rules[g]?.confidence ?? null) : null;
  const stroke = found && !isReturn(found, state.lastStroke, t) ? found : null;
  const swipe = stroke && t - (state.lastSwipe?.t ?? -Infinity) >= rules[stroke]!.cooldownMs ? stroke : null;
  const wantsPointing = hasPointingShape(hand, state.isPointing);
  const tap = rules[TAP] && isReady ? stepTap(state.twoFingers, { hand, t, isPointingShape: wantsPointing, wasPointing: state.isPointing }) : { state: null, isTap: false };
  const isTap = tap.isTap && t - state.lastTap >= rules[TAP]!.cooldownMs;
  const momentary = swipe ?? (isTap ? TAP : null);
  const events: GestureEvent[] = [
    ...stepped.flatMap((s) => (s.event ? [{ type: s.event, gesture: s.gesture }] : [])),
    // Vuốt và chạm cắt ngang thế tay đang giữ (ví dụ đang cuộn), nên kết thúc nó trước.
    ...(momentary ? stepped.filter((s) => s.gate.isActive && s.event !== 'end').map((s) => ({ type: 'end' as const, gesture: s.gesture })) : []),
    ...(momentary ? [{ type: 'begin' as const, gesture: momentary }] : []),
  ];
  const settled = momentary ? (Object.fromEntries(stepped.map((s) => [s.gesture, { ...s.gate, isActive: false, isArmed: false, since: null }])) as GestureState['gates']) : gates;

  // Chờ hai khung hình liên tiếp để con trỏ không giật khi thế tay chập chờn. Còn đang xét chạm hai ngón thì chưa cho đi tiếp, để bấm đúng chỗ.
  const pointingSince = wantsPointing === state.isPointing ? t : state.pointingSince;
  const isChanging = wantsPointing !== state.isPointing && t - pointingSince >= POINTING_DEBOUNCE_MS && !(wantsPointing && (tap.state || isTap));
  const isPointing = isChanging ? wantsPointing : state.isPointing;

  const waiting = stepped.find((s) => s.gate.since !== null);
  const shown = momentary ?? stepped.find((s) => s.gate.isActive)?.gesture ?? waiting?.gesture ?? null;
  return {
    state: {
      tracking: isReady ? 'ready' : 'recovering', t, since: state.since, lastSeen: t, hand, gates: settled, isPointing, pointingSince,
      trail: found ? [trace] : trail,
      lastSwipe: swipe ? { gesture: swipe, t } : state.lastSwipe,
      lastStroke: stroke ? { gesture: stroke, t } : state.lastStroke,
      twoFingers: tap.state, lastTap: isTap ? t : state.lastTap,
    },
    events,
    isLost: false,
    label: shown ?? (isPointing ? 'Point' : null),
    confidence: shown && !isMomentary(shown) ? inputFor(shown).confidence : shown || isPointing ? 1 : 0,
    hold: waiting ? { gesture: waiting.gesture, progress: clamp((t - waiting.gate.since!) / rules[waiting.gesture]!.holdMs, 0, 1) } : null,
    speed,
    closing: !rules.Pinch ? 0 : gates.Pinch?.since ? 1 : closingLevel(trail),
  };
}
