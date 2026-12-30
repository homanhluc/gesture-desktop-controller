import type { Calibration } from '../shared/config';
import { boundingBox, distance, type Point, type Rect } from '../shared/geometry';
import { usable, type Display } from './topology';

export interface CalibrationSample {
  /** Điểm điều khiển trong khung hình đã lật gương. */
  control: Point;
  palm: Point;
  /** Mục tiêu trên desktop, theo pixel vật lý. */
  target: Point;
}
export type CalibrationProblem = 'calibration.tooFew' | 'calibration.tooSmall' | 'calibration.inaccurate';
export type CalibrationFit = { ok: true; matrix: number[]; gain: number; error: number } | { ok: false; problem: CalibrationProblem };

/** Mục tiêu nằm lùi vào trong màn hình: chỉ đúng mép thì tay phải với ra rìa khung hình, nơi model hay mất tay. */
const INSET = 0.12;
const MIN_SAMPLES = 4;
/** Tay phải đi ít nhất chừng này (theo lòng bàn tay) giữa các mục tiêu, nếu không thì rung tay cũng thành di chuyển lớn. */
const MIN_SPREAD_PALMS = 0.5;
/** Sai số trung bình tối đa, theo đường chéo vùng điều khiển. */
const MAX_ERROR = 0.12;

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const median = (values: readonly number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** Bốn góc và tâm của một màn. Nhiều màn thì lấy điểm xa nhất về bốn phía của cả desktop, luôn nằm trong một màn thật. */
export function calibrationTargets(displays: readonly Display[]): Point[] {
  const inner = usable(displays).map((d) => inset(d.pixels));
  if (inner.length === 0) return [];
  const box = boundingBox(inner);
  const corners = inner.flatMap((r) => [{ x: r.x, y: r.y }, { x: r.x + r.width, y: r.y }, { x: r.x + r.width, y: r.y + r.height }, { x: r.x, y: r.y + r.height }]);
  const wanted = [{ x: box.x, y: box.y }, { x: box.x + box.width, y: box.y }, { x: box.x + box.width, y: box.y + box.height }, { x: box.x, y: box.y + box.height }];
  const closest = (p: Point, from: readonly Point[]) => [...from].sort((a, b) => distance(a, p) - distance(b, p))[0]!;
  const middles = inner.map((r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 }));
  return [...wanted.map((p) => closest(p, corners)), closest({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, middles)];
}

const inset = (r: Rect): Rect => ({ x: r.x + r.width * INSET, y: r.y + r.height * INSET, width: r.width * (1 - 2 * INSET), height: r.height * (1 - 2 * INSET) });

/** Nghiệm bình phương tối thiểu của a·x + b·y + c = v, tính quanh trọng tâm cho ổn định. */
function fitAxis(points: readonly Point[], values: readonly number[]): [number, number, number] | null {
  const [mx, my, mv] = [mean(points.map((p) => p.x)), mean(points.map((p) => p.y)), mean(values)];
  const sum = (f: (p: Point, i: number) => number) => points.reduce((s, p, i) => s + f(p, i), 0);
  const xx = sum((p) => (p.x - mx) ** 2);
  const yy = sum((p) => (p.y - my) ** 2);
  const xy = sum((p) => (p.x - mx) * (p.y - my));
  const xv = sum((p, i) => (p.x - mx) * (values[i]! - mv));
  const yv = sum((p, i) => (p.y - my) * (values[i]! - mv));
  const determinant = xx * yy - xy * xy;
  // Các điểm gần như thẳng hàng: không suy ra được trục còn lại.
  if (determinant < 0.02 * xx * yy || xx === 0 || yy === 0) return null;
  const a = (xv * yy - yv * xy) / determinant;
  const b = (yv * xx - xv * xy) / determinant;
  return [a, b, mv - a * mx - b * my];
}

/**
 * Tìm phép affine từ vị trí tay sang desktop. Affine bù được góc đặt camera nghiêng, lệch, và cả camera bị lật gương.
 * Kèm hệ số cho chế độ tương đối: số pixel ứng với một lòng bàn tay.
 */
export function fitCalibration(samples: readonly CalibrationSample[], region: readonly Display[]): CalibrationFit {
  if (samples.length < MIN_SAMPLES) return { ok: false, problem: 'calibration.tooFew' };
  const palm = { x: mean(samples.map((s) => s.palm.x)), y: mean(samples.map((s) => s.palm.y)) };
  const spread = (axis: 'x' | 'y') => (Math.max(...samples.map((s) => s.control[axis])) - Math.min(...samples.map((s) => s.control[axis]))) / palm[axis];
  if (spread('x') < MIN_SPREAD_PALMS || spread('y') < MIN_SPREAD_PALMS) return { ok: false, problem: 'calibration.tooSmall' };

  const box = boundingBox(usable(region).map((d) => d.pixels));
  const controls = samples.map((s) => s.control);
  const u = fitAxis(controls, samples.map((s) => (s.target.x - box.x) / (box.width - 1)));
  const v = fitAxis(controls, samples.map((s) => (s.target.y - box.y) / (box.height - 1)));
  if (!u || !v) return { ok: false, problem: 'calibration.tooSmall' };

  const predict = (p: Point): Point => ({ x: box.x + (u[0] * p.x + u[1] * p.y + u[2]) * (box.width - 1), y: box.y + (v[0] * p.x + v[1] * p.y + v[2]) * (box.height - 1) });
  const error = Math.sqrt(mean(samples.map((s) => distance(predict(s.control), s.target) ** 2)));
  if (error > MAX_ERROR * Math.hypot(box.width, box.height)) return { ok: false, problem: 'calibration.inaccurate' };

  const ratios = samples.flatMap((a, i) => samples.slice(i + 1).map((b) => distance(a.target, b.target) / Math.hypot((a.control.x - b.control.x) / palm.x, (a.control.y - b.control.y) / palm.y)));
  return { ok: true, matrix: [...u, ...v], gain: median(ratios), error };
}

export interface Dwell {
  since: number;
  points: readonly { control: Point; palm: Point }[];
  /** Đã ghi xong mục tiêu này: phải rời đi rồi mới tính mục tiêu kế tiếp. */
  isDone: boolean;
}

const DWELL_MS = 900;
const DWELL_PALMS = 0.18;
const LEAVE_PALMS = 0.3;
export const initialDwell = (): Dwell => ({ since: 0, points: [], isDone: false });

/** Giữ ngón trỏ yên khoảng một giây trên mục tiêu để ghi mẫu; không cần chạm chuột hay chụm ngón làm lệch tay. */
export function stepDwell(state: Dwell, input: { control: Point; palm: Point } | null, t: number): { state: Dwell; progress: number; sample: { control: Point; palm: Point } | null } {
  if (!input) return { state: { ...initialDwell(), isDone: state.isDone, points: state.isDone ? state.points : [] }, progress: 0, sample: null };
  const anchor = state.points[0];
  const offset = anchor ? Math.hypot((input.control.x - anchor.control.x) / input.palm.x, (input.control.y - anchor.control.y) / input.palm.y) : Infinity;
  if (state.isDone) return { state: offset > LEAVE_PALMS ? { since: t, points: [input], isDone: false } : state, progress: 0, sample: null };
  if (offset > DWELL_PALMS) return { state: { since: t, points: [input], isDone: false }, progress: 0, sample: null };
  const points = [...state.points, input];
  const progress = Math.min(1, (t - state.since) / DWELL_MS);
  if (progress < 1) return { state: { ...state, points }, progress, sample: null };
  const middle = (axis: 'x' | 'y') => median(points.map((p) => p.control[axis]));
  return { state: { ...state, points: [{ control: { x: middle('x'), y: middle('y') }, palm: input.palm }], isDone: true }, progress: 1, sample: { control: { x: middle('x'), y: middle('y') }, palm: input.palm } };
}

export type CalibrationStatus = 'none' | 'valid' | 'layoutChanged' | 'cameraChanged';

/** Hiệu chỉnh đã lưu có còn dùng được với camera và bố cục màn hình hiện tại không. */
export function calibrationStatus(calibrations: readonly Calibration[], scope: string, cameraId: string, layout: string): CalibrationStatus {
  const saved = calibrations.filter((c) => c.scope === scope);
  if (saved.length === 0) return 'none';
  if (saved.some((c) => c.cameraId === cameraId && c.layout === layout)) return 'valid';
  return saved.some((c) => c.layout === layout) ? 'cameraChanged' : 'layoutChanged';
}
