import type { CameraDevice, CameraStatus } from '../../shared/ipc';

const REASONS: Record<string, CameraStatus> = { NotAllowedError: 'denied', SecurityError: 'denied', NotFoundError: 'missing', OverconstrainedError: 'missing', NotReadableError: 'busy', AbortError: 'busy' };
export const cameraProblem = (error: unknown): CameraStatus => REASONS[(error as DOMException).name] ?? 'error';

/** Rõ hơn mức này model cũng không thấy ngón tay rõ hơn, chỉ tốn thêm thời gian đọc ảnh. */
const WANTED: MediaTrackConstraints = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };

export async function openCamera(id: string | null): Promise<MediaStreamTrack> {
  const open = (video: MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ video, audio: false });
  // Camera đã chọn có thể đang bị rút: dùng tạm camera mặc định thay vì bỏ cuộc.
  const stream = id
    ? await open({ ...WANTED, deviceId: { exact: id } }).catch((error: DOMException) => { if (cameraProblem(error) !== 'missing') throw error; return open(WANTED); })
    : await open(WANTED);
  return stream.getVideoTracks()[0]!;
}

export async function listCameras(): Promise<CameraDevice[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${i + 1}` }));
}
