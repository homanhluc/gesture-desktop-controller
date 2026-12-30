import type { Phase } from '../engines/action';
import type { HandSample } from '../engines/gesture';
import type { Command } from '../engines/session';
import type { CalibrationProblem, CalibrationStep, Display } from '../engines/pointer';
import type { Config } from './config';
import type { Point, Rect, Vec3 } from './geometry';
import type { Gesture, Label } from './gestures';
import type { PointerPoint } from './points';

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
export type NoticeCode = 'displaysChanged' | 'targetLost' | 'emergencyStopped' | 'configReset' | 'configUpgraded' | 'cameraRecovered' | 'screenLocked';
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
  /** Bốn góc của vùng tay ứng với cả màn hình, trong khung hình đã lật gương, lần lượt từ góc trên trái theo chiều kim đồng hồ. */
  zone: readonly Point[] | null;
  cursor: Point | null;
  brightness: number | null;
  metrics: Metrics;
  /** Ở chế độ thử: lệnh đáng lẽ đã gửi cho hệ điều hành. */
  commands: Command[];
}

/** Mỗi engine một việc, chạy nối tiếp nhau cho từng khung hình. */
export const ENGINES = ['vision', 'gesture', 'pointer', 'action', 'device'] as const;
export type EngineName = (typeof ENGINES)[number];
export interface EngineTime { ms: number; p95: number }
export interface Metrics {
  fps: number;
  /** Từ lúc camera ra khung hình tới lúc gửi xong lệnh cho hệ điều hành. */
  latencyMs: number;
  latencyP95: number;
  engines: Record<EngineName, EngineTime>;
  cpuPercent: number;
  memoryMb: number;
}
export interface CalibrationView {
  /** Việc người dùng đang phải làm, null khi đã đo xong. */
  step: CalibrationStep | null;
  /** Đã giữ yên được bao nhiêu của bước này, 0..1. */
  progress: number;
  /** Tay đang ở đâu so với chỗ nghỉ, theo lòng bàn tay. null khi không thấy tay hoặc tay chưa ở thế dẫn con trỏ. */
  hand: Point | null;
  /** Các chỗ đã ghi, cùng thước đo với `hand`. */
  reached: Partial<Record<CalibrationStep, Point>>;
  /** Có khi tay đã giữ yên mà chỗ đó chưa ghi được; tự hết khi tay đi tiếp. */
  problem: CalibrationProblem | null;
}

export type ConfigResult = { ok: true } | { ok: false; problems: { path: string; code: string }[] };
export type ControlAction = 'start' | 'stop' | 'pause' | 'resume' | 'emergencyStop' | 'test' | 'calibrate' | 'cancelCalibration';

/** Nội dung cửa sổ phủ: thanh trạng thái nhỏ, báo vừa đổi màn, hoặc hướng dẫn hiệu chỉnh tầm tay. */
export type OverlayView =
  /** Vị trí các màn tính theo phần của cả desktop, 0..1. */
  | { type: 'switch'; language: Config['language']; name: string; aspect: number; monitors: (Rect & { isTarget: boolean })[] }
  | { type: 'hud'; language: Config['language']; mode: ControlMode; status: AppStatus; phase: Phase; label: Label | null; hold: number; display: string | null }
  /** `stopWith`: cử chỉ người dùng đang gán để tạm dừng, cũng là cách thôi đo mà không cần bàn phím. Rỗng nếu không có. */
  | ({ type: 'calibration'; language: Config['language']; point: PointerPoint; stopWith: Gesture[] } & CalibrationView);

export const API_METHODS = [
  'getState', 'control', 'saveConfig', 'resetConfig', 'selectDisplay', 'refreshDisplays', 'requestPermission',
  'setupShortcuts', 'removeShortcuts', 'listCameras', 'dismissNotice', 'markProblem', 'readLog', 'clearLog', 'openLogFolder',
] as const;

/** Hàm mà cửa sổ giao diện được gọi. Mọi tham số đều được main kiểm tra lại. */
export interface AppApi {
  getState(): Promise<AppState>;
  control(action: ControlAction): Promise<void>;
  saveConfig(config: Config): Promise<ConfigResult>;
  resetConfig(): Promise<void>;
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
