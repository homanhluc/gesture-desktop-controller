import { chance, onCircle } from './ink';

/** Vòng bút lông của logo, vẽ như bút thật: nhiều sợi lông đi cùng một đường, sợi nào hết mực trước thì đứt trước. */
const BRISTLES = 46;
const CENTER = 200;
const RING = { inner: 136, outer: 186 };
/** Góc đặt bút và góc nhấc bút, tính bằng độ, đi theo chiều kim đồng hồ. */
const SWEEP = { from: 128, to: 398 };

const spot = (radius: number, degrees: number) => { const { x, y } = onCircle(CENTER, radius, degrees); return `${x.toFixed(1)} ${y.toFixed(1)}`; };
function arc(from: number, to: number, [r1, r2]: readonly [number, number]): string {
  // Bán kính thu dần nên phải nối nhiều cung ngắn.
  const steps = Math.ceil((to - from) / 12);
  return Array.from({ length: steps + 1 }, (_, i) => { const k = i / steps; const r = r1 + (r2 - r1) * k; return i === 0 ? `M${spot(r, from)}` : `A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${spot(r, from + (to - from) * k)}`; }).join('');
}

const HAIRS = Array.from({ length: BRISTLES }, (_, n) => {
  const across = n / (BRISTLES - 1);
  // Bút ấn mạnh lúc đầu rồi nhấc dần: vệt thon lại về phía mép ngoài.
  const radius = RING.inner + (RING.outer - RING.inner) * across;
  const lifted = RING.outer - (RING.outer - radius) * 0.34;
  // Sợi ở giữa vệt giữ mực lâu nhất.
  const ink = 1 - Math.abs(across - 0.62) * 1.3;
  const [from, to] = [SWEEP.from - chance(n) * 14, SWEEP.from + (SWEEP.to - SWEEP.from) * Math.min(1, 0.42 + ink * 0.5 + chance(n + 99) * 0.2)];
  return { d: arc(from, to, [radius, lifted]), width: 1.2 + chance(n + 50) * 2.2, opacity: 0.72 + chance(n + 7) * 0.28 };
});

export const Brush = () => (
  <svg className="brush" viewBox="0 0 400 400" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
    {HAIRS.map(({ d, width, opacity }) => <path key={d} d={d} strokeWidth={width} opacity={opacity} />)}
  </svg>
);
