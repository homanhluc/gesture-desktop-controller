// Đọc một bàn tay thành số, thẳng từ landmark. Cố ý không mượn hàm của engine: sửa engine thì thước không được xê dịch theo.
const [WRIST, THUMB] = [0, 4];
/** Khớp giữa và đầu của từng ngón: trỏ, giữa, áp út, út. */
const FINGERS = [[6, 8], [10, 12], [14, 16], [18, 20]];
/** Cổ tay và bốn gốc ngón: phần không nhúc nhích khi chỉ các ngón cử động. */
const RIGID = [0, 5, 9, 13, 17];
/** Việc của từng ngón, theo thứ tự trên. */
export const TOUCHES = ['Finger_Index', 'Finger_Middle', 'Finger_Ring', 'Finger_Pinky'];

export const flat = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const deep = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
export const percentile = (values, p) => values.toSorted((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))] ?? null;

/** Lòng bàn tay dài gấp khoảng 1,4 lần rộng; lấy số lớn hơn để nghiêng tay không làm đổi thước. */
const palmLength = (points, length) => Math.max(length(points[0], points[9]), 1.4 * length(points[5], points[17]));

/** `gaps`: đầu ngón cái cách đầu từng ngón bao nhiêu lòng bàn tay. `reaches`: từng ngón duỗi tới đâu, dưới 1 là đang co. */
export function readHand({ t, hands: [hand], aspect }) {
  if (!hand) return null;
  const points = hand.landmarks.map((p) => ({ x: (1 - p.x) * aspect, y: p.y }));
  const { world } = hand;
  const [palm, size] = [palmLength(points, flat), palmLength(world, deep)];
  return {
    t, palm, points,
    gaps: FINGERS.map(([, tip]) => (flat(points[THUMB], points[tip]) / palm + deep(world[THUMB], world[tip]) / size) / 2),
    reaches: FINGERS.map(([middle, tip]) => deep(world[tip], world[WRIST]) / deep(world[middle], world[WRIST])),
  };
}

/** Tâm bàn tay. */
export const rigid = ({ points }) => ({ x: mean(RIGID.map((i) => points[i].x)), y: mean(RIGID.map((i) => points[i].y)) });
