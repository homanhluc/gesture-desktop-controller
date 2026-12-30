import type { CalibrationStatus } from '../core/calibration';
import type { Phase } from '../core/interaction';
import type { HandSample } from '../core/landmarks';
import type { Command } from '../core/session';
import type { Display } from '../core/topology';
import type { Config } from './config';
import type { Point, Rect, Vec3 } from './geometry';
import type { Label } from './gestures';

/** off: camera tắt. test: chạy thật nhưng lệnh chỉ đi vào vùng thử nghiệm trong app. */
export type ControlMode = 'off' | 'on' | 'paused' | 'test' | 'calibrating';
export type CameraStatus = 'off' | 'starting' | 'running' | 'denied' | 'missing' | 'busy' | 'lost' | 'error';
export type AppStatus = 'ready' | 'active' | 'paused' | 'noHand' | 'cameraDisconnected' | 'permissionRequired' | 'error';
export type InputStatus = 'ready' | 'idle' | 'needsPermission' | 'needsConsent' | 'unsupported' | 'error';
export type ShortcutStatus = 'registered' | 'taken' | 'needsSetup' | 'unsupported';

export interface CameraDevice { id: string; label: string }
export interface CameraState { status: CameraStatus; label: string | null; width: number; height: number; fps: number; devices: CameraDevice[]; detail: string | null }

export type EngineCommand =
  | { type: 'start'; camera: Config['camera']; vision: Config['vision'] }
  | { type: 'stop' }
  | { type: 'listDevices' };
export type EngineMessage =
  | { type: 'frame'; frame: EngineFrame }
  | { type: 'camera'; status: CameraStatus; label: string | null; width: number; height: number; fps: number; detail: string | null; id: string | null }
  | { type: 'devices'; devices: CameraDevice[] };

export interface EngineFrame {
  /** Thời điểm khung hình tới engine, mili giây, đồng hồ đơn điệu của engine. */
  t: number;
  /** Cùng thời điểm đó theo Date.now(), để main đo độ trễ. */
  arrivedAt: number;
  aspect: number;
  hands: HandSample[];
  inferenceMs: number;
  /** Độ sáng trung bình 0..1, null nếu khung này không đo. */
  brightness: number | null;
}

export interface InputState {
  backend: 'win32' | 'darwin' | 'x11' | 'portal' | 'none';
  status: InputStatus;
  /** Mã giải thích để giao diện dịch ra lời hướng dẫn. */
  reason: string | null;
  /** Wayland: các màn người dùng chưa chia sẻ quyền điều khiển. */
  missingDisplays: string[];
}

export interface PlatformInfo { os: 'win32' | 'darwin' | 'linux'; session: 'x11' | 'wayland' | null; desktop: string | null; release: string; version: string }
export type NoticeCode = 'displaysChanged' | 'calibrationStale' | 'targetLost' | 'emergencyStopped' | 'configReset' | 'configUpgraded' | 'cameraRecovered' | 'screenLocked';
export interface Notice { id: number; code: NoticeCode; detail: string | null }

export interface AppState {
  config: Config;
  mode: ControlMode;
  status: AppStatus;
  camera: CameraState;
  input: InputState;
  displays: Display[];
  layout: string;
  targetId: string | null;
  calibrations: Record<string, CalibrationStatus>;
  shortcuts: Record<'toggle' | 'stop', ShortcutStatus>;
  platform: PlatformInfo;
  notices: Notice[];
  /** Thư mục đang ghi dữ liệu phân tích, null nếu không ghi. */
  recording: string | null;
}

/** Số liệu cập nhật liên tục, chỉ gửi khi cửa sổ đang mở. */
export interface Live {
  phase: Phase;
  label: Label | null;
  confidence: number;
  hold: number;
  side: 'Left' | 'Right' | null;
  hand: readonly Vec3[] | null;
  control: Point | null;
  cursor: Point | null;
  brightness: number | null;
  metrics: Metrics;
  /** Ở chế độ thử: lệnh đáng lẽ đã gửi cho hệ điều hành. */
  commands: Command[];
}

export interface Metrics { fps: number; inferenceMs: number; inferenceP95: number; latencyMs: number; latencyP95: number; cpuPercent: number; memoryMb: number }
export interface CalibrationView { scope: string; targets: Point[]; index: number; progress: number; problem: string | null; error: number | null }

export type ConfigResult = { ok: true } | { ok: false; problems: { path: string; code: string }[] };
export type ControlAction = 'start' | 'stop' | 'pause' | 'resume' | 'emergencyStop' | 'test';

/** Nội dung cửa sổ phủ: thanh trạng thái nhỏ, báo vừa đổi màn, hoặc mục tiêu hiệu chỉnh nằm trong màn hình đó. */
export type OverlayView =
  /** Vị trí các màn tính theo phần của cả desktop, 0..1. */
  | { type: 'switch'; language: Config['language']; name: string; aspect: number; monitors: (Rect & { isTarget: boolean })[] }
  | { type: 'hud'; language: Config['language']; mode: ControlMode; status: AppStatus; phase: Phase; label: Label | null; hold: number; display: string | null }
  | { type: 'calibration'; language: Config['language']; target: Point | null; index: number; total: number; progress: number; problem: string | null; isDone: boolean };

export const API_METHODS = [
  'getState', 'control', 'saveConfig', 'resetConfig', 'calibrate', 'selectDisplay', 'refreshDisplays', 'requestPermission',
  'setupShortcuts', 'removeShortcuts', 'listCameras', 'dismissNotice', 'markProblem', 'readLog', 'clearLog', 'openLogFolder',
] as const;

/** Hàm mà cửa sổ giao diện được gọi. Mọi tham số đều được main kiểm tra lại. */
export interface AppApi {
  getState(): Promise<AppState>;
  control(action: ControlAction): Promise<void>;
  saveConfig(config: Config): Promise<ConfigResult>;
  resetConfig(): Promise<void>;
  calibrate(scope: string | null): Promise<void>;
  selectDisplay(id: string): Promise<void>;
  refreshDisplays(): Promise<void>;
  requestPermission(): Promise<void>;
  setupShortcuts(): Promise<{ ok: boolean; detail: string | null }>;
  removeShortcuts(): Promise<void>;
  listCameras(): Promise<void>;
  dismissNotice(id: number): Promise<void>;
  markProblem(): Promise<void>;
  readLog(): Promise<string>;
  clearLog(): Promise<void>;
  openLogFolder(): Promise<void>;
  onState(listener: (state: AppState) => void): () => void;
  onLive(listener: (live: Live) => void): () => void;
  onCalibration(listener: (view: CalibrationView | null) => void): () => void;
}
