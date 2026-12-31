import { z } from 'zod';
import { actionSchema } from './actions';
import type { Point } from './geometry';

/** Tăng khi hình dạng file cài đặt đổi; file cũ hơn được nâng cấp lúc mở app. */
export const CONFIG_VERSION = 6;
/** Tốc độ con trỏ, nhân vào quãng con trỏ đi được khi tay đi hết tầm. */
export const SPEED = { min: 0.5, max: 2, step: 0.1 } as const;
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

/** Số trong một mẫu thế tay: 20 khớp và hai hướng của lòng bàn tay, mỗi thứ ba toạ độ. */
export const SHAPE_LENGTH = 66;
/** Nhiều hơn thì các thế dễ lẫn nhau, và danh sách không còn vừa một màn. */
export const MAX_SIGNS = 6;
/** Cử chỉ người dùng tự đặt: vài lần giơ mẫu và việc phải làm. */
const signSchema = z.object({ id: z.string().min(1).max(60), action: actionSchema, takes: z.array(z.array(z.number().min(-10).max(10)).length(SHAPE_LENGTH)).min(1).max(5) });

/** Chỉ giữ những gì mỗi người mỗi khác. Thứ gì đo được một mức hợp cho mọi người thì là hằng số trong engine, không thành cài đặt. */
export const configSchema = z.object({
  version: z.literal(CONFIG_VERSION),
  language: z.enum(['vi', 'en']).default('vi'),
  hand: z.enum(['left', 'right']).default('right'),
  speed: z.number().min(SPEED.min).max(SPEED.max).default(1),
  /** Màn được điều khiển, null là mọi màn: con trỏ đi qua mép như chuột thật. */
  displayId: z.string().max(200).nullable().default(null),
  /** Camera được dùng, null là camera mặc định của máy. */
  cameraId: z.string().max(200).nullable().default(null),
  quality: z.enum(QUALITIES).default('low'),
  /** Hiện dấu trạng thái cạnh con trỏ lúc điều khiển. */
  showHud: z.boolean().default(true),
  /** Tầm tay đo lúc hiệu chỉnh, null là chưa đo. */
  range: range.nullable().default(null),
  signs: z.array(signSchema).max(MAX_SIGNS).default([]),
});
export type Config = z.infer<typeof configSchema>;

export const defaultConfig = (): Config => configSchema.parse({ version: CONFIG_VERSION });
