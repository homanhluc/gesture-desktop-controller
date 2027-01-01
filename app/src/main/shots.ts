import { desktopCapturer, screen } from 'electron';
import type { Display, Picture } from '../engines/pointer';

/** Chụp liền tay nhất là chừng này một lần. Chỉ chụp lúc tay đang ngắm. */
const EVERY_MS = 200;
/** Hình cũ hơn chừng này thì bỏ: viền vừa vẽ đã không còn được nhớ nữa, dễ tưởng nó là nút. Máy chụp chậm thì mất viền chứ không nhầm. */
const STALE_MS = 400;
/** Hỏng, thường là chưa có quyền, thì chờ chừng này mới thử lại. */
const RETRY_MS = 5000;
const BYTES = { pixel: 4, green: 1 };

/** Chụp màn hình qua Electron, cho Windows, macOS và X11: ở đó không có luồng hình đi kèm quyền điều khiển như Wayland. Hình chỉ nằm trong bộ nhớ, và không có con trỏ trong đó. */
export class Shots {
  private shot: { picture: Picture; displayId: string; at: number } | null = null;
  private nextAt = 0;
  private isBusy = false;
  constructor(private readonly log: (message: string) => void) {}

  look(display: Display): Picture | null {
    const now = Date.now();
    if (!this.isBusy && now >= this.nextAt) void this.take(display, now);
    return this.shot?.displayId === display.id && now - this.shot.at <= STALE_MS ? this.shot.picture : null;
  }

  stop(): void { this.shot = null; }

  private async take({ id, pixels: { width, height }, bounds }: Display, at: number): Promise<void> {
    [this.isBusy, this.nextAt] = [true, at + EVERY_MS];
    try {
      const own = screen.getAllDisplays().find((d) => d.bounds.x === bounds.x && d.bounds.y === bounds.y);
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(width), height: Math.round(height) } });
      const image = sources.find((source) => own && source.display_id === String(own.id))?.thumbnail;
      const size = image?.getSize();
      if (!image || size?.width !== Math.round(width) || size.height !== Math.round(height)) throw new Error(`không có hình của màn ${id}, chỉ có ${sources.map((s) => `${s.display_id} ${s.thumbnail.getSize().width}x${s.thumbnail.getSize().height}`).join(', ')}`);
      this.shot = { picture: { data: image.toBitmap().subarray(BYTES.green), ...size, stride: size.width * BYTES.pixel, step: BYTES.pixel }, displayId: id, at };
    } catch (error) {
      this.nextAt = at + RETRY_MS;
      this.log(`chụp màn hình lỗi: ${String(error)}`);
    } finally {
      this.isBusy = false;
    }
  }
}
