import { z } from 'zod';
import type { Point } from './geometry';
import { FINGER_STYLES, GESTURES, isPose, isSwipe, type Gesture } from './gestures';
import { MEDIA_KEYS, parseKeys } from './keys';
import { POINTER_POINTS, type PointerPoint } from './points';

/** Giới hạn an toàn: ngưỡng thấp hơn mức này khiến một thoáng nhận nhầm cũng thành thao tác thật. */
export const LIMITS = {
  confidence: { min: 0.4, max: 0.95 },
  poseHoldMs: { min: 150, max: 3000 },
  pinchHoldMs: { min: 30, max: 500 },
  pauseHoldMs: 800,
  cooldownMs: { min: 50, max: 5000 },
} as const;

/** Tăng khi bộ cử chỉ hoặc ý nghĩa các thông số mặc định đổi; file cũ hơn được nâng cấp lúc mở app. */
export const CONFIG_VERSION = 5;

const keyCombo = z.string().refine((s) => parseKeys(s) !== null, 'keys.invalid');
const button = z.enum(['left', 'right', 'middle']);
export type Button = z.infer<typeof button>;

const action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('mouseHold'), button }),
  z.object({ type: z.literal('click'), button, count: z.number().int().min(1).max(2) }),
  z.object({ type: z.literal('scroll') }),
  z.object({ type: z.literal('keys'), keys: keyCombo }),
  z.object({ type: z.literal('media'), key: z.enum(MEDIA_KEYS) }),
  z.object({ type: z.literal('display'), to: z.enum(['left', 'right', 'up', 'down', 'next']) }),
  z.object({ type: z.literal('switchApp') }),
  z.object({ type: z.literal('togglePause') }),
]);
export type Action = z.infer<typeof action>;

const mapping = z.object({
  id: z.string().min(1),
  /** Một cử chỉ, hoặc chuỗi 2-3 cử chỉ làm liên tiếp. */
  trigger: z.array(z.enum(GESTURES)).min(1).max(3),
  action,
  enabled: z.boolean(),
  confidence: z.number().min(LIMITS.confidence.min).max(LIMITS.confidence.max),
  holdMs: z.number().int().min(LIMITS.pinchHoldMs.min).max(LIMITS.poseHoldMs.max),
  cooldownMs: z.number().int().min(LIMITS.cooldownMs.min).max(LIMITS.cooldownMs.max),
});
export type Mapping = z.infer<typeof mapping>;

const profile = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(40),
  kind: z.enum(['airMouse', 'presentation', 'media', 'custom']),
  pointer: z.object({
    enabled: z.boolean(),
    /** Điểm trên bàn tay mà con trỏ đi theo. */
    point: z.enum(POINTER_POINTS),
    mode: z.enum(['absolute', 'relative']),
    sensitivity: z.number().min(0.2).max(5),
    smoothing: z.number().min(0).max(1),
    acceleration: z.number().min(0).max(2),
    deadZone: z.number().min(0).max(1),
    maxSpeed: z.number().min(500).max(30000),
  }),
  /** Ngón tay ra hiệu bằng cách nào: búng ra khỏi bàn tay nắm hờ, hay chạm vào ngón cái. */
  fingers: z.enum(FINGER_STYLES),
  scroll: z.object({ speed: z.number().min(0.2).max(5), invert: z.boolean() }),
  displays: z.object({
    mode: z.enum(['unified', 'single', 'switching']),
    target: z.string().nullable(),
    gap: z.enum(['nearest', 'hold']),
  }),
  mappings: z.array(mapping),
});
export type Profile = z.infer<typeof profile>;

/** Tầm tay tối thiểu, theo lòng bàn tay: hẹp hơn thì tay run nhẹ con trỏ cũng nhảy xa. `slant` là sin của góc giữa hai trục. */
const LEAST_RANGE = { width: 0.4, height: 0.25, slant: 0.5 };
/** Tầm tay đủ rộng, đúng chiều, và hai trục đủ khác hướng để với tới được mọi chỗ trên màn hình. */
export function isUsableRange({ right, down }: { right: Point; down: Point }): boolean {
  const [width, height] = [Math.hypot(right.x, right.y), Math.hypot(down.x, down.y)];
  return right.x > 0 && down.y > 0 && width >= LEAST_RANGE.width && height >= LEAST_RANGE.height
    && right.x * down.y - right.y * down.x >= LEAST_RANGE.slant * width * height;
}

const vector = z.object({ x: z.number(), y: z.number() });
/**
 * Tầm tay thoải mái của người dùng, phủ vừa đúng vùng điều khiển. Tính theo lòng bàn tay và so với chỗ đặt tay, nên tay
 * đặt ở đâu trước camera hay điều khiển màn nào cũng dùng được.
 */
const calibration = z.object({
  /** Điểm con trỏ đi theo lúc đo. Điểm khác thì đi được quãng khác, nên mỗi điểm có hiệu chỉnh riêng. */
  point: z.enum(POINTER_POINTS),
  /** Quãng tay đi để con trỏ chạy từ mép trái sang mép phải, và từ mép trên xuống mép dưới. */
  right: vector,
  down: vector,
  /** Lúc tay nghỉ thì con trỏ ở đâu trong vùng điều khiển, 0..1. */
  rest: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }),
  createdAt: z.string(),
}).refine(isUsableRange, 'calibration.unusable');
export type Calibration = z.infer<typeof calibration>;

export const configSchema = z
  .object({
    version: z.literal(CONFIG_VERSION),
    language: z.enum(['vi', 'en']).default('vi'),
    onboarded: z.boolean().default(false),
    launchAtLogin: z.boolean().default(false),
    startMinimized: z.boolean().default(false),
    closeToTray: z.boolean().default(true),
    showHud: z.boolean().default(true),
    logging: z.boolean().default(true),
    shortcuts: z.object({ toggle: keyCombo, stop: keyCombo }).default({ toggle: 'Ctrl+Alt+G', stop: 'Ctrl+Alt+X' }),
    camera: z
      .object({
        id: z.string().nullable(),
        width: z.number().int().min(320).max(1920),
        height: z.number().int().min(240).max(1080),
        fps: z.number().int().min(10).max(60),
      })
      .default({ id: null, width: 1280, height: 720, fps: 30 }),
    vision: z.object({ delegate: z.enum(['GPU', 'CPU']), hands: z.number().int().min(1).max(2) }).default({ delegate: 'GPU', hands: 1 }),
    hand: z.enum(['left', 'right', 'any']).default('right'),
    profileId: z.string(),
    profiles: z.array(profile).min(1),
    displaySensitivity: z.record(z.string(), z.number().min(0.2).max(5)).default({}),
    calibrations: z.array(calibration).default([]),
  })
  .superRefine((c, ctx) => {
    const ids = c.profiles.map((p) => p.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: 'profile.duplicateId', path: ['profiles'] });
    if (!ids.includes(c.profileId)) ctx.addIssue({ code: 'custom', message: 'profile.missingActive', path: ['profileId'] });
    if (c.shortcuts.toggle === c.shortcuts.stop) ctx.addIssue({ code: 'custom', message: 'shortcut.same', path: ['shortcuts'] });
    c.profiles.forEach((p, i) =>
      findConflicts(p.mappings).forEach((conflict) => ctx.addIssue({ code: 'custom', message: conflict.code, path: ['profiles', i, 'mappings'] })),
    );
  });
export type Config = z.infer<typeof configSchema>;

export interface Conflict {
  code: 'mapping.duplicate' | 'mapping.usedInSequence' | 'mapping.sequenceOverlap' | 'mapping.needsEnd' | 'mapping.holdTooShort' | 'mapping.pauseTooShort';
  ids: string[];
}

const startsWith = (long: Gesture[], short: Gesture[]) => short.every((g, i) => long[i] === g);
/** Những việc kéo dài tới lúc thôi cử chỉ: giữ chuột, giữ bảng chọn ứng dụng mở, và cuộn. */
const LASTING: readonly Action['type'][] = ['mouseHold', 'switchApp', 'scroll'];

/** Xung đột mà app không có quy tắc ưu tiên để tự giải quyết. Có xung đột thì không cho lưu. */
export function findConflicts(mappings: readonly Mapping[]): Conflict[] {
  const active = mappings.filter((m) => m.enabled);
  const single = active.flatMap((m) => {
    const isSequence = m.trigger.length > 1;
    const found: Conflict[] = [];
    // Vuốt và chuỗi cử chỉ không có điểm kết thúc. Riêng vuốt thì cuộn đúng một đoạn.
    if (LASTING.includes(m.action.type) && (isSequence || (isSwipe(m.trigger[0]!) && m.action.type !== 'scroll'))) found.push({ code: 'mapping.needsEnd', ids: [m.id] });
    if (m.trigger.some(isPose) && m.holdMs < LIMITS.poseHoldMs.min) found.push({ code: 'mapping.holdTooShort', ids: [m.id] });
    if (m.action.type === 'togglePause' && !isSequence && m.holdMs < LIMITS.pauseHoldMs) found.push({ code: 'mapping.pauseTooShort', ids: [m.id] });
    return found;
  });
  const pairs = active.flatMap((a, i) =>
    active.slice(i + 1).flatMap((b): Conflict[] => {
      const [short, long] = a.trigger.length <= b.trigger.length ? [a, b] : [b, a];
      if (short.trigger.length === long.trigger.length) {
        return startsWith(long.trigger, short.trigger) ? [{ code: 'mapping.duplicate', ids: [a.id, b.id] }] : [];
      }
      if (short.trigger.length === 1) {
        return long.trigger.includes(short.trigger[0]!) ? [{ code: 'mapping.usedInSequence', ids: [a.id, b.id] }] : [];
      }
      const overlaps = startsWith(long.trigger, short.trigger) || startsWith(long.trigger.slice(1), short.trigger);
      return overlaps ? [{ code: 'mapping.sequenceOverlap', ids: [a.id, b.id] }] : [];
    }),
  );
  return [...single, ...pairs];
}

export const activeProfile = (c: Config): Profile => c.profiles.find((p) => p.id === c.profileId) ?? c.profiles[0]!;
export const calibrationFor = ({ calibrations }: { calibrations: readonly Calibration[] }, point: PointerPoint): Calibration | null => calibrations.find((saved) => saved.point === point) ?? null;
