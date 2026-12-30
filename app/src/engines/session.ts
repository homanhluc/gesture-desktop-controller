import type { Button, Config } from '../shared/config';
import { clampToRect, distance, type Point } from '../shared/geometry';
import type { Touch } from '../shared/gestures';
import { initialInteraction, releaseHeld, stepInteraction, type Intent, type InteractionState, type Phase } from './action';
import { initialGesture, stepGesture, type GestureFrame, type GestureState, type HandSample } from './gesture';
import {
  DEFAULT_RANGE, handZone, initialCursor, layoutSignature, lookAhead, pixelsPerPalm, settle, stepCursor, targetOf, TRAIL_MS,
  type CursorContext, type CursorState, type Display, type Shift, type Trail,
} from './pointer';

/** Lệnh gửi cho hệ điều hành, đã tính xong toạ độ vật lý. */
export type Command =
  | { type: 'move'; at: Point }
  | { type: 'button'; button: Button; isDown: boolean; clicks: number }
  /** Cuộn trang, tính bằng nấc con lăn và có thể lẻ: số dương là cuộn xuống. */
  | { type: 'scroll'; notches: number }
  /** Mở chỗ chọn ứng dụng, như bấm phím Win. */
  | { type: 'apps' };
/** Việc của chuột mà người dùng vừa làm được, để giao diện báo lại. */
export type Act = 'left' | 'double' | 'right' | 'apps' | 'scroll';

export interface SessionContext {
  config: Pick<Config, 'hand' | 'speed' | 'displayId' | 'range'>;
  displays: readonly Display[];
  aspect: number;
  isPaused: boolean;
  /** Đồng hồ để đo từng engine. Không có thì không đo. */
  now?: () => number;
}

export interface SessionState {
  gesture: GestureState;
  interaction: InteractionState;
  cursor: CursorState;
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

export const initialSession = (): SessionState => ({ gesture: initialGesture(), interaction: initialInteraction(), cursor: initialCursor(), layout: '', trail: [], lastPress: null });

const fingerOf = (touch: Touch | null): 0 | 1 => (touch === 'middle' ? 1 : 0);

/** Việc đổi thế ngón vừa nhận ra ở khung hình này, nếu có. */
function shiftOf({ touch, isNew, state: { isPointing } }: GestureFrame, { interaction: { contact, phase }, cursor }: SessionState, intents: readonly Intent[], isFrozen: boolean): Shift | null {
  // Đang đứng yên chờ giữa hai cú chạm thì chỗ ngắm vẫn là chỗ cũ, không lùi thêm lần nữa.
  if (isNew) return cursor.isFrozen ? null : { cause: 'start', finger: fingerOf(touch) };
  if (phase === 'dragging' && intents.some((i) => i.type === 'release')) return { cause: 'drop', finger: fingerOf(contact?.touch ?? null) };
  // Model hụt một khung hình thì thế tay không đổi: con trỏ chỉ đứng chờ, không lùi.
  return !cursor.isFrozen && isFrozen && !isPointing ? { cause: 'stop', finger: 0 } : null;
}

const button = (name: Button, isDown: boolean, clicks = 1): Command => ({ type: 'button', button: name, isDown, clicks });

const toCommands = (intents: readonly Intent[]): Command[] => intents.flatMap((intent): Command[] => {
  switch (intent.type) {
    case 'press': return [button(intent.button, true, intent.count)];
    case 'release': return [button(intent.button, false, intent.count)];
    case 'click': return [button(intent.button, true), button(intent.button, false)];
    default: return [intent];
  }
});

/** Chỗ con trỏ được vẽ trên màn hình. */
const shownAt = ({ position, ahead }: CursorState): Point | null => position && { x: position.x + ahead.x, y: position.y + ahead.y };

function actOf(intents: readonly Intent[]): Act | null {
  const intent = intents.findLast((i) => i.type !== 'release');
  if (!intent) return null;
  return intent.type === 'apps' ? 'apps' : intent.type === 'press' ? (intent.count > 1 ? 'double' : 'left') : intent.type === 'click' ? intent.button : null;
}

/**
 * Một khung hình landmark vào, danh sách lệnh hệ điều hành ra: cú chạm, rồi ý định của chuột, rồi con trỏ.
 * Hàm thuần nên kiểm thử được toàn bộ mà không cần chuột thật.
 */
export function stepSession(state: SessionState, hands: readonly HandSample[], t: number, ctx: SessionContext): SessionResult {
  const now = ctx.now ?? (() => 0);
  const { config } = ctx;
  const target = targetOf(ctx.displays, config.displayId);
  const layout = `${layoutSignature(ctx.displays)} > ${target?.id ?? ''}`;
  const isMoved = layout !== state.layout;
  // Bố cục hoặc màn đang điều khiển đổi: nhả nút đang giữ và bỏ mọi thứ tính theo toạ độ cũ.
  const dropped = isMoved ? toCommands(releaseHeld(state.interaction)) : [];
  const base: SessionState = isMoved ? { ...initialSession(), gesture: state.gesture, cursor: initialCursor(state.cursor.position), layout } : state;

  const marks = [now()];
  const frame = stepGesture(base.gesture, hands, t, ctx.aspect, config.hand);
  const { hand } = frame.state;
  marks.push(now());
  const { state: interaction, intents, isFrozen, follow } = stepInteraction(base.interaction, frame, hand?.center ?? null, ctx.isPaused || !target);
  marks.push(now());

  const cursorCtx: CursorContext | null = target ? { screen: target.pixels, range: config.range ?? DEFAULT_RANGE, speed: config.speed } : null;
  const isSeen = hand !== null && frame.state.lastSeen === t;
  // Kéo bắt đầu khi tay đã đi một quãng: nhấn xuống ở chỗ đang ngắm trước, khung hình sau con trỏ mới đi.
  const isPressing = intents.some((i) => i.type === 'press');
  // Mất tay thì giữ nguyên chỗ đặt tay, thấy lại sớm là con trỏ đi tiếp.
  const cursor = isSeen && cursorCtx ? stepCursor(base.cursor, { t, control: hand.center, palm: hand.palm, isFrozen: isFrozen || isPressing, follow, isDragging: interaction.phase === 'dragging' }, cursorCtx) : { ...base.cursor, isFrozen: true };
  const trail = cursor.position && isSeen ? [...base.trail.filter((p) => t - p.t <= TRAIL_MS), { t, at: cursor.position, gaps: hand.gaps }] : hand ? base.trail : [];
  const shift = cursorCtx && shiftOf(frame, base, intents, cursor.isFrozen);
  const settled = shift ? settle(trail, t, shift, pixelsPerPalm(cursorCtx!)) : cursor.position;
  const press = intents.find((i) => i.type === 'press' || i.type === 'click');
  // Hệ điều hành chỉ nhận double click khi hai lần bấm gần như trùng chỗ.
  const aimed = press?.type === 'press' && press.count > 1 && base.lastPress ? base.lastPress : settled;
  const position = aimed && target ? clampToRect(target.pixels, aimed) : aimed;

  // Bấm hay nhả thì phải ở đúng chỗ thật, không phải chỗ vẽ đi trước.
  const lead = target ? lookAhead(base.cursor, position, !cursor.isFrozen && intents.length === 0, target.pixels) : { step: cursor.step, ahead: cursor.ahead };
  const next: CursorState = { ...cursor, position, ...lead };
  const [previous, shown] = [shownAt(base.cursor), shownAt(next)];
  const hasMoved = shown !== null && (previous === null || distance(shown, previous) >= 0.5);
  const zone = cursorCtx && handZone(next, cursorCtx);
  marks.push(now());
  return {
    state: { gesture: frame.state, interaction, cursor: next, layout, trail, lastPress: press ? position : base.lastPress },
    commands: [...dropped, ...(hasMoved ? [{ type: 'move', at: shown } as const] : []), ...toCommands(intents)],
    view: { phase: interaction.phase, touch: frame.touch, act: actOf(intents), side: hand?.side ?? null, control: hand?.center ?? null, zone },
    times: { gesture: marks[1]! - marks[0]!, action: marks[2]! - marks[1]!, pointer: marks[3]! - marks[2]! },
  };
}
