import type { Display } from '../../core/topology';
import type { Button } from '../../shared/config';
import type { Point } from '../../shared/geometry';
import type { InputState } from '../../shared/ipc';
import type { MediaKey } from '../../shared/keys';

/** Lỗi có mã để giao diện dịch thành hướng dẫn cho người dùng. */
export class InputError extends Error {
  constructor(readonly status: Exclude<InputState['status'], 'ready' | 'idle'>, readonly reason: string, detail?: string) {
    super(detail ? `${reason}: ${detail}` : reason);
  }
}

/** Phần riêng của từng hệ điều hành. Không giữ trạng thái nút: InputController lo việc đó. */
export interface InputAdapter {
  readonly backend: Exclude<InputState['backend'], 'none'>;
  /** Kiểm tra quyền và mở kết nối. Ném InputError nếu không điều khiển được. */
  start(displays: readonly Display[]): Promise<void>;
  stop(): Promise<void>;
  /** Vị trí con trỏ thật, null nếu nền tảng không cho đọc. */
  position(): Point | null;
  move(at: Point, held: Button | null): void;
  button(button: Button, isDown: boolean, clicks: number, at: Point | null): void;
  /** Đơn vị là nấc bánh xe, dy dương là cuộn xuống, dx dương là cuộn sang phải. Có thể là số lẻ. */
  scroll(dx: number, dy: number): void;
  key(name: string, isDown: boolean): void;
  media(key: MediaKey): void;
  /** Màn hình hiện tại không điều khiển được vì người dùng chưa cho phép. */
  missingDisplays?(): string[];
  updateDisplays?(displays: readonly Display[]): void;
  onClosed?: (reason: string) => void;
}
