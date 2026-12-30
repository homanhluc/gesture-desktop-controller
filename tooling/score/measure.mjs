// Biến phản ứng của một bản engine thành số. Chỉ dùng thứ engine đưa ra ngoài (lệnh, phase, nhãn, chỗ con trỏ) và landmark gốc.
import { glide, play } from './replay.mjs';

const [WRIST, THUMB, KNUCKLE] = [0, 4, 9];
/** Khớp giữa và đầu của từng ngón: trỏ, giữa, áp út, út. */
const FINGERS = [[6, 8], [10, 12], [14, 16], [18, 20]];
export const TOUCHES = ['Pinch', 'Pinch_Middle', 'Pinch_Ring', 'Pinch_Pinky'];
const SWIPES = ['Swipe_Up', 'Swipe_Down', 'Swipe_Left', 'Swipe_Right'];

const flat = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const deep = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** Lòng bàn tay dài gấp khoảng 1,4 lần rộng; lấy số lớn hơn để nghiêng tay không làm đổi thước. */
const palmLength = (points, length) => Math.max(length(points[0], points[9]), 1.4 * length(points[5], points[17]));
const sum = (values) => values.reduce((a, b) => a + b, 0);
export const percentile = (values, p) => values.toSorted((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))] ?? null;

/** Thước tính thẳng từ landmark, cố ý không mượn hàm của engine: sửa engine thì thước không được xê dịch theo. */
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

const presses = (button) => ({ commands }) => commands.some((c) => c.type === 'button' && c.button === button && c.isDown);
/** Nhận ra từng cử chỉ qua việc nó làm trong bộ thao tác mặc định. Đổi mặc định thì sửa bảng này. */
const SIGNS = {
  Pinch: presses('left'),
  Pinch_Middle: presses('right'),
  Pinch_Ring: ({ commands }) => commands.some((c) => c.type === 'switchApp' && c.step === 'open'),
  Pinch_Pinky: ({ commands }) => commands.some((c) => c.type === 'keys'),
  Victory: ({ view }, before) => view.phase === 'scrolling' && before?.view.phase !== 'scrolling',
  Open_Palm: ({ isPauseToggled }) => isPauseToggled,
  ...Object.fromEntries(SWIPES.map((swipe) => [swipe, ({ view }) => view.label === swipe])),
};
export const GESTURES = Object.keys(SIGNS);
export const eventsOf = (steps) => steps.flatMap((step, i) => GESTURES.filter((g) => SIGNS[g](step, steps[i - 1])).map((gesture) => ({ t: step.t, gesture })));

const isMoving = ({ view: { phase }, cursor }) => cursor !== null && (phase === 'move' || phase === 'dragging');
/** Những đoạn tay đang dẫn con trỏ liên tục. */
function pointing(steps, hands) {
  const segments = [[]];
  steps.forEach((step, i) => {
    if (isMoving(step) && hands[i]) segments.at(-1).push({ t: step.t, cursor: step.cursor, hand: hands[i] });
    else if (segments.at(-1).length > 0) segments.push([]);
  });
  return segments.filter((s) => s.length > 1);
}
/** Cắt một đoạn thành các mẩu dài ít nhất `ms`, mẩu cuối thiếu thì bỏ. */
function pieces(segment, ms) {
  const cuts = [];
  segment.forEach((p, i) => { if (cuts.length === 0 || p.t - segment[cuts.at(-1)].t >= ms) cuts.push(i); });
  return cuts.slice(1).map((to, n) => segment.slice(cuts[n], to + 1));
}

const STROKE_MS = 100;
/** Cổ tay đi bao nhiêu lòng bàn tay, con trỏ đi bao nhiêu bề ngang màn, trong từng phần mười giây. */
const strokesOf = (segments, displays) => segments.flatMap((s) => pieces(s, STROKE_MS)).map((piece) => {
  const [a, b] = [piece[0], piece.at(-1)];
  const isOn = ({ pixels: d }) => a.cursor.x >= d.x && a.cursor.x < d.x + d.width && a.cursor.y >= d.y && a.cursor.y < d.y + d.height;
  return { wrist: flat(a.hand.points[WRIST], b.hand.points[WRIST]) / a.hand.palm, cursor: flat(a.cursor, b.cursor) / (displays.find(isOn) ?? displays[0]).pixels.width };
});

const STILL = { ms: 500, palms: 0.03 };
const isStill = (piece) => [WRIST, THUMB, KNUCKLE, FINGERS[0][1]].every((i) => piece.every(({ hand }) => flat(hand.points[i], piece[0].hand.points[i]) <= STILL.palms * piece[0].hand.palm));
/** Con trỏ lắc bao nhiêu px trong những nửa giây mà cả bàn tay đứng yên. */
const shakesOf = (segments) => segments.flatMap((s) => pieces(s, STILL.ms)).filter(isStill).map((piece) => Math.max(...piece.map((p) => flat(p.cursor, piece[0].cursor))));

const BACK = { px: 20, against: -0.7 };
/** Con trỏ bật ngược hướng đang đi rồi bật lại trong ba khung hình liền nhau: giật chứ không phải đổi hướng. */
const jerksOf = (segments) => sum(segments.map((s) => s.filter((_, i) => {
  if (i < 3) return false;
  const [u, v, w] = [2, 1, 0].map((k) => ({ x: s[i - k].cursor.x - s[i - k - 1].cursor.x, y: s[i - k].cursor.y - s[i - k - 1].cursor.y }));
  const isAgainst = (a, b) => Math.min(Math.hypot(a.x, a.y), Math.hypot(b.x, b.y)) > BACK.px && a.x * b.x + a.y * b.y < BACK.against * Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y);
  return isAgainst(u, v) && isAgainst(v, w);
}).length));

const HICCUP_MS = 200;
/** Con trỏ tự khựng vài khung hình rồi đi tiếp, trong lúc tay vẫn thấy rõ và không có thao tác nào: người dùng không định dừng. */
const hiccupsOf = (segments, events, hands) => segments.slice(1).filter((s, i) => {
  const [from, to] = [segments[i].at(-1).t, s[0].t];
  return to - from <= HICCUP_MS && !events.some((e) => e.t >= from && e.t <= to) && !hands.some((h, n) => !h && hands[n - 1]?.t >= from && hands[n - 1].t < to);
}).length;

/** Con trỏ gần như đứng yên trong khoảng này trước khi bấm thì chỗ đó là chỗ người dùng đang ngắm. */
const AIM = { fromMs: 500, toMs: 200, steadyPx: 25, frames: 4 };
const aimErrorsOf = (steps) => steps.filter(SIGNS.Pinch).flatMap(({ t, cursor }) => {
  const before = steps.filter((s) => t - s.t >= AIM.toMs && t - s.t <= AIM.fromMs && isMoving(s)).map((s) => s.cursor);
  if (before.length < AIM.frames) return [];
  const aim = { x: percentile(before.map((p) => p.x), 0.5), y: percentile(before.map((p) => p.y), 0.5) };
  return before.every((p) => flat(p, aim) <= AIM.steadyPx) ? [flat(cursor, aim)] : [];
});

/** Ngón đã chạm hẳn vào ngón cái: trước đó còn xa, sau đó lại xa ra. */
const CONTACT = { gap: 0.22, before: 0.2, after: 0.15 };
const REDO = { withinMs: 1500, quietMs: 250, answeredMs: 350 };
/** Với mỗi cú chạm được nhận: ngay trước đó chính ngón ấy đã chạm một lần không ăn thua, tức là người dùng phải làm lại. */
export const redoneOf = (events, hands) => events.filter(({ gesture }) => TOUCHES.includes(gesture)).map(({ t, gesture }) => {
  const finger = TOUCHES.indexOf(gesture);
  const path = hands.filter((h) => h && h.t <= t && t - h.t <= REDO.withinMs).map((h) => ({ t: h.t, gap: h.gaps[finger] }));
  return path.some(({ t: at, gap }, i) => {
    const isLowest = i > 0 && i < path.length - 1 && gap <= CONTACT.gap && gap <= path[i - 1].gap && gap <= path[i + 1].gap;
    if (!isLowest || t - at < REDO.quietMs || events.some((e) => e.t !== t && Math.abs(e.t - at) <= REDO.answeredMs)) return false;
    return Math.max(...path.slice(0, i).map((p) => p.gap)) >= gap + CONTACT.before && Math.max(...path.slice(i).map((p) => p.gap)) >= gap + CONTACT.after;
  });
});

const LEAVING = { ms: 400, goneMs: 1000 };
/** Mỗi lần tay rời hẳn khung hình, có bao nhiêu thao tác lọt ra ngay trước đó: đang hạ tay nghỉ thì không ai định bấm gì. */
const leaksOf = (events, hands, frames) => frames
  .filter(({ t }, i) => i > 0 && hands[i - 1] && !hands[i] && !hands.some((h) => h && h.t > t && h.t - t < LEAVING.goneMs))
  .map(({ t }) => events.filter((e) => e.t <= t && t - e.t <= LEAVING.ms).length);

/** Mỗi lần giơ hai ngón: tốc độ cuộn (nấc mỗi giây) từng khung hình, tốc độ đổi bao nhiêu giữa hai khung hình, và bao lâu thì trang bắt đầu chạy. */
function scrollsOf(steps) {
  const all = [[]];
  steps.forEach((s, i) => {
    if (s.view.phase !== 'scrolling') { if (all.at(-1).length > 0) all.push([]); return; }
    const notches = sum(s.commands.filter((c) => c.type === 'scroll').map((c) => c.dx + c.dy));
    all.at(-1).push({ t: s.t, speed: i > 0 ? (notches * 1000) / (s.t - steps[i - 1].t) : 0 });
  });
  return all.filter((s) => s.some((f) => f.speed !== 0)).map((s) => ({
    speeds: s.map((f) => Math.abs(f.speed)).filter((v) => v > 0),
    changes: s.slice(1).map((f, i) => Math.abs(f.speed - s[i].speed)),
    waitMs: s.find((f) => f.speed !== 0).t - s[0].t,
  }));
}

/** Mọi số đo trên recordings. Mỗi run đã kèm `hands`, là kết quả readHand của từng khung hình. */
export const measureRecordings = (engine, runs) => runs.map(({ frames, hands }) => {
  const steps = play(engine, frames);
  const [events, segments] = [eventsOf(steps), pointing(steps, hands)];
  return {
    steps, events, strokes: strokesOf(segments, frames[0].displays), shakes: shakesOf(segments), jerks: jerksOf(segments), hiccups: hiccupsOf(segments, events, hands),
    pointingMs: sum(segments.map((s) => s.at(-1).t - s[0].t)), aims: aimErrorsOf(steps), redone: redoneOf(events, hands), leaks: leaksOf(events, hands, frames), scrolls: scrollsOf(steps),
  };
});

/** Từng cú chạm của tay ảo: engine làm đúng một việc cần làm, làm việc khác, hay không nhận. */
export const measureTouches = (engine, touches) => touches.map((touch) => {
  const steps = play(engine, touch.frames);
  const events = eventsOf(steps);
  const isRight = events.length === 1 && events[0].gesture === touch.want;
  return { ...touch, steps, events, result: isRight ? 'đúng' : events.length === 0 ? 'trượt' : 'nhầm', lateMs: isRight ? events[0].t - touch.contactAt : null };
});

const START_MS = 1000;
const SWEEP = { palmsPerSecond: 1.5, ms: 5000 };
const NUDGE = { palms: 0.4, ms: 200, settledPx: 10, watchMs: 1400 };
const eased = (k) => k * k * (3 - 2 * k);

/** Tay thả lỏng nằm yên rồi dời đều về một phía: đi bao nhiêu lòng bàn tay thì con trỏ chạm mép. null là không tới được. */
function reachTo(engine, hand, palm, { x, y }) {
  const far = (t) => (Math.max(0, t - START_MS) / 1000) * SWEEP.palmsPerSecond;
  const frames = glide(hand, palm, (t) => ({ x: x * far(t), y: y * far(t) }), START_MS + SWEEP.ms);
  const { width, height } = frames[0].displays[0].pixels;
  const isThere = ({ cursor: c }) => c && (x ? (x > 0 ? c.x >= width - 2 : c.x <= 2) : y > 0 ? c.y >= height - 2 : c.y <= 2);
  const arrived = play(engine, frames).find(isThere);
  return arrived ? far(arrived.t) : null;
}

/** Tay nhích một đoạn ngắn rồi dừng: bao lâu sau đó con trỏ mới tới nơi. */
function settleMs(engine, hand, palm) {
  const path = (t) => ({ x: NUDGE.palms * eased(Math.min(1, Math.max(0, (t - START_MS) / NUDGE.ms))), y: 0 });
  const steps = play(engine, glide(hand, palm, path, START_MS + NUDGE.ms + NUDGE.watchMs)).filter((s) => s.cursor);
  if (steps.length === 0) return null;
  const moving = steps.findLastIndex((s) => flat(s.cursor, steps.at(-1).cursor) > NUDGE.settledPx);
  return Math.max(0, steps[moving + 1].t - START_MS - NUDGE.ms);
}

export function measureMotion(engine, hand) {
  const { palm } = readHand({ t: 0, hands: [hand], aspect: 16 / 9 });
  const [right, left, down, up] = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }].map((to) => reachTo(engine, hand, palm, to));
  return { width: left === null || right === null ? null : left + right, height: up === null || down === null ? null : up + down, settleMs: settleMs(engine, hand, palm) };
}
