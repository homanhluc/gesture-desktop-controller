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
  /** Tâm bàn tay. Mọi toạ độ đã lật gương nên đưa tay sang phải là x tăng. */
  center: Point;
  /** Đầu ngón trỏ, chỗ con trỏ đi theo. */
  tip: Point;
  /** Giữa đầu ngón cái và đầu ngón trỏ: lúc kéo, con trỏ đi theo chỗ hai ngón chụm này. */
  pinch: Point;
  /** Khớp giữa ngón trỏ, và hướng từ đầu ngón trỏ tới đầu ngón cái (dài bằng 1), đều theo lòng bàn tay và tính từ tâm bàn tay. Hạ cả ngón để trỏ xuống thì khớp giữa đi về hướng đó; cong ngón để bấm thì không. */
  knuckle: { at: Point; toThumb: Point };
  /** Chiều dài lòng bàn tay, tách theo trục vì khung hình không vuông. */
  palm: Point;
  /** Đầu ngón cái cách đốt cuối của ngón đó bao xa trên hình, chia cho lòng bàn tay. */
  gaps: Pair;
  /** Khe của ngón giữa đo trong không gian. Xoay hay ngả cả bàn tay thì khe trên hình đổi, còn khe này chỉ đổi khi chính các ngón cử động. */
  middleGap: number;
  /** Độ duỗi của ngón: trên 1,15 là duỗi, dưới 0,8 là đã cuộn vào lòng bàn tay. */
  reaches: Pair;
  /** Đầu ngón trỏ cách đầu ngón giữa bao xa trên hình, theo lòng bàn tay. */
  spread: number;
  /** Ngón trỏ lệch bao nhiêu độ so với đường từ cổ tay tới gốc ngón: chỉ thẳng thì 10 tới 35, tay thả lỏng thì trên 55. */
  bend: number;
  /** Ngón trỏ theo cỡ khung lòng bàn tay: `reach` từ gốc thẳng tới đầu ngón, `bones` là tổng ba đốt. Ngón co lại thì chỉ `reach` ngắn đi. */
  index: { reach: number; bones: number };
  /**
   * Bốn ngón dài và ngón cái đang xoè tới đâu. `straight` là độ thẳng của ngón cong nhất (1 là thẳng băng), `fan` và `thumb` là đầu ngón út
   * cách đầu ngón trỏ và đầu ngón cái bao xa, theo lòng bàn tay.
   */
  splay: { straight: number; fan: number; thumb: number };
  /**
   * Ngón cái giơ một mình. `height` là đầu ngón đang ở đâu theo chiều dọc khung hình. `straight` là độ thẳng của ba khớp (1 là thẳng băng), `lean` là lệch bao nhiêu độ
   * so với phương đứng, `apart` là đầu ngón cách nắm tay bao xa theo lòng bàn tay, `others` là độ duỗi của ngón dài đang duỗi nhất.
   */
  thumb: { height: number; straight: number; lean: number; apart: number; others: number };
  /**
   * Chữ V: `straight` là độ thẳng của ngón cong hơn trong hai ngón trỏ và giữa, `others` là độ duỗi của ngón duỗi hơn trong hai ngón áp út và út,
   * `thumb` là đầu ngón cái cách ngón gần nó hơn trong hai ngón gập đó bao xa, theo lòng bàn tay.
   */
  victory: { straight: number; others: number; thumb: number };
  /**
   * Bốn ngón giơ lên: `reach` là độ duỗi của ngón duỗi ít nhất, tay buông hờ thì ngón vẫn thẳng mà gập ở gốc nên số này thấp. `tuck` là đầu ngón cái gập vào lòng bàn tay tới đâu:
   * 0 là dưới gốc ngón trỏ, 1 là dưới gốc ngón út, xoè ra ngoài thì âm.
   */
  four: { reach: number; tuck: number };
  /** Bề ngang lòng bàn tay chia bề dài trên hình: 0,5–0,9 khi giơ tay, trên 1 là tay đặt nằm hoặc chúc về phía camera. */
  flatness: number;
  /** Hướng của lòng bàn tay trong không gian: dọc từ cổ tay lên, và ngang từ gốc ngón út sang gốc ngón trỏ. Cả hai dài bằng 1. */
  axis: Vec3;
  across: Vec3;
  /** Bàn tay còn giơ lên và nằm trong khung hình. */
  isRaised: boolean;
}

const WRIST = 0;
const THUMB_TIP = 4;
const BASE = { index: 5, middle: 9, ring: 13, pinky: 17 };
/** Khớp giữa, khớp cuối và đầu của hai ngón ra lệnh. */
const FINGERS = [{ pip: 6, dip: 7, tip: 8 }, { pip: 10, dip: 11, tip: 12 }] as const;
const [INDEX_TIP, PINKY_TIP] = [8, 20];
/** Gốc của bốn ngón dài; ba điểm kế tiếp là khớp giữa, khớp cuối và đầu ngón. */
const LONG_FINGERS = [BASE.index, BASE.middle, BASE.ring, BASE.pinky];
const THUMB_BASE = 1;
/** Đầu dưới của từng đốt ngón áp út và ngón út. */
const FOLDED_BONES = [BASE.ring, BASE.pinky].flatMap((base) => [base, base + 1, base + 2]);
/** Cổ tay và bốn gốc ngón: phần không nhúc nhích khi chỉ các ngón cử động. */
const RIGID = [WRIST, ...LONG_FINGERS];
/** Lòng bàn tay dài gấp khoảng 1,4 lần rộng; lấy số lớn hơn để nghiêng tay không làm đổi thước đo. */
const LENGTH_TO_WIDTH = 1.4;
/** Người dùng điều khiển cả khi bàn tay nằm ngang (90°); buông thõng xuống thì từ 150° trở lên. */
const HANGING_DEG = 120;

const subtract = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const length = (a: Vec3) => Math.sqrt(dot(a, a));
const scale = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const unit = (a: Vec3) => scale(a, 1 / Math.max(length(a), 1e-12));
const degreesBetween = (a: Vec3, b: Vec3) => Math.acos(clamp(dot(unit(a), unit(b)), -1, 1)) * (180 / Math.PI);

/** Khoảng cách từ `p` tới đoạn thẳng `a`–`b`. */
function toSegment(p: Vec3, a: Vec3, b: Vec3): number {
  const [along, from] = [subtract(b, a), subtract(p, a)];
  const k = clamp(dot(from, along) / Math.max(dot(along, along), 1e-12), 0, 1);
  return length(subtract(from, scale(along, k)));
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
  const [index, middle] = [at(FINGERS[0].tip), at(FINGERS[1].tip)];
  const tip = { x: index.x / aspect, y: index.y };
  const between = (a: number, b: number) => length(subtract(world[a]!, world[b]!));
  const frame = (between(WRIST, BASE.index) + between(WRIST, BASE.middle) + between(WRIST, BASE.pinky) + 2 * between(BASE.index, BASE.pinky)) / 5;
  const bonesOf = (base: number) => between(base, base + 1) + between(base + 1, base + 2) + between(base + 2, base + 3);
  const reachOf = (base: number) => between(base + 3, WRIST) / between(base + 1, WRIST);
  const thumbTip = at(THUMB_TIP);
  const pinch = { x: (tip.x + thumbTip.x / aspect) / 2, y: (tip.y + thumbTip.y) / 2 };
  const toThumb = unit(subtract(thumbTip, index));
  const knuckle = { at: scale(subtract(at(FINGERS[0].pip), { x: center.x * aspect, y: center.y, z: 0 }), 1 / palm), toThumb };
  const straightOf = (base: number) => between(base, base + 3) / bonesOf(base);
  const hollow = between(WRIST, BASE.middle);
  const breadth = subtract(world[BASE.pinky]!, world[BASE.index]!);
  const tilt = Math.abs(Math.atan2(at(BASE.middle).x - at(WRIST).x, at(WRIST).y - at(BASE.middle).y)) * (180 / Math.PI);
  return {
    side, center, tip, pinch, knuckle, palm: { x: palm / aspect, y: palm }, gaps: gapsIn(image), middleGap: gapsIn(world)[1], reaches: [reach(FINGERS[0]), reach(FINGERS[1])],
    spread: distance(index, middle) / palm,
    bend: degreesBetween(subtract(world[BASE.index]!, world[WRIST]!), subtract(world[FINGERS[0].tip]!, world[BASE.index]!)),
    index: { reach: between(BASE.index, INDEX_TIP) / frame, bones: bonesOf(BASE.index) / frame },
    splay: { straight: Math.min(...LONG_FINGERS.map(straightOf)), fan: between(INDEX_TIP, PINKY_TIP) / hollow, thumb: between(THUMB_TIP, PINKY_TIP) / hollow },
    thumb: {
      height: thumbTip.y, straight: straightOf(THUMB_BASE), lean: degreesBetween(subtract(thumbTip, at(THUMB_BASE + 1)), { x: 0, y: -1, z: 0 }),
      apart: Math.min(...[BASE.index, FINGERS[0].pip, FINGERS[0].dip].map((i) => distance(thumbTip, at(i)))) / palm, others: Math.max(...LONG_FINGERS.map(reachOf)),
    },
    victory: {
      straight: Math.min(straightOf(BASE.index), straightOf(BASE.middle)), others: Math.max(reachOf(BASE.ring), reachOf(BASE.pinky)),
      thumb: Math.min(...FOLDED_BONES.map((i) => toSegment(world[THUMB_TIP]!, world[i]!, world[i + 1]!))) / hollow,
    },
    four: { reach: Math.min(...LONG_FINGERS.map(reachOf)), tuck: dot(subtract(world[THUMB_TIP]!, world[BASE.index]!), breadth) / Math.max(dot(breadth, breadth), 1e-12) },
    flatness: distance(at(BASE.index), at(BASE.pinky)) / Math.max(distance(at(WRIST), at(BASE.middle)), 1e-6),
    axis: unit(subtract(world[BASE.middle]!, world[WRIST]!)), across: unit(subtract(world[BASE.index]!, world[BASE.pinky]!)),
    isRaised: tilt < HANGING_DEG && center.x >= 0 && center.x <= 1 && center.y >= 0 && center.y <= 1,
  };
}

/** Bàn tay đã lật bao nhiêu độ quanh trục cẳng tay. Gập cổ tay hay nghiêng tay sang bên thì số này gần như không đổi. */
export function rollBetween(was: Pick<HandFeatures, 'across'>, { axis, across }: Pick<HandFeatures, 'axis' | 'across'>): number {
  const [a, b] = [was.across, across].map((v) => subtract(v, scale(axis, dot(v, axis))));
  return degreesBetween(a!, b!);
}
