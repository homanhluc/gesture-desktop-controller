import type { Config, Mapping } from '../../shared/config';
import { clamp, distance, type Point } from '../../shared/geometry';
import { GESTURES, isPose, isSwipe, isTouch, TOUCHES, type Gesture, type Label, type Swipe, type Touch } from '../../shared/gestures';
import { except, extractFeatures, mean, type HandFeatures, type HandSample } from './landmarks';
import { detectSwipe, type HandTrace } from './swipe';
import { chooseFinger, closingLevel, followContact, holdLevel, readClosing, type Contact, type FingerTrace } from './touch';

/** Ngưỡng cho một cử chỉ, lấy từ mapping của profile đang dùng. */
export interface Rule { confidence: number; holdMs: number; cooldownMs: number }
export type Rules = Partial<Record<Gesture, Rule>>;
export interface GestureEvent { type: 'begin' | 'end'; gesture: Gesture }

interface Gate { isActive: boolean; since: number | null; lastSeen: number; readyAt: number; isArmed: boolean }
type Trace = HandTrace & FingerTrace;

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
  contact: Contact | null;
  isPointing: boolean;
  /** Lần cuối thế tay còn khớp với `isPointing`, hoặc lúc `isPointing` vừa đổi. */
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
  /** Ngón đang chạm vào ngón cái. */
  touch: Touch | null;
  /** Thứ tự của ngón đó (0 là trỏ), chỉ ở đúng khung hình nhận ra cú chạm. */
  touched: number | null;
  /** Có ngón đang khép vào ngón cái: 0 là không, 1 là chắc chắn sắp chạm. Con trỏ được ghìm lại theo mức này. */
  closing: number;
}

/** Thấp hơn ngưỡng bật chừng này mới coi là đã thôi cử chỉ, tránh bật/tắt liên tục quanh ngưỡng. */
export const HYSTERESIS = 0.15;
const TOUCH_HYSTERESIS = 0.2;
/** Thiếu tay ngắn hơn mức này chỉ là model bỏ sót khung hình, chưa phải mất tracking. */
export const LOST_MS = 150;
export const RECOVERY_MS = 250;
const END_MS = 50;
/** Thế tay phải đổi hẳn chừng này mới tính. Lúc thôi dẫn chờ thêm một khung hình, để ngón co lại thoáng qua không làm con trỏ khựng. */
const POINTING_DEBOUNCE_MS = { start: 50, stop: 80 };
/**
 * Con trỏ chạy khi bàn tay thả lỏng. Ba thế có nghĩa riêng thì không: nắm lại để nghỉ, xoè thẳng để vuốt hoặc tạm dừng,
 * giơ hai ngón để cuộn. `on` là mức để bắt đầu dẫn con trỏ, `off` là mức để thôi; khoảng đệm giữa hai mức giữ cho con trỏ
 * không khựng khi các ngón nhúc nhích. `fist` xét ngón duỗi nhất, `flat` xét trung bình bốn ngón.
 */
const POINTING = { on: { fist: 1, flat: 1.22, palm: 0.6, twoFingers: 0.4 }, off: { fist: 0.92, flat: 1.25, palm: 0.7, twoFingers: 0.6 } };
const TRAIL_MS = 1000;
const SPEED_WINDOW_MS = 100;
/** Tốc độ tính theo lòng bàn tay mỗi giây. */
const STEADY_SPEED = 1.5;
/** Tay không thể đi xa chừng này giữa hai khung hình: model vừa bắt nhầm sang tay hoặc vật khác. */
const JUMP_PALMS = 2.5;
/** Bấm thật khép trong 66–244 ms. Khép chậm hơn hẳn thường là tay thả lỏng, nên đòi hai ngón sát nhau hơn. */
const SLOW_CLOSING = { afterMs: 300, extraConfidence: 0.1 };
/** Cú thứ hai của double click thường nhẹ hơn cú đầu, nên ngay sau khi chạm thì cùng ngón đó được nhận dễ hơn. */
const AGAIN = { withinMs: 600, bonus: 0.1 };
const SWIPE_RETURN_MS = 700;
const OPPOSITE: Record<Swipe, Swipe> = { Swipe_Left: 'Swipe_Right', Swipe_Right: 'Swipe_Left', Swipe_Up: 'Swipe_Down', Swipe_Down: 'Swipe_Up' };

const NEW_GATE: Gate = { isActive: false, since: null, lastSeen: 0, readyAt: 0, isArmed: true };

export const initialGesture = (): GestureState => ({
  tracking: 'none', t: 0, since: 0, lastSeen: -Infinity, hand: null, gates: {}, trail: [], lastSwipe: null, lastStroke: null, contact: null, isPointing: false, pointingSince: 0,
});

export function rulesFor(mappings: readonly Mapping[], isPaused: boolean): Rules {
  const active = mappings.filter((m) => m.enabled && (!isPaused || m.action.type === 'togglePause'));
  return Object.fromEntries(active.flatMap((m) => m.trigger.map((g) => [g, { confidence: m.confidence, holdMs: m.holdMs, cooldownMs: m.cooldownMs }])));
}

function hasPointingShape(hand: HandFeatures, was: boolean): boolean {
  const limit = was ? POINTING.off : POINTING.on;
  const isFlat = mean(hand.reaches) >= limit.flat || hand.poses.Open_Palm >= limit.palm;
  return hand.canPoint && !isFlat && Math.max(...hand.reaches) > limit.fist && hand.poses.Victory < limit.twoFingers;
}

const palmsBetween = (a: Point, b: Point, palm: Point) => Math.hypot((a.x - b.x) / palm.x, (a.y - b.y) / palm.y);

/** Đang bám tay nào thì giữ tay đó, kể cả khi nhãn trái/phải chập chờn; chỉ dùng nhãn lúc bắt đầu. */
function chooseHand(hands: readonly HandFeatures[], previous: HandFeatures | null, side: Config['hand']): HandFeatures | null {
  if (previous) {
    const nearest = [...hands].sort((a, b) => distance(a.points.palm, previous.points.palm) - distance(b.points.palm, previous.points.palm))[0];
    return nearest && palmsBetween(previous.points.palm, nearest.points.palm, previous.palm) <= JUMP_PALMS ? nearest : null;
  }
  const wanted = hands.filter((h) => side === 'any' || h.side.toLowerCase() === side);
  return [...wanted].sort((a, b) => b.palm.y - a.palm.y)[0] ?? null;
}

interface GateInput {
  confidence: number;
  /** Tín hiệu để biết đã nhả; với chạm ngón khác tín hiệu nhấn vì nắm chặt hơn khi đang kéo không phải là nhả. */
  release: number;
  hysteresis: number;
  /** Tay đang ở tư thế cho phép bắt đầu. */
  canBegin: boolean;
  /** null: chỉ cần tụt dưới ngưỡng là sẵn sàng cho lần sau. */
  isArmed: boolean | null;
  /** Đang đếm mà tụt điểm nhẹ một khung hình thì vẫn đếm tiếp, miễn chưa xuống dưới mức nhả. */
  toleratesDip: boolean;
}

/** `before` là lúc của khung hình ngay trước. */
function stepGate(gate: Gate, input: GateInput, rule: Rule, t: number, before: number): { gate: Gate; event: GestureEvent['type'] | null } {
  const isBelow = input.release < rule.confidence - input.hysteresis;
  if (gate.isActive) {
    if (!isBelow) return { gate: { ...gate, lastSeen: t }, event: null };
    // Camera chậm thì một khung hình đã dài hơn END_MS, nên đòi thêm: phải thấy ở hai khung liên tiếp.
    if (t - gate.lastSeen < END_MS || gate.lastSeen === before) return { gate, event: null };
    return { gate: { ...gate, isActive: false, since: null, isArmed: input.isArmed ?? true, readyAt: t + rule.cooldownMs }, event: 'end' };
  }
  const isArmed = input.isArmed ?? (gate.isArmed || isBelow);
  const isHeld = input.confidence >= rule.confidence || (input.toleratesDip && gate.since !== null && !isBelow);
  if (!isArmed || !isHeld || !input.canBegin || t < gate.readyAt) return { gate: { ...gate, isArmed, since: null }, event: null };
  const since = gate.since ?? t;
  if (t - since < rule.holdMs) return { gate: { ...gate, isArmed, since }, event: null };
  return { gate: { ...gate, isArmed, since: null, lastSeen: t, isActive: true }, event: 'begin' };
}

/** Đưa cả bàn tay về chỗ cũ sau khi vuốt không phải là một cú vuốt ngược chiều. */
const isReturn = (found: Swipe, last: GestureState['lastStroke'], t: number) => last !== null && found === OPPOSITE[last.gesture] && t - last.t < SWIPE_RETURN_MS;

const NOT_TOUCHING: GateInput = { confidence: 0, release: 0, hysteresis: TOUCH_HYSTERESIS, canBegin: false, isArmed: false, toleratesDip: false };

/** Mỗi lúc chỉ một ngón được chạm: ngón đang chạm, còn chưa ngón nào thì là ngón gần ngón cái nhất. */
function readTouch({ gates, contact }: GestureState, hand: HandFeatures, trail: readonly Trace[], speed: number, palmSpeed: number, rules: Rules): { gesture: Touch; from: number; input: GateInput } | null {
  const held = TOUCHES.find((g) => gates[g]?.isActive);
  const finger = held ? TOUCHES.indexOf(held) : chooseFinger(trail, TOUCHES.flatMap((g, i) => (rules[g] ? [i] : [])));
  if (finger === null) return null;
  const closing = readClosing(trail, finger, { speed, palmSpeed }, contact);
  const penalty = closing && closing.elapsed > SLOW_CLOSING.afterMs ? SLOW_CLOSING.extraConfidence : 0;
  const bonus = contact?.finger === finger && trail.at(-1)!.t - contact.since < AGAIN.withinMs ? AGAIN.bonus : 0;
  const from = closing?.from ?? 1;
  const gap = hand.gaps[finger]!;
  const release = holdLevel(gap, held && contact ? contact : { from, lowest: gap, isMoved: false });
  // Ngón trỏ bấm nhanh và nhiều nhất nên dễ tính hơn. Ba ngón kia chỉ lướt ngang ngón cái một khung hình thì chưa phải chạm.
  return { gesture: TOUCHES[finger]!, from, input: { ...NOT_TOUCHING, confidence: Math.min(1, hand.touches[finger]! + bonus) - penalty, release, canBegin: true, isArmed: closing !== null, toleratesDip: finger === 0 } };
}

/**
 * Bước của máy trạng thái cử chỉ cho một khung hình. Hàm thuần: cùng đầu vào cho cùng đầu ra.
 * Không sự kiện nào sinh ra từ một khung hình đơn lẻ, vì mọi cổng đều đòi giữ ít nhất holdMs.
 */
export function stepGesture(state: GestureState, hands: readonly HandSample[], t: number, aspect: number, rules: Rules, side: Config['hand']): GestureFrame {
  const hand = chooseHand(hands.map((h) => extractFeatures(h, aspect)), state.tracking === 'none' ? null : state.hand, side);
  const quiet = { events: [], isLost: false, label: null, confidence: 0, hold: null, speed: 0, touch: null, touched: null, closing: 0 };
  if (!hand) {
    const isLost = state.tracking !== 'none' && t - state.lastSeen >= LOST_MS;
    return { ...quiet, state: isLost ? { ...initialGesture(), t } : { ...state, t }, isLost };
  }
  if (state.tracking === 'none') return { ...quiet, state: { ...initialGesture(), tracking: 'recovering', t, since: t, lastSeen: t, hand } };

  const wantsPointing = hasPointingShape(hand, state.isPointing);
  const isSettled = t - state.pointingSince >= POINTING_DEBOUNCE_MS[state.isPointing ? 'stop' : 'start'];
  const isPointing = isSettled ? wantsPointing : state.isPointing;

  const { points, tips, knuckles, wrist, palm, gaps, reaches } = hand;
  // Đang dẫn con trỏ thì không bao giờ là vuốt, dù tay di nhanh tới đâu.
  const trace: Trace = { t, center: points.palm, tips, knuckles, wrist, palm, gaps, reaches, isOpen: hand.isOpen && !wantsPointing, extension: mean(except(reaches, 0)) };
  const trail = [...state.trail.filter((p) => t - p.t <= TRAIL_MS), trace];
  const reference = trail.findLast((p) => t - p.t >= SPEED_WINDOW_MS) ?? trail[0]!;
  const seconds = Math.max(t - reference.t, 1) / 1000;
  const speed = palmsBetween(trace.tips, reference.tips, hand.palm) / seconds;
  const palmSpeed = palmsBetween(trace.center, reference.center, hand.palm) / seconds;
  const isReady = state.tracking === 'ready' || t - state.since >= RECOVERY_MS;

  const near = readTouch(state, hand, trail, speed, palmSpeed, rules);
  // Đang chạm hoặc sắp chạm thì không xét thế tay: khép ngón đi qua các hình dạng giống nắm tay.
  const blocksPoses = near !== null && (state.gates[near.gesture]?.isActive || (near.input.isArmed === true && near.input.confidence >= rules[near.gesture]!.confidence - HYSTERESIS));
  const inputFor = (g: Gesture): GateInput => {
    if (isTouch(g)) return near?.gesture === g ? { ...near.input, canBegin: isReady } : NOT_TOUCHING;
    // Xoè tay khi còn đang dẫn con trỏ thì chưa phải là xoè để tạm dừng.
    const confidence = isPose(g) && !blocksPoses && !(g === 'Open_Palm' && isPointing) ? hand.poses[g] : 0;
    return { confidence, release: confidence, hysteresis: HYSTERESIS, canBegin: isReady && palmSpeed < STEADY_SPEED, isArmed: null, toleratesDip: true };
  };

  const stepped = GESTURES.filter((g) => rules[g] && !isSwipe(g)).map((g) => ({ gesture: g, ...stepGate(state.gates[g] ?? NEW_GATE, inputFor(g), rules[g]!, t, state.t) }));
  const gates = Object.fromEntries(stepped.map((s) => [s.gesture, s.gate])) as GestureState['gates'];
  const touch = TOUCHES.find((g) => gates[g]?.isActive) ?? null;
  const found = isReady && !touch ? detectSwipe(trail, (g) => rules[g]?.confidence ?? null) : null;
  const stroke = found && !isReturn(found, state.lastStroke, t) ? found : null;
  const swipe = stroke && t - (state.lastSwipe?.t ?? -Infinity) >= rules[stroke]!.cooldownMs ? stroke : null;
  const events: GestureEvent[] = [
    ...stepped.flatMap((s) => (s.event ? [{ type: s.event, gesture: s.gesture }] : [])),
    // Vuốt cắt ngang thế tay đang giữ (ví dụ đang cuộn), nên kết thúc nó trước.
    ...(swipe ? stepped.filter((s) => s.gate.isActive && s.event !== 'end').map((s) => ({ type: 'end' as const, gesture: s.gesture })) : []),
    ...(swipe ? [{ type: 'begin' as const, gesture: swipe }] : []),
  ];
  const settled = swipe ? (Object.fromEntries(stepped.map((s) => [s.gesture, { ...s.gate, isActive: false, isArmed: false, since: null }])) as GestureState['gates']) : gates;
  const touched = touch && events.some((e) => e.type === 'begin' && e.gesture === touch) ? TOUCHES.indexOf(touch) : null;

  const waiting = stepped.find((s) => s.gate.since !== null);
  const shown = swipe ?? stepped.find((s) => s.gate.isActive)?.gesture ?? waiting?.gesture ?? null;
  return {
    state: {
      tracking: isReady ? 'ready' : 'recovering', t, since: state.since, lastSeen: t, hand, gates: settled, isPointing, pointingSince: wantsPointing === state.isPointing || isPointing !== state.isPointing ? t : state.pointingSince,
      trail: found ? [trace] : trail,
      lastSwipe: swipe ? { gesture: swipe, t } : state.lastSwipe,
      lastStroke: stroke ? { gesture: stroke, t } : state.lastStroke,
      contact: contactAfter(state.contact, touch, touched, near?.from ?? 1, hand, t),
    },
    events,
    isLost: false,
    label: shown ?? (isPointing ? 'Point' : null),
    confidence: shown && !isSwipe(shown) ? inputFor(shown).confidence : shown || isPointing ? 1 : 0,
    hold: waiting ? { gesture: waiting.gesture, progress: clamp((t - waiting.gate.since!) / rules[waiting.gesture]!.holdMs, 0, 1) } : null,
    speed,
    touch,
    touched,
    closing: Math.max(0, ...TOUCHES.map((g, finger) => (!rules[g] ? 0 : gates[g]?.since ? 1 : closingLevel(trail, finger)))),
  };
}

function contactAfter(last: Contact | null, touch: Touch | null, touched: number | null, from: number, hand: HandFeatures, t: number): Contact | null {
  if (touched !== null) return { finger: touched, since: t, from, lowest: hand.gaps[touched]!, at: hand.points.palm, isMoved: false };
  return touch && last ? followContact(last, hand) : last;
}
