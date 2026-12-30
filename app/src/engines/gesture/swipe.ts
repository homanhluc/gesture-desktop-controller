import type { Point } from '../../shared/geometry';
import type { Gesture, Swipe } from '../../shared/gestures';

/** Những gì cần nhớ về bàn tay ở một khung hình để xét vuốt. */
export interface HandTrace {
  t: number;
  /** Trung bình đầu ngón trỏ, giữa, áp út. */
  tips: Point;
  /** Trung bình các khớp gốc ngón. */
  knuckles: Point;
  wrist: Point;
  center: Point;
  palm: Point;
  /** Độ duỗi trung bình của ngón giữa, áp út, út. */
  extension: number;
  isOpen: boolean;
}

/**
 * Các con số dưới đây đo trên cú vuốt thật của người dùng: khuỷu tay tì bàn, chỉ cổ tay xoay, đầu ngón đi
 * 1,2–3,6 lòng bàn tay trong 70–300 ms. Trước đó tay lấy đà ngược chiều tới 1,0 lòng bàn tay, nên quãng ngắn
 * chỉ tính là vuốt khi bàn tay đã đổ hẳn sang phía đó. Quãng đường ứng với độ tin cậy 1; mặc định là 0,5.
 */
const TRAVEL = { sideways: 2.8, sidewaysTilted: 1.6, vertical: 2.4, strongDown: 4 };
const TILTED_DEG = 55;
const WINDOW_MS = 300;
const MIN_MS = 60;
/** Xoay cổ tay vẽ cung tròn nên không đòi thẳng. Đưa cả cánh tay thì phải thật ngang, để khác lúc cất tay đi. */
const MAX_DRIFT = { sideways: 0.8, vertical: 0.5, arm: 0.35 };
const SAME_DIRECTION = 0.8;
/** Khớp gốc ngón không thể đi chừng này lòng bàn tay giữa hai khung hình: model vừa bắt lại bàn tay theo hướng khác. */
const MAX_KNUCKLE_STEP = 1.6;
/** Xoè tay cũng hất đầu ngón đi rất nhanh, nên tay phải xoè sẵn từ trước nhịp vung. */
const OPEN_BEFORE_MS = 90;
/** Nhịp đưa tay về bắt đầu lúc bàn tay còn đổ nghiêng; vuốt thật bắt đầu lúc bàn tay còn dựng. */
const UPRIGHT_DEG = 50;
/** Vuốt ngang xong thì bàn tay đổ về phía vừa vuốt, hoặc giữ nguyên góc nếu đưa cả cánh tay. */
const LEANS_ALONG_DEG = 10;
const SAME_LEAN_DEG = 25;
/** Khép ngón chỉ có đầu ngón chạy, vuốt thì cả các khớp gốc cũng đi theo. */
const KNUCKLE_SHARE = { sideways: 0.12, vertical: 0.15 };
/** Cổ tay đi theo quá mức này là cả cánh tay di chuyển. Hạ hoặc giơ cánh tay không bao giờ là vuốt. */
const ARM_SHARE = { sideways: 0.5, vertical: 0.25 };
/** Tay đổ hẳn sang bên thì nhìn nghiêng thấy ngón co lại, chỉ cần chưa nắm. Chưa đổ hẳn thì các ngón phải còn xoè. */
const MIN_EXTENSION = { folded: 0.8, spread: 1.2 };
/** Hất tay xuống nhẹ thì chờ nó bật lên chừng này quãng đã đi, vì thả tay xuống nghỉ trông y hệt lúc đầu. */
const REBOUND = { share: 0.35, withinMs: 350 };

const degrees = (radians: number) => (radians * 180) / Math.PI;
/** Hướng các ngón so với phương thẳng đứng; dương là nghiêng sang phải của người dùng. */
const lean = (p: HandTrace) => degrees(Math.atan2((p.tips.x - p.center.x) / p.palm.x, (p.center.y - p.tips.y) / p.palm.y));

function wasOpen(trail: readonly HandTrace[], i: number): boolean {
  const before = trail.slice(0, i + 1);
  const firstOpen = before.findLastIndex((p) => !p.isOpen) + 1;
  return before[i]!.t - (before[firstOpen]?.t ?? before[i]!.t) >= OPEN_BEFORE_MS;
}

interface Stroke { gesture: Swipe; length: number }

/** Nhịp vung từ đầu tới cuối `path`, hoặc null nếu bàn tay không di chuyển theo kiểu vuốt. */
function readStroke(path: readonly HandTrace[], palm: Point): Stroke | null {
  const [start, end] = [path[0]!, path.at(-1)!];
  const travel = (from: Point, to: Point): Point => ({ x: (to.x - from.x) / palm.x, y: (to.y - from.y) / palm.y });
  const tips = travel(start.tips, end.tips);
  const [axis, other, kind] = Math.abs(tips.x) >= Math.abs(tips.y) ? (['x', 'y', 'sideways'] as const) : (['y', 'x', 'vertical'] as const);
  const [length, sign] = [Math.abs(tips[axis]), Math.sign(tips[axis])];
  const share = (from: Point, to: Point) => (travel(from, to)[axis] * sign) / length;
  if (length === 0 || share(start.knuckles, end.knuckles) < KNUCKLE_SHARE[kind]) return null;
  const isArm = share(start.wrist, end.wrist) > ARM_SHARE[kind];
  if (Math.abs(tips[other]) > (isArm ? MAX_DRIFT.arm : MAX_DRIFT[kind]) * length || (isArm && kind === 'vertical')) return null;

  const steps = path.slice(1).map((p, n) => {
    const knuckles = travel(path[n]!.knuckles, p.knuckles);
    return { isForward: travel(path[n]!.tips, p.tips)[axis] * sign > 0, knuckles: Math.hypot(knuckles.x, knuckles.y) };
  });
  if (steps.filter((s) => s.isForward).length < steps.length * SAME_DIRECTION || steps.some((s) => s.knuckles > MAX_KNUCKLE_STEP)) return null;
  if (kind === 'vertical') return { gesture: sign > 0 ? 'Swipe_Down' : 'Swipe_Up', length };
  const [from, to] = [lean(start) * sign, lean(end) * sign];
  return to >= LEANS_ALONG_DEG || (isArm && Math.abs(to - from) <= SAME_LEAN_DEG) ? { gesture: sign > 0 ? 'Swipe_Right' : 'Swipe_Left', length } : null;
}

/** Nhịp vung kết thúc ở khung hình `end` đã đủ dài để là một cú vuốt chưa. */
function swipeEndingAt(trail: readonly HandTrace[], end: number, confidenceOf: (g: Gesture) => number | null): (Stroke & { isStrong: boolean }) | null {
  const last = trail[end]!;
  if (last.extension < MIN_EXTENSION.folded) return null;
  // Bàn tay xoay thì ảnh của nó co giãn từng khung, nên lấy cỡ thường thấy trong giây vừa rồi làm thước đo.
  const palms = trail.slice(0, end + 1).map((p) => p.palm).sort((a, b) => a.y - b.y);
  const palm = palms[palms.length >> 1]!;
  for (const [i, start] of trail.entries()) {
    const elapsed = last.t - start.t;
    if (elapsed > WINDOW_MS || elapsed < MIN_MS || !wasOpen(trail, i)) continue;
    const stroke = readStroke(trail.slice(i, end + 1), palm);
    const confidence = stroke && confidenceOf(stroke.gesture);
    if (!stroke || confidence === null) continue;
    if (stroke.gesture !== 'Swipe_Up' && Math.abs(lean(start)) > UPRIGHT_DEG) continue;
    const isVertical = stroke.gesture === 'Swipe_Up' || stroke.gesture === 'Swipe_Down';
    const isTilted = Math.abs(lean(last)) >= TILTED_DEG;
    if (!isVertical && !isTilted && last.extension < MIN_EXTENSION.spread) continue;
    if (stroke.length >= confidence * (isVertical ? TRAVEL.vertical : isTilted ? TRAVEL.sidewaysTilted : TRAVEL.sideways)) return { ...stroke, isStrong: stroke.length >= confidence * TRAVEL.strongDown };
  }
  return null;
}

/** Cả bàn tay xoè quét một quãng đủ dài trong thời gian ngắn. Tay đang chỉ, chụm hoặc nắm không bao giờ là vuốt. */
export function detectSwipe(trail: readonly HandTrace[], confidenceOf: (g: Gesture) => number | null): Swipe | null {
  const last = trail.at(-1);
  if (!last) return null;
  const direct = swipeEndingAt(trail, trail.length - 1, confidenceOf);
  if (direct && (direct.gesture !== 'Swipe_Down' || direct.isStrong)) return direct.gesture;

  const recent = trail.filter((p) => last.t - p.t <= REBOUND.withinMs);
  const lowest = recent.reduce((a, b) => (b.tips.y > a.tips.y ? b : a));
  const flick = lowest === last ? null : swipeEndingAt(trail, trail.indexOf(lowest), confidenceOf);
  return flick?.gesture === 'Swipe_Down' && (lowest.tips.y - last.tips.y) / last.palm.y >= REBOUND.share * flick.length ? 'Swipe_Down' : null;
}
