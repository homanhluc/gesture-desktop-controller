// Quay kịch bản bàn tay ảo thành MJPEG để Chromium dùng làm camera giả.
import { createHand, play } from './hand.mjs';

const FPS = 30;
const FRAMES_PER_CHUNK = 30;

export async function run({ out, steps, width = 1280, height = 720 }, { save, log }) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const hand = await createHand(canvas);
  let chunk = [];
  let count = 0;
  const flush = async () => { if (chunk.length) await save(out, new Uint8Array(await new Blob(chunk).arrayBuffer())); chunk = []; };
  for (const _ of play(hand, steps, FPS)) {
    chunk.push(await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', 0.85); }));
    if (++count % FRAMES_PER_CHUNK === 0) await flush();
  }
  await flush();
  log(`${count} khung hình → ${out}`);
}
