import type { GestureRecognizer } from '@mediapipe/tasks-vision';
import type { EngineBridge } from '../../preload/engine';
import type { Quality } from '../../shared/config';
import type { Rect } from '../../shared/geometry';
import type { CameraStatus } from '../../shared/ipc';
import {
  cameraProblem, createBrightnessMeter, createHeadFinder, createRecognizer, listCameras, looked, openCamera, shouldFindHead, shouldLook, startPace, toSamples,
} from '../../engines/vision';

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
/** Giữ lại sau khi tắt camera, để bật lại gần như tức thì. */
let loaded: Promise<GestureRecognizer> | null = null;
let current: MediaStreamTrack | null = null;
/** null khi chưa nạp xong hoặc nạp hỏng. Thiếu nó vẫn điều khiển được, chỉ là không biết lúc tay chạm mặt. */
let findHead: Awaited<ReturnType<typeof createHeadFinder>> | null = null;
let isHeadAsked = false;

function report(status: CameraStatus, detail: string | null = null): void {
  const settings = status === 'running' ? current?.getSettings() : undefined;
  window.engine.send({
    type: 'camera', status, detail, label: status === 'running' ? (current?.label ?? null) : null,
    width: settings?.width ?? 0, height: settings?.height ?? 0, fps: Math.round(settings?.frameRate ?? 0),
  });
}
const reportDevices = async () => window.engine.send({ type: 'devices', devices: await listCameras() });

function closeCamera(): void {
  current?.stop();
  current = null;
}

function loadRecognizer(): Promise<GestureRecognizer> {
  if (loaded) return loaded;
  const next = createRecognizer();
  loaded = next;
  // Nạp hỏng thì bỏ đi để lần thử sau dựng lại; lỗi vẫn tới tay start() để báo người dùng.
  next.catch(() => { if (loaded === next) loaded = null; });
  return next;
}

function loadHeadFinder(): void {
  if (isHeadAsked) return;
  isHeadAsked = true;
  createHeadFinder().then((find) => { findHead = find; }, (error: unknown) => { console.warn(`Không dò được khuôn mặt: ${String(error)}`); });
}

/** Dò hỏng một lần thì thôi hẳn, để lỗi ở phần phụ này không làm dừng camera. */
function headIn(frame: VideoFrame, t: number): Rect | null | undefined {
  try {
    return findHead?.(frame, t);
  } catch (error) {
    console.warn(`Thôi dò khuôn mặt: ${String(error)}`);
    findHead = null;
    return undefined;
  }
}

/** Đọc từng khung mới nhất. Bộ đệm chỉ giữ một khung nên xử lý chậm thì bỏ khung cũ, không dồn trễ. */
async function pump(track: MediaStreamTrack, recognizer: GestureRecognizer, id: number): Promise<void> {
  const reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 1 }).readable.getReader();
  const brightness = createBrightnessMeter();
  let errors = 0;
  let pace = startPace(performance.now());
  let foundAt = -Infinity;
  /** Dò sau khi đã gửi khung hình, nên kết quả đi kèm khung kế tiếp và không làm con trỏ trễ thêm. */
  let head: Rect | null | undefined;
  try {
    while (id === generation) {
      const stalled = new Promise<{ done: true; value: undefined }>((resolve) => { setTimeout(resolve, STALL_MS, { done: true, value: undefined }); });
      const { value: frame, done } = await Promise.race([reader.read(), stalled]);
      if (done || !frame) return;
      const [t, arrivedAt] = [performance.now(), Date.now()];
      if (!shouldLook(pace, t)) {
        frame.close();
        continue;
      }
      try {
        const result = recognizer.recognizeForVideo(frame, t);
        const inferenceMs = performance.now() - t;
        errors = 0;
        const hasHand = result.landmarks.length > 0;
        pace = looked(pace, t, hasHand);
        if (id === generation) window.engine.send({ type: 'frame', frame: { t, arrivedAt, inferenceMs, aspect: frame.displayWidth / frame.displayHeight, hands: toSamples(result), ...(head !== undefined && { head }), brightness: brightness(frame) } });
        head = undefined;
        if (findHead && shouldFindHead(foundAt, t, hasHand)) {
          foundAt = t;
          head = headIn(frame, t);
        }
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

async function start(cameraId: string | null, quality: Quality): Promise<void> {
  const id = ++generation;
  closeCamera();
  report('starting');
  while (id === generation) {
    try {
      const recognizer = await loadRecognizer();
      // Người dùng đã bấm dừng trong lúc model còn đang nạp: không bật camera lên nữa.
      if (id !== generation) return;
      loadHeadFinder();
      const track = await openCamera(cameraId, quality);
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
      // Bị chặn cũng thử lại: người dùng vừa cho phép trong cài đặt của hệ thống là camera lên ngay.
      report(error instanceof DOMException ? cameraProblem(error) : 'error', String(error));
    }
    await new Promise((resolve) => { setTimeout(resolve, RETRY_MS); });
  }
}

window.engine.onCommand((command) => {
  if (command.type === 'start') void start(command.cameraId, command.quality);
  else {
    generation++;
    closeCamera();
    report('off');
  }
});
navigator.mediaDevices.addEventListener('devicechange', () => void reportDevices());
