// Quay kịch bản bàn tay ảo thành MJPEG để Chromium dùng làm camera giả.
import { createHand, mixPose, POSES } from './hand.mjs';

const FPS = 30;
const FRAMES_PER_CHUNK = 30;
const ease = (k) => k * k * (3 - 2 * k);

/** steps: [{ pose, x, y, ms }]; x, y là vị trí cổ tay theo góc nhìn người dùng; pose null là không có tay. */
export async function run({ out, steps, width = 1280, height = 720 }, { save, log }) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const hand = await createHand(canvas);
  let from = { pose: null, x: 0.5, y: 0.5 };
  let chunk = [];
  let count = 0;
  const flush = async () => { if (chunk.length) await save(out, new Uint8Array(await new Blob(chunk).arrayBuffer())); chunk = []; };
  for (const step of steps) {
    const to = { ...from, ...step };
    const frames = Math.max(1, Math.round((step.ms / 1000) * FPS));
    for (let i = 1; i <= frames; i++) {
      const k = ease(i / frames);
      const start = from.pose ?? to.pose;
      if (!to.pose) hand.place({ x: 5, y: 5 });
      else {
        hand.pose(mixPose(POSES[start], POSES[to.pose], k));
        hand.place({ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k });
      }
      hand.render();
      chunk.push(await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', 0.85); }));
      if (++count % FRAMES_PER_CHUNK === 0) await flush();
    }
    from = to;
  }
  await flush();
  log(`${count} khung hình → ${out}`);
}
