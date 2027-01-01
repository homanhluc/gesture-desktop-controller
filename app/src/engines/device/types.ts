import type { Display } from '../pointer';
import type { Button } from '../../shared/config';
import type { Point } from '../../shared/geometry';
import type { InputState } from '../../shared/ipc';
import type { Key } from '../../shared/keys';
import type { View } from './sight';

/** Lỗi có mã để giao diện dịch thành hướng dẫn cho người dùng. */
export class InputError extends Error {
  constructor(readonly status: Exclude<InputState['status'], 'ready' | 'idle'>, readonly reason: string, detail?: string) {
    super(detail ? `${reason}: ${detail}` : reason);
  }
}

/** Phần riêng của từng hệ điều hành. Không giữ trạng thái nút: InputController lo việc đó. */
export interface InputAdapter {
  readonly backend: Exclude<InputState['backend'], 'none'>;
  /** Kiểm tra quyền và mở kết nối. Ném InputError nếu không điều khiển được. `wanted` là màn duy nhất cần điều khiển, null là mọi màn. */
  start(displays: readonly Display[], wanted?: string | null): Promise<void>;
  stop(): Promise<void>;
  /** Vị trí con trỏ thật, null nếu nền tảng không cho đọc. */
  position(): Point | null;
  move(at: Point, held: Button | null): void;
  button(button: Button, isDown: boolean, clicks: number, at: Point | null): void;
  /** Cuộn dọc, tính bằng nấc con lăn, có thể lẻ; số dương là cuộn xuống. */
  scroll(notches: number): void;
  /** Bấm rồi nhả ngay phím mở chỗ chọn ứng dụng: phím Win, còn trên macOS là Mission Control. */
  openApps(): void;
  /** Đóng ứng dụng đang dùng: Alt+F4, còn trên macOS là Cmd+Q. */
  closeApp(): void;
  /** Bấm rồi nhả ngay một tổ hợp phím. */
  keys(keys: readonly Key[]): void;
  /** Màn hình hiện tại không điều khiển được vì người dùng chưa cho phép. */
  missingDisplays?(): string[];
  /** Luồng hình của màn chứa điểm này, nếu quyền điều khiển có kèm hình. */
  view?(at: Point): View | null;
  updateDisplays?(displays: readonly Display[]): void;
  onClosed?: (reason: string) => void;
}
