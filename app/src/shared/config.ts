import { z } from 'zod';
import { actionSchema, holdFor, isCloseApp, type Action, type PresetId } from './actions';
import type { Point } from './geometry';
import { CLOSE_HOLD_MS, HOLD_HIDDEN_MS, isPosed, isSwappable, type Swappable } from './gestures';
import { WHEEL_SLOTS, type Mode, type RingId } from './wheel';

/** Tăng khi hình dạng file cài đặt đổi; file cũ hơn được nâng cấp lúc mở app. */
export const CONFIG_VERSION = 9;
/** Tốc độ con trỏ, nhân vào quãng con trỏ đi được khi tay đi hết tầm. */
export const SPEED = { min: 0.5, max: 2, step: 0.1 } as const;
/** Kính lúp phóng màn hình mấy lần. Con trỏ chậm lại đúng chừng đó, nên trên hình đã phóng nó đi nhanh như thường. */
export const LENS_ZOOM = 2.5;
/** Phím tắt toàn hệ thống. */
export const SHORTCUTS = { toggle: 'Ctrl+Alt+G', stop: 'Ctrl+Alt+X' } as const;
export type ShortcutName = keyof typeof SHORTCUTS;
/** Hình camera nét và dày tới đâu. Càng cao thì đầu ngón càng ít rung và ở xa càng dễ thấy tay, đổi lại máy làm việc nhiều hơn. */
export const QUALITIES = ['low', 'fast', 'medium', 'high'] as const;
export type Quality = (typeof QUALITIES)[number];
export type Button = 'left' | 'right';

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
 * Tầm tay thoải mái, phủ vừa đúng một màn hình. Tính theo lòng bàn tay và so với chỗ đặt tay, nên tay đặt ở đâu trước camera
 * cũng dùng được.
 */
const range = z.object({
  /** Quãng tay đi để con trỏ chạy từ mép trái sang mép phải, và từ mép trên xuống mép dưới. */
  right: vector,
  down: vector,
  /** Lúc tay nghỉ thì con trỏ ở đâu trên màn hình, 0..1. */
  rest: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }),
  /** Chống khuỷu tay rồi ngả cẳng tay để lên xuống: cỡ tay to lên `e` lần thì tính là hạ xuống chừng này lòng bàn tay. Không có là chỉ xem chỗ bàn tay. */
  lean: z.number().min(-10).max(10).optional(),
}).refine(isUsableRange, 'range.unusable');
export type Range = z.infer<typeof range>;
/** Một tầm tay và chỗ của đầu trong hình lúc đo nó, theo chiều cao khung hình: nằm và ngồi thì đầu ở hai chỗ khác nhau. */
const posture = z.object({ head: vector, range });
export type Posture = z.infer<typeof posture>;

/** Số trong một mẫu thế tay: 20 khớp và hai hướng của lòng bàn tay, mỗi thứ ba toạ độ. */
export const SHAPE_LENGTH = 66;
/** Nhiều hơn thì các thế dễ lẫn nhau, và danh sách không còn vừa một màn. */
export const MAX_SIGNS = 6;
/** Vài lần giơ mẫu của một thế tay. */
const takes = z.array(z.array(z.number().min(-10).max(10)).length(SHAPE_LENGTH)).min(1).max(5);
/** Cử chỉ người dùng tự đặt: vài lần giơ mẫu và việc phải làm. */
const signSchema = z.object({ id: z.string().min(1).max(60), action: actionSchema, takes });

/** Việc của các thao tác đổi được, khi người dùng chưa đổi gì. */
export const USUAL: Readonly<Record<Swappable, Action>> = { middle: { preset: 'rightClick' }, burst: { preset: 'chooseApp' }, victory: { preset: 'quickWheel' }, four: { preset: 'modeWheel' } };
/** Các ô của một vòng. */
export type Slots = readonly (Action | null)[];
const presets = (...ids: readonly PresetId[]): Slots => ids.map((preset) => ({ preset }));
/**
 * Sáu việc của vòng chọn nhanh khi người dùng chưa đổi gì, theo thứ tự ô ở `slotAngle`. Chép, dán rồi Enter là đủ một lượt không cần bàn phím; Esc để thoát ra. Hoàn tác nằm trong vòng của chế độ sửa.
 * Đưa ngón ngang dễ nhất nên hay dùng thì nằm hai bên. Đóng ứng dụng nằm phía trên, xa hướng hạ tay.
 */
export const USUAL_WHEEL: Slots = presets('escape', 'closeApp', 'enter', 'paste', 'copy', 'back');
/** Như trên, của bản 7 và 8. */
export const OLD_WHEEL: Slots = presets('undo', 'closeApp', 'enter', 'paste', 'copy', 'back');
/** Việc của từng chế độ. Thứ gì có chiều thì nằm đúng chiều đó: tới bên phải, lui bên trái, to lên ở trên, nhỏ đi ở dưới. */
export const USUAL_MODES: Readonly<Record<Mode, Slots>> = {
  window: presets('switchApp', 'maximize', 'snapRight', 'minimize', 'showDesktop', 'snapLeft'),
  slides: presets('resumeSlides', 'startSlides', 'nextPage', 'blackScreen', 'escape', 'previousPage'),
  media: presets('playPause', 'volumeUp', 'nextTrack', 'volumeDown', 'mute', 'previousTrack'),
  read: presets('previousPage', 'zoomIn', 'fullscreen', 'zoomOut', 'nextPage', 'zoomReset'),
  edit: presets('cut', 'selectAll', 'redo', 'save', 'find', 'undo'),
  web: presets('newTab', 'closeTab', 'nextTab', 'reload', 'reopenTab', 'previousTab'),
};
/** `action` null là không làm gì. `takes` là thế tay người dùng tự đặt để thay thế có sẵn, null là vẫn dùng thế có sẵn. */
const ring = (usual: Slots) => z.array(actionSchema.nullable()).length(WHEEL_SLOTS).default([...usual]);
const swappable = (usual: Action) => z.object({ action: actionSchema.nullable().default(usual), takes: takes.nullable().default(null) }).prefault({});

/** Chỉ giữ những gì mỗi người mỗi khác. Thứ gì đo được một mức hợp cho mọi người thì là hằng số trong engine, không thành cài đặt. */
export const configSchema = z.object({
  version: z.literal(CONFIG_VERSION),
  language: z.enum(['vi', 'en']).default('en'),
  hand: z.enum(['left', 'right']).default('right'),
  speed: z.number().min(SPEED.min).max(SPEED.max).default(1),
  /** Màn được điều khiển, null là mọi màn: con trỏ đi qua mép như chuột thật. */
  displayId: z.string().max(200).nullable().default(null),
  /** Camera được dùng, null là camera mặc định của máy. */
  cameraId: z.string().max(200).nullable().default(null),
  quality: z.enum(QUALITIES).default('low'),
  /** Hiện dấu trạng thái cạnh con trỏ lúc điều khiển. */
  showHud: z.boolean().default(true),
  /** Giữ ngón giữa để phóng to quanh con trỏ. null là người dùng chưa chọn, xem `isLensOn`. */
  lens: z.boolean().nullable().default(null),
  /** Con trỏ dừng gần một nút thì cú bấm rơi vào nút đó. Nhìn hình để đoán nên có lúc đoán sai: ai cần thì bật. */
  autoFocus: z.boolean().default(false),
  /** Tầm tay đang dùng, null là chưa đo. */
  range: range.nullable().default(null),
  /** Tầm tay đã đo ở từng tư thế, lần mới nhất đứng đầu. Đổi tư thế thì app tự lấy lại tầm tay ở đây. */
  postures: z.array(posture).default([]),
  signs: z.array(signSchema).max(MAX_SIGNS).default([]),
  gestures: z.object({ middle: swappable(USUAL.middle), burst: swappable(USUAL.burst), victory: swappable(USUAL.victory), four: swappable(USUAL.four) }).prefault({}),
  /** Việc của từng ô trong vòng chọn nhanh, null là ô để trống. */
  wheel: ring(USUAL_WHEEL),
  /** Vòng việc của từng chế độ. Bỏ trống cả sáu ô thì chế độ đó không còn trong vòng chế độ. */
  modes: z.object({ window: ring(USUAL_MODES.window), slides: ring(USUAL_MODES.slides), media: ring(USUAL_MODES.media), read: ring(USUAL_MODES.read), edit: ring(USUAL_MODES.edit), web: ring(USUAL_MODES.web) }).prefault({}),
});
export type Config = z.infer<typeof configSchema>;

/** Các ô của vòng chọn nhanh, hay của vòng việc trong một chế độ. */
export const slotsOf = ({ wheel, modes }: Pick<Config, 'wheel' | 'modes'>, ring: Exclude<RingId, 'modes'>): Slots => (ring === 'quick' ? wheel : modes[ring]);

type Jobs = Pick<Config, 'gestures' | 'signs'>;
/**
 * Chạm ngón giữa và bung ba ngón ra việc ngay lúc làm, không có quãng giữ nào để kịp dừng lại. Việc đóng cả ứng dụng mà gán cho hai thế đó thì không chạy:
 * giao diện không cho chọn, nhưng file cài đặt có thể đã có sẵn.
 */
export const isTooQuick = ({ gestures }: Pick<Config, 'gestures'>, id: Swappable): boolean => {
  const { action, takes } = gestures[id];
  return !isPosed(id) && takes === null && action !== null && isCloseApp(action);
};
/** Việc sẽ ra khi làm một thao tác đổi được, hoặc giơ một cử chỉ riêng. null là không làm gì. */
export function jobOf(config: Jobs, id: string | null): Action | null {
  if (!isSwappable(id)) return config.signs.find((s) => s.id === id)?.action ?? null;
  return isTooQuick(config, id) ? null : config.gestures[id].action;
}

/** Đang giơ `id` thì vạch chờ chạy bao lâu, tính từ lúc nó hiện ra. null là việc ra gần như ngay nên không cần vạch. */
export function waitMs(config: Jobs, id: string | null): number | null {
  const action = jobOf(config, id);
  if (!action) return null;
  if (isPosed(id) && !config.gestures[id].takes) {
    const { raised } = holdFor(action, id);
    return raised > HOLD_HIDDEN_MS ? raised - HOLD_HIDDEN_MS : null;
  }
  return isCloseApp(action) ? CLOSE_HOLD_MS : null;
}

/** Kính lúp bật sẵn trên Linux. Windows và macOS chưa được thử trên máy thật nên người dùng phải tự bật. */
export const isLensOn = ({ lens }: Pick<Config, 'lens'>, os: string): boolean => lens ?? os === 'linux';

export const defaultConfig = (): Config => configSchema.parse({ version: CONFIG_VERSION });
