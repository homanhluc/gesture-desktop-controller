// Quay kịch bản bàn tay ảo thành MJPEG để Chromium dùng làm camera giả.
import { createHand, play } from './hand.mjs';

const FPS = 30;
const FRAMES_PER_CHUNK = 30;

/** `isLeft`: lật cả hình, bàn tay phải thành bàn tay trái. */
export async function run({ out, steps, isLeft = false, width = 1280, height = 720 }, { save, log }) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const hand = await createHand(canvas);
  const shown = isLeft ? Object.assign(document.createElement('canvas'), { width, height }) : canvas;
  const flipped = isLeft ? shown.getContext('2d') : null;
  flipped?.setTransform(-1, 0, 0, 1, width, 0);
  let chunk = [];
  let count = 0;
  const flush = async () => { if (chunk.length) await save(out, new Uint8Array(await new Blob(chunk).arrayBuffer())); chunk = []; };
  for (const _ of play(hand, steps, FPS)) {
    flipped?.drawImage(canvas, 0, 0);
    chunk.push(await new Promise((resolve) => { shown.toBlob(resolve, 'image/jpeg', 0.85); }));
    if (++count % FRAMES_PER_CHUNK === 0) await flush();
  }
  await flush();
  log(`${count} khung hình → ${out}`);
}
