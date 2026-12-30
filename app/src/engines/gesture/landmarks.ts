import { clamp, distance, type Point, type Vec3 } from '../../shared/geometry';

/** Một bàn tay do MediaPipe trả về cho một khung hình. */
export interface HandSample {
  side: 'Left' | 'Right';
  /** 21 điểm theo tỉ lệ khung hình (0..1), ảnh gốc chưa lật gương. */
  landmarks: readonly Vec3[];
  /** 21 điểm theo mét, gốc ở giữa bàn tay. */
  world: readonly Vec3[];
  /** Nhãn cao nhất của bộ phân loại MediaPipe. App không dùng tới, chỉ ghi lại để phân tích. */
  label: string;
  score: number;
}

/** Hai ngón ra lệnh, mỗi ngón một số: trỏ, rồi giữa. */
export type Pair = readonly [index: number, middle: number];

export interface HandFeatures {
  side: HandSample['side'];
  /** Tâm bàn tay, chỗ con trỏ đi theo. Mọi toạ độ đã lật gương nên đưa tay sang phải là x tăng. */
  center: Point;
  /** Chiều dài lòng bàn tay, tách theo trục vì khung hình không vuông. */
  palm: Point;
  /** Đầu ngón cái cách đốt cuối của ngón đó bao xa trên hình, chia cho lòng bàn tay. */
  gaps: Pair;
  /** Cũng khoảng cách đó nhưng đo trong không gian: hai ngón che nhau trên hình mà vẫn xa nhau thật thì số này lớn. */
  depths: Pair;
  /** Độ duỗi của ngón: trên 1,15 là duỗi, dưới 0,8 là đã cuộn vào lòng bàn tay. */
  reaches: Pair;
  /** Đầu ngón trỏ cách đầu ngón giữa bao xa trên hình, theo lòng bàn tay. */
  spread: number;
  /** Bàn tay còn giơ lên và nằm trong khung hình. */
  isRaised: boolean;
}

const WRIST = 0;
const THUMB_TIP = 4;
const BASE = { index: 5, middle: 9, pinky: 17 };
/** Khớp giữa, khớp cuối và đầu của hai ngón ra lệnh. */
const FINGERS = [{ pip: 6, dip: 7, tip: 8 }, { pip: 10, dip: 11, tip: 12 }] as const;
/** Cổ tay và bốn gốc ngón: phần không nhúc nhích khi chỉ các ngón cử động. */
const RIGID = [WRIST, BASE.index, BASE.middle, 13, BASE.pinky];
/** Lòng bàn tay dài gấp khoảng 1,4 lần rộng; lấy số lớn hơn để nghiêng tay không làm đổi thước đo. */
const LENGTH_TO_WIDTH = 1.4;
/** Người dùng điều khiển cả khi bàn tay nằm ngang (90°); buông thõng xuống thì từ 150° trở lên. */
const HANGING_DEG = 120;

const subtract = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const length = (a: Vec3) => Math.sqrt(dot(a, a));

/** Khoảng cách từ `p` tới đoạn thẳng `a`–`b`. */
function toSegment(p: Vec3, a: Vec3, b: Vec3): number {
  const [along, from] = [subtract(b, a), subtract(p, a)];
  const k = clamp(dot(from, along) / Math.max(dot(along, along), 1e-12), 0, 1);
  return length(subtract(from, { x: along.x * k, y: along.y * k, z: along.z * k }));
}

/** Đầu ngón cái cách đốt cuối của từng ngón bao xa. Người ta chạm bằng cả đốt chứ không chỉ đầu ngón, nên đo tới đầu ngón là đo thừa. */
const gapsIn = (points: readonly Vec3[]): Pair => {
  const palm = Math.max(length(subtract(points[BASE.middle]!, points[WRIST]!)), LENGTH_TO_WIDTH * length(subtract(points[BASE.index]!, points[BASE.pinky]!)));
  const gap = ({ dip, tip }: (typeof FINGERS)[number]) => toSegment(points[THUMB_TIP]!, points[dip]!, points[tip]!) / palm;
  return [gap(FINGERS[0]), gap(FINGERS[1])];
};

export function extractFeatures({ side, landmarks, world }: HandSample, aspect: number): HandFeatures {
  const image = landmarks.map((p) => ({ x: (1 - p.x) * aspect, y: p.y, z: 0 }));
  const at = (i: number) => image[i]!;
  const center = { x: RIGID.reduce((sum, i) => sum + at(i).x, 0) / RIGID.length / aspect, y: RIGID.reduce((sum, i) => sum + at(i).y, 0) / RIGID.length };
  const palm = Math.max(distance(at(WRIST), at(BASE.middle)), LENGTH_TO_WIDTH * distance(at(BASE.index), at(BASE.pinky)));
  const reach = ({ pip, tip }: (typeof FINGERS)[number]) => length(subtract(world[tip]!, world[WRIST]!)) / length(subtract(world[pip]!, world[WRIST]!));
  const tilt = Math.abs(Math.atan2(at(BASE.middle).x - at(WRIST).x, at(WRIST).y - at(BASE.middle).y)) * (180 / Math.PI);
  return {
    side, center, palm: { x: palm / aspect, y: palm }, gaps: gapsIn(image), depths: gapsIn(world), reaches: [reach(FINGERS[0]), reach(FINGERS[1])],
    spread: distance(at(FINGERS[0].tip), at(FINGERS[1].tip)) / palm,
    isRaised: tilt < HANGING_DEG && center.x >= 0 && center.x <= 1 && center.y >= 0 && center.y <= 1,
  };
}
