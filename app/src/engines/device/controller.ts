import type { SwitchStep } from '../action';
import type { Command } from '../session';
import { displayAt, type Display } from '../pointer';
import type { Point } from '../../shared/geometry';
import type { InputState } from '../../shared/ipc';
import { parseKeys } from '../../shared/keys';
import { Glide } from './glide';
import { InputError, isButton, letGo, type Held, type InputAdapter, type SwitchKey } from './types';

/** Báo cho tiến trình canh chừng biết nút và phím nào đang giữ. */
export interface Guard { hold(held: readonly Held[]): void; stop(): void }

/**
 * Cổng duy nhất gửi lệnh ra hệ điều hành. Nhớ mọi nút và phím đang giữ để nhả được trong mọi tình huống,
 * và không bao giờ ném lỗi ra vòng lặp xử lý khung hình.
 */
export class InputController {
  private held: readonly Held[] = [];
  private at: Point | null = null;
  private displays: readonly Display[] = [];
  private starting: Promise<boolean> | null = null;
  private readonly glide = new Glide((p) => this.moveTo(p));
  private current: InputState;

  constructor(
    private readonly adapter: InputAdapter | null,
    private readonly guard: Guard | null,
    private readonly onChange: () => void,
    private readonly log: (message: string) => void,
    private readonly switchKey: SwitchKey,
  ) {
    this.current = adapter
      ? { backend: adapter.backend, status: 'idle', reason: null, missingDisplays: [] }
      : { backend: 'none', status: 'unsupported', reason: 'platform.unsupported', missingDisplays: [] };
    if (adapter) adapter.onClosed = (reason) => this.fail(new InputError('needsConsent', reason));
  }

  get state(): InputState { return this.current; }
  get isReady(): boolean { return this.current.status === 'ready'; }
  position(): Point | null { return this.isReady ? (this.adapter?.position() ?? null) : null; }

  /** Trả về true nếu điều khiển được ngay. Trên Wayland có thể phải chờ người dùng đồng ý trong hộp thoại. */
  async start(displays: readonly Display[]): Promise<boolean> {
    this.displays = displays;
    if (!this.adapter) return false;
    if (this.isReady) return true;
    // Bấm Bật thêm lần nữa khi hộp thoại đang mở thì chờ chung một lần xin, không mở hộp thoại thứ hai.
    this.starting ??= this.connect(this.adapter, displays).finally(() => { this.starting = null; });
    return this.starting;
  }

  async stop(): Promise<void> {
    this.releaseAll();
    // Đổi trạng thái trước khi đóng, để lần xin quyền bị cắt ngang không bị hiểu là lỗi.
    if (this.current.status === 'ready' || this.isWaiting) this.update({ status: 'idle', reason: null });
    await this.adapter?.stop();
  }

  /** Màn hình đổi: portal cấp luồng theo từng màn nên phải mở lại phiên, các nền tảng khác chỉ cần toạ độ mới. */
  async displaysChanged(displays: readonly Display[]): Promise<void> {
    this.releaseAll();
    this.displays = displays;
    if (!this.isReady || !this.adapter?.updateDisplays) return;
    this.adapter.updateDisplays(displays);
    const missing = this.adapter.missingDisplays?.() ?? [];
    this.update({ missingDisplays: missing });
    if (missing.length === 0) return;
    await this.adapter.stop();
    this.current = { ...this.current, status: 'idle' };
    await this.start(displays);
  }

  execute(commands: readonly Command[]): void {
    if (!this.isReady || !this.adapter) return;
    try {
      for (const command of commands) this.run(this.adapter, command);
    } catch (error) {
      this.releaseAll();
      this.fail(error);
    }
  }

  releaseAll(): void {
    this.glide.halt();
    for (const held of this.held) {
      try {
        if (this.adapter) letGo(this.adapter, held, this.at);
      } catch (error) {
        this.log(`không nhả được ${held}: ${String(error)}`);
      }
    }
    this.setHeld([]);
  }

  dispose(): void {
    this.releaseAll();
    this.guard?.stop();
  }

  private get isWaiting(): boolean { return this.current.reason === 'portal.waiting'; }

  private async connect(adapter: InputAdapter, displays: readonly Display[]): Promise<boolean> {
    if (adapter.backend === 'portal') this.update({ status: 'needsConsent', reason: 'portal.waiting' });
    try {
      await adapter.start(displays);
      this.update({ status: 'ready', reason: null, missingDisplays: adapter.missingDisplays?.() ?? [] });
      return true;
    } catch (error) {
      if (adapter.backend !== 'portal' || this.isWaiting) this.fail(error);
      return false;
    }
  }

  /** Chạy cả trong nhịp hẹn giờ của glide, nên tự bắt lỗi thay vì ném ra ngoài. */
  private moveTo(p: Point): void {
    this.at = p;
    try {
      this.adapter?.move(p, this.held.find(isButton) ?? null);
    } catch (error) {
      this.releaseAll();
      this.fail(error);
    }
  }

  private run(adapter: InputAdapter, command: Command): void {
    if (command.type !== 'move') this.glide.finish();
    if (!this.isReady) return;
    switch (command.type) {
      // Đi thẳng sang màn khác: chen bước ở giữa sẽ rơi vào vùng trống giữa hai màn.
      case 'move': return this.glide.to(command.at, this.at !== null && displayAt(this.displays, this.at) !== displayAt(this.displays, command.at));
      case 'button':
        // Chỉ nhả nút do chính app nhấn: người dùng có thể đang giữ nút đó bằng chuột thật.
        if (command.isDown === this.held.includes(command.button)) return;
        // Báo canh chừng trước khi nhấn và sau khi nhả, để không có khoảng hở nào mà nút bị bỏ quên.
        if (command.isDown) this.setHeld([...this.held, command.button]);
        adapter.button(command.button, command.isDown, command.clicks, this.at);
        if (!command.isDown) this.setHeld(this.held.filter((b) => b !== command.button));
        return;
      case 'scroll': return adapter.scroll(command.dx, command.dy);
      case 'media': return adapter.media(command.key);
      case 'keys': {
        const combo = parseKeys(command.keys);
        return combo ? this.press(adapter, [...combo.modifiers, combo.key]) : undefined;
      }
      case 'switchApp': return this.switchApp(adapter, command.step);
    }
  }

  /** Còn giữ phím là bảng chọn ứng dụng còn mở, nhả ra là hệ điều hành chuyển sang ứng dụng đang được trỏ. */
  private switchApp(adapter: InputAdapter, step: SwitchStep): void {
    const isOpen = this.held.includes(this.switchKey);
    if (isOpen === (step === 'open')) return;
    if (step === 'close') {
      adapter.key(this.switchKey, false);
      return this.setHeld(this.held.filter((h) => h !== this.switchKey));
    }
    if (step === 'open') {
      this.setHeld([...this.held, this.switchKey]);
      adapter.key(this.switchKey, true);
    }
    this.press(adapter, step === 'previous' ? ['Shift', 'Tab'] : ['Tab']);
  }

  /** Mỗi phím có finally riêng, nên một phím lỗi thì các phím nhấn trước nó vẫn được nhả. */
  private press(adapter: InputAdapter, [name, ...rest]: readonly string[]): void {
    if (!name) return;
    try {
      adapter.key(name, true);
      this.press(adapter, rest);
    } finally {
      adapter.key(name, false);
    }
  }

  private setHeld(held: readonly Held[]): void {
    if (held.length === 0 && this.held.length === 0) return;
    this.held = held;
    this.guard?.hold(held);
  }

  private fail(error: unknown): void {
    this.held = [];
    this.guard?.hold([]);
    this.log(`điều khiển hệ điều hành lỗi: ${String(error)}`);
    this.update(error instanceof InputError ? { status: error.status, reason: error.reason } : { status: 'error', reason: String(error) });
  }

  private update(change: Partial<InputState>): void {
    this.current = { ...this.current, ...change };
    this.onChange();
  }
}
