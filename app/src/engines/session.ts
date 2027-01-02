import type { NativeId } from '../shared/actions';
import { LENS_ZOOM, type Button, type Config } from '../shared/config';
import { clampToRect, palmsBetween, type Point, type Rect } from '../shared/geometry';
import { AT_ONCE, WHEEL_HOLD, type Swappable, type Touch } from '../shared/gestures';
import type { Key } from '../shared/keys';
import type { RingId } from '../shared/wheel';
import { initialInteraction, LIT, openedWheel, releaseHeld, restedFrom, stepInteraction, stepWheel, travelled, type Holds, type Intent, type InteractionState, type Phase, type Wheel } from './action';
import {
  initialGesture, initialPresence, initialSigns, REPEAT, shapeOf, stepGesture, stepPresence, stepSigns,
  type GestureFrame, type GestureState, type HandSample, type PresenceState, type Sign, type SignState,
} from './gesture';
import {
  DEFAULT_RANGE, distanceTo, evened, handZone, initialCursor, initialLean, isClosing, isExtending, isOpening, isReaching, isStickHeld, isTapping, landOn, layoutSignature, LEAN_HOLD_MS, LEAN_SLACK, reachOn, settle, startHoming, startStick, stepCursor, stepHoming, stepLean, stepStick, targetOf, TRAIL_MS, usable,
  type CursorContext, type CursorState, type Display, type HomingState, type LeanState, type Shift, type StickInput, type StickState, type Trail,
  NO_AIM, stepAim, type Aim,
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
/** Việc gán được cho một thế tay hay một ô: một lệnh, hoặc mở một vòng. Vòng và kính lúp là việc riêng của phiên, không phải lệnh chuột hay phím. */
export type Job = Command | { type: 'wheel'; ring: RingId } | { type: 'lens' };
export const isCommand = (job: Job): job is Command => job.type !== 'wheel' && job.type !== 'lens';
/** Việc người dùng vừa làm được, để giao diện báo lại. Thao tác đổi được việc thì chỉ nói là thao tác nào, tên việc nằm trong cài đặt. `pick` là vừa lấy một ô của vòng đang mở. */
export type Act = 'left' | 'double' | 'scroll' | 'sign' | 'pick' | Swappable;

/** Thế tay người dùng tự đặt, kèm lệnh phải gửi trên máy này. */
export interface BoundSign extends Sign { commands: readonly Job[] }
/** Việc của các thao tác đổi được, rỗng là không làm gì. */
export interface Jobs extends Readonly<Record<Swappable, readonly Job[]>> { holds: Holds }
/** Một ô của vòng: việc phải làm, phải giữ cú chạm bao lâu mới lấy, và giữ tiếp thì có làm lại đều đều không. Ô của vòng chế độ thì việc là mở vòng của chế độ đó. */
export interface Slot { jobs: readonly Job[]; holdMs: number; repeats: boolean }
/** Các vòng mở được. Ô null là ô trống. */
export type Rings = Readonly<Partial<Record<RingId, readonly (Slot | null)[]>>>;

export interface SessionContext {
  config: Pick<Config, 'hand' | 'speed' | 'displayId' | 'range'>;
  displays: readonly Display[];
  aspect: number;
  isPaused: boolean;
  signs?: readonly BoundSign[];
  /** Không có thì là việc ban đầu, chưa ai đổi gì. */
  jobs?: Jobs;
  rings?: Rings;
  /** Khung mặt vừa dò được, theo ảnh gốc. null là dò mà không thấy, không có là khung hình này không dò. */
  head?: Rect | null;
  /** Máy này có kính lúp và người dùng đang bật nó. */
  hasLens?: boolean;
  /** Nút hay chữ ở gần một chỗ trên màn hình. Không có thì không tự động focus. */
  targetAt?: (at: Point) => Rect | null;
  /** Đồng hồ để đo từng engine. Không có thì không đo. */
  now?: () => number;
}

/** Vòng đang mở: con trỏ thật đứng yên ở `from`, còn ngón trỏ thành cần gạt `stick`. */
interface OpenWheel extends Wheel {
  ring: RingId; from: Point; stick: StickState;
  /** Đã lấy một ô làm lại đều đều và ngón còn giữ: `at` là lần kế tiếp. */
  repeat: { slot: number; at: number } | null;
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
  /** Vòng đang mở, null là không có vòng nào. */
  wheel: OpenWheel | null;
  /** Vòng vừa đóng, con trỏ còn chờ ngón buông về giữa. */
  homing: HomingState | null;
  /** Kính lúp đang mở. */
  isMagnified: boolean;
  /** Vật đang có viền: bấm nhanh bây giờ thì cú bấm rơi vào nó. */
  focus: Aim;
}

/** Vòng đang mở, để lớp phủ vẽ theo. */
export interface WheelView {
  ring: RingId;
  lit: number | null;
  /** Ngón đang trỏ về đâu tính từ giữa vòng, dài từ 1 là đã tới ô. */
  pull: Point;
  /** Ngón đang chụm để lấy ô đang sáng. */
  isPressed: boolean;
}
export interface Picked { ring: RingId; slot: number }

export interface SessionView {
  phase: Phase;
  touch: Touch | null;
  act: Act | null;
  wheel: WheelView | null;
  /** Ô vừa lấy ở đúng khung hình này. Giữ ngón để làm lại đều đều thì mỗi lần làm là một lần lấy. */
  picked: Picked | null;
  /** Thế đang giơ chờ ra việc: tên thao tác có sẵn, hoặc id của cử chỉ riêng. */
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

export const initialSession = (): SessionState => ({ presence: initialPresence(), gesture: initialGesture(), signs: initialSigns(), interaction: initialInteraction(), cursor: initialCursor(), lean: initialLean(), layout: '', trail: [], lastPress: null, wheel: null, homing: null, isMagnified: false, focus: NO_AIM });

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
/** Những việc không phải là bấm một tổ hợp phím. */
export const NATIVE_JOBS: Readonly<Record<NativeId, readonly Job[]>> = { rightClick: click('right'), chooseApp: [{ type: 'apps' }], closeApp: [{ type: 'close' }], quickWheel: [{ type: 'wheel', ring: 'quick' }], modeWheel: [{ type: 'wheel', ring: 'modes' }] };
/** Việc ban đầu của các thao tác đổi được. */
export const USUAL_JOBS: Jobs = { middle: NATIVE_JOBS.rightClick, burst: NATIVE_JOBS.chooseApp, victory: NATIVE_JOBS.quickWheel, four: NATIVE_JOBS.modeWheel, holds: { victory: WHEEL_HOLD, four: AT_ONCE } };

const toJobs = (intents: readonly Intent[], jobs: Jobs): Job[] => intents.flatMap((intent): readonly Job[] => {
  switch (intent.type) {
    case 'press': return [button(intent.button, true, intent.count)];
    case 'release': return [button(intent.button, false, intent.count)];
    case 'click': return click(intent.button);
    case 'job': return jobs[intent.gesture];
    case 'scroll':
    case 'lens': return [intent];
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

const NOWHERE: Point = { x: 0, y: 0 };
/** Dài hơn `HOLD.ms` của con trỏ một chút, để cú bấm nào cũng được giữ trọn lúc ngón còn đung đưa. */
const AFTER_ACT_MS = 700;

/**
 * Tự động focus. Tay chậm dưới `pace` lòng bàn tay mỗi giây là đang ngắm, lúc đó mới tìm vật; nhanh hơn thì giữ vật cũ, vì ngón vừa khép để bấm cũng là đi nhanh.
 * Vừa làm gì xong thì con dấu cạnh con trỏ còn nằm đó thêm gần nửa giây, mà hình màn hình thì thấy cả nó: chờ `quietMs`.
 */
const AIMING = { pace: 0.7, quietMs: 700 };
function stepFocus(was: Aim, { gesture: { hand, resting }, interaction: { phase, actedAt, contact }, cursor: { position, pace } }: Pick<SessionState, 'gesture' | 'interaction' | 'cursor'>, t: number, reach: number, targetAt: SessionContext['targetAt']): Aim {
  // Ngón cong lại để bấm thì thôi dẫn con trỏ (`tracking`) trước khi chạm: viền vẫn phải còn tới lúc đó.
  const canTap = phase === 'move' || phase === 'tracking' || contact?.stage === 'waiting';
  if (!targetAt || !position || !hand || resting.isOn || !canTap || t - actedAt < AIMING.quietMs) return NO_AIM;
  if (phase === 'move' && pace <= AIMING.pace) return stepAim(was, targetAt(position), position, t, reach);
  return was.shown && distanceTo(was.shown, position) <= reach ? { ...was, next: was.shown, since: t } : NO_AIM;
}

/** Phần chung của mọi khung hình, trước khi biết vòng chọn nhanh có đang mở không. */
type Desk = Omit<SessionResult, 'commands'> & { jobs: Job[]; intents: readonly Intent[] };

/** Ngả cẳng tay thì bàn tay được tính là lên xuống thêm chừng này, theo chiều cao khung hình. */
const liftOf = ({ steady, unit }: LeanState, { range }: SessionContext['config']): number => steady * unit * (range?.lean ?? 0);

/** Cú chạm, rồi ý định của chuột, rồi con trỏ. */
function stepDesk(state: SessionState, hands: readonly HandSample[], t: number, ctx: SessionContext): Desk {
  const now = ctx.now ?? (() => 0);
  const { config, jobs = USUAL_JOBS } = ctx;
  const target = targetOf(ctx.displays, config.displayId, state.cursor.position);
  // Dùng mọi màn thì con trỏ tự sang màn khác, kể cả lúc đang kéo: đó không phải là đổi màn điều khiển.
  const layout = `${layoutSignature(ctx.displays)} > ${config.displayId === null ? '*' : (target?.id ?? '')}`;
  const isMoved = layout !== state.layout;
  // Bố cục hoặc màn đang điều khiển đổi: nhả nút đang giữ và bỏ mọi thứ tính theo toạ độ cũ.
  // Trong vòng thì nút chưa hề được nhấn thật, nên không có gì để nhả.
  const dropped = isMoved && !state.wheel ? toJobs(releaseHeld(state.interaction), jobs) : [];
  const base: SessionState = isMoved ? { ...initialSession(), presence: state.presence, gesture: state.gesture, cursor: initialCursor(closeWheel(state).cursor.position), layout } : state;

  const marks = [now()];
  const presence = stepPresence(base.presence, hands, ctx.head, ctx.aspect, t, base.interaction.phase === 'dragging');
  const frame = stepGesture(base.gesture, presence.isAway ? [] : hands, t, ctx.aspect, config.hand, base.wheel !== null);
  const { hand } = frame.state;
  const known = ctx.isPaused ? [] : (ctx.signs ?? []);
  const sample = known.length > 0 && hand && frame.state.lastSeen === t ? hands.find((h) => h.side === hand.side) : undefined;
  const signed = stepSigns(base.signs, frame, sample ? shapeOf(sample, config.hand) : null, known, t);
  const fired = known.find((s) => s.id === signed.fired);
  marks.push(now());
  const isSeen = hand !== null && frame.state.lastSeen === t;
  const recent = base.trail.filter((p) => t - p.t <= TRAIL_MS);
  const lean = isSeen && config.range?.lean ? stepLean(base.lean, hand.palm.y, t, slackOf(base.interaction, frame, isClosing(recent, hand.gaps) && hand.index.reach / hand.index.bones < CURLED_REACH, t)) : base.lean;
  const lift = liftOf(lean, config);
  const lifted = (p: Point): Point => ({ x: p.x, y: p.y + lift });
  // Ai đã đặt thế bốn ngón cho một cử chỉ riêng từ trước thì việc của họ được giữ, thế có sẵn nhường.
  const holds = signed.held ? { ...jobs.holds, four: null } : jobs.holds;
  const { state: stepped, intents, isFrozen: isHeldStill, follow } = stepInteraction(base.interaction, frame, hand && lifted(hand.center), ctx.isPaused || !target, holds, ctx.hasLens && !base.wheel);
  const interaction = signed.held ? { ...stepped, burstFrom: Math.max(stepped.burstFrom, t + AFTER_SIGN_MS) } : stepped;
  const isFrozen = isHeldStill || signed.isFrozen;
  marks.push(now());

  const cursorCtx: CursorContext | null = target ? { screen: target.pixels, screens: config.displayId === null ? usable(ctx.displays).map((d) => d.pixels) : [], range: evened(config.range ?? DEFAULT_RANGE, target.pixels), speed: config.speed / (base.isMagnified ? LENS_ZOOM : 1) } : null;
  // Kéo bắt đầu khi tay đã đi một quãng: nhấn xuống ở chỗ đang ngắm trước, khung hình sau con trỏ mới đi.
  const isPressing = intents.some((i) => i.type === 'press');
  const isDragging = interaction.phase === 'dragging';
  const finger = isSeen ? { t, gaps: hand.gaps, middleGap: hand.middleGap, bend: hand.bend, knuckle: hand.knuckle, center: lifted(hand.center), straight: hand.index.reach / (frame.state.indexLength ?? hand.index.bones) } : null;
  const isAfterAct = t - interaction.actedAt <= AFTER_ACT_MS;
  const homing = isSeen && base.homing ? stepHoming(base.homing, { t, tip: hand.tip, palm: hand.palm, isTouching: frame.touch !== null }) : base.homing;
  // Mất tay thì giữ nguyên chỗ đặt tay, thấy lại sớm là con trỏ đi tiếp.
  // Chờ ngón về giữa thì chỗ neo đi theo ngón, không thì vừa về tới nơi con trỏ đã tưởng là tay rời hẳn đi.
  const cursor = isSeen && finger && cursorCtx ? stepCursor(homing ? { ...base.cursor, held: null } : base.cursor, {
    t, control: lifted(hand.center), palm: hand.palm, isFrozen: isFrozen || isPressing || homing !== null, isDragging,
    tip: isDragging ? lifted(hand.pinch) : frame.state.aiming.isOn && frame.touch === null ? lifted(hand.tip) : null,
    follow, isTapping: !isDragging && (isTapping(recent, finger) || isReaching(recent, finger)), isOpening: (isAfterAct ? isOpening : isExtending)(recent, finger), isAfterAct, toThumb: finger.knuckle.toThumb,
    ...(isDragging && !isPressing && base.cursor.isFrozen && interaction.contact && { missed: travelled(interaction.contact, lifted(hand.center), hand.palm) }),
  }, cursorCtx) : { ...base.cursor, isFrozen: true };
  const trail = cursor.position && cursor.steady && finger ? [...recent, { ...finger, at: cursor.position, steady: cursor.steady }] : hand ? base.trail : [];
  // Giơ một cử chỉ riêng mà ngón trỏ còn thẳng thì con trỏ vẫn đi theo ngón cho tới lúc đứng lại: lùi về trước khi tay đổi thế, để việc rơi đúng chỗ đang ngắm.
  const posed = signed.isFrozen && !base.cursor.isFrozen && frame.state.aiming.isOn ? signed.state.held : null;
  const shift = cursorCtx && (posed ? { cause: 'stop', finger: 0 } as const : shiftOf(frame, base, intents, cursor.isFrozen));
  const settled = shift && hand ? settle(trail, posed?.since ?? t, shift, hand.palm) : undefined;
  const press = intents.find((i) => i.type === 'press' || i.type === 'click');
  // Hệ điều hành chỉ nhận double click khi hai lần bấm gần như trùng chỗ.
  const pointed = press?.type === 'press' && press.count > 1 && base.lastPress ? base.lastPress : (settled?.at ?? cursor.position);
  // Chỉ cú bấm nhanh mới rơi vào vật đang có viền. Giữ để kéo hay bôi đen chữ thì phải đúng chỗ con trỏ.
  const reach = target ? reachOn(target.pixels) : 0;
  const caught = intents.some((i) => i.type === 'click' || (i.type === 'job' && i.gesture === 'middle')) && base.focus.shown && pointed && distanceTo(base.focus.shown, pointed) <= reach ? landOn(base.focus.shown, pointed) : null;
  const aimed = caught ?? pointed;
  // Con trỏ có thể vừa sang màn khác, hoặc vừa lùi về màn trước.
  const landed = aimed && (targetOf(ctx.displays, config.displayId, aimed) ?? target);
  const position = aimed && landed ? clampToRect(landed.pixels, aimed) : aimed;

  const next: CursorState = { ...cursor, position, held: settled && cursor.held ? { ...cursor.held, at: settled.steady } : cursor.held };
  const previous = base.cursor.position;
  // So theo pixel đã làm tròn. So quãng của từng khung hình thì nhích thật chậm không bao giờ đủ nửa pixel, và cú bấm rơi cách chỗ ngắm cả chục pixel.
  const hasMoved = position !== null && (previous === null || Math.round(position.x) !== Math.round(previous.x) || Math.round(position.y) !== Math.round(previous.y));
  const zone = cursorCtx && handZone(next, cursorCtx);
  marks.push(now());
  return {
    state: {
      presence, gesture: frame.state, signs: signed.state, interaction, cursor: next, lean, layout, lastPress: press ? position : base.lastPress, wheel: base.wheel, homing, isMagnified: base.isMagnified,
      focus: stepFocus(base.focus, { gesture: frame.state, interaction, cursor: next }, t, reach, base.isMagnified || base.wheel ? undefined : ctx.targetAt),
      // Con trỏ vừa được đặt lại chỗ khác: từ giờ lùi về lúc nào trước đó cũng là chỗ này, không phải chỗ ngón đã kéo nó tới.
      trail: (settled || caught) && position ? trail.map((p) => ({ ...p, at: position })) : trail,
    },
    jobs: [...dropped, ...(hasMoved ? [{ type: 'move', at: position } as const] : []), ...toJobs(intents, jobs), ...(fired?.commands ?? [])],
    intents,
    view: {
      wheel: null, picked: null,
      phase: presence.isAway && !ctx.isPaused ? 'tracking' : interaction.phase, touch: frame.touch, act: fired ? 'sign' : actOf(intents, jobs, !base.interaction.swipe?.direction), sign: signed.held ?? (interaction.phase === 'closing' ? interaction.closing!.gesture : null), isAway: presence.isAway,
      scroll: interaction.swipe?.last ?? 0, side: hand?.side ?? (presence.isAway ? hands[0]!.side : null), control: hand && (cursor.steady ?? lifted(hand.center)), zone,
    },
    times: { gesture: marks[1]! - marks[0]!, action: marks[2]! - marks[1]!, pointer: marks[3]! - marks[2]! },
  };
}

/** Đặt con trỏ ở `position` mà cách tay đang dẫn nó thì giữ nguyên. Từ giờ lùi về lúc nào trước đó cũng là chỗ này. */
const placed = (state: SessionState, position: Point): SessionState => ({ ...state, cursor: { ...state.cursor, position, owed: NOWHERE, fresh: NOWHERE, push: 0 }, trail: state.trail.map((p) => ({ ...p, at: position })), lastPress: null });
/** Cú chạm đang dở coi như đã xong: không thành bấm, thành kéo hay nối vào cú sau thành double click. */
const settledTouch = ({ contact, ...rest }: InteractionState): InteractionState => ({ ...rest, contact: contact && { ...contact, stage: 'done' }, lastClick: null });

const handAt = ({ gesture: { hand, t } }: SessionState, isTouching: boolean): StickInput | null =>
  hand && { t, tip: hand.tip, center: hand.center, palm: hand.palm, gap: hand.gaps[0], middle: hand.reaches[1], isTouching };

/** Mở vòng: từ giờ chỗ ngón trỏ đang ở là giữa vòng, còn con trỏ thật đứng yên. */
function openWheel(state: SessionState, ring: RingId, t: number): SessionState {
  const from = state.cursor.position;
  const hand = handAt(state, false);
  return from && hand ? { ...placed(state, from), interaction: settledTouch(state.interaction), wheel: { ...openedWheel(t), ring, from, stick: startStick(hand), repeat: null } } : state;
}

/** Sang vòng khác hay đóng vòng lúc ngón có thể còn đang chụm: các ngón phải tách ra rồi chạm lại mới tính là bấm. */
const turnedTo = (state: SessionState, { from, stick }: OpenWheel, wheel: OpenWheel | null): SessionState =>
  ({ ...placed(state, from), interaction: { ...settledTouch(state.interaction), posedFrom: restedFrom(state.gesture.t) }, gesture: { ...state.gesture, openSince: state.gesture.t, candidates: [] }, wheel, homing: wheel ? null : startHoming(stick) });
/** Đóng vòng: con trỏ lại đi tiếp từ chỗ nó đứng lúc mở. */
export const closeWheel = (state: SessionState): SessionState => (state.wheel ? turnedTo(state, state.wheel, null) : state);

/** Kính lúp: giữ ngón giữa thì mở, giữ lần nữa thì đóng. Bấm xong, kéo xong, làm việc khác, nắm tay hay hạ tay cũng đóng, để không ai phải nhớ tắt nó. */
function stepLens({ state: { gesture, isMagnified }, jobs, intents }: Desk, { hasLens, isPaused }: SessionContext): boolean {
  if (!hasLens || isPaused || !gesture.hand || gesture.resting.isOn) return false;
  if (jobs.some((job) => job.type === 'lens')) return !isMagnified;
  return isMagnified && !intents.some((i) => i.type === 'click' || i.type === 'release' || i.type === 'job');
}

/** Chạm trong chừng này kể từ lúc vòng hiện ra thì chưa phải để lấy: mắt chưa kịp nhìn, thường là ngón còn nảy sau cú bấm trước. */
const UNREAD_MS = 300;
/** Đang giữ để lấy mà bàn tay đi quá chừng này lòng bàn tay thì là đang hạ xuống, không phải giữ. */
const PRESSED_PALMS = 0.25;
const REPEAT_PALMS = 0.5;

/** Cú chạm đang dùng để lấy ô, null là không có hoặc đã bỏ. */
function pressIn({ interaction: { contact }, gesture: { hand, resting }, lean }: SessionState, { openedAt }: OpenWheel, palms: number, config: SessionContext['config']): InteractionState['contact'] {
  if (!contact || !hand || contact.stage === 'done' || contact.touch === 'both' || resting.isOn || contact.since - openedAt < UNREAD_MS) return null;
  // Chỗ bắt đầu chạm đã cộng phần ngả tay, nên chỗ đang đứng cũng phải cộng.
  const at = { x: hand.center.x, y: hand.center.y + liftOf(lean, config) };
  return palmsBetween(contact.origin, at, hand.palm) <= palms ? contact : null;
}
const isClick = (intent: Intent): boolean => intent.type === 'click' || intent.type === 'press' || (intent.type === 'job' && intent.gesture === 'middle');

type OpenDesk = Omit<Desk, 'jobs' | 'intents'>;
/** Vòng còn mở sau khung hình này. */
const choosing = (desk: OpenDesk, state: SessionState, wheel: OpenWheel, isPressed: boolean, picked: Picked | null = null, commands: Command[] = []): SessionResult => ({
  ...desk, state: { ...state, wheel }, commands,
  view: { ...desk.view, phase: 'choosing', act: commands.length > 0 ? 'pick' : null, sign: null, picked, wheel: { ring: wheel.ring, lit: wheel.lit, pull: { x: wheel.stick.pull.x / LIT.palms, y: wheel.stick.pull.y / LIT.palms }, isPressed: isPressed && wheel.lit !== null } },
});

/** Vừa lấy một ô: gửi việc của nó rồi đóng vòng. Riêng ô mở vòng khác thì sang vòng đó ngay tại chỗ, còn ô làm lại đều đều mà ngón còn giữ thì đợi nhấc ngón mới đóng. */
function take(desk: OpenDesk, open: OpenWheel, slot: number, { jobs, repeats }: Slot, isPressed: boolean, t: number): SessionResult {
  const [picked, commands] = [{ ring: open.ring, slot }, jobs.filter(isCommand)];
  const turn = jobs.find((job) => job.type === 'wheel');
  // Giữa vòng vẫn ở chỗ cũ: ngón để đâu thì ở vòng nào cũng là ô đó.
  const next: OpenWheel | null = turn ? { ...open, ...openedWheel(t), ring: turn.ring } : null;
  if (next) return choosing(desk, turnedTo(desk.state, open, next), next, false, picked);
  if (repeats && isPressed) return choosing(desk, desk.state, { ...open, repeat: { slot, at: t + REPEAT.afterMs } }, true, picked, commands);
  return { ...desk, state: turnedTo(desk.state, open, null), commands, view: { ...desk.view, act: 'pick', sign: null, picked } };
}

/** Còn giữ ngón thì việc của ô đó làm lại đều đều, như giữ phím âm lượng. */
function repeatSlot(desk: OpenDesk, open: OpenWheel, { slot, at }: NonNullable<OpenWheel['repeat']>, jobs: readonly Job[], t: number): SessionResult {
  if (t < at) return choosing(desk, desk.state, open, true);
  return choosing(desk, desk.state, { ...open, repeat: { slot, at: t + REPEAT.everyMs } }, true, { ring: open.ring, slot }, jobs.filter(isCommand));
}

/** Vòng đang mở: mọi thứ tay làm chỉ để chọn, không lệnh nào ra ngoài cho tới lúc lấy một ô. */
function stepOpenWheel({ jobs: _, intents, ...given }: Desk, was: OpenWheel, t: number, { rings = {}, isPaused, config }: SessionContext): SessionResult {
  const { gesture, interaction } = given.state;
  const press = pressIn(given.state, was, was.repeat ? REPEAT_PALMS : PRESSED_PALMS, config);
  // Cú chạm không dùng để lấy được thì bỏ hẳn, để lúc nhấc ngón nó không thành bấm.
  const desk: OpenDesk = { ...given, state: { ...placed(given.state, was.from), interaction: press ? interaction : settledTouch(interaction) } };
  const shut = (): SessionResult => ({ ...desk, state: turnedTo(desk.state, was, null), commands: [], view: { ...desk.view, act: null, sign: null } });
  const slots = rings[was.ring] ?? [];
  if (isPaused || !gesture.hand) return shut();
  // Khung hình này không thấy tay thì không biết ngón còn giữ hay không: vòng vẫn mở, nhưng không lấy ô nào và không làm lại việc nào.
  const isSeen = gesture.lastSeen === t;
  if (was.repeat && press && !isSeen) return choosing(desk, desk.state, was, true);
  if (was.repeat) return press ? repeatSlot(desk, was, was.repeat, slots[was.repeat.slot]?.jobs ?? [], t) : shut();
  const hand = isSeen ? handAt(desk.state, desk.view.touch !== null) : null;
  const stick = hand ? stepStick(was.stick, hand) : was.stick;
  const open = { ...was, stick };
  const { wheel, picked } = stepWheel(open, {
    t, pull: hand && !isStickHeld(stick) ? stick.pull : null, isClicked: intents.some(isClick), pressedSince: isSeen && press ? press.since : null,
    isFist: gesture.resting.isOn, isLowered: !gesture.hand.isRaised, slots: slots.map((slot) => slot && slot.holdMs),
  });
  if (picked !== null) return take(desk, open, picked, slots[picked]!, press !== null, t);
  return wheel ? choosing(desk, desk.state, { ...open, ...wheel }, press !== null) : shut();
}

/**
 * Một khung hình landmark vào, danh sách lệnh hệ điều hành ra. Hàm thuần nên kiểm thử được toàn bộ mà không cần chuột thật.
 */
export function stepSession(state: SessionState, hands: readonly HandSample[], t: number, ctx: SessionContext): SessionResult {
  const desk = stepDesk(state, hands, t, ctx);
  if (desk.state.wheel) return stepOpenWheel(desk, desk.state.wheel, t, ctx);
  const { jobs, intents: _, ...result } = desk;
  const settled: SessionState = { ...result.state, isMagnified: stepLens(desk, ctx) };
  const turn = jobs.find((job) => job.type === 'wheel');
  return { ...result, state: turn ? openWheel(settled, turn.ring, t) : settled, commands: jobs.filter(isCommand) };
}
