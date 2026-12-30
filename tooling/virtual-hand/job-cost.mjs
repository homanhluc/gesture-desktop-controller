// GestureRecognizer và HandLandmarker trên cùng một chuỗi hình, đúng nhịp 30 hình mỗi giây như webcam. Chạy bằng cost.mjs.
import { FilesetResolver, GestureRecognizer, HandLandmarker } from 'app://rig/mediapipe/vision_bundle.mjs';
import { createHand, mixPose, POSES } from './hand.mjs';

const [WIDTH, HEIGHT, FRAME_MS] = [1280, 720, 1000 / 30];
const quantile = (values, p) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))];
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Tay đi vòng, khép rồi mở ngón; hoặc cùng cảnh đó mà tay nằm ngoài hình. */
async function shoot(frames, isEmpty) {
  const canvas = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT });
  const hand = await createHand(canvas);
  const images = [];
  for (let n = 0; n < frames; n++) {
    const angle = (2 * Math.PI * n) / 60;
    hand.pose(mixPose(POSES.point, POSES.touchIndex, 0.5 - 0.5 * Math.cos(angle * 2)));
    hand.place({ x: isEmpty ? 5 : 0.5 + 0.15 * Math.sin(angle), y: 0.7 + 0.08 * Math.cos(angle), z: 0, yaw: 0, pitch: 0, roll: 0 });
    hand.render();
    images.push(await createImageBitmap(canvas));
  }
  return images;
}

export async function run({ frames, rounds, model }, { log }) {
  const { readFileSync } = require('node:fs');
  const fileset = await FilesetResolver.forVisionTasks('app://rig/mediapipe/wasm');
  const options = { baseOptions: { modelAssetPath: 'app://rig/models/gesture_recognizer.task', delegate: 'GPU' }, runningMode: 'VIDEO', numHands: 1 };
  const kinds = {
    GestureRecognizer: async () => { const r = await GestureRecognizer.createFromOptions(fileset, options); return { read: (image, t) => r.recognizeForVideo(image, t), close: () => r.close() }; },
    HandLandmarker: async () => { const r = await HandLandmarker.createFromOptions(fileset, { ...options, baseOptions: { modelAssetBuffer: new Uint8Array(readFileSync(model)), delegate: 'GPU' } }); return { read: (image, t) => r.detectForVideo(image, t), close: () => r.close() }; },
  };
  for (const isEmpty of [false, true]) {
    const images = await shoot(frames, isEmpty);
    const [ms, cpu, points] = [{}, {}, {}];
    for (let round = 0; round < rounds; round++) for (const [name, create] of Object.entries(kinds)) {
      const reader = await create();
      for (let n = 0; n < 10; n++) reader.read(images[0], n + 1);
      await wait(1000);
      const [before, from] = [process.cpuUsage(), performance.now()];
      const seen = [];
      for (const [n, image] of images.entries()) {
        await wait(from + n * FRAME_MS - performance.now());
        const at = performance.now();
        const { landmarks, worldLandmarks, handedness } = reader.read(image, 1000 + n * FRAME_MS);
        (ms[name] ??= []).push(performance.now() - at);
        seen.push(JSON.stringify([landmarks, worldLandmarks, handedness.map(([h]) => h.categoryName)]));
      }
      const { user, system } = process.cpuUsage(before);
      (cpu[name] ??= []).push((user + system) / 10 / (performance.now() - from));
      points[name] = seen;
      reader.close();
    }
    log(isEmpty ? 'không có tay' : 'có tay');
    for (const name of Object.keys(kinds)) log(`  ${name.padEnd(18)} p50 ${quantile(ms[name], 0.5).toFixed(1)} p95 ${quantile(ms[name], 0.95).toFixed(1)} ms | CPU cửa sổ vision ${cpu[name].map((v) => v.toFixed(0)).join(' ')}% một nhân`);
    const [a, b] = Object.values(points);
    log(`  landmark giống hệt ${a.filter((v, n) => v === b[n]).length}/${a.length} khung, thấy tay ${a.filter((v) => !v.startsWith('[[]')).length}`);
    for (const image of images) image.close();
  }
}
