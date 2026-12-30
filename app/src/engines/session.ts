import type { Button, Calibration, Config, Profile } from '../shared/config';
import { center, clampToRect, distance, type Point } from '../shared/geometry';
import { FINGERS, type Gesture, type Label } from '../shared/gestures';
import type { MediaKey } from '../shared/keys';
import { initialInteraction, isGripping, releaseHeld, stepInteraction, type Intent, type InteractionState, type Phase, type SwitchStep } from './action';
import { initialGesture, rulesFor, stepGesture, type GestureFrame, type GestureState, type HandSample } from './gesture';
import {
  displayAt, handZone, initialCursor, layoutSignature, nearestDisplay, nextDisplay, pixelsPerPalm, rangeFor, settle, stepCursor, switchTarget, trackControl, TRAIL_MS, usable,
  type ControlState, type CursorContext, type CursorState, type Display, type Shift, type Trail,
} from './pointer';

/** Lệnh gửi cho hệ điều hành, đã tính xong toạ độ vật lý. */
export type Command =
  | { type: 'move'; at: Point }
  | { type: 'button'; button: Button; isDown: boolean; clicks: number }
  | { type: 'scroll'; dx: number; dy: number }
  | { type: 'keys'; keys: string }
  | { type: 'media'; key: MediaKey }
  | { type: 'switchApp'; step: SwitchStep };

export interface SessionContext {
  profile: Profile;
  displays: readonly Display[];
  calibrations: readonly Calibration[];
  displaySensitivity: Config['displaySensitivity'];
  hand: Config['hand'];
  aspect: number;
  isPaused: boolean;
  /** Đồng hồ để đo từng engine. Không có thì không đo. */
  now?: () => number;
}

export interface SessionState {
  gesture: GestureState;
  control: ControlState | null;
  interaction: InteractionState;
  cursor: CursorState;
  layout: string;
  /** Màn đang điều khiển ở chế độ một màn hoặc chuyển màn. */
  targetId: string | null;
  /** Màn vừa rời, để vuốt ngược lại là quay về. */
  previousId: string | null;
  trail: readonly Trail[];
  lastPress: Point | null;
}

export interface SessionView {
  phase: Phase;
  label: Label | null;
  confidence: number;
  hold: number;
  side: 'Left' | 'Right' | null;
  /** Chỗ điều khiển con trỏ trong khung hình đã lật gương. */
  control: Point | null;
  /** Vùng tay ứng với cả vùng điều khiển, cùng hệ toạ độ. */
  zone: readonly Point[] | null;
}

export interface SessionResult {
  state: SessionState;
  commands: Command[];
  view: SessionView;
  /** Màn vừa chuyển sang, để hiện phản hồi. */
  switchedTo: string | null;
  isPauseToggled: boolean;
  /** Từng engine tốn bao nhiêu mili giây cho khung hình này. */
  times: Record<'gesture' | 'pointer' | 'action', number>;
}

export const initialSession = (): SessionState => ({
  gesture: initialGesture(), control: null, interaction: initialInteraction(), cursor: initialCursor(), layout: '', targetId: null, previousId: null, trail: [], lastPress: null,
});

const primary = (displays: readonly Display[]) => displays.find((d) => d.isPrimary) ?? displays[0];

/** Màn mục tiêu còn cắm thì giữ nguyên; bị rút thì về màn chính. Chuyển màn thì bắt đầu ở màn đang có con trỏ. */
function resolveTarget(current: string | null, { mode, target }: Profile['displays'], displays: readonly Display[], at: Point | null): string | null {
  if (mode === 'unified') return null;
  const wanted = current ?? (mode === 'single' ? target : at && displayAt(displays, at)?.id);
  return (displays.find((d) => d.id === wanted) ?? primary(displays))?.id ?? null;
}

/** Khoá một màn thì vuốt không đổi màn; chỉ cử chỉ được gán riêng "màn kế tiếp" mới đổi được. */
function requestedDisplay(intents: readonly Intent[], state: SessionState, targetId: string | null, mode: Profile['displays']['mode'], displays: readonly Display[]): string | null {
  const intent = intents.find((i) => i.type === 'display');
  if (!intent || !targetId) return targetId;
  if (intent.to === 'next') return nextDisplay(displays, targetId)?.id ?? targetId;
  return (mode === 'switching' && switchTarget(displays, targetId, intent.to, state.previousId)?.id) || targetId;
}

const cursorContext = (ctx: SessionContext, displays: readonly Display[], targetId: string | null): CursorContext => ({
  region: targetId ? displays.filter((d) => d.id === targetId) : displays,
  gap: ctx.profile.displays.gap,
  range: rangeFor(ctx.calibrations, ctx.profile.pointer.point),
  displaySensitivity: ctx.displaySensitivity,
});

/** Việc đổi thế ngón vừa nhận ra ở khung hình này, nếu có. */
function shiftOf({ started, state: { isPointing } }: GestureFrame, { interaction: { held, phase }, cursor }: SessionState, intents: readonly Intent[], isFrozen: boolean): Shift | null {
  if (started !== null) return { cause: 'start', finger: started };
  const finger = held ? (FINGERS as readonly Gesture[]).indexOf(held.gesture) : -1;
  if (phase === 'dragging' && finger >= 0 && intents.some((i) => i.type === 'release')) return { cause: 'drop', finger };
  // Model hụt một khung hình thì thế tay không đổi: con trỏ chỉ đứng chờ, không lùi.
  return !cursor.isFrozen && isFrozen && !isPointing ? { cause: 'stop', finger } : null;
}

const button = (name: Button, isDown: boolean, clicks = 1): Command => ({ type: 'button', button: name, isDown, clicks });

function toCommands(intents: readonly Intent[]): Command[] {
  return intents.flatMap((intent): Command[] => {
    switch (intent.type) {
      case 'press': return [button(intent.button, true, intent.count)];
      case 'release': return [button(intent.button, false)];
      case 'click': return Array.from({ length: intent.count }, (_, n) => [button(intent.button, true, n + 1), button(intent.button, false, n + 1)]).flat();
      case 'display':
      case 'togglePause': return [];
      default: return [intent];
    }
  });
}

const keepInside = (p: Point | null, region: readonly Display[]): Point | null => {
  const display = p && (displayAt(region, p) ?? nearestDisplay(region, p));
  return display ? clampToRect(display.pixels, p) : p;
};

/**
 * Một khung hình landmark vào, danh sách lệnh hệ điều hành ra: cử chỉ, rồi điểm dẫn con trỏ, rồi thao tác, rồi con trỏ.
 * Hàm thuần nên kiểm thử được toàn bộ mà không cần chuột thật.
 */
export function stepSession(state: SessionState, hands: readonly HandSample[], t: number, ctx: SessionContext): SessionResult {
  const now = ctx.now ?? (() => 0);
  const { profile, isPaused } = ctx;
  const displays = usable(ctx.displays);
  const layout = layoutSignature(ctx.displays);
  const isMoved = layout !== state.layout;
  const targetId = resolveTarget(state.targetId, profile.displays, displays, state.cursor.position);
  // Bố cục đổi: bỏ mọi thứ tính theo toạ độ cũ và nhả nút đang giữ, không mang sang bố cục mới.
  const base: SessionState = isMoved ? { ...initialSession(), gesture: state.gesture, cursor: initialCursor(state.cursor.position), layout, targetId } : { ...state, targetId };
  const dropped = isMoved ? toCommands(releaseHeld(state.interaction.held)) : [];

  const marks = [now()];
  const frame = stepGesture(base.gesture, hands, t, ctx.aspect, rulesFor(profile, isPaused), ctx.hand, profile.fingers);
  const { hand } = frame.state;
  marks.push(now());
  const control = trackControl(base.control, frame, profile.pointer.point, isGripping(base.interaction, frame));
  marks.push(now());
  const { state: interaction, intents, isFrozen, follow } = stepInteraction(base.interaction, frame, control?.at ?? null, profile, isPaused);
  marks.push(now());

  const cursorCtx = cursorContext(ctx, displays, targetId);
  // Mất tay thì giữ nguyên chỗ đặt tay: thấy lại sớm là con trỏ đi tiếp, không nhảy về chỗ nghỉ.
  const cursor = hand && control ? stepCursor(base.cursor, { t, control: control.at, palm: hand.palm, isFrozen, follow }, profile.pointer, cursorCtx) : { ...base.cursor, isFrozen: true };
  const trail = cursor.position && hand ? [...base.trail.filter((p) => t - p.t <= TRAIL_MS), { t, at: cursor.position, signals: frame.signals }] : [];

  const press = intents.find((i) => i.type === 'press');
  const shift = shiftOf(frame, base, intents, cursor.isFrozen);
  const settled = hand && shift ? settle(trail, t, shift, pixelsPerPalm(profile.pointer, cursorCtx)) : cursor.position;
  // Hệ điều hành chỉ nhận double click khi hai lần bấm gần như trùng chỗ.
  const pressed = press?.count === 2 && base.lastPress ? base.lastPress : settled;

  const nextId = requestedDisplay(intents, base, targetId, profile.displays.mode, displays);
  const isSwitched = nextId !== null && nextId !== state.targetId && state.targetId !== null;
  const target = displays.find((d) => d.id === nextId);
  const position = isSwitched && target ? center(target.pixels) : isMoved ? keepInside(pressed, cursorCtx.region) : pressed;

  const previous = base.cursor.position;
  const hasMoved = position !== null && (previous === null || distance(position, previous) >= 0.5);
  // Sang màn mới thì lấy lại chỗ đặt tay từ đầu, để tay ở đâu cũng bắt đầu từ chỗ nghỉ của màn đó.
  const settledCursor: CursorState = { ...cursor, position, origin: isSwitched ? null : cursor.origin, isFrozen: isSwitched || cursor.isFrozen };
  const zone = handZone(settledCursor, profile.pointer, cursorCtx);
  marks.push(now());
  const spent = (step: number) => marks[step + 1]! - marks[step]!;
  return {
    state: {
      gesture: frame.state, control, interaction, layout, targetId: nextId, previousId: isSwitched ? state.targetId : base.previousId, trail: isSwitched ? [] : trail,
      lastPress: press ? position : base.lastPress, cursor: settledCursor,
    },
    commands: [...dropped, ...(hasMoved ? [{ type: 'move', at: position } as const] : []), ...toCommands(intents)],
    view: {
      phase: interaction.phase, label: frame.label, confidence: frame.confidence, hold: frame.hold?.progress ?? 0,
      side: hand?.side ?? null, control: control?.at ?? null, zone,
    },
    switchedTo: isSwitched ? nextId : null,
    isPauseToggled: intents.some((i) => i.type === 'togglePause'),
    times: { gesture: spent(0), pointer: spent(1) + spent(3), action: spent(2) },
  };
}
