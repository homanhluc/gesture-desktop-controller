import type { Button, Config } from '../shared/config';
import { clampToRect, distance, type Point, type Rect } from '../shared/geometry';
import { CLOSE_HOLD, type Hold, type Swappable, type Touch } from '../shared/gestures';
import type { Key } from '../shared/keys';
import { initialInteraction, releaseHeld, stepInteraction, type Intent, type InteractionState, type Phase } from './action';
import {
  initialGesture, initialPresence, initialSigns, shapeOf, stepGesture, stepPresence, stepSigns,
  type GestureFrame, type GestureState, type HandSample, type PresenceState, type Sign, type SignState,
} from './gesture';
import {
  DEFAULT_RANGE, evened, handZone, initialCursor, initialLean, isClosing, isOpening, isReaching, isTapping, layoutSignature, LEAN_HOLD_MS, LEAN_SLACK, settle, stepCursor, stepLean, targetOf, TRAIL_MS, usable,
  type CursorContext, type CursorState, type Display, type LeanState, type Shift, type Trail,
} from './pointer';

/** Lệnh gửi cho hệ điều hành, đã tính xong toạ độ vật lý. */
export type Command =
  | { type: 'move'; at: Point }
  | { type: 'button'; button: Button; isDown: boolean; clicks: number }
  /** Cuộn trang, tính bằng nấc con lăn và có thể lẻ: số dương là cuộn xuống. */
  | { type: 'scroll'; notches: number }
  /** Mở chỗ chọn ứng dụng, như bấm phím Win. */
  | { type: 'apps' }
  /** Đóng ứng dụng đang dùng, như bấm Alt+F4. */
  | { type: 'close' }
  /** Bấm một tổ hợp phím mà người dùng gán cho cử chỉ của họ. */
  | { type: 'keys'; keys: readonly Key[] };
/** Việc người dùng vừa làm được, để giao diện báo lại. Thao tác đổi được việc thì chỉ nói là thao tác nào, tên việc nằm trong cài đặt. */
export type Act = 'left' | 'double' | 'scroll' | 'sign' | Swappable;

/** Thế tay người dùng tự đặt, kèm lệnh phải gửi trên máy này. */
export interface BoundSign extends Sign { commands: readonly Command[] }
/** Lệnh của ba thao tác đổi được việc, rỗng là không làm gì. `hold` là chữ V phải giơ bao lâu, null khi chữ V không có việc. */
export interface Jobs extends Readonly<Record<Swappable, readonly Command[]>> { hold: Hold | null }

export interface SessionContext {
  config: Pick<Config, 'hand' | 'speed' | 'displayId' | 'range'>;
  displays: readonly Display[];
  aspect: number;
  isPaused: boolean;
  signs?: readonly BoundSign[];
  /** Không có thì là việc ban đầu, chưa ai đổi gì. */
  jobs?: Jobs;
  /** Khung mặt vừa dò được, theo ảnh gốc. null là dò mà không thấy, không có là khung hình này không dò. */
  head?: Rect | null;
  /** Đồng hồ để đo từng engine. Không có thì không đo. */
  now?: () => number;
}

export interface SessionState {
  presence: PresenceState;
  gesture: GestureState;
  signs: SignState;
  interaction: InteractionState;
  cursor: CursorState;
  lean: LeanState;
  /** Bố cục các màn và màn đang điều khiển: đổi là mọi toạ độ cũ hết đúng. */
  layout: string;
  trail: readonly Trail[];
  /** Chỗ nhấn gần nhất: cú thứ hai của double click phải rơi đúng vào đó. */
  lastPress: Point | null;
}

export interface SessionView {
  phase: Phase;
  touch: Touch | null;
  act: Act | null;
  /** Thế tay tự đặt đang giơ: một cử chỉ riêng, hoặc thế mới của một thao tác có sẵn. */
  sign: string | null;
  /** Tay đang ở trên đầu, trên mặt: làm việc khác, không phải ra lệnh. */
  isAway: boolean;
  /** Trang đang cuộn chiều nào, cùng dấu với số nấc gửi đi. 0 là chưa cuộn hoặc đang chờ cú vuốt mới. */
  scroll: 0 | 1 | -1;
  side: 'Left' | 'Right' | null;
  /** Chỗ điều khiển con trỏ trong khung hình đã lật gương. */
  control: Point | null;
  /** Vùng tay ứng với cả màn hình, cùng hệ toạ độ. */
  zone: readonly Point[] | null;
}

export interface SessionResult {
  state: SessionState;
  commands: Command[];
  view: SessionView;
  /** Từng engine tốn bao nhiêu mili giây cho khung hình này. */
  times: Record<'gesture' | 'pointer' | 'action', number>;
}

export const initialSession = (): SessionState => ({ presence: initialPresence(), gesture: initialGesture(), signs: initialSigns(), interaction: initialInteraction(), cursor: initialCursor(), lean: initialLean(), layout: '', trail: [], lastPress: null });

/** Ngả tay ra sau thì ngón trỏ trông gần ngón cái hơn mà vẫn thẳng (từ 0,91), còn bấm thì nó cong (khoảng 0,77). */
const CURLED_REACH = 0.9;

/** Cỡ bàn tay phải đổi bao nhiêu mới là ngả tay, tuỳ ngón đang làm gì. */
function slackOf({ contact, actedAt }: InteractionState, { touch }: GestureFrame, isFingerClosing: boolean, t: number): number {
  if (contact?.stage === 'dragging') return LEAN_SLACK.aiming;
  if (t - actedAt < LEAN_HOLD_MS) return LEAN_SLACK.tapping;
  if (contact?.stage === 'pressed') return LEAN_SLACK.pressed;
  return touch !== null || isFingerClosing ? LEAN_SLACK.tapping : LEAN_SLACK.aiming;
}

const fingerOf = (touch: Touch | null): 0 | 1 => (touch === 'middle' ? 1 : 0);

/** Mở tay ra ngay sau một cử chỉ riêng là để nghỉ, chưa phải bung để chọn ứng dụng. */
const AFTER_SIGN_MS = 500;

/** Việc đổi thế ngón vừa nhận ra ở khung hình này, nếu có. */
function shiftOf({ touch, isNew, state: { aiming } }: GestureFrame, { interaction: { contact, phase }, cursor }: SessionState, intents: readonly Intent[], isFrozen: boolean): Shift | null {
  // Đang đứng yên chờ giữa hai cú chạm thì chỗ ngắm vẫn là chỗ cũ, không lùi thêm lần nữa.
  if (isNew) return cursor.isFrozen ? null : { cause: 'start', finger: fingerOf(touch) };
  if (phase === 'dragging' && intents.some((i) => i.type === 'release')) return { cause: 'drop', finger: fingerOf(contact?.touch ?? null) };
  // Model hụt một khung hình thì thế tay không đổi: con trỏ chỉ đứng chờ, không lùi.
  return !cursor.isFrozen && isFrozen && !aiming.isOn ? { cause: 'stop', finger: 0 } : null;
}

const button = (name: Button, isDown: boolean, clicks = 1): Command => ({ type: 'button', button: name, isDown, clicks });

const click = (name: Button): Command[] => [button(name, true), button(name, false)];
/** Việc ban đầu của ba thao tác đổi được. */
export const USUAL_JOBS: Jobs = { middle: click('right'), burst: [{ type: 'apps' }], victory: [{ type: 'close' }], hold: CLOSE_HOLD };

const toCommands = (intents: readonly Intent[], jobs: Jobs): Command[] => intents.flatMap((intent): readonly Command[] => {
  switch (intent.type) {
    case 'press': return [button(intent.button, true, intent.count)];
    case 'release': return [button(intent.button, false, intent.count)];
    case 'click': return click(intent.button);
    case 'job': return jobs[intent.gesture];
    case 'scroll': return [intent];
  }
});

function actOf(intents: readonly Intent[], jobs: Jobs, isScrollStart: boolean): Act | null {
  const intent = intents.findLast((i) => i.type !== 'release');
  switch (intent?.type) {
    case 'scroll': return isScrollStart ? 'scroll' : null;
    case 'job': return jobs[intent.gesture].length > 0 ? intent.gesture : null;
    case 'press': return intent.count > 1 ? 'double' : 'left';
    case 'click': return 'left';
    default: return null;
  }
}

/**
 * Một khung hình landmark vào, danh sách lệnh hệ điều hành ra: cú chạm, rồi ý định của chuột, rồi con trỏ.
 * Hàm thuần nên kiểm thử được toàn bộ mà không cần chuột thật.
 */
export function stepSession(state: SessionState, hands: readonly HandSample[], t: number, ctx: SessionContext): SessionResult {
  const now = ctx.now ?? (() => 0);
  const { config, jobs = USUAL_JOBS } = ctx;
  const target = targetOf(ctx.displays, config.displayId, state.cursor.position);
  // Dùng mọi màn thì con trỏ tự sang màn khác, kể cả lúc đang kéo: đó không phải là đổi màn điều khiển.
  const layout = `${layoutSignature(ctx.displays)} > ${config.displayId === null ? '*' : (target?.id ?? '')}`;
  const isMoved = layout !== state.layout;
  // Bố cục hoặc màn đang điều khiển đổi: nhả nút đang giữ và bỏ mọi thứ tính theo toạ độ cũ.
  const dropped = isMoved ? toCommands(releaseHeld(state.interaction), jobs) : [];
  const base: SessionState = isMoved ? { ...initialSession(), presence: state.presence, gesture: state.gesture, cursor: initialCursor(state.cursor.position), layout } : state;

  const marks = [now()];
  const presence = stepPresence(base.presence, hands, ctx.head, ctx.aspect, t, base.interaction.phase === 'dragging');
  const frame = stepGesture(base.gesture, presence.isAway ? [] : hands, t, ctx.aspect, config.hand);
  const { hand } = frame.state;
  const known = ctx.isPaused ? [] : (ctx.signs ?? []);
  const sample = known.length > 0 && hand && frame.state.lastSeen === t ? hands.find((h) => h.side === hand.side) : undefined;
  const signed = stepSigns(base.signs, frame, sample ? shapeOf(sample, config.hand) : null, known, t);
  const fired = known.find((s) => s.id === signed.fired);
  marks.push(now());
  const isSeen = hand !== null && frame.state.lastSeen === t;
  const recent = base.trail.filter((p) => t - p.t <= TRAIL_MS);
  const lean = isSeen && config.range?.lean ? stepLean(base.lean, hand.palm.y, t, slackOf(base.interaction, frame, isClosing(recent, hand.gaps) && hand.index.reach / hand.index.bones < CURLED_REACH, t)) : base.lean;
  const lift = hand ? lean.steady * lean.unit * (config.range?.lean ?? 0) : 0;
  const lifted = (p: Point): Point => ({ x: p.x, y: p.y + lift });
  const { state: stepped, intents, isFrozen: isHeldStill, follow } = stepInteraction(base.interaction, frame, hand && lifted(hand.center), ctx.isPaused || !target, jobs.hold);
  const interaction = signed.held ? { ...stepped, burstFrom: Math.max(stepped.burstFrom, t + AFTER_SIGN_MS) } : stepped;
  const isFrozen = isHeldStill || signed.isFrozen;
  marks.push(now());

  const cursorCtx: CursorContext | null = target ? { screen: target.pixels, screens: config.displayId === null ? usable(ctx.displays).map((d) => d.pixels) : [], range: evened(config.range ?? DEFAULT_RANGE, target.pixels), speed: config.speed } : null;
  // Kéo bắt đầu khi tay đã đi một quãng: nhấn xuống ở chỗ đang ngắm trước, khung hình sau con trỏ mới đi.
  const isPressing = intents.some((i) => i.type === 'press');
  const isDragging = interaction.phase === 'dragging';
  const finger = isSeen ? { t, gaps: hand.gaps, knuckle: hand.knuckle, center: lifted(hand.center), straight: hand.index.reach / (frame.state.indexLength ?? hand.index.bones) } : null;
  // Mất tay thì giữ nguyên chỗ đặt tay, thấy lại sớm là con trỏ đi tiếp.
  const cursor = isSeen && finger && cursorCtx ? stepCursor(base.cursor, {
    t, control: lifted(hand.center), palm: hand.palm, isFrozen: isFrozen || isPressing, isDragging,
    tip: isDragging ? lifted(hand.pinch) : frame.state.aiming.isOn && frame.touch === null ? lifted(hand.tip) : null,
    follow: !isDragging && (isTapping(recent, finger) || isReaching(recent, finger)) ? 0 : follow, isOpening: isOpening(recent, finger), toThumb: finger.knuckle.toThumb,
  }, cursorCtx) : { ...base.cursor, isFrozen: true };
  const trail = cursor.position && cursor.steady && finger ? [...recent, { ...finger, at: cursor.position, steady: cursor.steady }] : hand ? base.trail : [];
  // Giơ một cử chỉ riêng mà ngón trỏ còn thẳng thì con trỏ vẫn đi theo ngón cho tới lúc đứng lại: lùi về trước khi tay đổi thế, để việc rơi đúng chỗ đang ngắm.
  const posed = signed.isFrozen && !base.cursor.isFrozen && frame.state.aiming.isOn ? signed.state.held : null;
  const shift = cursorCtx && (posed ? { cause: 'stop', finger: 0 } as const : shiftOf(frame, base, intents, cursor.isFrozen));
  const settled = shift && hand ? settle(trail, posed?.since ?? t, shift, hand.palm) : undefined;
  const press = intents.find((i) => i.type === 'press' || i.type === 'click');
  // Hệ điều hành chỉ nhận double click khi hai lần bấm gần như trùng chỗ.
  const aimed = press?.type === 'press' && press.count > 1 && base.lastPress ? base.lastPress : (settled?.at ?? cursor.position);
  // Con trỏ có thể vừa sang màn khác, hoặc vừa lùi về màn trước.
  const landed = aimed && (targetOf(ctx.displays, config.displayId, aimed) ?? target);
  const position = aimed && landed ? clampToRect(landed.pixels, aimed) : aimed;

  const next: CursorState = { ...cursor, position, held: settled && cursor.held ? { ...cursor.held, at: settled.steady } : cursor.held };
  const previous = base.cursor.position;
  const hasMoved = position !== null && (previous === null || distance(position, previous) >= 0.5);
  const zone = cursorCtx && handZone(next, cursorCtx);
  marks.push(now());
  return {
    state: {
      presence, gesture: frame.state, signs: signed.state, interaction, cursor: next, lean, layout, lastPress: press ? position : base.lastPress,
      // Con trỏ vừa được đặt lại chỗ khác: từ giờ lùi về lúc nào trước đó cũng là chỗ này, không phải chỗ ngón đã kéo nó tới.
      trail: settled && position ? trail.map((p) => ({ ...p, at: position })) : trail,
    },
    commands: [...dropped, ...(hasMoved ? [{ type: 'move', at: position } as const] : []), ...toCommands(intents, jobs), ...(fired?.commands ?? [])],
    view: {
      phase: presence.isAway && !ctx.isPaused ? 'tracking' : interaction.phase, touch: frame.touch, act: fired ? 'sign' : actOf(intents, jobs, !base.interaction.swipe?.direction), sign: signed.held, isAway: presence.isAway,
      scroll: interaction.swipe?.last ?? 0, side: hand?.side ?? (presence.isAway ? hands[0]!.side : null), control: hand && (cursor.steady ?? lifted(hand.center)), zone,
    },
    times: { gesture: marks[1]! - marks[0]!, action: marks[2]! - marks[1]!, pointer: marks[3]! - marks[2]! },
  };
}
