import { FaceDetector, FilesetResolver, GestureRecognizer, type GestureRecognizerResult } from '@mediapipe/tasks-vision';
import type { HandSample } from '../gesture';
import type { Rect } from '../../shared/geometry';
import models from '../../shared/models.json';

/** Ngưỡng của chính model; lọc nhiễu theo thời gian do engine cử chỉ đảm nhận. */
const MIN_CONFIDENCE = 0.5;

function blankImage(): OffscreenCanvas {
  const canvas = new OffscreenCanvas(320, 180);
  canvas.getContext('2d')!.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Tải file đi kèm app và đối chiếu SHA-256, để model hỏng hoặc bị thay không bao giờ được chạy. */
async function loadModel({ file, sha256 }: { file: string; sha256: string }): Promise<Uint8Array> {
  const response = await fetch(new URL(`/models/${file}`, location.href));
  if (!response.ok) throw new Error(`model ${file}: HTTP ${response.status}`);
  const data = await response.arrayBuffer();
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (byte) => byte.toString(16).padStart(2, '0')).join('');
  if (digest !== sha256) throw new Error(`model ${file} sai checksum`);
  return new Uint8Array(data);
}

const loadRuntime = () => FilesetResolver.forVisionTasks(new URL('/wasm', location.href).href);

export async function createRecognizer(): Promise<GestureRecognizer> {
  const [fileset, modelAssetBuffer] = await Promise.all([loadRuntime(), loadModel(models.gesture)]);
  const create = async (kind: 'GPU' | 'CPU') => {
    const recognizer = await GestureRecognizer.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: modelAssetBuffer.slice(), delegate: kind }, runningMode: 'VIDEO', numHands: 1,
      minHandDetectionConfidence: MIN_CONFIDENCE, minHandPresenceConfidence: MIN_CONFIDENCE, minTrackingConfidence: MIN_CONFIDENCE,
    });
    // Lần chạy đầu phải biên dịch shader mất hàng trăm ms và cũng là lúc GPU hỏng mới lộ ra: làm trước bằng ảnh trống.
    recognizer.recognizeForVideo(blankImage(), performance.now());
    return recognizer;
  };
  return create('GPU').catch((error: Error) => {
    console.warn(`GPU không dùng được, chuyển sang CPU: ${error.message}`);
    return create('CPU');
  });
}

/** Model mặt chỉ nhận ảnh 128×128, đưa cả khung hình vào thì tốn thêm khoảng 3 ms để chép. */
const HEAD_WIDTH = 320;

/** Đọc chỗ khuôn mặt, để biết khi nào tay đang chống cằm hay gãi đầu. Model nhỏ nên chạy bằng CPU, không giành GPU với model bàn tay. */
export async function createHeadFinder(): Promise<(frame: VideoFrame, t: number) => Rect | null> {
  const [fileset, modelAssetBuffer] = await Promise.all([loadRuntime(), loadModel(models.face)]);
  const detector = await FaceDetector.createFromOptions(fileset, { baseOptions: { modelAssetBuffer, delegate: 'CPU' }, runningMode: 'VIDEO', minDetectionConfidence: MIN_CONFIDENCE });
  detector.detectForVideo(blankImage(), performance.now());
  const canvas = new OffscreenCanvas(HEAD_WIDTH, HEAD_WIDTH);
  const small = canvas.getContext('2d')!;
  return (frame, t) => {
    canvas.height = Math.round((HEAD_WIDTH * frame.displayHeight) / frame.displayWidth);
    small.drawImage(frame, 0, 0, canvas.width, canvas.height);
    // Nhiều mặt thì lấy mặt to nhất: người ngồi trước máy.
    const [box] = detector.detectForVideo(canvas, t).detections.flatMap((d) => (d.boundingBox ? [d.boundingBox] : [])).toSorted((a, b) => b.width - a.width);
    const { width, height } = canvas;
    return box ? { x: box.originX / width, y: box.originY / height, width: box.width / width, height: box.height / height } : null;
  };
}

export const toSamples = (result: GestureRecognizerResult): HandSample[] => result.landmarks.map((landmarks, i) => ({
  side: result.handedness[i]?.[0]?.categoryName === 'Left' ? 'Left' : 'Right',
  landmarks: landmarks.map(({ x, y, z }) => ({ x, y, z })),
  world: result.worldLandmarks[i]!.map(({ x, y, z }) => ({ x, y, z })),
  label: result.gestures[i]?.[0]?.categoryName ?? 'None',
  score: result.gestures[i]?.[0]?.score ?? 0,
}));
