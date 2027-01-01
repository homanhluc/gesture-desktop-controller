import type { Action } from '../../shared/actions';
import type { Point } from '../../shared/geometry';
import { SLOT_DEGREES, SLOTS, slotAngle, type Mode } from '../../shared/wheel';
import { iconOf, type Icon } from './icons';
import { chance, onCircle } from './ink';

/** Vòng chọn nhanh vẽ trên khung vuông cạnh chừng này, dùng chung cho lớp phủ và chỗ sửa trong cửa sổ chính. */
export const BOX = 640;
export const CENTER = BOX / 2;
export const RING = { inner: 126, outer: 290 };
export const HUB = 120;
/** Góc đặt bút: đầu ô thứ nhất, từ đó đi hết một vòng theo chiều kim đồng hồ. */
export const START_DEGREES = slotAngle(0) - SLOT_DEGREES / 2;
/** Khe giữa hai ô rộng đều từ trong ra ngoài. */
const GAP = 9;

const point = ({ x, y }: Point) => `${x.toFixed(1)} ${y.toFixed(1)}`;

/** Đường viền một ô của vòng, có thể nới ra ngoài hay thu vào trong. */
export function sectorPath(slot: number, { inner, outer }: { inner: number; outer: number } = RING): string {
  const [from, to] = [slotAngle(slot) - SLOT_DEGREES / 2, slotAngle(slot) + SLOT_DEGREES / 2];
  const edge = (radius: number) => (Math.asin(GAP / 2 / radius) * 180) / Math.PI;
  const at = (radius: number, degrees: number) => point(onCircle(CENTER, radius, degrees));
  return `M${at(inner, from + edge(inner))}L${at(outer, from + edge(outer))}A${outer} ${outer} 0 0 1 ${at(outer, to - edge(outer))}L${at(inner, to - edge(inner))}A${inner} ${inner} 0 0 0 ${at(inner, from + edge(inner))}Z`;
}

/** Cung tròn dọc theo một ô, chừa `inset` độ ở mỗi đầu. */
export function arcPath(slot: number, radius: number, inset: number): string {
  const [from, to] = [slotAngle(slot) - SLOT_DEGREES / 2 + inset, slotAngle(slot) + SLOT_DEGREES / 2 - inset];
  return `M${point(onCircle(CENTER, radius, from))}A${radius} ${radius} 0 0 1 ${point(onCircle(CENTER, radius, to))}`;
}

/** Hình ở trên, tên ở dưới, mà ô phía trên hẹp dần xuống còn ô phía dưới bị cung ngoài vát góc: nhích lên một chút thì cả hai loại ô đều thoáng. Hai ô ngang thì cung ngoài vát hai góc, nên nhích vào trong. */
const NUDGE = { up: 8, inward: 1.5 };
/** Chỗ đặt hình và tên việc của một ô. */
export function labelSpot(slot: number): Point {
  const middle = (RING.inner + RING.outer) / 2;
  const { x, y } = onCircle(CENTER, middle, slotAngle(slot));
  return Math.abs(y - CENTER) < 1 ? onCircle(CENTER, middle - NUDGE.inward, slotAngle(slot)) : { x, y: y - NUDGE.up };
}

/** Tổ hợp phím dài thì xuống dòng sau dấu cộng, không đứt giữa tên phím. */
export const slotName = (name: string): string => name.replaceAll('+', '+\u200b');
/** Tổ hợp từ bốn phím cần tới ba dòng chữ, nên lấy luôn chỗ của hình. */
export const slotIcon = (job: Action | Mode): Icon | null => (typeof job !== 'string' && 'keys' in job && job.keys.length > 3 ? null : iconOf(job));

/** Hình một ô dưới dạng `clip-path`, để chỗ bấm của nút đúng bằng cả ô. */
export function cellPolygon(slot: number): string {
  const steps = Array.from({ length: SLOT_DEGREES / 5 + 1 }, (_, i) => slotAngle(slot) - SLOT_DEGREES / 2 + i * 5);
  const corners = [...steps.map((degrees) => onCircle(50, (RING.outer / BOX) * 100, degrees)), ...steps.toReversed().map((degrees) => onCircle(50, (RING.inner / BOX) * 100, degrees))];
  return `polygon(${corners.map(({ x, y }) => `${x.toFixed(2)}% ${y.toFixed(2)}%`).join(',')})`;
}

/** Một sợi lông bút chạy hết vòng ở một bán kính. Sợi gần mép chóng hết mực nên đứt quãng. */
interface Hair { radius: number; width: number; color: string; starts: number; ends: number; dash: readonly number[] }

const PAPER_MARGIN = 12;
/** Các sợi mực đặt bút và nhấc bút so le nhau trong chừng này độ, nên hai đầu vệt tưa ra. */
const RAGGED = 19;
/** Giấy phải trải trước đầu bút. Trải sau thì nó đè lên mực của khung hình trước. */
const PAPER_LEAD = (RAGGED * 1.35) / 360;
/** Sợi nằm trong chừng này tính từ mép vệt thì bắt đầu đứt quãng. */
const DRY = 16;

interface Bundle { hairs: number; inner: number; outer: number; colors: readonly string[]; lag: number; seed: number }
/** Bó lông trải đều từ mép trong ra mép ngoài của vệt. */
const bundle = ({ hairs, inner, outer, colors, lag, seed }: Bundle): Hair[] => Array.from({ length: hairs }, (_, n) => {
  const radius = inner + ((outer - inner) * n) / (hairs - 1);
  const dryness = Math.max(0, 1 - Math.min(radius - inner, outer - radius) / DRY);
  const luck = (salt: number) => chance(n + seed + salt);
  const inked = 60 + luck(11) * 150 * (1.25 - dryness);
  return {
    radius, color: colors[Math.floor(luck(41) * colors.length)]!, width: ((outer - inner) / hairs) * (1.9 - dryness * 0.8),
    starts: lag * luck(3) * (0.35 + dryness), ends: lag * luck(29) * (0.2 + dryness * 1.6),
    dash: dryness > luck(71) * 0.9 ? [inked, 5 + dryness * luck(5) * 46, inked * 0.45, 3 + luck(17) * 20 * dryness] : [],
  };
});
/** Giấy lót dưới vệt mực, rộng hơn một chút và hiện ra ở khe giữa các ô: trên màn hình tối, vòng và từng ô vẫn tách bạch. */
const PAPER = bundle({ hairs: 70, inner: RING.inner - PAPER_MARGIN, outer: RING.outer + PAPER_MARGIN, colors: ['#f6f6f2'], lag: 0, seed: 0 });
const INK = bundle({ hairs: 92, inner: RING.inner, outer: RING.outer, colors: ['#1b1b1a', '#1b1b1a', '#222220', '#2c2c2a'], lag: RAGGED, seed: 200 });

export interface Brush {
  /** Kéo bút tới phần `share` của vòng, 0..1. Chỉ vẽ thêm phần chưa vẽ. */
  paint(share: number): void;
}

export function createBrush(canvas: HTMLCanvasElement): Brush {
  const size = Math.round(canvas.clientWidth * devicePixelRatio);
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.scale(size / BOX, size / BOX);
  const cells = new Path2D();
  for (const slot of SLOTS) cells.addPath(new Path2D(sectorPath(slot, { inner: RING.inner - 2, outer: RING.outer + 2 })));
  let painted = 0;
  const stroke = (hairs: readonly Hair[], from: number, to: number) => {
    for (const { radius, width, color, starts, ends, dash } of hairs) {
      const at = (share: number) => starts + (360 - starts - ends) * share;
      const angle = (share: number) => ((START_DEGREES + at(share)) * Math.PI) / 180;
      g.strokeStyle = color;
      g.lineWidth = width;
      g.setLineDash([...dash]);
      g.lineDashOffset = (radius * (at(from) - starts) * Math.PI) / 180;
      g.beginPath();
      g.arc(CENTER, CENTER, radius, angle(from), angle(to));
      g.stroke();
    }
  };
  const laid = (share: number) => (share === 0 ? 0 : Math.min(1, share + PAPER_LEAD));
  return {
    paint(share) {
      if (share <= painted) return;
      if (laid(share) > laid(painted)) stroke(PAPER, laid(painted), laid(share));
      g.save();
      g.clip(cells);
      stroke(INK, painted, share);
      g.restore();
      painted = share;
    },
  };
}
