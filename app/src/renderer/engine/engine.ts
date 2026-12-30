import type { GestureRecognizer } from '@mediapipe/tasks-vision';
import type { EngineBridge } from '../../preload/engine';
import type { Config } from '../../shared/config';
import type { CameraStatus, EngineCommand } from '../../shared/ipc';
import { cameraProblem, createBrightnessMeter, createRecognizer, listCameras, openCamera, toSamples } from '../../engines/vision';

declare global {
  interface Window { engine: EngineBridge }
  /** Có trong Chromium nhưng chưa có trong thư viện kiểu của TypeScript. */
  class MediaStreamTrackProcessor { constructor(init: { track: MediaStreamTrack; maxBufferSize?: number }); readable: ReadableStream<VideoFrame> }
}

/** Camera còn cắm nhưng không ra khung hình nào trong chừng này: coi như mất kết nối và mở lại. */
const STALL_MS = 3000;
const RETRY_MS = 1000;
const MAX_CONSECUTIVE_ERRORS = 5;

/** Mỗi lần bật hoặc tắt tăng số này; vòng lặp cũ thấy khác số của mình thì tự thoát. */
let generation = 0;
let loaded: { key: string; recognizer: Promise<GestureRecognizer> } | null = null;
let current: MediaStreamTrack | null = null;

function report(status: CameraStatus, detail: string | null = null): void {
  const settings = status === 'running' ? current?.getSettings() : undefined;
  window.engine.send({
    type: 'camera', status, detail, label: status === 'running' ? (current?.label ?? null) : null, id: settings?.deviceId ?? null,
    width: settings?.width ?? 0, height: settings?.height ?? 0, fps: Math.round(settings?.frameRate ?? 0),
  });
}
const reportDevices = async () => window.engine.send({ type: 'devices', devices: await listCameras() });

function closeCamera(): void {
  current?.stop();
  current = null;
}

/** Đổi GPU/CPU hoặc số tay thì dựng lại; còn không thì dùng tiếp, kể cả bản đang nạp dở, để bật lại gần như tức thì. */
function recognizerFor(vision: Config['vision']): Promise<GestureRecognizer> {
  const key = JSON.stringify(vision);
  if (loaded?.key === key) return loaded.recognizer;
  loaded?.recognizer.then((old) => old.close(), () => undefined);
  const next = { key, recognizer: createRecognizer(vision) };
  loaded = next;
  // Nạp hỏng thì bỏ đi để lần thử sau dựng lại; lỗi vẫn tới tay start() để báo người dùng.
  next.recognizer.catch(() => { if (loaded === next) loaded = null; });
  return next.recognizer;
}

/** Đọc từng khung mới nhất. Bộ đệm chỉ giữ một khung nên xử lý chậm thì bỏ khung cũ, không dồn trễ. */
async function pump(track: MediaStreamTrack, recognizer: GestureRecognizer, id: number): Promise<void> {
  const reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 1 }).readable.getReader();
  const brightness = createBrightnessMeter();
  let errors = 0;
  try {
    while (id === generation) {
      const stalled = new Promise<{ done: true; value: undefined }>((resolve) => { setTimeout(resolve, STALL_MS, { done: true, value: undefined }); });
      const { value: frame, done } = await Promise.race([reader.read(), stalled]);
      if (done || !frame) return;
      const [t, arrivedAt] = [performance.now(), Date.now()];
      try {
        const result = recognizer.recognizeForVideo(frame, t);
        const inferenceMs = performance.now() - t;
        errors = 0;
        if (id === generation) window.engine.send({ type: 'frame', frame: { t, arrivedAt, inferenceMs, aspect: frame.displayWidth / frame.displayHeight, hands: toSamples(result), brightness: brightness(frame) } });
      } catch (error) {
        // Một khung lỗi thì bỏ qua; lỗi liên tục nghĩa là GPU đã mất ngữ cảnh, phải dựng lại model.
        if (++errors >= MAX_CONSECUTIVE_ERRORS) {
          loaded = null;
          throw error;
        }
      } finally {
        frame.close();
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

async function start(command: Extract<EngineCommand, { type: 'start' }>): Promise<void> {
  const id = ++generation;
  closeCamera();
  report('starting');
  while (id === generation) {
    try {
      const recognizer = await recognizerFor(command.vision);
      // Người dùng đã bấm dừng trong lúc model còn đang nạp: không bật camera lên nữa.
      if (id !== generation) return;
      const track = await openCamera(command.camera);
      if (id !== generation) return track.stop();
      current = track;
      report('running');
      void reportDevices();
      await pump(track, recognizer, id);
      if (id !== generation) return;
      closeCamera();
      report('lost');
    } catch (error) {
      if (id !== generation) return;
      closeCamera();
      const status = error instanceof DOMException ? cameraProblem(error) : 'error';
      report(status, String(error));
      if (status === 'denied') return;
    }
    await new Promise((resolve) => { setTimeout(resolve, RETRY_MS); });
  }
}

window.engine.onCommand((command) => {
  if (command.type === 'start') void start(command);
  else if (command.type === 'listDevices') void reportDevices();
  else {
    generation++;
    closeCamera();
    report('off');
  }
});
navigator.mediaDevices.addEventListener('devicechange', () => void reportDevices());
