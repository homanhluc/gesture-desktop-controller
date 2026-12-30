// Chạy MediaPipe trên một video quay tay thật, từng khung hình một, ghi lại landmark theo thời gian.
import { createRecognizer, toHands } from './recognizer.mjs';

export async function run({ video: file, out, fps = 30, hands = 1, width = 1280 }, { save, log }) {
  const { readFileSync } = require('node:fs');
  const video = Object.assign(document.createElement('video'), { muted: true, src: URL.createObjectURL(new Blob([readFileSync(file)])) });
  await new Promise((resolve, reject) => { video.onloadeddata = resolve; video.onerror = () => reject(new Error(`không đọc được video: ${file}`)); });
  if (!Number.isFinite(video.duration)) { video.currentTime = 1e6; await new Promise((r) => { video.onseeked = r; }); }
  const recognizer = await createRecognizer(hands);
  const canvas = Object.assign(document.createElement('canvas'), { width, height: Math.round((width * video.videoHeight) / video.videoWidth) });
  const g = canvas.getContext('2d');
  const frames = [];
  const count = Math.floor(video.duration * fps);
  for (let i = 0; i < count; i++) {
    const seeked = new Promise((r) => { video.onseeked = r; });
    video.currentTime = (i + 0.5) / fps;
    await seeked;
    g.drawImage(video, 0, 0, canvas.width, canvas.height);
    const t = Math.round((i * 1000) / fps);
    frames.push({ t, hands: toHands(recognizer.recognizeForVideo(canvas, t + 1)) });
  }
  await save(out, new TextEncoder().encode(JSON.stringify({ aspect: canvas.width / canvas.height, frames })));
  log(`${frames.length} khung hình, ${frames.filter((f) => f.hands.length).length} có tay → ${out}`);
}
