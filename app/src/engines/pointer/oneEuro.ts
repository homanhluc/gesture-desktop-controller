import type { Point } from '../../shared/geometry';

/** Bộ lọc One Euro: mượt khi tay đứng yên, bám sát khi tay di nhanh. */
export interface OneEuroState { value: Point; raw: Point; speed: Point }

const DERIVATIVE_CUTOFF_HZ = 3;
const alpha = (cutoffHz: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * cutoffHz * dt));
const mix = (a: number, from: number, to: number) => from + a * (to - from);

/** `unit` là đơn vị đo tốc độ (một lòng bàn tay), để tay gần hay xa camera đều được lọc như nhau. */
export function oneEuro(state: OneEuroState | null, raw: Point, unit: Point, dt: number, minCutoffHz: number, beta: number): OneEuroState {
  if (!state) return { value: raw, raw, speed: { x: 0, y: 0 } };
  const ad = alpha(DERIVATIVE_CUTOFF_HZ, dt);
  const speed = { x: mix(ad, state.speed.x, (raw.x - state.raw.x) / unit.x / dt), y: mix(ad, state.speed.y, (raw.y - state.raw.y) / unit.y / dt) };
  const a = alpha(minCutoffHz + beta * Math.hypot(speed.x, speed.y), dt);
  return { value: { x: mix(a, state.value.x, raw.x), y: mix(a, state.value.y, raw.y) }, raw, speed };
}
