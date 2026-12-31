import { distance, palmsBetween, type Point, type Rect } from '../../shared/geometry';
import type { HandSample } from './landmarks';

/**
 * Tay có đang rảnh để điều khiển không. Chống cằm, gãi đầu, vuốt tóc, dụi mắt thì các ngón chạm nhau, co vào, bung ra y như đang ra lệnh,
 * nhìn riêng bàn tay không phân biệt được. Khác ở chỗ lúc đó tay nằm ngay trên đầu người.
 */
export interface PresenceState {
  /** Khung mặt, theo ảnh gốc chưa lật gương. Giữ cả khi mặt đang bị tay che. */
  head: { box: Rect; seenAt: number } | null;
  isAway: boolean;
  /** Tay bắt đầu chạm vùng đầu, hoặc bắt đầu yên trở lại ở ngoài vùng đó. */
  since: number | null;
  origin: Point | null;
}
export const initialPresence = (): PresenceState => ({ head: null, isAway: false, since: null, origin: null });

/** Không thấy mặt lâu chừng này mà tay cũng không che thì người đã đi chỗ khác. */
const HEAD_KEPT_MS = 3000;
/** Hai khung mặt chồng nhau từ mức này là cùng một cái đầu. */
const SAME_HEAD = 0.3;
/** Khung mặt chỉ từ lông mày tới cằm. Vùng đầu thêm tóc ở trên, tai hai bên và chỗ chống cằm ở dưới, theo cỡ khung mặt. */
const AROUND = { above: 0.75, beside: 0.35, below: 0.3 };
/** Chừng này đầu ngón nằm trong vùng đầu là tay đang ở trên đầu. */
const TIPS_ON = 3;
/**
 * Lòng bàn tay to hơn chừng này so với bề rộng khuôn mặt là tay đang giơ ra trước mặt, không chạm vào mặt. Người dùng điều khiển ngay trước mặt
 * thì cỡ tay từ 0,35, chống cằm thì 0,19–0,40, nên phải nhìn thêm đầu ngón: điều khiển thì ngón đứng ngang trán trở lên, chống cằm, tì má thì ngón nằm
 * ở má và cằm. `CHEEK` là độ cao trên khung mặt, 0 là lông mày, 1 là cằm: đo được điều khiển tới 0,27 còn chống cằm từ 0,42.
 */
const NEAR_CAMERA = { cheek: 0.45, above: 0.35 };
const CHEEK = 0.35;
const ON_MS = 100;
/** Rời đầu rồi tay phải yên lại chừng này mới điều khiển tiếp: đường tay hạ xuống cũng khép mở như ra lệnh. */
const BACK = { ms: 400, palms: 0.25 };

const TIPS = [4, 8, 12, 16, 20];
const [WRIST, INDEX_BASE, MIDDLE_BASE, PINKY_BASE] = [0, 5, 9, 17];
const LENGTH_TO_WIDTH = 1.4;

const isIn = ({ x, y, width, height }: Rect, p: Point) => p.x >= x && p.x <= x + width && p.y >= y && p.y <= y + height;
const zoneOf = ({ x, y, width, height }: Rect): Rect => ({ x: x - width * AROUND.beside, y: y - height * AROUND.above, width: width * (1 + 2 * AROUND.beside), height: height * (1 + AROUND.above + AROUND.below) });

function overlap(a: Rect, b: Rect): number {
  const [w, h] = [Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)];
  const shared = Math.max(0, w) * Math.max(0, h);
  return shared / (a.width * a.height + b.width * b.height - shared);
}

/** Lòng bàn tay dài bao nhiêu, theo chiều cao khung hình. */
function palmOf({ landmarks }: HandSample, aspect: number): number {
  const between = (a: number, b: number) => distance({ x: landmarks[a]!.x * aspect, y: landmarks[a]!.y }, { x: landmarks[b]!.x * aspect, y: landmarks[b]!.y });
  return Math.max(between(WRIST, MIDDLE_BASE), LENGTH_TO_WIDTH * between(INDEX_BASE, PINKY_BASE));
}

function isOnHead(hand: HandSample, head: Rect, aspect: number): boolean {
  const middleTip = TIPS.map((i) => hand.landmarks[i]!.y).sort((a, b) => a - b)[2]!;
  const isOnCheek = middleTip >= head.y + head.height * CHEEK;
  if (palmOf(hand, aspect) > NEAR_CAMERA[isOnCheek ? 'cheek' : 'above'] * head.width * aspect) return false;
  const zone = zoneOf(head);
  return TIPS.filter((i) => isIn(zone, hand.landmarks[i]!)).length >= TIPS_ON;
}

/** Model hay thấy cả bàn tay giơ gần camera là một khuôn mặt, nên chỉ tin mặt mới khi nó không nằm trên tay. Đã biết mặt ở đâu thì tay che vẫn cập nhật được. */
function stepHead(head: PresenceState['head'], found: Rect | null | undefined, hands: readonly HandSample[], isAway: boolean, t: number): PresenceState['head'] {
  const isHand = (box: Rect) => hands.some(({ landmarks }) => landmarks.some((p) => isIn(box, p)));
  if (found && ((head && overlap(head.box, found) >= SAME_HEAD) || !isHand(found))) return { box: found, seenAt: t };
  if (head && isAway) return { ...head, seenAt: t };
  return head && t - head.seenAt > HEAD_KEPT_MS ? null : head;
}

/**
 * `found` là khung mặt vừa dò được, null là dò mà không thấy, undefined là khung hình này không dò.
 * `isHolding`: đang đè hoặc đang kéo thì không cắt ngang, dù có kéo ngang qua mặt.
 */
export function stepPresence(state: PresenceState, hands: readonly HandSample[], found: Rect | null | undefined, aspect: number, t: number, isHolding: boolean): PresenceState {
  const head = stepHead(state.head, found, hands, state.isAway, t);
  const [hand] = hands;
  // Hạ tay khỏi khung hình là xong chuyện; lúc giơ lên lại thì engine cử chỉ tự chờ một nhịp.
  if (!hand || !head) return { head, isAway: false, since: null, origin: null };
  const isOn = isOnHead(hand, head.box, aspect);
  if (!state.isAway) {
    if (!isOn || isHolding) return { head, isAway: false, since: null, origin: null };
    const since = state.since ?? t;
    return { head, isAway: t - since >= ON_MS, since: t - since >= ON_MS ? null : since, origin: null };
  }
  const palm = palmOf(hand, aspect);
  const at = hand.landmarks[MIDDLE_BASE]!;
  const isStill = state.origin !== null && palmsBetween(state.origin, at, { x: palm / aspect, y: palm }) <= BACK.palms;
  if (isOn || !isStill || state.since === null) return { head, isAway: true, since: isOn ? null : t, origin: isOn ? null : { x: at.x, y: at.y } };
  return t - state.since >= BACK.ms ? { head, isAway: false, since: null, origin: null } : { ...state, head };
}
