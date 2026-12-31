import type { Config } from '../../shared/config';
import type { Vec3 } from '../../shared/geometry';
import type { HandSample } from './landmarks';

/**
 * Hình của một thế tay: 20 khớp tính theo khung lòng bàn tay, rồi hướng của lòng bàn tay trong không gian (dọc và ngang).
 * Tay ở đâu, to hay nhỏ, gần hay xa camera đều ra cùng một dãy số, nên so được với mẫu đã ghi. Dài SHAPE_LENGTH số.
 */
export type HandShape = readonly number[];

const JOINTS = 20;
const TURN_AT = JOINTS * 3;
const [WRIST, INDEX_BASE, MIDDLE_BASE, PINKY_BASE] = [0, 5, 9, 17];

const subtract = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const scale = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const length = (a: Vec3) => Math.sqrt(dot(a, a));
const unit = (a: Vec3) => scale(a, 1 / Math.max(length(a), 1e-12));

/** Tay trái được soi gương thành tay phải, nên đổi tay điều khiển thì mẫu cũ vẫn dùng được. */
export function shapeOf({ world }: Pick<HandSample, 'world'>, side: Config['hand']): HandShape {
  const at = (i: number) => (side === 'left' ? { ...world[i]!, x: -world[i]!.x } : world[i]!);
  const wrist = at(WRIST);
  const along = subtract(at(MIDDLE_BASE), wrist);
  const axis = unit(along);
  const wide = subtract(at(INDEX_BASE), at(PINKY_BASE));
  const across = unit(subtract(wide, scale(axis, dot(wide, axis))));
  const facing = cross(axis, across);
  const palm = Math.max(length(along), 1e-6);
  const joints = Array.from({ length: JOINTS }, (_, i) => scale(subtract(at(i + 1), wrist), 1 / palm)).flatMap((p) => [dot(p, axis), dot(p, across), dot(p, facing)]);
  return [...joints, axis.x, axis.y, axis.z, across.x, across.y, across.z];
}

/** Hai thế tay khác nhau bao nhiêu, không kể hướng tay: trung bình các khớp lệch, theo lòng bàn tay. */
export function shapeGap(a: HandShape, b: HandShape): number {
  let sum = 0;
  for (let i = 0; i < TURN_AT; i++) sum += (a[i]! - b[i]!) ** 2;
  return Math.sqrt(sum / JOINTS);
}

/** Bàn tay xoay lệch nhau bao nhiêu độ: ngón cái chỉ lên và chỉ xuống là hai thế khác nhau dù cùng một hình. */
export function turnBetween(a: HandShape, b: HandShape): number {
  const read = (s: HandShape, i: number): Vec3 => ({ x: s[TURN_AT + i]!, y: s[TURN_AT + i + 1]!, z: s[TURN_AT + i + 2]! });
  const [a1, a2, b1, b2] = [read(a, 0), read(a, 3), read(b, 0), read(b, 3)];
  const trace = dot(a1, b1) + dot(a2, b2) + dot(cross(a1, a2), cross(b1, b2));
  return Math.acos(Math.min(1, Math.max(-1, (trace - 1) / 2))) * (180 / Math.PI);
}

export const averageShape = (shapes: readonly HandShape[]): HandShape => shapes[0]!.map((_, i) => shapes.reduce((sum, s) => sum + s[i]!, 0) / shapes.length);

/** 21 khớp của một mẫu, tính bằng lòng bàn tay từ cổ tay, đúng hướng lúc giơ: x sang trái của người dùng, y xuống dưới. Để vẽ lại. */
export function jointsOf(shape: HandShape): Vec3[] {
  const read = (i: number): Vec3 => ({ x: shape[i]!, y: shape[i + 1]!, z: shape[i + 2]! });
  const [axis, across] = [read(TURN_AT), read(TURN_AT + 3)];
  const facing = cross(axis, across);
  const place = ({ x, y, z }: Vec3): Vec3 => ({ x: axis.x * x + across.x * y + facing.x * z, y: axis.y * x + across.y * y + facing.y * z, z: axis.z * x + across.z * y + facing.z * z });
  return [{ x: 0, y: 0, z: 0 }, ...Array.from({ length: JOINTS }, (_, i) => place(read(i * 3)))];
}
