import type { Point, Rect } from '../../shared/geometry';

/** Hình một màn hình. `stride` là số byte của một hàng, `step` là số byte của một điểm ảnh: hình màu thì chỉ đọc một kênh. */
export interface Picture { data: Uint8Array; width: number; height: number; stride: number; step: number }
/** Một thứ nhìn thấy trên màn: nút, ô nhập, hình nhỏ, hay một cụm chữ cùng màu. */
export interface Seen extends Rect {
  /** Mảng màu khép kín, tức là có khung hay nền riêng. */
  isButton: boolean;
  /** Chạm mép vùng đang xét: còn kéo dài ra ngoài nên không biết to bao nhiêu. */
  isCut: boolean;
}

/** Theo điểm ảnh của màn cao 1080. Màn nét gấp đôi thì nút cũng to gấp đôi, nên lúc dùng nhân với `unitOf`. */
export const LARGEST = { text: 220, button: 480, height: 65 };
const SMALLEST = { width: 6, height: 5, button: 12 };
/** Nhìn quanh con trỏ: cụm chữ to nhất nằm ngay ngoài tầm với vẫn phải thấy trọn. shortcut: nút rộng hơn thế chỉ thấy trọn khi con trỏ ở khoảng giữa nút; nhìn rộng gấp đôi để sửa thì tốn gấp đôi mà trên 10 trang thật chỉ thêm 0,2% chỗ có viền. */
const VIEW = { width: LARGEST.text + 40, height: LARGEST.height + 40 };
/** Hai điểm ảnh cạnh nhau chênh không quá chừng này (trên 255) là cùng một mảng màu. */
const SAME = 4;
/** Nút thì phần lớn khung của nó là màu nền của nút. Hình nhỏ thì ít hơn. */
const SOLID = { button: 0.6, shape: 0.3, px: 60 };
/** Các nét cách nhau bao nhiêu lần cỡ chữ thì còn là một từ, một cụm từ; đậm nhạt khác nhau quá `ink` là chữ khác màu, như link nằm giữa câu. */
const TEXT = { letter: 0.22, word: 0.55, ink: 40, mark: 0.3, px: 2 };
/** Ba chấm hay ba gạch xếp chồng. */
const STACK = { width: 26, height: 6, gap: 7 };

export const unitOf = ({ width, height }: Pick<Rect, 'width' | 'height'>): number => Math.min(width, height) / 1080;

/** Khung bao, tính cả hai đầu. `low`, `high` là chỗ tối nhất và sáng nhất, `filled` là số điểm nằm trong mảng đặc. */
interface Mark { left: number; right: number; top: number; bottom: number; low: number; high: number; filled: number }
const widthOf = (m: Mark): number => m.right - m.left + 1;
const heightOf = (m: Mark): number => m.bottom - m.top + 1;
const both = (a: Mark, b: Mark): Mark => ({ left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom), low: Math.min(a.low, b.low), high: Math.max(a.high, b.high), filled: a.filled + b.filled });
const isWithin = (a: Mark, b: Mark, by = 0): boolean => a.left >= b.left - by && a.right <= b.right + by && a.top >= b.top - by && a.bottom <= b.bottom + by;

/** Gom nhóm: mỗi số chỉ tới một số khác cùng nhóm, số chỉ tới chính nó là đầu nhóm. */
function rootOf(up: number[], i: number): number {
  let at = i;
  while (up[at] !== at) at = up[at] = up[up[at]!]!;
  return at;
}
function unite(up: number[], a: number, b: number): void {
  const [p, q] = [rootOf(up, a), rootOf(up, b)];
  up[Math.max(p, q)] = Math.min(p, q);
}

/** Chép vùng cần xem. Chỗ app tự vẽ thì lấp bằng điểm sạch gần nhất: để nguyên thì viền của app biến chữ bên trong thành một cái khung. */
function shadesIn({ data, stride, step }: Picture, { x, y, width, height }: Rect, own: readonly Rect[]): Uint8Array {
  const shades = new Uint8Array(width * height);
  for (let row = 0, to = 0; row < height; row++) for (let at = (y + row) * stride + x * step, end = to + width; to < end; at += step) shades[to++] = data[at]!;
  const hidden = new Uint8Array(shades.length);
  for (const r of own) for (let row = Math.max(0, Math.floor(r.y) - y); row < Math.min(height, Math.ceil(r.y + r.height) - y); row++) hidden.fill(1, row * width + Math.min(width, Math.max(0, Math.floor(r.x) - x)), row * width + Math.min(width, Math.max(0, Math.ceil(r.x + r.width) - x)));
  const clean = own.length > 0 ? Uint8Array.from(shades) : shades;
  for (let i = hidden.indexOf(1); i >= 0; i = hidden.indexOf(1, i + 1)) {
    const [col, row] = [i % width, Math.floor(i / width)];
    for (let by = 1; by < width; by++) {
      const near = [row >= by ? i - by * width : -1, row + by < height ? i + by * width : -1, col >= by ? i - by : -1, col + by < width ? i + by : -1].find((n) => n >= 0 && !hidden[n]);
      if (near === undefined) continue;
      clean[i] = shades[near]!;
      break;
    }
  }
  return clean;
}

/** Mảng nào là nền (`PAPER`), nút (`BUTTON`), mảng đặc trong một hình (`FILL`), còn lại là nét. */
const [INK, FILL, PAPER, BUTTON] = [0, 1, 2, 3];

/** Chia vùng thành các mảng cùng màu. `ids` là số hiệu mảng của từng điểm, cũng là chỗ của mảng đó trong `flats`. */
function flatsIn(shades: Uint8Array, width: number, height: number): { ids: Int32Array; flats: (Mark | undefined)[] } {
  const ids = new Int32Array(shades.length);
  const up: number[] = [];
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) {
    const shade = shades[i]!;
    const isLeft = x > 0 && Math.abs(shade - shades[i - 1]!) <= SAME;
    const isAbove = y > 0 && Math.abs(shade - shades[i - width]!) <= SAME;
    if (!isLeft && !isAbove) up.push(ids[i] = up.length);
    else ids[i] = ids[isLeft ? i - 1 : i - width]!;
    if (isLeft && isAbove && ids[i - width] !== ids[i]) unite(up, ids[i]!, ids[i - width]!);
  }
  // Đầu nhóm luôn là số nhỏ nhất, nên đi từ đầu một lượt là mọi số chỉ thẳng tới đầu nhóm.
  for (let id = 0; id < up.length; id++) up[id] = up[up[id]!]!;
  const flats = Array.from<Mark | undefined>({ length: up.length });
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) {
    const id = ids[i] = up[ids[i]!]!;
    const flat = flats[id];
    if (!flat) { flats[id] = { left: x, right: x, top: y, bottom: y, low: shades[i]!, high: shades[i]!, filled: 1 }; continue; }
    if (x < flat.left) flat.left = x; else if (x > flat.right) flat.right = x;
    flat.bottom = y;
    flat.filled++;
  }
  return { ids, flats };
}

const isCutIn = (m: Mark, width: number, height: number): boolean => m.left === 0 || m.top === 0 || m.right === width - 1 || m.bottom === height - 1;
function kindOf(flat: Mark, isCut: boolean, unit: number): number {
  const [w, h] = [widthOf(flat), heightOf(flat)];
  if (!isCut && h <= LARGEST.height * unit && w <= LARGEST.button * unit && Math.min(w, h) >= SMALLEST.button * unit && flat.filled >= SOLID.button * w * h) return BUTTON;
  if (w > LARGEST.text * unit || h > LARGEST.height * unit || (isCut && flat.filled > SOLID.px * unit ** 2)) return PAPER;
  return flat.filled >= SOLID.px * unit ** 2 ? FILL : INK;
}

/** Những điểm không thuộc nền mà chạm nhau thì là một mảnh: một chữ cái, một biểu tượng, một tấm hình. */
function piecesIn(shades: Uint8Array, ids: Int32Array, kinds: Uint8Array, width: number, height: number): Mark[] {
  const up: number[] = [];
  const runs: Mark[] = [];
  let above: number[] = [];
  for (let y = 0, i = 0; y < height; y++) {
    const row: number[] = [];
    for (let x = 0, run: Mark | null = null; x < width; x++, i++) {
      const kind = kinds[ids[i]!]!;
      if (kind >= PAPER) { run = null; continue; }
      const shade = shades[i]!;
      if (!run) { run = { left: x, right: x, top: y, bottom: y, low: shade, high: shade, filled: 0 }; row.push(up.length); up.push(up.length); runs.push(run); }
      run.right = x;
      run.low = Math.min(run.low, shade);
      run.high = Math.max(run.high, shade);
      run.filled += kind === FILL ? 1 : 0;
    }
    for (let a = 0, b = 0; a < above.length && b < row.length;) {
      const [over, run] = [runs[above[a]!]!, runs[row[b]!]!];
      if (over.right >= run.left - 1 && run.right >= over.left - 1) unite(up, above[a]!, row[b]!);
      if (over.right < run.right) a++; else b++;
    }
    above = row;
  }
  return merged(runs, up);
}
function merged(list: readonly Mark[], up: number[]): Mark[] {
  const found = new Map<number, Mark>();
  for (const [i, mark] of list.entries()) { const root = rootOf(up, i); const was = found.get(root); found.set(root, was ? both(was, mark) : mark); }
  return [...found.values()];
}

/** Gom những thứ mà `isOne` bảo là một. Xếp theo mép trái nên mỗi thứ chỉ phải so với vài thứ ở ngay bên cạnh. */
function grouped(list: readonly Mark[], farthest: number, isOne: (a: Mark, b: Mark) => boolean): Mark[] {
  const sorted = list.toSorted((a, b) => a.left - b.left);
  const up = sorted.map((_, i) => i);
  const widest = Math.max(0, ...sorted.map(widthOf));
  for (let j = 0, first = 0; j < sorted.length; j++) {
    const b = sorted[j]!;
    while (sorted[first]!.left + widest + farthest < b.left) first++;
    for (let i = first; i < j; i++) if (b.left - sorted[i]!.right <= farthest && isOne(sorted[i]!, b)) unite(up, i, j);
  }
  return merged(sorted, up);
}

/** Từ các mảnh ra từng cụm chữ. Nối mảnh gốc với mảnh gốc, không theo khung đã gộp, để dòng này không kéo dòng kia dính vào. */
function phrasesIn(pieces: readonly Mark[], unit: number): Mark[] {
  const px = TEXT.px * unit;
  const facts = (a: Mark, b: Mark) => {
    const [small, large] = heightOf(a) < heightOf(b) ? [a, b] : [b, a];
    const shared = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) + 1;
    return { small, large, size: heightOf(large), shared, gap: Math.max(a.left, b.left) - Math.min(a.right, b.right) - 1, isLine: shared >= 0.4 * heightOf(small), isAlike: heightOf(large) < 2.6 * heightOf(small) };
  };
  const words = grouped(pieces, LARGEST.height * unit * TEXT.letter, (a, b) => {
    const { small, large, size, shared, gap, isLine, isAlike } = facts(a, b);
    const isTiny = heightOf(small) < size / 2 && widthOf(small) <= 1.2 * size;
    // Dấu thanh, dấu mũ, chấm của chữ i nằm ngay trên chữ; dấu nặng nằm ngay dưới.
    if (isTiny) return gap < 1 && -shared <= Math.max(1, (small.top < large.top ? TEXT.mark : TEXT.mark * 0.7) * size);
    return isLine && isAlike && gap <= Math.max(px, TEXT.letter * size);
  });
  return grouped(words, LARGEST.height * unit * TEXT.word, (a, b) => {
    const { small, size, shared, gap, isLine, isAlike } = facts(a, b);
    if (widthOf(a) <= STACK.width * unit && Math.abs(a.left - b.left) <= px && Math.abs(a.right - b.right) <= px && heightOf(small) <= STACK.height * unit && -shared <= STACK.gap * unit) return true;
    return isLine && isAlike && gap <= Math.max(px, TEXT.word * size) && Math.abs(a.low - b.low) <= TEXT.ink && Math.abs(a.high - b.high) <= TEXT.ink;
  });
}

/** Mọi thứ nhìn thấy quanh điểm `at`. `own` là những gì app đang tự vẽ lên màn. */
export function objectsAround(picture: Picture, at: Point, own: readonly Rect[] = []): Seen[] {
  const unit = unitOf(picture);
  const [wide, tall] = [Math.ceil(VIEW.width * unit), Math.ceil(VIEW.height * unit)];
  const [x, y] = [Math.max(0, Math.round(at.x) - wide), Math.max(0, Math.round(at.y) - tall)];
  const [width, height] = [Math.min(picture.width, Math.round(at.x) + wide) - x, Math.min(picture.height, Math.round(at.y) + tall) - y];
  if (width < 2 || height < 2) return [];
  const shades = shadesIn(picture, { x, y, width, height }, own);
  const { ids, flats } = flatsIn(shades, width, height);
  const kinds = Uint8Array.from(flats, (flat) => (flat ? kindOf(flat, isCutIn(flat, width, height), unit) : INK));
  const framed = flats.filter((_flat, id): _flat is Mark => kinds[id] === BUTTON);
  const buttons = framed.filter((b) => !framed.some((other) => other !== b && isWithin(b, other)));
  // Chữ bên trong và đường viền bao quanh một nút là của chính nút đó.
  const loose = piecesIn(shades, ids, kinds, width, height).filter((m) => !buttons.some((b) => isWithin(m, b, TEXT.px * unit) || (isWithin(b, m) && b.filled > (widthOf(m) * heightOf(m)) / 2)));
  const isShape = (m: Mark): boolean => m.filled >= Math.max(2 * SOLID.px * unit ** 2, SOLID.shape * widthOf(m) * heightOf(m));
  const others = [...loose.filter(isShape), ...phrasesIn(loose.filter((m) => !isShape(m)), unit)].filter((m) => widthOf(m) >= SMALLEST.width * unit && heightOf(m) >= SMALLEST.height * unit);
  const seen = (m: Mark, isButton: boolean): Seen => ({ x: x + m.left, y: y + m.top, width: widthOf(m), height: heightOf(m), isButton, isCut: isCutIn(m, width, height) });
  return [...buttons.map((m) => seen(m, true)), ...others.map((m) => seen(m, false))];
}
