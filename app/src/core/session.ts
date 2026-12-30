import type { Button, Calibration, Config, Profile } from '../shared/config';
import { center, clampToRect, distance, type Point } from '../shared/geometry';
import type { Label } from '../shared/gestures';
import type { MediaKey } from '../shared/keys';
import { beforeClosing, TRAIL_MS } from './control';
import { DEFAULT_GAIN, initialCursor, pixelsPerPalm, stepCursor, type CursorContext, type CursorState } from './cursor';
import { initialGesture, rulesFor, stepGesture, type GestureState } from './gesture';
import { initialInteraction, stepInteraction, type Intent, type InteractionState, type Phase } from './interaction';
import type { HandSample } from './landmarks';
import { displayAt, layoutSignature, nearestDisplay, nextDisplay, switchTarget, usable, type Display } from './topology';

/** Lệnh gửi cho hệ điều hành, đã tính xong toạ độ vật lý. */
export type Command =
  | { type: 'move'; at: Point }
  | { type: 'button'; button: Button; isDown: boolean; clicks: number }
  | { type: 'scroll'; dx: number; dy: number }
  | { type: 'keys'; keys: string }
  | { type: 'media'; key: MediaKey };

export interface SessionContext {
  profile: Profile;
  displays: readonly Display[];
  calibrations: readonly Calibration[];
  displaySensitivity: Config['displaySensitivity'];
  hand: Config['hand'];
  cameraId: string;
  aspect: number;
  isPaused: boolean;
}

interface Trail { t: number; at: Point; pinch: number }

export interface SessionState {
  gesture: GestureState;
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
  targetId: string | null;
  /** Điểm điều khiển trong khung hình đã lật gương, dùng cho hiệu chỉnh. */
  control: Point | null;
  palm: Point | null;
}

export interface SessionResult {
  state: SessionState;
  commands: Command[];
  view: SessionView;
  /** Màn vừa chuyển sang, để hiện phản hồi. */
  switchedTo: string | null;
  isPauseToggled: boolean;
}

/** Đổi thế tay mất chừng này trước khi engine nhận ra: con trỏ quay về vị trí trước lúc đổi. */
const SHAPE_LAG_MS = 100;
const STILL_CLOSED = 0.15;
/** Xa hơn mức này (lòng bàn tay) là người dùng đang di tay thật, không phải bị việc đổi thế ngón kéo lệch. */
const MAX_REWIND = { press: 0.6, drop: 0.15, stop: 0.2 };

export const initialSession = (): SessionState => ({
  gesture: initialGesture(), interaction: initialInteraction(), cursor: initialCursor(), layout: '', targetId: null, previousId: null, trail: [], lastPress: null,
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

/** Hiệu chỉnh khớp camera và bố cục hiện tại; đã cũ thì bỏ qua thay vì dùng toạ độ sai. */
export const findCalibration = (calibrations: readonly Calibration[], scope: string, cameraId: string, aspect: number, layout: string): Calibration | undefined =>
  calibrations.find((c) => c.scope === scope && c.cameraId === cameraId && c.layout === layout && Math.abs(c.aspect - aspect) < 0.01);

function cursorContext(ctx: SessionContext, displays: readonly Display[], targetId: string | null, layout: string): CursorContext {
  const calibration = findCalibration(ctx.calibrations, targetId ?? 'desktop', ctx.cameraId, ctx.aspect, layout);
  return {
    region: targetId ? displays.filter((d) => d.id === targetId) : displays,
    gap: ctx.profile.displays.gap,
    matrix: calibration?.matrix ?? null,
    gain: calibration?.gain ?? DEFAULT_GAIN,
    displaySensitivity: ctx.displaySensitivity,
  };
}

/** Khung hình cuối cùng mà hai ngón còn chụm chặt, trước khi mở ra để thả. */
function beforeOpening(trail: readonly Trail[]): Trail | undefined {
  const narrowest = Math.min(...trail.map((p) => p.pinch));
  return trail.findLast((p) => p.pinch <= narrowest + (trail.at(-1)!.pinch - narrowest) * STILL_CLOSED);
}

/**
 * Đổi thế ngón tay kéo đầu ngón trỏ lệch đi trước khi engine nhận ra người dùng muốn bấm, thả hay dừng.
 * Lúc đó trả con trỏ về chỗ ngay trước khi bàn tay bắt đầu đổi thế.
 */
function settle(trail: readonly Trail[], t: number, cause: keyof typeof MAX_REWIND, palmPixels: number): Point | null {
  const now = trail.at(-1);
  if (!now) return null;
  const before = cause === 'press' ? beforeClosing(trail) : cause === 'drop' ? beforeOpening(trail) : trail.findLast((p) => t - p.t >= SHAPE_LAG_MS);
  return before && distance(before.at, now.at) <= MAX_REWIND[cause] * palmPixels ? before.at : now.at;
}

const longest = (p: Point) => Math.max(p.x, p.y);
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

/** Một khung hình landmark vào, danh sách lệnh hệ điều hành ra. Hàm thuần nên kiểm thử được toàn bộ mà không cần chuột thật. */
export function stepSession(state: SessionState, hands: readonly HandSample[], t: number, ctx: SessionContext): SessionResult {
  const displays = usable(ctx.displays);
  const layout = layoutSignature(ctx.displays);
  const isMoved = layout !== state.layout;
  const targetId = resolveTarget(state.targetId, ctx.profile.displays, displays, state.cursor.position);
  // Bố cục đổi: bỏ mọi thứ tính theo toạ độ cũ và nhả nút đang giữ, không mang sang bố cục mới.
  const base: SessionState = isMoved ? { ...initialSession(), gesture: state.gesture, cursor: initialCursor(state.cursor.position), layout, targetId } : { ...state, targetId };
  const dropped = isMoved && state.interaction.held?.type === 'button' ? [button(state.interaction.held.button, false)] : [];

  const frame = stepGesture(base.gesture, hands, t, ctx.aspect, rulesFor(ctx.profile.mappings, ctx.isPaused), ctx.hand);
  const { state: interaction, intents, control, isFrozen, follow } = stepInteraction(base.interaction, frame, ctx.profile, ctx.isPaused, t);
  const { hand } = frame.state;
  const cursorCtx = cursorContext(ctx, displays, targetId, layout);
  // Mất tay thì giữ nguyên chỗ đặt tay: thấy lại sớm là con trỏ đi tiếp, không nhảy về giữa màn.
  const cursor = hand && control ? stepCursor(base.cursor, { t, control, palm: hand.palm, isFrozen, follow }, ctx.profile.pointer, cursorCtx) : { ...base.cursor, isFrozen: true };
  const trail = cursor.position && hand ? [...base.trail.filter((p) => t - p.t <= TRAIL_MS), { t, at: cursor.position, pinch: hand.pinch }] : [];

  const press = intents.find((i) => i.type === 'press');
  const isDrop = base.interaction.phase === 'dragging' && intents.some((i) => i.type === 'release');
  const cause = press ? 'press' : isDrop ? 'drop' : !base.cursor.isFrozen && cursor.isFrozen ? 'stop' : null;
  const settled = hand && cause ? settle(trail, t, cause, longest(pixelsPerPalm(ctx.profile.pointer, cursorCtx, hand.palm))) : cursor.position;
  // Hệ điều hành chỉ nhận double click khi hai lần bấm gần như trùng chỗ.
  const pressed = press?.count === 2 && base.lastPress ? base.lastPress : settled;

  const nextId = requestedDisplay(intents, base, targetId, ctx.profile.displays.mode, displays);
  const isSwitched = nextId !== null && nextId !== state.targetId && state.targetId !== null;
  const target = displays.find((d) => d.id === nextId);
  const position = isSwitched && target ? center(target.pixels) : isMoved ? keepInside(pressed, cursorCtx.region) : pressed;

  const previous = base.cursor.position;
  const hasMoved = position !== null && (previous === null || distance(position, previous) >= 0.5);
  return {
    state: {
      gesture: frame.state, interaction, layout, targetId: nextId, previousId: isSwitched ? state.targetId : base.previousId, trail: isSwitched ? [] : trail,
      lastPress: press ? position : base.lastPress,
      // Sang màn mới thì lấy lại chỗ đặt tay từ đầu, để tay ở đâu cũng bắt đầu từ giữa màn đó.
      cursor: { ...cursor, position, origin: isSwitched ? null : cursor.origin, isFrozen: isSwitched || cursor.isFrozen },
    },
    commands: [...dropped, ...(hasMoved ? [{ type: 'move', at: position } as const] : []), ...toCommands(intents)],
    view: {
      phase: interaction.phase, label: frame.label, confidence: frame.confidence, hold: frame.hold?.progress ?? 0,
      side: hand?.side ?? null, targetId: nextId, control, palm: hand?.palm ?? null,
    },
    switchedTo: isSwitched ? nextId : null,
    isPauseToggled: intents.some((i) => i.type === 'togglePause'),
  };
}

const keepInside = (p: Point | null, region: readonly Display[]): Point | null => {
  const display = p && (displayAt(region, p) ?? nearestDisplay(region, p));
  return display ? clampToRect(display.pixels, p) : p;
};
