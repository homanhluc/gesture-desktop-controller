import { clamp, contains, type Point, type Rect } from '../../shared/geometry';

/** Hình một màn hình. `stride` là số byte của một hàng, `step` là số byte của một điểm ảnh: hình màu thì chỉ đọc một kênh. */
export interface Picture { data: Uint8Array; width: number; height: number; stride: number; step: number }

/** Mọi kích thước tính theo cạnh ngắn của màn hình, vì màn nét gấp đôi thì nút cũng to gấp đôi. Trên màn cao 1080: tìm trong 32 px, vật to nhất 220×64, chữ cách nhau 7 px là cùng một vật. */
const SHARE = { reach: 0.03, width: 0.204, height: 0.06, least: 0.006, gap: 0.0065 };
/** Hai điểm ảnh cạnh nhau chênh quá chừng này (trên 255) là mép của một vật. */
const EDGE = 24;
/** Vật gần nhất phải gần hơn hẳn mọi thứ khác thì mới chắc người dùng nhắm nó: hai nút sát nhau mà đoán thì có lần đóng nhầm tab. */
const CLEAR = { times: 1.6, px: 4 };
/** Cách nét của một vật chừng này là đang nằm trên nó. */
const ON_PX = 4;
/** Hẹp hơn chừng này là đường kẻ, không phải vật. */
const LINE_PX = 3;

const sizesOf = ({ width, height }: Picture) => {
  const short = Math.min(width, height);
  return { reach: SHARE.reach * short, width: SHARE.width * short, height: SHARE.height * short, least: SHARE.least * short, gap: Math.max(2, Math.round(SHARE.gap * short)) };
};
type Sizes = ReturnType<typeof sizesOf>;

/** Tìm vật cách con trỏ tối đa bao xa, theo điểm ảnh của màn đó. */
export const reachOn = (screen: Pick<Rect, 'width' | 'height'>): number => SHARE.reach * Math.min(screen.width, screen.height);
/** Chỗ bấm vào một vật: chỗ gần con trỏ nhất mà vẫn nằm gọn bên trong. Nút vuông thì là chính giữa; dòng chữ dài thì không kéo người dùng sang chữ khác. */
export function landOn({ x, y, width, height }: Rect, p: Point): Point {
  const inset = Math.min(width, height) / 2;
  return { x: Math.round(clamp(p.x, x + inset, x + width - inset)), y: Math.round(clamp(p.y, y + inset, y + height - inset)) };
}
export const distanceTo = ({ x, y, width, height }: Rect, p: Point): number => Math.hypot(Math.max(x - p.x, 0, p.x - (x + width - 1)), Math.max(y - p.y, 0, p.y - (y + height - 1)));

interface Blob extends Rect { /** Chạm mép vùng đang xét: còn kéo dài ra ngoài nên không biết to bao nhiêu. */ isCut: boolean; /** Điểm gần con trỏ nhất của nó cách bao xa. */ near: number }

/** Điểm nào là mép của một vật. `ignored` là hình do chính app vẽ lên màn. */
function edgesOf({ data, stride, step }: Picture, area: Rect, ignored: readonly Rect[]): Uint8Array {
  const edges = new Uint8Array(area.width * area.height);
  const own = ignored.filter((r) => r.x < area.x + area.width && r.x + r.width > area.x && r.y < area.y + area.height && r.y + r.height > area.y);
  for (let y = 0; y < area.height - 1; y++) for (let x = 0; x < area.width - 1; x++) {
    const at = (area.y + y) * stride + (area.x + x) * step;
    const here = data[at]!;
    if (Math.abs(here - data[at + step]!) <= EDGE && Math.abs(here - data[at + stride]!) <= EDGE) continue;
    const p = { x: area.x + x, y: area.y + y };
    if (!own.some((r) => contains(r, p))) edges[y * area.width + x] = 1;
  }
  return edges;
}

/** Một đoạn liền trên một hàng, và vật mà nó thuộc về. */
interface Run { y: number; left: number; right: number; blob: number }

/** Các đoạn liền của từng hàng. Chữ cái cách nhau tới `gap` vẫn là một đoạn. */
function runsIn(edges: Uint8Array, { width, height }: Rect, gap: number): Run[][] {
  return Array.from({ length: height }, (_, y) => {
    const runs: Run[] = [];
    for (let x = edges.indexOf(1, y * width) - y * width; x >= 0 && x < width; x = edges.indexOf(1, y * width + x + 1) - y * width) {
      const last = runs.at(-1);
      if (last && x - last.right <= gap) last.right = x;
      else runs.push({ y, left: x, right: x, blob: -1 });
    }
    return runs;
  });
}

/** Gom các đoạn ở sát nhau thành từng vật. Chiều dọc chỉ được hở một điểm ảnh, để hai dòng chữ không dính vào nhau. */
function blobsIn(edges: Uint8Array, area: Rect, gap: number, at: Point): Blob[] {
  const rows = runsIn(edges, area, gap);
  const parent: number[] = [];
  const rootOf = (i: number): number => { let root = i; while (parent[root] !== root) root = parent[root]!; return (parent[i] = root); };
  for (const [y, runs] of rows.entries()) for (const run of runs) {
    run.blob = parent.length;
    parent.push(run.blob);
    for (const above of [...(rows[y - 1] ?? []), ...(rows[y - 2] ?? [])]) if (run.left - above.right <= gap && above.left - run.right <= gap) parent[rootOf(above.blob)] = rootOf(run.blob);
  }
  const found = new Map<number, { left: number; right: number; top: number; bottom: number; near: number }>();
  for (const { y, left, right, blob } of rows.flat()) {
    const near = Math.hypot(Math.max(area.x + left - at.x, 0, at.x - area.x - right), area.y + y - at.y);
    const was = found.get(rootOf(blob)) ?? { left, right, top: y, bottom: y, near };
    found.set(rootOf(blob), { left: Math.min(was.left, left), right: Math.max(was.right, right), top: was.top, bottom: y, near: Math.min(was.near, near) });
  }
  // Mép nằm giữa hai điểm ảnh, nên vật bắt đầu từ điểm kế tiếp.
  return [...found.values()].map(({ left, right, top, bottom, near }) => ({
    x: area.x + left + 1, y: area.y + top + 1, width: Math.max(1, right - left), height: Math.max(1, bottom - top), near,
    isCut: left === 0 || top === 0 || right >= area.width - 2 || bottom >= area.height - 2,
  }));
}

const isTarget = ({ isCut, width, height }: Blob, sizes: Sizes): boolean => !isCut && width >= sizes.least && height >= sizes.least && width <= sizes.width && height <= sizes.height;
const isWithin = (a: Rect, b: Rect): boolean => a !== b && a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;

/**
 * Vật mà người dùng đang nhắm tới nhưng con trỏ còn lệch ra ngoài: nút, chữ hay hình đứng riêng ở gần con trỏ nhất. null là con trỏ đã nằm trên một vật,
 * quanh đó không có gì, hoặc có hai thứ gần ngang nhau nên không chắc là thứ nào.
 */
export function findTarget(picture: Picture, at: Point, ignored: readonly Rect[] = []): Rect | null {
  const sizes = sizesOf(picture);
  const [wide, tall] = [Math.ceil(sizes.reach + sizes.width + sizes.gap), Math.ceil(sizes.reach + sizes.height + sizes.gap)];
  const [x, y] = [Math.max(0, Math.round(at.x) - wide), Math.max(0, Math.round(at.y) - tall)];
  const area = { x, y, width: Math.min(picture.width, Math.round(at.x) + wide) - x, height: Math.min(picture.height, Math.round(at.y) + tall) - y };
  if (area.width < 2 || area.height < 2) return null;
  const blobs = blobsIn(edgesOf(picture, area, ignored), area, sizes.gap, at).filter((b) => b.width > LINE_PX && b.height > LINE_PX);
  const targets = blobs.filter((b) => isTarget(b, sizes));
  // Đang ở trên một dòng chữ dài hay sát một tấm hình: đó mới là thứ người dùng trỏ vào.
  if (blobs.some((b) => b.near <= ON_PX && !targets.includes(b))) return null;
  // Chữ nằm trong khung của nút thì cả cái nút mới là vật.
  const outer = targets.filter((b) => !targets.some((other) => isWithin(b, other)));
  const [first] = outer.toSorted((a, b) => distanceTo(a, at) - distanceTo(b, at));
  if (!first) return null;
  const away = distanceTo(first, at);
  if (away === 0 || away > sizes.reach) return null;
  const others = blobs.filter((b) => b !== first && !isWithin(b, first));
  const isClear = others.every((b) => (outer.includes(b) ? distanceTo(b, at) : b.near) > away * CLEAR.times + CLEAR.px);
  return isClear ? { x: first.x, y: first.y, width: first.width, height: first.height } : null;
}

/** Vật đang có viền (`shown`), và vật đang thấy mà chưa đủ lâu để đổi sang (`next`, từ lúc `since`). */
export interface Aim { shown: Rect | null; next: Rect | null; since: number }
export const NO_AIM: Aim = { shown: null, next: null, since: 0 };
/** Thấy vật khác liền chừng `switchMs` mới dời viền, không thấy gì liền chừng `dropMs` mới tắt. Lệch không quá `px` vẫn là vật cũ. */
const STEADY = { switchMs: 180, dropMs: 300, px: 4 };
const isSame = (a: Rect | null, b: Rect | null): boolean => a === b || (a !== null && b !== null && (['x', 'y', 'width', 'height'] as const).every((key) => Math.abs(a[key] - b[key]) <= STEADY.px));

/** Viền bám vật đang có. Ngón lúc nào cũng run vài px nên vật gần nhất đổi qua đổi lại liên tục, mà viền đổi theo từng khung hình thì nhìn như rung. */
export function stepAim({ shown, next, since }: Aim, seen: Rect | null, at: Point, t: number, reach: number): Aim {
  const isOnIt = shown !== null && seen === null && distanceTo(shown, at) <= ON_PX;
  if (isOnIt || isSame(shown, seen)) return { shown, next: shown, since: t };
  const from = isSame(next, seen) ? since : t;
  if (t - from >= (seen ? STEADY.switchMs : STEADY.dropMs)) return { shown: seen, next: seen, since: t };
  return { shown: shown && distanceTo(shown, at) <= reach ? shown : null, next: seen, since: from };
}
