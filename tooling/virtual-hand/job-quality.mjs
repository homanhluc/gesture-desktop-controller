// Cùng bàn tay ảo, đổi cỡ hình, khoảng cách và nhiễu của webcam: model rung bao nhiêu, lệch bao nhiêu, tốn bao lâu. Chạy bằng quality.mjs.
import { createHand, mixPose, POSES } from './hand.mjs';
import { createRecognizer } from './recognizer.mjs';

const FPS = 30;
const SETTLE = 15;
const PALM = [0, 5, 9, 13, 17];
const gaussian = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const NOISE = Float32Array.from({ length: 1 << 20 }, gaussian);
const quantile = (values, p) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))] ?? NaN;
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
const spread = (values) => { const m = mean(values); return Math.sqrt(mean(values.map((v) => (v - m) ** 2))); };

/** Hình như từ webcam: thêm nhiễu từng điểm ảnh rồi nén JPEG. */
async function shoot(canvas, sheet, sigma) {
  const context = sheet.getContext('2d', { willReadFrequently: true });
  context.drawImage(canvas, 0, 0);
  const image = context.getImageData(0, 0, sheet.width, sheet.height);
  let k = Math.floor(Math.random() * NOISE.length);
  for (let i = 0; i < image.data.length; i += 4) for (let c = 0; c < 3; c++) image.data[i + c] += NOISE[k++ & (NOISE.length - 1)] * sigma;
  context.putImageData(image, 0, 0);
  return createImageBitmap(await sheet.convertToBlob({ type: 'image/jpeg', quality: 0.8 }));
}

export async function run({ sizes, distances, noises, views, frames, out }, { save, log }) {
  const rows = [];
  let clock = 0;
  for (const [width, height] of sizes) {
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const hand = await createHand(canvas);
    const sheet = new OffscreenCanvas(width, height);
    const recognizer = await createRecognizer();
    for (const z of distances) for (const sigma of noises) {
      const [center, tip, gap, slip, ms, sides] = [[], [], [], [], [], []];
      let seen = 0;
      for (const view of views) for (const [pose, isMoving] of [['point', false], ['touchIndex', false], ['point', true]]) {
        clock += 5000;
        const kept = [];
        for (let n = 0; n < SETTLE + frames; n++) {
          const swing = isMoving ? 0.06 * Math.sin((2 * Math.PI * n) / FPS) : 0;
          hand.pose(mixPose(POSES[pose], POSES[pose], 0));
          hand.place({ ...view, z, x: view.x + swing });
          hand.render();
          const image = await shoot(canvas, sheet, sigma);
          const from = performance.now();
          const { landmarks: [points] } = recognizer.recognizeForVideo(image, (clock += 1000 / FPS));
          const took = performance.now() - from;
          image.close();
          if (n < SETTLE) continue;
          ms.push(took);
          if (!points) continue;
          seen++;
          const at = points.map((p) => ({ x: p.x * (width / height), y: p.y }));
          const palm = Math.hypot(at[0].x - at[9].x, at[0].y - at[9].y);
          const truth = hand.tip();
          sides.push((Math.max(...at.map((p) => p.x)) - Math.min(...at.map((p) => p.x))) * height, (Math.max(...at.map((p) => p.y)) - Math.min(...at.map((p) => p.y))) * height);
          kept.push({ palm, cx: mean(PALM.map((i) => at[i].x)), cy: mean(PALM.map((i) => at[i].y)), tx: at[8].x, ty: at[8].y, gap: Math.hypot(at[4].x - at[8].x, at[4].y - at[8].y), slip: Math.hypot((1 - points[8].x - truth.x) * (width / height), points[8].y - truth.y) });
        }
        if (kept.length < frames / 2) continue;
        const palm = mean(kept.map((f) => f.palm));
        if (isMoving) slip.push(...kept.map((f) => f.slip / palm));
        else {
          center.push(Math.hypot(spread(kept.map((f) => f.cx)), spread(kept.map((f) => f.cy))) / palm);
          tip.push(Math.hypot(spread(kept.map((f) => f.tx)), spread(kept.map((f) => f.ty))) / palm);
          gap.push(spread(kept.map((f) => f.gap)) / palm);
        }
      }
      const row = { size: `${width}×${height}`, z, sigma, box: Math.round(quantile(sides, 0.9)), seen: Math.round((100 * seen) / ms.length), center: 100 * mean(center), tip: 100 * mean(tip), gap: 100 * mean(gap), slip: 100 * mean(slip), p50: quantile(ms, 0.5), p95: quantile(ms, 0.95) };
      rows.push(row);
      const show = (v, digits = 2) => v.toFixed(digits).padStart(6);
      log(`${row.size.padEnd(10)} z ${String(z).padStart(5)} nhiễu ${String(sigma).padStart(2)} | tay rộng ${String(row.box).padStart(4)} px | thấy tay ${String(row.seen).padStart(3)}% | rung, % lòng bàn tay: tâm ${show(row.center)} đầu ngón ${show(row.tip)} khe chạm ${show(row.gap)} | lệch lúc vẫy ${show(row.slip)} | model ${show(row.p50, 1)} ${show(row.p95, 1)} ms`);
    }
    recognizer.close();
  }
  await save(out, new TextEncoder().encode(JSON.stringify(rows)));
}
