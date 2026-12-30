const STEP_MS = 8;
/** Phần còn nợ vơi dần trong chừng này. Lớn thì mượt hơn mà trang dừng trễ hơn. */
const FADE_MS = 45;
/** Máy bận thì hẹn giờ tới muộn; đừng trả một cục lớn hơn thế này. */
const MAX_STEP_MS = 40;
/** Còn ít hơn chừng này nấc thì trả hết một lần. */
const LAST_NOTCHES = 0.02;

/** Camera chỉ cho 30 lệnh cuộn mỗi giây: chia nhỏ ra để trang trôi liền một mạch, như `Glide` làm với con trỏ. */
export class Flow {
  private owed = 0;
  private steppedAt = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly put: (notches: number) => void) {}

  add(notches: number): void {
    this.owed += notches;
    if (this.timer) return;
    this.steppedAt = performance.now();
    this.timer = setInterval(() => this.step(), STEP_MS);
  }

  /** Dừng ngay, bỏ phần chưa cuộn. */
  halt(): void {
    if (this.timer) clearInterval(this.timer);
    [this.timer, this.owed] = [null, 0];
  }

  private step(): void {
    const now = performance.now();
    const ms = Math.min(MAX_STEP_MS, now - this.steppedAt);
    this.steppedAt = now;
    const isLast = Math.abs(this.owed) < LAST_NOTCHES;
    const part = isLast ? this.owed : this.owed * (1 - Math.exp(-ms / FADE_MS));
    this.owed -= part;
    if (isLast) this.halt();
    if (part !== 0) this.put(part);
  }
}
