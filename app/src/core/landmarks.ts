import { clamp, distance, type Point, type Vec3 } from '../shared/geometry';
import { POSES, type Pose } from '../shared/gestures';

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

export interface HandFeatures {
  side: HandSample['side'];
  /** Toạ độ đã lật gương nên đưa tay sang phải là x tăng. */
  tip: Point;
  knuckle: Point;
  wrist: Point;
  center: Point;
  /** Trung bình bốn khớp gốc ngón. */
  knuckles: Point;
  /** Trung bình đầu ngón trỏ, giữa, áp út: đi xa hơn lòng bàn tay nhiều khi người dùng chỉ xoay cổ tay. */
  tips: Point;
  /** Chiều dài lòng bàn tay, tách theo trục vì khung hình không vuông. */
  palm: Point;
  /** Khoảng cách ngón cái – ngón trỏ chia cho cỡ bàn tay. */
  pinch: number;
  /** Độ khép của hai ngón, 0..1, không xét các ngón khác. Dùng để biết lúc nào nhả. */
  closeness: number;
  /** Độ tin cậy là cú chụm có chủ ý. Dùng để biết lúc nào nhấn. */
  pinchConfidence: number;
  /** Độ duỗi của ngón trỏ: trên 1,15 là duỗi, dưới 1 là đã co. */
  index: number;
  /** Độ duỗi của ngón giữa, áp út, út: đứng yên khi bấm, cùng đổi khi nắm tay. */
  others: readonly [number, number, number];
  isIndexExtended: boolean;
  /** Bàn tay ở tư thế có thể đang chỉ: không buông thõng, đầu ngón trỏ còn trong khung hình. */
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
const PALM_POINTS = [WRIST, ...KNUCKLES];

/** Lòng bàn tay dài gấp khoảng 1,4 lần rộng; lấy số lớn hơn để nghiêng tay không làm đổi thước đo. */
const LENGTH_TO_WIDTH = 1.4;
/** Tỉ lệ chụm ứng với độ tin cậy 0. Đo trên tay thật: chạm nhau 0,11–0,25; tay thả lỏng từ 0,28. */
const PINCH_ZERO = 0.56;
/** Chụm kiểu "OK" (chỉ ngón trỏ gập): MediaPipe báo khoảng cách 3D xa hơn thật nên trừ bớt chừng này. */
const RING_BONUS = 0.15;
export const EXTENDED = 1.15;
/** Người dùng chỉ cả khi bàn tay nằm ngang (90°); buông thõng xuống thì từ 150° trở lên. */
const HANGING_DEG = 120;
/**
 * Hình học và nhãn phân loại mỗi bên một nửa: thiếu một trong hai thì không qua được ngưỡng mặc định.
 * Riêng thế hai ngón chỉ xét hình học, vì MediaPipe bỏ nhãn 60% số khung hình tay thật đang giơ hai ngón.
 */
const GEOMETRY_WEIGHT = 0.5;
const MIN_GEOMETRY = 0.3;

const distance3 = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const ramp = (v: number, from: number, to: number) => clamp((v - from) / (to - from), 0, 1);
const mean = (values: readonly number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
const centroid = (points: readonly Point[]): Point => ({ x: mean(points.map((p) => p.x)), y: mean(points.map((p) => p.y)) });

export function extractFeatures(hand: HandSample, aspect: number): HandFeatures {
  const image = hand.landmarks.map((p) => ({ x: (1 - p.x) * aspect, y: p.y }));
  const at = (i: number): Point => image[i]!;
  const world = (i: number): Vec3 => hand.world[i]!;
  const normalized = (p: Point): Point => ({ x: p.x / aspect, y: p.y });

  const reach = (f: { pip: number; tip: number }) => distance3(world(f.tip), world(WRIST)) / distance3(world(f.pip), world(WRIST));
  const [index, middle, ring, pinky] = [INDEX, MIDDLE, RING, PINKY].map(reach) as [number, number, number, number];

  const palm2 = Math.max(distance(at(WRIST), at(MIDDLE.base)), LENGTH_TO_WIDTH * distance(at(INDEX.base), at(PINKY.base)));
  const palm3 = Math.max(distance3(world(WRIST), world(MIDDLE.base)), LENGTH_TO_WIDTH * distance3(world(INDEX.base), world(PINKY.base)));
  // 2D tách "chạm" với "gần chạm" tốt nhất, 3D loại trường hợp hai ngón chỉ che nhau theo hướng nhìn.
  const measured = mean([distance(at(THUMB.tip), at(INDEX.tip)) / palm2, distance3(world(THUMB.tip), world(INDEX.tip)) / palm3]);
  const tip = normalized(at(INDEX.tip));
  const tilt = Math.abs(Math.atan2(at(MIDDLE.base).x - at(WRIST).x, at(WRIST).y - at(MIDDLE.base).y)) * (180 / Math.PI);
  const pinch = Math.max(0, measured - RING_BONUS * ramp(mean([middle, ring, pinky]) - index, 0.1, 0.25));
  const closeness = clamp(1 - pinch / PINCH_ZERO, 0, 1);

  return {
    side: hand.side,
    tip,
    knuckle: normalized(at(INDEX.base)),
    wrist: normalized(at(WRIST)),
    center: normalized(centroid(PALM_POINTS.map(at))),
    knuckles: normalized(centroid(KNUCKLES.map(at))),
    tips: normalized(centroid([INDEX.tip, MIDDLE.tip, RING.tip].map(at))),
    palm: { x: palm2 / aspect, y: palm2 },
    pinch,
    closeness,
    // Nắm tay cũng đưa hai đầu ngón lại gần nhau; ngón trỏ cuộn sâu thì không phải chụm.
    pinchConfidence: closeness * ramp(index, 0.78, 0.88),
    index,
    others: [middle, ring, pinky],
    isIndexExtended: index > EXTENDED,
    canPoint: tilt < HANGING_DEG && tip.x >= 0 && tip.x <= 1 && tip.y >= 0 && tip.y <= 1,
    isOpen: [index, middle, ring, pinky].filter((r) => r > EXTENDED).length >= 3,
    poses: poseConfidences(hand, { index, middle, ring, pinky }, thumbState(at, world)),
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

function poseConfidences(hand: HandSample, finger: Record<'index' | 'middle' | 'ring' | 'pinky', number>, thumb: ReturnType<typeof thumbState>): Record<Pose, number> {
  const extended = (r: number) => ramp(r, 1, 1.25);
  const folded = (r: number) => ramp(r, 1.1, 0.9);
  const { index, middle, ring, pinky } = finger;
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
