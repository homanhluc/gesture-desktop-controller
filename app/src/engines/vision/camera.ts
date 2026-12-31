import type { Quality } from '../../shared/config';
import type { CameraDevice, CameraStatus } from '../../shared/ipc';

const REASONS: Record<string, CameraStatus> = { NotAllowedError: 'denied', SecurityError: 'denied', NotFoundError: 'missing', OverconstrainedError: 'missing', NotReadableError: 'busy', AbortError: 'busy' };
export const cameraProblem = (error: unknown): CameraStatus => REASONS[(error as DOMException).name] ?? 'error';

const wanted = (width: number, height: number, fps: number): MediaTrackConstraints => ({ width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: fps } });
/** Chỉ là mong muốn: camera không làm được thì trình duyệt lấy mức gần nhất. Số đo từng mức ở knowledge/vision.md. */
const WANTED: Record<Quality, MediaTrackConstraints> = { low: wanted(1280, 720, 30), fast: wanted(1280, 720, 60), medium: wanted(1920, 1080, 30), high: wanted(1920, 1080, 60) };

export async function openCamera(id: string | null, quality: Quality): Promise<MediaStreamTrack> {
  const open = (video: MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ video, audio: false });
  // Camera đã chọn có thể đang bị rút: dùng tạm camera mặc định thay vì bỏ cuộc.
  const stream = id
    ? await open({ ...WANTED[quality], deviceId: { exact: id } }).catch((error: DOMException) => { if (cameraProblem(error) !== 'missing') throw error; return open(WANTED[quality]); })
    : await open(WANTED[quality]);
  return stream.getVideoTracks()[0]!;
}

export async function listCameras(): Promise<CameraDevice[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${i + 1}` }));
}
