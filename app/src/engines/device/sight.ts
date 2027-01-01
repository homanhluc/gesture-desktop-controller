import { spawn, type ChildProcess } from 'node:child_process';
import type { Rect } from '../../shared/geometry';
import type { Picture } from '../pointer';

/** Luồng hình của một màn: số hiệu trong PipeWire, và màn đó nằm đâu trên desktop. */
export interface View { node: number; pixels: Rect }

/**
 * Nút đứng yên nên ít hình là đủ. Màn đang chiếu phim thì mức này giữ cho máy khỏi phải chép 60 hình mỗi giây.
 * Mức này xin thẳng GNOME lúc nối luồng: `videorate` của GStreamer tự abort, vì hình của GNOME không ghi mỗi hình dài bao lâu.
 */
const RATE = 10;
/** Hỏng thì chờ chừng này mới thử lại, để không mở tiến trình liên tục. */
const RETRY_MS = 5000;
/** Hình đen trắng của GStreamer có mỗi hàng tròn 4 byte. */
const strideOf = (width: number): number => Math.ceil(width / 4) * 4;
const pipeline = ({ node, pixels: { width, height } }: View): string[] => [
  '-q', 'pipewiresrc', `path=${node}`, '!', `video/x-raw,max-framerate=${RATE}/1`, '!', 'videoconvert', '!', 'videoscale',
  '!', `video/x-raw,format=GRAY8,width=${width},height=${height},pixel-aspect-ratio=1/1`, '!', 'fdsink',
];

/** Gom từng mẩu dữ liệu thành hình đủ cỡ. Chép vào sổ tay cũ thay vì tạo mới, vì mỗi hình là vài megabyte. */
export function frames(size: number, onFrame: (frame: Uint8Array) => void): (chunk: Uint8Array) => void {
  let [filling, spare, filled] = [new Uint8Array(size), new Uint8Array(size), 0];
  return (chunk) => {
    for (let at = 0; at < chunk.length;) {
      const part = chunk.subarray(at, at + size - filled);
      filling.set(part, filled);
      at += part.length;
      filled += part.length;
      if (filled < size) continue;
      onFrame(filling);
      [filling, spare, filled] = [spare, filling, 0];
    }
  };
}

/**
 * Nhìn màn hình qua đúng luồng mà người dùng đã đồng ý chia sẻ để điều khiển chuột. Hình chỉ nằm trong bộ nhớ, hình sau đè lên hình trước, không ghi và không gửi đi đâu.
 */
export class Sight {
  private child: ChildProcess | null = null;
  private view: View | null = null;
  private picture: Picture | null = null;
  private retryAt = 0;
  constructor(private readonly log: (message: string) => void) {}

  /** Hình mới nhất của màn `view`. Gọi đều đều; đổi màn thì hình đầu tiên tới sau chừng một phần mười giây. null là thôi nhìn. */
  look(view: View | null): Picture | null {
    if (view?.node === this.view?.node && view?.pixels.width === this.view?.pixels.width && view?.pixels.height === this.view?.pixels.height) {
      if (view && !this.child && Date.now() >= this.retryAt) this.open(view);
      return this.picture;
    }
    this.child?.kill();
    [this.child, this.view, this.picture] = [null, view, null];
    if (view) this.open(view);
    return null;
  }

  private open(view: View): void {
    const { width, height } = view.pixels;
    const stride = strideOf(width);
    const child = spawn('gst-launch-1.0', pipeline(view), { stdio: ['ignore', 'pipe', 'pipe'] });
    this.child = child;
    child.stdout.on('data', frames(stride * height, (data) => { if (this.child === child) this.picture = { data, width, height, stride, step: 1 }; }));
    child.stderr.on('data', (text) => this.log(`nhìn màn hình: ${String(text).trim()}`));
    const end = (reason: string) => {
      if (this.child !== child) return;
      [this.child, this.picture, this.retryAt] = [null, null, Date.now() + RETRY_MS];
      this.log(`nhìn màn hình đã dừng: ${reason}`);
    };
    child.on('error', (error) => end(error.message));
    child.on('exit', (code) => end(`mã ${code}`));
  }
}
