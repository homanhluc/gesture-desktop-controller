import { initialInteraction, isGripping, stepInteraction, type Intent, type InteractionResult } from '../src/engines/action/interaction';
import { initialGesture, rulesFor, stepGesture, type GestureFrame } from '../src/engines/gesture/gesture';
import type { HandSample } from '../src/engines/gesture/landmarks';
import { trackControl, type ControlState } from '../src/engines/pointer/control';
import type { Config, Profile } from '../src/shared/config';
import type { Point, Vec3 } from '../src/shared/geometry';
import hands from './fixtures/hands.json';

/** Thế tay có landmark thật nhìn thẳng trong fixtures/hands.json. */
export type Shape = 'palm' | 'point' | 'victory' | 'fist' | 'ily' | 'pinch' | 'pinchOpen' | 'thumbUp' | 'thumbDown' | 'closing25' | 'closing50' | 'closing75'
  /** Tay thả lỏng, rồi từng ngón chạm ngón cái. Số cuối là đã khép được mấy phần trăm. */
  | 'ready' | `touch${'Index' | 'Middle' | 'Ring' | 'Pinky'}${'' | 25 | 50 | 75}`
  /** Tay nắm hờ, rồi từng ngón búng ra; `Lying` là bàn tay ngả ra như lúc nằm. */
  | 'grip' | 'gripLying' | `flick${'Index' | 'Middle' | 'Ring' | 'Pinky'}${'' | 25 | 50 | 75 | 'Lying'}`;
interface Fixture { name: string; photo?: boolean; label: string; score: number; landmarks: number[][]; world: number[][] }

export const ASPECT = 16 / 9;
export const FRAME_MS = 33;
const PALM_POINTS = [0, 5, 9, 13, 17];
const vec = ([x, y, z]: number[]): Vec3 => ({ x: x!, y: y!, z: z! });
const mix = (a: readonly Vec3[], b: readonly Vec3[], k: number) => a.map((p, i) => ({ x: p.x + (b[i]!.x - p.x) * k, y: p.y + (b[i]!.y - p.y) * k, z: p.z + (b[i]!.z - p.z) * k }));

export const shape = (name: Shape, view = 0): HandSample => {
  const found = (hands as Fixture[]).filter((s) => s.name === name && !s.photo)[view];
  if (!found) throw new Error(`không có mẫu ${name}/${view}`);
  return { side: 'Right', label: found.label, score: found.score, landmarks: found.landmarks.map(vec), world: found.world.map(vec) };
};

export const blend = (a: HandSample, b: HandSample, k: number): HandSample => ({
  ...(k < 0.5 ? a : b), landmarks: mix(a.landmarks, b.landmarks, k), world: mix(a.world, b.world, k),
});

/** Dời bàn tay để tâm lòng bàn tay nằm ở (x, y) theo toạ độ đã lật gương. */
function moveTo(hand: HandSample, at: Point): HandSample {
  const mean = (axis: 'x' | 'y') => PALM_POINTS.reduce((s, i) => s + hand.landmarks[i]![axis], 0) / PALM_POINTS.length;
  const [dx, dy] = [1 - at.x - mean('x'), at.y - mean('y')];
  return { ...hand, landmarks: hand.landmarks.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) };
}

/** Góc xoay cổ tay, tính bằng độ. roll: nghiêng sang phải của người dùng là dương; pitch: gập bàn tay về phía camera. */
export interface Turn { roll: number; pitch: number }
const UPRIGHT: Turn = { roll: 0, pitch: 0 };

/** Xoay bàn tay quanh cổ tay như khi tì khuỷu tay. Toạ độ 3D giữ nguyên vì độ duỗi của ngón không đổi. */
export function turnHand(hand: HandSample, { roll, pitch }: Turn): HandSample {
  const wrist = hand.landmarks[0]!;
  const [r, p] = [(roll * Math.PI) / 180, (pitch * Math.PI) / 180];
  return {
    ...hand,
    landmarks: hand.landmarks.map((point) => {
      const [x, y, z] = [(point.x - wrist.x) * ASPECT, point.y - wrist.y, (point.z - wrist.z) * ASPECT];
      const bent = y * Math.cos(p) - z * Math.sin(p);
      // Ảnh gốc chưa lật gương nên nghiêng sang phải là x giảm.
      return { x: wrist.x + (x * Math.cos(r) + bent * Math.sin(r)) / ASPECT, y: wrist.y + bent * Math.cos(r) - x * Math.sin(r), z: point.z };
    }),
  };
}

/** Số ngẫu nhiên có hạt giống để test lặp lại được. */
export function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export interface Step { t: number; frame: GestureFrame; result: InteractionResult; /** Chỗ điều khiển con trỏ trong khung hình đã lật gương. */ control: Point | null }
export interface PlayerOptions { profile: Profile; side?: Config['hand']; noise?: number; jitterMs?: number; seed?: number; at?: Point }

/** Phát một kịch bản tay qua engine cử chỉ, điểm dẫn con trỏ và engine thao tác đúng như lúc chạy thật. */
export class Player {
  readonly steps: Step[] = [];
  t = 1000;
  isPaused = false;
  private gesture = initialGesture();
  private interaction = initialInteraction();
  private control: ControlState | null = null;
  private current: HandSample | null = null;
  private at: Point;
  private turn = UPRIGHT;
  private readonly next: () => number;
  private readonly options: Required<Omit<PlayerOptions, 'at'>>;

  constructor({ at = { x: 0.5, y: 0.5 }, ...options }: PlayerOptions) {
    this.options = { side: 'right', noise: 0.0015, jitterMs: 6, seed: 7, ...options };
    this.at = at;
    this.next = random(this.options.seed);
  }

  /** Chuyển dần sang thế tay mới (mặc định 100 ms), tuỳ chọn vừa đi vừa di chuyển. */
  to(name: Shape, ms = 100, at: Point = this.at, view = 0): this {
    const [from, target, start] = [this.current ?? shape(name, view), shape(name, view), this.at];
    this.each(ms, (k) => this.show(blend(from, target, k), { x: start.x + (at.x - start.x) * k, y: start.y + (at.y - start.y) * k }));
    [this.current, this.at] = [target, at];
    return this;
  }

  /** Xoay cổ tay tới một góc, bàn tay vẫn ở chỗ cũ. */
  bend(to: Partial<Turn>, ms: number): this {
    const [from, target] = [this.turn, { ...this.turn, ...to }];
    this.each(ms, (k) => {
      this.turn = { roll: from.roll + (target.roll - from.roll) * k, pitch: from.pitch + (target.pitch - from.pitch) * k };
      this.show(this.current!);
    });
    return this;
  }

  hold(ms: number): this {
    this.each(ms, () => this.show(this.current!));
    return this;
  }

  move(at: Point, ms: number): this {
    const start = this.at;
    this.each(ms, (k) => this.show(this.current!, { x: start.x + (at.x - start.x) * k, y: start.y + (at.y - start.y) * k }));
    this.at = at;
    return this;
  }

  /** Đúng một khung hình của thế tay khác, như khi model nhận nhầm thoáng qua. */
  flash(name: Shape): this {
    this.show(shape(name));
    return this;
  }

  lose(ms: number): this {
    this.each(ms, () => this.feed([]));
    return this;
  }

  feed(hands: HandSample[]): void {
    this.t += FRAME_MS + (this.next() - 0.5) * 2 * this.options.jitterMs;
    const noisy = hands.map((h) => ({ ...h, landmarks: h.landmarks.map((p) => ({ x: p.x + this.noise(), y: p.y + this.noise(), z: p.z })) }));
    const { profile, side } = this.options;
    const frame = stepGesture(this.gesture, noisy, this.t, ASPECT, rulesFor(profile, this.isPaused), side, profile.fingers);
    this.control = trackControl(this.control, frame, profile.pointer.point, isGripping(this.interaction, frame));
    const result = stepInteraction(this.interaction, frame, this.control?.at ?? null, profile, this.isPaused);
    [this.gesture, this.interaction] = [frame.state, result.state];
    if (result.intents.some((i) => i.type === 'togglePause')) this.isPaused = !this.isPaused;
    this.steps.push({ t: this.t, frame, result, control: this.control?.at ?? null });
  }

  get intents(): Intent[] { return this.steps.flatMap((s) => s.result.intents); }
  get events(): string[] { return this.steps.flatMap((s) => s.frame.events.map((e) => `${e.type}:${e.gesture}`)); }
  get last(): Step { return this.steps.at(-1)!; }
  /** Bỏ các bước đã ghi để chỉ xét phần kịch bản tiếp theo. */
  reset(): this {
    this.steps.length = 0;
    return this;
  }

  private show(hand: HandSample, at: Point = this.at): void { this.feed([turnHand(moveTo(hand, at), this.turn)]); }
  private noise(): number { return (this.next() + this.next() + this.next() - 1.5) * this.options.noise; }
  private each(ms: number, run: (k: number) => void): void {
    const count = Math.max(1, Math.round(ms / FRAME_MS));
    for (let i = 1; i <= count; i++) run(i / count);
  }
}
