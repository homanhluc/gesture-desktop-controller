import { FilesetResolver, GestureRecognizer, type GestureRecognizerResult } from '@mediapipe/tasks-vision';
import type { HandSample } from '../../core/landmarks';
import type { Config } from '../../shared/config';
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

export async function createRecognizer({ delegate, hands }: Config['vision']): Promise<GestureRecognizer> {
  const [fileset, modelAssetBuffer] = await Promise.all([FilesetResolver.forVisionTasks(new URL('/wasm', location.href).href), loadModel(models.gesture)]);
  const create = async (kind: 'GPU' | 'CPU') => {
    const recognizer = await GestureRecognizer.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: modelAssetBuffer.slice(), delegate: kind }, runningMode: 'VIDEO', numHands: hands,
      minHandDetectionConfidence: MIN_CONFIDENCE, minHandPresenceConfidence: MIN_CONFIDENCE, minTrackingConfidence: MIN_CONFIDENCE,
    });
    // Lần chạy đầu phải biên dịch shader mất hàng trăm ms và cũng là lúc GPU hỏng mới lộ ra: làm trước bằng ảnh trống.
    recognizer.recognizeForVideo(blankImage(), performance.now());
    return recognizer;
  };
  if (delegate === 'CPU') return create('CPU');
  return create('GPU').catch((error: Error) => {
    console.warn(`GPU không dùng được, chuyển sang CPU: ${error.message}`);
    return create('CPU');
  });
}

export const toSamples = (result: GestureRecognizerResult): HandSample[] => result.landmarks.map((landmarks, i) => ({
  side: result.handedness[i]?.[0]?.categoryName === 'Left' ? 'Left' : 'Right',
  landmarks: landmarks.map(({ x, y, z }) => ({ x, y, z })),
  world: result.worldLandmarks[i]!.map(({ x, y, z }) => ({ x, y, z })),
  label: result.gestures[i]?.[0]?.categoryName ?? 'None',
  score: result.gestures[i]?.[0]?.score ?? 0,
}));
