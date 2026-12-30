import { clamp, distance, type Point, type Vec3 } from '../../shared/geometry';
import { POSES, type Pose } from '../../shared/gestures';
import { POINT_LANDMARKS, type PointerPoint } from '../../shared/points';

/** Một bàn tay do MediaPipe trả về cho một khung hình. */
export interface HandSample {
  side: 'Left' | 'Right';
  /** 21 điểm theo tỉ lệ khung hình (0..1), ảnh gốc chưa lật gương. */
  landmarks: readonly Vec3[];
  /** 21 điểm theo mét, gốc ở giữa bàn tay. */
  world: readonly Vec3[];
  /** Nhãn cao nhất của bộ phân loại MediaPipe, "None" nếu không khớp thế nào. */
  label: string;
  score: number;
}

/** Mỗi ngón một số, theo thứ tự trỏ, giữa, áp út, út. */
export type Fingers = readonly [number, number, number, number];

export interface HandFeatures {
  side: HandSample['side'];
  /** Các điểm con trỏ có thể đi theo. Mọi toạ độ đã lật gương nên đưa tay sang phải là x tăng. */
  points: Readonly<Record<PointerPoint, Point>>;
  wrist: Point;
  /** Trung bình bốn khớp gốc ngón. */
  knuckles: Point;
  /** Trung bình đầu ngón trỏ, giữa, áp út: đi xa hơn lòng bàn tay nhiều khi người dùng chỉ xoay cổ tay. */
  tips: Point;
  /** Chiều dài lòng bàn tay, tách theo trục vì khung hình không vuông. */
  palm: Point;
  /** Khoảng cách từ đầu ngón cái tới đầu từng ngón, chia cho cỡ bàn tay. */
  gaps: Fingers;
  /** Độ tin cậy là ngón đó chủ ý chạm vào ngón cái. Dùng để biết lúc nào nhấn. */
  touches: Fingers;
  /** Độ duỗi của từng ngón: trên 1,15 là duỗi, dưới 1 là đã co. */
  reaches: Fingers;
  /** Bàn tay có thể dẫn con trỏ: không buông thõng để nghỉ, và còn quá nửa trong khung hình. Đầu ngón ra ngoài một chút thì model vẫn đoán đủ mượt. */
  canPoint: boolean;
  /** Bàn tay xoè (ít nhất 3 ngón duỗi): điều kiện để tính là vuốt. */
  isOpen: boolean;
  poses: Record<Pose, number>;
}

const WRIST = 0;
const THUMB = { base: 2, tip: 4 };
const INDEX = { base: 5, pip: 6, tip: 8 };
const MIDDLE = { base: 9, pip: 10, tip: 12 };
const RING = { pip: 14, tip: 16 };
const PINKY = { base: 17, pip: 18, tip: 20 };
const KNUCKLES = [INDEX.base, MIDDLE.base, 13, PINKY.base];

/** Lòng bàn tay dài gấp khoảng 1,4 lần rộng; lấy số lớn hơn để nghiêng tay không làm đổi thước đo. */
const LENGTH_TO_WIDTH = 1.4;
/** Khoảng cách ứng với độ khép 0. Đo trên tay thật: chạm nhau 0,11–0,25; tay thả lỏng từ 0,28. */
const GAP_ZERO = 0.56;
/** Chỉ một ngón gập vào ngón cái, như dấu "OK": MediaPipe báo khoảng cách 3D xa hơn thật nên trừ bớt chừng này. */
const RING_BONUS = 0.15;
export const EXTENDED = 1.15;
/** Ngón cuộn sâu tới đâu thì không còn là chạm. Ngón áp út chạm ngón cái phải cong nhiều hơn ngón trỏ. */
const INDEX_CURLED = { from: 0.78, to: 0.88 };
const OTHER_CURLED = { from: 0.66, to: 0.76 };
const CURLED = [INDEX_CURLED, OTHER_CURLED, OTHER_CURLED, OTHER_CURLED];
/** Người dùng điều khiển cả khi bàn tay nằm ngang (90°); buông thõng xuống thì từ 150° trở lên. */
const HANGING_DEG = 120;
/**
 * Hình học và nhãn phân loại mỗi bên một nửa: thiếu một trong hai thì không qua được ngưỡng mặc định.
 * Riêng thế hai ngón chỉ xét hình học, vì MediaPipe bỏ nhãn 60% số khung hình tay thật đang giơ hai ngón.
 */
const GEOMETRY_WEIGHT = 0.5;
const MIN_GEOMETRY = 0.3;

const distance3 = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const ramp = (v: number, from: number, to: number) => clamp((v - from) / (to - from), 0, 1);
export const mean = (values: readonly number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;
const FINGERS = [INDEX, MIDDLE, RING, PINKY];
export const perFinger = (measure: (finger: number) => number): Fingers => [measure(0), measure(1), measure(2), measure(3)];
/** Ba số của các ngón còn lại. */
export const except = (values: Fingers, finger: number): number[] => values.filter((_, i) => i !== finger);
/** Độ khép của một ngón với ngón cái, 0..1, không xét các ngón khác. Dùng để biết lúc nào nhả. */
export const closeness = (gap: number): number => clamp(1 - gap / GAP_ZERO, 0, 1);
const centroid = (points: readonly Point[]): Point => ({ x: mean(points.map((p) => p.x)), y: mean(points.map((p) => p.y)) });

export function extractFeatures(hand: HandSample, aspect: number): HandFeatures {
  const image = hand.landmarks.map((p) => ({ x: (1 - p.x) * aspect, y: p.y }));
  const at = (i: number): Point => image[i]!;
  const world = (i: number): Vec3 => hand.world[i]!;
  const normalized = (p: Point): Point => ({ x: p.x / aspect, y: p.y });

  const reaches = perFinger((i) => distance3(world(FINGERS[i]!.tip), world(WRIST)) / distance3(world(FINGERS[i]!.pip), world(WRIST)));
  const palm2 = Math.max(distance(at(WRIST), at(MIDDLE.base)), LENGTH_TO_WIDTH * distance(at(INDEX.base), at(PINKY.base)));
  const palm3 = Math.max(distance3(world(WRIST), world(MIDDLE.base)), LENGTH_TO_WIDTH * distance3(world(INDEX.base), world(PINKY.base)));
  const gaps = perFinger((i) => {
    const { tip } = FINGERS[i]!;
    // 2D tách "chạm" với "gần chạm" tốt nhất, 3D loại trường hợp hai ngón chỉ che nhau theo hướng nhìn.
    const measured = mean([distance(at(THUMB.tip), at(tip)) / palm2, distance3(world(THUMB.tip), world(tip)) / palm3]);
    return Math.max(0, measured - RING_BONUS * ramp(mean(except(reaches, i)) - reaches[i]!, 0.1, 0.25));
  });
  const points = Object.fromEntries(Object.entries(POINT_LANDMARKS).map(([name, marks]) => [name, normalized(centroid(marks.map(at)))])) as Record<PointerPoint, Point>;
  const tilt = Math.abs(Math.atan2(at(MIDDLE.base).x - at(WRIST).x, at(WRIST).y - at(MIDDLE.base).y)) * (180 / Math.PI);

  return {
    side: hand.side,
    points,
    wrist: normalized(at(WRIST)),
    knuckles: normalized(centroid(KNUCKLES.map(at))),
    tips: normalized(centroid([INDEX.tip, MIDDLE.tip, RING.tip].map(at))),
    palm: { x: palm2 / aspect, y: palm2 },
    gaps,
    // Nắm tay cũng đưa các đầu ngón lại gần ngón cái; ngón cuộn sâu thì không phải chạm.
    touches: perFinger((i) => closeness(gaps[i]!) * ramp(reaches[i]!, CURLED[i]!.from, CURLED[i]!.to)),
    reaches,
    canPoint: tilt < HANGING_DEG && points.palm.x >= 0 && points.palm.x <= 1 && points.palm.y >= 0 && points.palm.y <= 1,
    isOpen: reaches.filter((r) => r > EXTENDED).length >= 3,
    poses: poseConfidences(hand, reaches, thumbState(at, world)),
  };
}

function thumbState(at: (i: number) => Point, world: (i: number) => Vec3) {
  const rise = (at(THUMB.base).y - at(THUMB.tip).y) / Math.max(distance(at(THUMB.base), at(THUMB.tip)), 1e-6);
  return {
    out: ramp(distance3(world(THUMB.tip), world(INDEX.base)) / distance3(world(WRIST), world(MIDDLE.base)), 0.48, 0.6),
    up: ramp(rise, 0.3, 0.7),
    down: ramp(-rise, 0.3, 0.7),
  };
}

function poseConfidences(hand: HandSample, [index, middle, ring, pinky]: Fingers, thumb: ReturnType<typeof thumbState>): Record<Pose, number> {
  const extended = (r: number) => ramp(r, 1, 1.25);
  const folded = (r: number) => ramp(r, 1.1, 0.9);
  const allFolded = Math.min(folded(index), folded(middle), folded(ring), folded(pinky));
  const geometry: Record<Pose, number> = {
    Open_Palm: Math.min(extended(index), extended(middle), extended(ring), extended(pinky)),
    // Chụm ngón cũng gập ngón trỏ, nhưng không cuộn sâu vào lòng bàn tay như khi nắm.
    Closed_Fist: Math.min(allFolded, ramp(index, 0.85, 0.75), 1 - thumb.out * Math.max(thumb.up, thumb.down)),
    Victory: Math.min(extended(index), extended(middle), folded(ring), folded(pinky)),
    Thumb_Up: Math.min(allFolded, thumb.out, thumb.up),
    Thumb_Down: Math.min(allFolded, thumb.out, thumb.down),
    ILoveYou: Math.min(extended(index), extended(pinky), folded(middle), folded(ring), thumb.out),
  };
  const confidence = (pose: Pose) => {
    if (geometry[pose] < MIN_GEOMETRY) return 0;
    return pose === 'Victory' ? geometry[pose] : GEOMETRY_WEIGHT * geometry[pose] + (1 - GEOMETRY_WEIGHT) * (hand.label === pose ? hand.score : 0);
  };
  return Object.fromEntries(POSES.map((p) => [p, confidence(p)])) as Record<Pose, number>;
}
