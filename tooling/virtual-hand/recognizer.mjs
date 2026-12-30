// MediaPipe như trong app, trả về bàn tay với toạ độ đã làm tròn để ghi ra JSON. Chạy trong trang của main.cjs.
import { FilesetResolver, GestureRecognizer } from 'app://rig/mediapipe/vision_bundle.mjs';

export const round = (v) => Math.round(v * 1e4) / 1e4;
const points = (list) => list.map((p) => [round(p.x), round(p.y), round(p.z)]);

export const createRecognizer = async (numHands = 1) => GestureRecognizer.createFromOptions(await FilesetResolver.forVisionTasks('app://rig/mediapipe/wasm'), {
  baseOptions: { modelAssetPath: 'app://rig/models/gesture_recognizer.task', delegate: 'GPU' }, runningMode: 'VIDEO', numHands,
});

export const toHands = (r) => r.landmarks.map((landmarks, i) => ({
  side: r.handedness[i][0].categoryName, label: r.gestures[i][0].categoryName, score: round(r.gestures[i][0].score), landmarks: points(landmarks), world: points(r.worldLandmarks[i]),
}));
