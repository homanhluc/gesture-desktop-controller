import { z } from 'zod';
import { GESTURES, isMomentary, isPose, TAP, type Gesture } from './gestures';
import { MEDIA_KEYS, parseKeys } from './keys';

/** Giới hạn an toàn: ngưỡng thấp hơn mức này khiến một thoáng nhận nhầm cũng thành thao tác thật. */
export const LIMITS = {
  confidence: { min: 0.4, max: 0.95 },
  poseHoldMs: { min: 150, max: 3000 },
  pinchHoldMs: { min: 30, max: 500 },
  pauseHoldMs: 800,
  /** Giơ hai ngón lâu hơn mức này rồi mới gập thì không còn là một cú chạm. */
  tapMaxMs: 700,
  cooldownMs: { min: 50, max: 5000 },
} as const;

/** Tăng khi bộ cử chỉ hoặc ý nghĩa các thông số mặc định đổi; file cũ hơn được nâng cấp lúc mở app. */
export const CONFIG_VERSION = 2;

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
    mode: z.enum(['absolute', 'relative']),
    sensitivity: z.number().min(0.2).max(5),
    smoothing: z.number().min(0).max(1),
    acceleration: z.number().min(0).max(2),
    deadZone: z.number().min(0).max(1),
    maxSpeed: z.number().min(500).max(30000),
  }),
  scroll: z.object({ speed: z.number().min(0.2).max(5), invert: z.boolean() }),
  displays: z.object({
    mode: z.enum(['unified', 'single', 'switching']),
    target: z.string().nullable(),
    gap: z.enum(['nearest', 'hold']),
  }),
  mappings: z.array(mapping),
});
export type Profile = z.infer<typeof profile>;

const calibration = z.object({
  /** 'desktop' cho toàn bộ desktop, hoặc ID màn hình. */
  scope: z.string(),
  cameraId: z.string(),
  aspect: z.number().positive(),
  /** Chữ ký bố cục màn hình lúc hiệu chỉnh; khác đi nghĩa là hiệu chỉnh đã cũ. */
  layout: z.string(),
  /** Affine: u = a·x + b·y + c; v = d·x + e·y + f */
  matrix: z.array(z.number()).length(6),
  /** Chế độ tương đối: số pixel logic cho mỗi chiều dài lòng bàn tay. */
  gain: z.number().positive(),
  error: z.number(),
  createdAt: z.string(),
});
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
  code: 'mapping.duplicate' | 'mapping.tapOverlap' | 'mapping.usedInSequence' | 'mapping.sequenceOverlap' | 'mapping.needsEnd' | 'mapping.holdTooShort' | 'mapping.pauseTooShort';
  ids: string[];
}

const startsWith = (long: Gesture[], short: Gesture[]) => short.every((g, i) => long[i] === g);
const isOnly = (m: Mapping, g: Gesture) => m.trigger.length === 1 && m.trigger[0] === g;
/** Chạm hai ngón bắt đầu bằng giơ hai ngón, nên việc gán cho thế giơ phải chờ hết thời gian của một cú chạm. Cuộn thì không sao: chưa đưa tay là chưa cuộn. */
const isTapOverlap = (tap: Mapping, held: Mapping) => isOnly(tap, TAP) && isOnly(held, 'Victory') && held.action.type !== 'scroll' && held.holdMs < LIMITS.tapMaxMs;

/** Xung đột mà app không có quy tắc ưu tiên để tự giải quyết. Có xung đột thì không cho lưu. */
export function findConflicts(mappings: readonly Mapping[]): Conflict[] {
  const active = mappings.filter((m) => m.enabled);
  const single = active.flatMap((m) => {
    const first = m.trigger[0]!;
    const isSequence = m.trigger.length > 1;
    const found: Conflict[] = [];
    // Giữ chuột và cuộn cần biết lúc nào kết thúc; vuốt, chạm và chuỗi cử chỉ không có điểm kết thúc. Riêng vuốt thì cuộn đúng một đoạn.
    const needsEnd = m.action.type === 'mouseHold' ? isMomentary(first) : m.action.type === 'scroll' && first === TAP;
    if (needsEnd || (isSequence && (m.action.type === 'mouseHold' || m.action.type === 'scroll'))) found.push({ code: 'mapping.needsEnd', ids: [m.id] });
    if (m.trigger.some(isPose) && m.holdMs < LIMITS.poseHoldMs.min) found.push({ code: 'mapping.holdTooShort', ids: [m.id] });
    if (m.action.type === 'togglePause' && !isSequence && m.holdMs < LIMITS.pauseHoldMs) found.push({ code: 'mapping.pauseTooShort', ids: [m.id] });
    return found;
  });
  const pairs = active.flatMap((a, i) =>
    active.slice(i + 1).flatMap((b): Conflict[] => {
      if (isTapOverlap(a, b) || isTapOverlap(b, a)) return [{ code: 'mapping.tapOverlap', ids: [a.id, b.id] }];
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
