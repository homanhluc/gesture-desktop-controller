// Chạy MediaPipe trên các kịch bản bàn tay ảo, mỗi kịch bản một nhịp khung hình riêng, ghi landmark theo thời gian.
import { createHand, play } from './hand.mjs';
import { createRecognizer, toHands } from './recognizer.mjs';

/** Dấu thời gian đưa cho model phải luôn tăng, kể cả khi sang kịch bản khác. */
const BREAK_MS = 5000;

/** runs: [{ fps, steps, place, ...thông tin kèm theo }]. Ghi ra cùng danh sách đó, thay `steps` và `place` bằng `frames`. */
export async function run({ runs, out }, { save, log }) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 });
  const hand = await createHand(canvas);
  const recognizer = await createRecognizer();
  let clock = 0;
  const done = runs.map(({ steps, place, ...info }) => {
    const start = (clock += BREAK_MS);
    const frames = Array.from(play(hand, steps, info.fps, place), ({ t, pose }) => {
      clock = start + Math.round(t);
      return { t: Math.round(t), step: pose, hands: toHands(recognizer.recognizeForVideo(canvas, clock)) };
    });
    return { ...info, aspect: canvas.width / canvas.height, frames };
  });
  await save(out, new TextEncoder().encode(JSON.stringify(done)));
  const all = done.flatMap((r) => r.frames);
  log(`${done.length} kịch bản, ${all.length} khung hình, ${all.filter((f) => f.hands.length > 0).length} có tay`);
}
