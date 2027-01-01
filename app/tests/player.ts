import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { initialInteraction, stepInteraction, type Holds, type Intent, type InteractionResult } from '../src/engines/action/interaction';
import { initialGesture, stepGesture, type GestureFrame } from '../src/engines/gesture/gesture';
import type { HandSample } from '../src/engines/gesture/landmarks';
import type { Config } from '../src/shared/config';
import { distance, type Point, type Vec3 } from '../src/shared/geometry';
import { CLOSE_HOLD } from '../src/shared/gestures';
import { unpackHand, type PackedHand } from '../src/shared/recording';
import hands from './fixtures/hands.json';
import { random } from './random';

/** Thế tay có landmark thật nhìn thẳng trong fixtures/hands.json. */
export type Shape = 'palm' | 'burst' | 'point' | 'victory' | 'poised' | 'four' | 'fist' | 'ily' | 'pinch' | 'pinchOpen' | 'thumbUp' | 'thumbDown' | 'closing25' | 'closing50' | 'closing75'
  /** Tay thả lỏng, rồi từng ngón chạm ngón cái. Số cuối là đã khép được mấy phần trăm. */
  | 'ready' | 'touchBoth' | `touch${'Index' | 'Middle' | 'Ring' | 'Pinky'}${'' | 25 | 50 | 75}`
  /** Tay nắm hờ, rồi từng ngón búng ra; `Lying` là bàn tay ngả ra như lúc nằm. */
  | 'grip' | 'gripLying' | `flick${'Index' | 'Middle' | 'Ring' | 'Pinky'}${'' | 25 | 50 | 75 | 'Lying'}`;
interface Fixture { name: string; photo?: boolean; label: string; score: number; landmarks: number[][]; world: number[][] }

export const ASPECT = 16 / 9;
export const FRAME_MS = 33;
const PALM_POINTS = [0, 5, 9, 13, 17];
const vec = ([x, y, z]: number[]): Vec3 => ({ x: x!, y: y!, z: z! });
const mix = (a: readonly Vec3[], b: readonly Vec3[], k: number) => a.map((p, i) => ({ x: p.x + (b[i]!.x - p.x) * k, y: p.y + (b[i]!.y - p.y) * k, z: p.z + (b[i]!.z - p.z) * k }));

/** Chụm ba lấy từ cảnh bàn tay ảo quay riêng, vì bộ mẫu tĩnh không có. */
const scenes = JSON.parse(gunzipSync(readFileSync(new URL('../../tooling/score/touches.json.gz', import.meta.url))).toString()) as { touch: string; frames: { t: number; hand: PackedHand }[] }[];
const pinched = (view: number): HandSample => {
  const apart = ({ landmarks: [, , , , thumb, , , , index, , , , middle] }: HandSample) => Math.max(distance(thumb!, index!), distance(thumb!, middle!));
  return scenes.filter((s) => s.touch === 'both')[view]!.frames.map((f) => unpackHand(f.hand)).reduce((a, b) => (apart(b) < apart(a) ? b : a));
};

export const shape = (name: Shape, view = 0): HandSample => {
  if (name === 'touchBoth') return pinched(view);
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

/** Góc xoay cổ tay, tính bằng độ. roll: nghiêng sang phải của người dùng là dương; pitch: gập bàn tay về phía camera; twist: lật bàn tay quanh cẳng tay. */
export interface Turn { roll: number; pitch: number; twist: number }
const UPRIGHT: Turn = { roll: 0, pitch: 0, twist: 0 };

/** Xoay bàn tay quanh cổ tay như khi tì khuỷu tay. Toạ độ 3D chỉ đổi khi lật tay, vì engine đọc độ lật từ đó. */
export function turnHand(hand: HandSample, { roll, pitch, twist }: Turn): HandSample {
  const wrist = hand.landmarks[0]!;
  const [r, p, w] = [(roll * Math.PI) / 180, (pitch * Math.PI) / 180, (twist * Math.PI) / 180];
  return {
    ...hand,
    world: hand.world.map(({ x, y, z }) => ({ x: x * Math.cos(w) + z * Math.sin(w), y, z: z * Math.cos(w) - x * Math.sin(w) })),
    landmarks: hand.landmarks.map((point) => {
      const [x, y, z] = [(point.x - wrist.x) * ASPECT, point.y - wrist.y, (point.z - wrist.z) * ASPECT];
      const bent = y * Math.cos(p) - z * Math.sin(p);
      // Ảnh gốc chưa lật gương nên nghiêng sang phải là x giảm.
      return { x: wrist.x + (x * Math.cos(r) + bent * Math.sin(r)) / ASPECT, y: wrist.y + bent * Math.cos(r) - x * Math.sin(r), z: point.z };
    }),
  };
}

/** Ngón trỏ duỗi thẳng xoay quanh gốc ngón, bàn tay đứng yên, tính bằng độ. side: sang phải của người dùng là dương; down: chúi về phía camera. */
export interface Swing { side: number; down: number }
const STRAIGHT: Swing = { side: 0, down: 0 };
const [INDEX_BASE, INDEX_TIP] = [5, 8];

/** Chỉ ba đốt của ngón trỏ đi, cả trong hình lẫn toạ độ 3D, vì engine đọc độ gập từ toạ độ 3D. */
export function swingIndex(hand: HandSample, { side, down }: Swing): HandSample {
  const [s, d] = [(side * Math.PI) / 180, (down * Math.PI) / 180];
  const swing = (points: readonly Vec3[], aspect: number): Vec3[] => points.map((point, i) => {
    if (i <= INDEX_BASE || i > INDEX_TIP) return point;
    const base = points[INDEX_BASE]!;
    const [x, y, z] = [(point.x - base.x) * aspect, point.y - base.y, (point.z - base.z) * aspect];
    const [bent, near] = [y * Math.cos(d) - z * Math.sin(d), z * Math.cos(d) + y * Math.sin(d)];
    return { x: base.x + (x * Math.cos(s) + bent * Math.sin(s)) / aspect, y: base.y + bent * Math.cos(s) - x * Math.sin(s), z: base.z + near / aspect };
  });
  return { ...hand, landmarks: swing(hand.landmarks, ASPECT), world: swing(hand.world, 1) };
}

/** Cổ tay tựa yên, cả bàn tay ngả về một phía: đầu ngón trỏ đi `by` lòng bàn tay, điểm càng gần cổ tay đi càng ít. */
export function swayHand(hand: HandSample, by: Point): HandSample {
  const fromWrist = ({ x, y }: Vec3) => Math.hypot((x - hand.landmarks[0]!.x) * ASPECT, y - hand.landmarks[0]!.y);
  const palm = fromWrist(hand.landmarks[9]!);
  const share = (p: Vec3) => (palm * fromWrist(p)) / fromWrist(hand.landmarks[INDEX_TIP]!);
  return { ...hand, landmarks: hand.landmarks.map((p) => ({ x: p.x - (by.x * share(p)) / ASPECT, y: p.y + by.y * share(p), z: p.z })) };
}

export interface Step { t: number; frame: GestureFrame; result: InteractionResult }
export interface PlayerOptions { side?: Config['hand']; noise?: number; jitterMs?: number; seed?: number; at?: Point }

/** Phát một kịch bản tay qua engine cử chỉ và engine thao tác đúng như lúc chạy thật. */
export class Player {
  readonly steps: Step[] = [];
  t = 1000;
  isPaused = false;
  /** Chữ V và bốn ngón phải giơ bao lâu, tuỳ việc đang gán cho chúng. */
  holds: Holds = { victory: CLOSE_HOLD, four: null };
  private gesture = initialGesture();
  private interaction = initialInteraction();
  private current: HandSample | null = null;
  private at: Point;
  private turn = UPRIGHT;
  private swing = STRAIGHT;
  private swayed: Point = { x: 0, y: 0 };
  private readonly next: () => number;
  private readonly options: Required<Omit<PlayerOptions, 'at'>>;

  constructor({ at = { x: 0.5, y: 0.5 }, ...options }: PlayerOptions = {}) {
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
      this.turn = { roll: from.roll + (target.roll - from.roll) * k, pitch: from.pitch + (target.pitch - from.pitch) * k, twist: from.twist + (target.twist - from.twist) * k };
      this.show(this.current!);
    });
    return this;
  }

  /** Bàn tay đứng yên, chỉ ngón trỏ đưa tới một góc. */
  aim(to: Partial<Swing>, ms: number): this {
    const [from, target] = [this.swing, { ...this.swing, ...to }];
    this.each(ms, (k) => {
      this.swing = { side: from.side + (target.side - from.side) * k, down: from.down + (target.down - from.down) * k };
      this.show(this.current!);
    });
    return this;
  }

  /** Hất hay đưa cả bàn tay quanh cổ tay, đầu ngón tới chỗ cách tư thế thẳng chừng này lòng bàn tay. */
  sway(to: Point, ms: number): this {
    const from = this.swayed;
    this.each(ms, (k) => {
      this.swayed = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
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
    const frame = stepGesture(this.gesture, noisy, this.t, ASPECT, this.options.side);
    const result = stepInteraction(this.interaction, frame, frame.state.hand?.center ?? null, this.isPaused, this.holds);
    [this.gesture, this.interaction] = [frame.state, result.state];
    this.steps.push({ t: this.t, frame, result });
  }

  get intents(): Intent[] { return this.steps.flatMap((s) => s.result.intents); }
  /** Các cú chạm nhận ra được, mỗi cú tính một lần. */
  get touches(): string[] { return this.steps.flatMap((s) => (s.frame.isNew ? [s.frame.touch!] : [])); }
  get last(): Step { return this.steps.at(-1)!; }
  /** Bỏ các bước đã ghi để chỉ xét phần kịch bản tiếp theo. */
  reset(): this {
    this.steps.length = 0;
    return this;
  }

  private show(hand: HandSample, at: Point = this.at): void { this.feed([swayHand(turnHand(swingIndex(moveTo(hand, at), this.swing), this.turn), this.swayed)]); }
  private noise(): number { return (this.next() + this.next() + this.next() - 1.5) * this.options.noise; }
  private each(ms: number, run: (k: number) => void): void {
    const count = Math.max(1, Math.round(ms / FRAME_MS));
    for (let i = 1; i <= count; i++) run(i / count);
  }
}
