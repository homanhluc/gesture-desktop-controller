import type { Point } from '../../shared/geometry';

/** Số cố định trong [0, 1) cho nét thứ `n`, để hình lần nào cũng như nhau. */
export const chance = (n: number): number => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };

/** Điểm trên vòng tròn quanh `center`: 0° là bên phải, đi theo chiều kim đồng hồ. */
export const onCircle = (center: number, radius: number, degrees: number): Point => {
  const angle = (degrees * Math.PI) / 180;
  return { x: center + radius * Math.cos(angle), y: center + radius * Math.sin(angle) };
};
