import type { Point } from '../../shared/geometry';

const STEP_MS = 8;
/** Con trỏ bị kéo về đích như bởi một lò xo vừa đủ hãm: đổi tốc độ dần dần và không lố. Số này lớn thì mượt hơn mà trễ hơn. */
const SPRING_MS = 14;
/** Máy bận thì hẹn giờ tới muộn; đừng tính một bước dài hơn thế này. */
const MAX_STEP_MS = 40;
/** Còn cách dưới nửa pixel và chậm cỡ này (px mỗi ms) thì coi như đã tới. */
const ARRIVED = { px: 0.5, speed: 0.05 };
/** Im lâu hơn mức này thì con trỏ thật có thể đã bị chuột đưa đi chỗ khác, nên không trôi từ vị trí cũ. */
const STALE_MS = 200;
const STILL: Point = { x: 0, y: 0 };

/** Một trục của lò xo sau `ms`: chỗ mới và tốc độ mới. */
function pull(at: number, speed: number, goal: number, ms: number): [at: number, speed: number] {
  const off = at - goal;
  const push = speed + off / SPRING_MS;
  const fade = Math.exp(-ms / SPRING_MS);
  return [goal + (off + push * ms) * fade, (speed - (push * ms) / SPRING_MS) * fade];
}

/** Camera chỉ cho 30 vị trí mỗi giây, lại không đều, còn màn hình vẽ 60 lần trở lên: chen các bước ở giữa để con trỏ trôi liền một mạch. */
export class Glide {
  private at: Point | null = null;
  private goal: Point | null = null;
  private speed = STILL;
  private toldAt = 0;
  private steppedAt = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly put: (p: Point) => void) {}

  to(goal: Point, isJump: boolean): void {
    const now = performance.now();
    const idleMs = now - this.toldAt;
    [this.goal, this.toldAt] = [goal, now];
    if (!this.at || isJump || idleMs > STALE_MS) return this.finish();
    if (this.timer) return;
    this.steppedAt = now;
    this.timer = setInterval(() => this.step(), STEP_MS);
  }

  /** Đi nốt tới đích ngay, để cú bấm rơi đúng chỗ. */
  finish(): void {
    const goal = this.goal;
    this.halt();
    if (goal) this.output(goal);
  }

  /** Đứng lại tại chỗ, bỏ phần đường chưa đi. */
  halt(): void {
    if (this.timer) clearInterval(this.timer);
    [this.timer, this.goal, this.speed] = [null, null, STILL];
  }

  private step(): void {
    const { at, goal, speed } = this;
    if (!at || !goal) return this.halt();
    const now = performance.now();
    const ms = Math.min(MAX_STEP_MS, now - this.steppedAt);
    const [[x, vx], [y, vy]] = [pull(at.x, speed.x, goal.x, ms), pull(at.y, speed.y, goal.y, ms)];
    if (Math.hypot(x - goal.x, y - goal.y) < ARRIVED.px && Math.hypot(vx, vy) < ARRIVED.speed) return this.finish();
    [this.speed, this.steppedAt] = [{ x: vx, y: vy }, now];
    this.output({ x, y });
  }

  private output(p: Point): void {
    this.at = p;
    this.put(p);
  }
}
