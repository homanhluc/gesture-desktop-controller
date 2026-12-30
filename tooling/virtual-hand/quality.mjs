// Cỡ hình của webcam có làm model bám tay tốt hơn không: node tooling/virtual-hand/quality.mjs. Mất vài phút và dùng GPU, lúc app đang tắt.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { runJob } from './launch.mjs';

const OUT = join(import.meta.dirname, '../results');
mkdirSync(OUT, { recursive: true });
runJob({
  type: 'job-quality', out: join(OUT, 'quality.json'), frames: 30,
  sizes: [[640, 360], [1280, 720], [1920, 1080]],
  /** Gần như lúc dùng, xa gấp rưỡi, xa gấp ba. */
  distances: [0, -0.35, -1.3],
  noises: [5, 14],
  views: [{ x: 0.5, y: 0.75, yaw: 0, pitch: 0, roll: 0 }, { x: 0.4, y: 0.7, yaw: 14, pitch: -8, roll: 8 }, { x: 0.6, y: 0.72, yaw: -14, pitch: 8, roll: -8 }],
});
