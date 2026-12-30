import type { Config } from '../../shared/config';
import type { CameraDevice, CameraStatus } from '../../shared/ipc';

const REASONS: Record<string, CameraStatus> = { NotAllowedError: 'denied', SecurityError: 'denied', NotFoundError: 'missing', OverconstrainedError: 'missing', NotReadableError: 'busy', AbortError: 'busy' };
export const cameraProblem = (error: unknown): CameraStatus => REASONS[(error as DOMException).name] ?? 'error';

export async function openCamera(settings: Config['camera']): Promise<MediaStreamTrack> {
  const wanted = { width: { ideal: settings.width }, height: { ideal: settings.height }, frameRate: { ideal: settings.fps } };
  const open = (video: MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ video, audio: false });
  // Camera đã chọn có thể đang bị rút: dùng tạm camera mặc định thay vì bỏ cuộc.
  const stream = settings.id
    ? await open({ ...wanted, deviceId: { exact: settings.id } }).catch((error: DOMException) => { if (cameraProblem(error) !== 'missing') throw error; return open(wanted); })
    : await open(wanted);
  return stream.getVideoTracks()[0]!;
}

export async function listCameras(): Promise<CameraDevice[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${i + 1}` }));
}
