import type { Command } from '../session';
import { displayAt, type Display } from '../pointer';
import type { Button } from '../../shared/config';
import type { Point } from '../../shared/geometry';
import type { InputState } from '../../shared/ipc';
import { Flow } from './flow';
import { Glide } from './glide';
import type { View } from './sight';
import { InputError, type InputAdapter } from './types';

/** Báo cho tiến trình canh chừng biết nút nào đang giữ. */
export interface Guard { hold(held: readonly Button[]): void; stop(): void }

/**
 * Cổng duy nhất gửi lệnh ra hệ điều hành. Nhớ mọi nút đang giữ để nhả được trong mọi tình huống,
 * và không bao giờ ném lỗi ra vòng lặp xử lý khung hình.
 */
export class InputController {
  private held: readonly Button[] = [];
  private at: Point | null = null;
  private displays: readonly Display[] = [];
  private wanted: string | null = null;
  private starting: Promise<boolean> | null = null;
  private readonly glide = new Glide((p) => this.moveTo(p), () => this.position());
  private readonly flow = new Flow((notches) => this.attempt((adapter) => adapter.scroll(notches)));
  private current: InputState;

  constructor(
    private readonly adapter: InputAdapter | null,
    private readonly guard: Guard | null,
    private readonly onChange: () => void,
    private readonly log: (message: string) => void,
  ) {
    this.current = adapter
      ? { backend: adapter.backend, status: 'idle', reason: null, missingDisplays: [] }
      : { backend: 'none', status: 'unsupported', reason: 'platform.unsupported', missingDisplays: [] };
    if (adapter) adapter.onClosed = (reason) => {
      this.releaseAll();
      this.fail(new InputError('needsConsent', reason));
    };
  }

  get state(): InputState { return this.current; }
  get isReady(): boolean { return this.current.status === 'ready'; }
  position(): Point | null { return this.isReady ? (this.adapter?.position() ?? null) : null; }

  /** Luồng hình của màn chứa điểm này, null là chưa điều khiển được hoặc máy này không có. */
  viewAt(at: Point): View | null { return this.isReady ? (this.adapter?.view?.(at) ?? null) : null; }

  /** Chỗ vừa đưa con trỏ tới. Wayland không cho đọc con trỏ thật nên chỉ biết được chừng này. */
  get lastSent(): Point | null { return this.at; }

  /** Trả về true nếu điều khiển được ngay. Trên Wayland có thể phải chờ người dùng đồng ý trong hộp thoại. */
  async start(displays: readonly Display[], wanted: string | null = null): Promise<boolean> {
    [this.displays, this.wanted] = [displays, wanted];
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
  async displaysChanged(displays: readonly Display[], wanted: string | null = null): Promise<void> {
    this.releaseAll();
    [this.displays, this.wanted] = [displays, wanted];
    if (!this.isReady || !this.adapter?.updateDisplays) return;
    this.adapter.updateDisplays(displays);
    const missing = this.adapter.missingDisplays?.() ?? [];
    this.update({ missingDisplays: missing });
    if (missing.length === 0) return;
    await this.adapter.stop();
    this.current = { ...this.current, status: 'idle' };
    await this.start(displays, wanted);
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
    this.flow.halt();
    // Nút nhả không được (Windows chặn lúc đang ở cửa sổ quyền admin) thì vẫn nhớ, để canh chừng còn biết và lần sau nhả lại.
    this.setHeld(this.held.filter((button) => {
      try {
        this.adapter?.button(button, false, 1, this.at);
        return false;
      } catch (error) {
        this.log(`không nhả được chuột ${button}: ${String(error)}`);
        return true;
      }
    }));
  }

  dispose(): void {
    this.releaseAll();
    this.guard?.stop();
  }

  private get isWaiting(): boolean { return this.current.reason === 'portal.waiting'; }

  private async connect(adapter: InputAdapter, displays: readonly Display[]): Promise<boolean> {
    if (adapter.backend === 'portal') this.update({ status: 'needsConsent', reason: 'portal.waiting' });
    try {
      await adapter.start(displays, this.wanted);
      this.releaseAll();
      this.update({ status: 'ready', reason: null, missingDisplays: adapter.missingDisplays?.() ?? [] });
      return true;
    } catch (error) {
      if (adapter.backend !== 'portal' || this.isWaiting) this.fail(error);
      return false;
    }
  }

  private moveTo(p: Point): void {
    this.at = p;
    this.attempt((adapter) => adapter.move(p, this.held[0] ?? null));
  }

  /** Dùng trong nhịp hẹn giờ của glide và flow, nên tự bắt lỗi thay vì ném ra ngoài. */
  private attempt(act: (adapter: InputAdapter) => void): void {
    try {
      if (this.adapter) act(this.adapter);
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
      case 'move': {
        const display = displayAt(this.displays, command.at);
        return this.glide.to(command.at, this.at !== null && displayAt(this.displays, this.at) !== display, display?.pixels);
      }
      case 'button':
        // Chỉ nhả nút do chính app nhấn: người dùng có thể đang giữ nút đó bằng chuột thật.
        if (command.isDown === this.held.includes(command.button)) return;
        // Báo canh chừng trước khi nhấn và sau khi nhả, để không có khoảng hở nào mà nút bị bỏ quên.
        if (command.isDown) this.setHeld([...this.held, command.button]);
        adapter.button(command.button, command.isDown, command.clicks, this.at);
        if (!command.isDown) this.setHeld(this.held.filter((b) => b !== command.button));
        return;
      case 'scroll': return this.flow.add(command.notches);
      case 'apps': return adapter.openApps();
      case 'close': return adapter.closeApp();
      case 'keys': return adapter.keys(command.keys);
    }
  }

  private setHeld(held: readonly Button[]): void {
    if (held.length === 0 && this.held.length === 0) return;
    this.held = held;
    this.guard?.hold(held);
  }

  private fail(error: unknown): void {
    this.log(`điều khiển hệ điều hành lỗi: ${String(error)}`);
    this.update(error instanceof InputError ? { status: error.status, reason: error.reason } : { status: 'error', reason: String(error) });
  }

  private update(change: Partial<InputState>): void {
    this.current = { ...this.current, ...change };
    this.onChange();
  }
}
