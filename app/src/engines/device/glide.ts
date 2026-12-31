import { clampToRect, distance, type Point, type Rect } from '../../shared/geometry';

const STEP_MS = 4;
/** Con trỏ bị kéo về đích như bởi một lò xo vừa đủ hãm: đổi tốc độ dần dần và không lố. Số này lớn thì mượt hơn mà trễ hơn. */
const SPRING_MS = 28;
/** Lò xo luôn tới sau, nên kéo nó tới trước đích một phần quãng đích vừa đi trong chừng `ms`. Tay dừng thì phần đó tự hết. */
const LEAD = { ms: 60, share: 0.3 };
/** Máy bận thì hẹn giờ tới muộn; đừng tính một bước dài hơn thế này. */
const MAX_STEP_MS = 40;
/** Còn cách dưới nửa pixel và chậm cỡ này (px mỗi ms) thì coi như đã tới. */
const ARRIVED = { px: 0.5, speed: 0.05 };
/**
 * Im lâu thì người dùng có thể đã cầm chuột thật: hỏi lại chỗ con trỏ rồi trôi từ đó. Đích xa hơn hẳn một khung hình tay đi được là chỗ mới,
 * tới thẳng; gần thì phải trôi, không thì mỗi lần nhích tay đều bắt đầu bằng một cú giật.
 */
const NEW_PLACE = { idleMs: 200, px: 400 };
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
  /** Màn chứa đích: trôi trước đích thì cũng dừng ở mép, không lọt sang màn bên cạnh. */
  private screen: Rect | null = null;
  /** Đi theo sau đích, để biết đích vừa đi hướng nào và bao xa. */
  private tail: Point | null = null;
  private speed = STILL;
  private toldAt = 0;
  private steppedAt = 0;
  private timer: NodeJS.Timeout | null = null;

  /** `where` cho biết con trỏ thật đang ở đâu, null nếu hệ điều hành không nói (Wayland). */
  constructor(private readonly put: (p: Point) => void, private readonly where: () => Point | null = () => null) {}

  to(goal: Point, isJump: boolean, screen: Rect | null = null): void {
    const now = performance.now();
    const isIdle = now - this.toldAt > NEW_PLACE.idleMs;
    [this.goal, this.toldAt, this.screen] = [goal, now, screen];
    if (isIdle) this.at = this.where() ?? this.at;
    const isNewPlace = !this.at || (isIdle && distance(this.at, goal) > NEW_PLACE.px);
    if (isJump || isNewPlace) return this.finish();
    if (this.timer) return;
    [this.steppedAt, this.tail] = [now, this.at];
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
    [this.timer, this.goal, this.tail, this.speed] = [null, null, null, STILL];
  }

  private step(): void {
    const { at, goal, tail, speed } = this;
    if (!at || !goal || !tail) return this.halt();
    const now = performance.now();
    const ms = Math.min(MAX_STEP_MS, now - this.steppedAt);
    const kept = Math.exp(-ms / LEAD.ms);
    const behind = { x: (goal.x - tail.x) * kept, y: (goal.y - tail.y) * kept };
    const [x, vx] = pull(at.x, speed.x, goal.x + behind.x * LEAD.share, ms);
    const [y, vy] = pull(at.y, speed.y, goal.y + behind.y * LEAD.share, ms);
    if (Math.hypot(x - goal.x, y - goal.y) < ARRIVED.px && Math.hypot(behind.x, behind.y) * LEAD.share < ARRIVED.px && Math.hypot(vx, vy) < ARRIVED.speed) return this.finish();
    [this.speed, this.steppedAt, this.tail] = [{ x: vx, y: vy }, now, { x: goal.x - behind.x, y: goal.y - behind.y }];
    this.output({ x, y });
  }

  private output(p: Point): void {
    this.at = this.screen ? clampToRect(this.screen, p) : p;
    this.put(this.at);
  }
}
