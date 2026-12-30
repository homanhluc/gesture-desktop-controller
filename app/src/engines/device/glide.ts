import { clamp, type Point } from '../../shared/geometry';

const STEP_MS = 8;
/** Khoảng cách giữa hai khung hình camera; đo lại liên tục vì camera chậm đi khi thiếu sáng. */
const FRAME_MS = { usual: 33, min: 12, max: 60 };
/** Kéo dài hơn một khung hình một chút, để khung sau tới trễ vài mili giây con trỏ vẫn chưa kịp khựng. */
const STRETCH = 1.15;
/** Im lâu hơn mức này thì con trỏ thật có thể đã bị chuột đưa đi chỗ khác, nên không trôi từ vị trí cũ. */
const STALE_MS = 200;

/** Camera chỉ cho 30 vị trí mỗi giây còn màn hình vẽ 60 lần trở lên: chen các bước ở giữa để con trỏ trôi đều. */
export class Glide {
  private at: Point | null = null;
  private from: Point | null = null;
  private goal: Point | null = null;
  private startedAt = 0;
  private frameMs = FRAME_MS.usual;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly put: (p: Point) => void) {}

  to(goal: Point, isJump: boolean): void {
    const now = performance.now();
    const idleMs = now - this.startedAt;
    [this.from, this.goal, this.startedAt] = [this.at, goal, now];
    if (!this.at || isJump || idleMs > STALE_MS) return this.finish();
    this.frameMs += (clamp(idleMs, FRAME_MS.min, FRAME_MS.max) - this.frameMs) / 4;
    this.timer ??= setInterval(() => this.step(), STEP_MS);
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
    [this.timer, this.goal] = [null, null];
  }

  private step(): void {
    const { from, goal } = this;
    if (!from || !goal) return this.halt();
    const k = (performance.now() - this.startedAt) / (this.frameMs * STRETCH);
    if (k >= 1) return this.finish();
    this.output({ x: from.x + (goal.x - from.x) * k, y: from.y + (goal.y - from.y) * k });
  }

  private output(p: Point): void {
    this.at = p;
    this.put(p);
  }
}
