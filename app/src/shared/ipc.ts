import type { Phase } from '../engines/action';
import type { HandSample } from '../engines/gesture';
import type { CalibrationProblem, CalibrationStep, Display } from '../engines/pointer';
import type { Act, Picked, WheelView } from '../engines/session';
import type { Config, Quality, ShortcutName } from './config';
import type { Action } from './actions';
import type { Point, Rect, Vec3 } from './geometry';
import type { Touch } from './gestures';
import type { Lesson } from './lesson';
import type { Mode } from './wheel';

/** off: camera tắt. paused: camera còn mở nhưng không gửi thao tác nào. */
export type ControlMode = 'off' | 'on' | 'paused' | 'calibrating' | 'sampling' | 'drilling';
export type CameraStatus = 'off' | 'starting' | 'running' | 'denied' | 'missing' | 'busy' | 'lost' | 'error';
export type AppStatus = 'ready' | 'active' | 'paused' | 'noHand' | 'cameraDisconnected' | 'permissionRequired' | 'error';
export type InputStatus = 'ready' | 'idle' | 'needsPermission' | 'needsConsent' | 'unsupported' | 'error';
export type ShortcutStatus = 'registered' | 'taken' | 'needsSetup' | 'unsupported';

export interface CameraDevice { id: string; label: string }
export interface CameraState { status: CameraStatus; label: string | null; width: number; height: number; fps: number; devices: CameraDevice[]; detail: string | null }

export type EngineCommand = { type: 'start'; cameraId: string | null; quality: Quality } | { type: 'stop' };
export type EngineMessage =
  | { type: 'frame'; frame: EngineFrame }
  | { type: 'camera'; status: CameraStatus; label: string | null; width: number; height: number; fps: number; detail: string | null }
  | { type: 'devices'; devices: CameraDevice[] };

export interface EngineFrame {
  /** Thời điểm khung hình tới engine, mili giây, đồng hồ đơn điệu của engine. */
  t: number;
  /** Cùng thời điểm đó theo Date.now(), để main đo độ trễ. */
  arrivedAt: number;
  aspect: number;
  hands: HandSample[];
  /** Khung mặt, 0..1 theo ảnh gốc. null là dò mà không thấy, không có là khung hình này không dò. */
  head?: Rect | null;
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

export interface PlatformInfo { os: 'win32' | 'darwin' | 'linux'; session: 'x11' | 'wayland' | null; desktop: string | null; release: string; version: string; /** Máy này mở được kính lúp. */ hasLens: boolean; /** Máy này cho nhìn màn hình để tự động focus. */ hasSight: boolean }
export type NoticeCode = 'targetLost' | 'configReset' | 'configUpgraded' | 'wheelAdded' | 'modesAdded' | 'screenLocked' | 'screenAccess' | 'zoomShortcut' | 'lensFailed';
export interface Notice { id: number; code: NoticeCode; detail: string | null }

export interface AppState {
  config: Config;
  mode: ControlMode;
  status: AppStatus;
  camera: CameraState;
  input: InputState;
  displays: Display[];
  /** Màn duy nhất được điều khiển, null là mọi màn. */
  targetId: string | null;
  shortcuts: Record<ShortcutName, ShortcutStatus>;
  platform: PlatformInfo;
  notices: Notice[];
  /** Thư mục đang ghi dữ liệu phân tích, null nếu không ghi. */
  recording: string | null;
  /** Đang ghi mẫu cử chỉ hoặc đang ra đề. */
  lesson: Lesson | null;
}

/** Số liệu cập nhật liên tục, chỉ gửi khi cửa sổ đang mở. */
export interface Live {
  phase: Phase;
  touch: Touch | null;
  /** Việc vừa làm ở đúng khung hình này. */
  act: Act | null;
  /** Thế đang giơ chờ ra việc: tên thao tác có sẵn, hoặc id của cử chỉ riêng. */
  sign: string | null;
  /** Tay đang chống cằm, gãi đầu: không ra lệnh gì. */
  isAway: boolean;
  /** Trang đang cuộn chiều nào: 1 là xuống, -1 là lên, 0 là chưa cuộn. */
  scroll: 0 | 1 | -1;
  /** Vòng đang mở, null là không có vòng nào. */
  wheel: WheelView | null;
  /** Ô vừa lấy ở đúng khung hình này. */
  picked: Picked | null;
  /** Kính lúp đang mở. */
  isMagnified: boolean;
  /** Vật mà cú bấm nhanh sẽ rơi vào, theo điểm ảnh của cả desktop. */
  focus: Rect | null;
  hand: readonly Vec3[] | null;
  /** Điểm trên bàn tay mà con trỏ đi theo, trong khung hình đã lật gương. */
  control: Point | null;
  /** Bốn góc của vùng tay ứng với cả màn hình, cùng hệ toạ độ, lần lượt từ góc trên trái theo chiều kim đồng hồ. */
  zone: readonly Point[] | null;
  cursor: Point | null;
  brightness: number | null;
  metrics: Metrics;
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
export const CONTROL_ACTIONS = ['start', 'stop', 'pause', 'resume', 'calibrate', 'cancelCalibration', 'drill', 'cancelLesson', 'quit'] as const;
export type ControlAction = (typeof CONTROL_ACTIONS)[number];

/** Một ô của vòng để vẽ. `job` là việc của ô, hoặc chế độ mà ô mở ra. Tên đã theo ngôn ngữ đang dùng; `isHeld` là phải khép tay rồi giữ mới ra việc. */
export interface ShownSlot { job: Action | Mode; name: string; isHeld: boolean }

/** Nội dung cửa sổ phủ: dấu cạnh con trỏ, vòng đang mở, hoặc hướng dẫn hiệu chỉnh tầm tay. */
export type OverlayView =
  /** `action` là việc của thế tay đang giơ hay vừa làm, `name` là tên nó nếu cần nói ra, `holdMs` là vòng chờ chạy bao lâu. */
  | { type: 'hud'; language: Config['language']; status: AppStatus; camera: CameraStatus; phase: Phase; touch: Touch | null; act: Act | null; scroll: Live['scroll']; action: Action | null; name: string; holdMs: number | null }
  /** Dấu đang nằm bên nào của con trỏ. */
  | { type: 'side'; isLeft: boolean; isAbove: boolean }
  /** Một vòng. `wheel` null là đóng lại, `picked` là ô vừa lấy. `title` là tên chế độ mà vòng này thuộc về, null là vòng không cần tên. */
  | { type: 'wheel'; language: Config['language']; title: string | null; slots: readonly (ShownSlot | null)[]; wheel: WheelView | null; picked: Picked | null }
  /** Viền quanh vật mà cú bấm sẽ rơi vào. Cửa sổ vừa khít vật đó. */
  | { type: 'focus'; isOn: boolean }
  | ({ type: 'calibration'; language: Config['language'] } & CalibrationView);

export const API_METHODS = ['getState', 'control', 'saveConfig', 'setupShortcuts', 'openCameraSettings', 'dismissNotice', 'markProblem', 'recordSign'] as const;

/** Hàm mà cửa sổ giao diện được gọi. Mọi tham số đều được main kiểm tra lại. */
export interface AppApi {
  getState(): Promise<AppState>;
  control(action: ControlAction): Promise<void>;
  saveConfig(config: Config): Promise<ConfigResult>;
  /** Thêm hai phím tắt vào cài đặt bàn phím của GNOME. Chỉ chạy khi người dùng bấm nút. */
  setupShortcuts(): Promise<{ ok: boolean; detail: string | null }>;
  /** Mở trang quyền camera của Windows hoặc macOS. Linux không có trang này. */
  openCameraSettings(): Promise<void>;
  dismissNotice(id: number): Promise<void>;
  markProblem(): Promise<void>;
  /** Mở camera ghi mẫu cho một cử chỉ mới, ghi lại cử chỉ có id đó, hoặc đặt thế tay khác cho một thao tác có sẵn. Đủ mẫu thì tự lưu. */
  recordSign(action: Action, id: string | null): Promise<void>;
  onState(listener: (state: AppState) => void): () => void;
  onLive(listener: (live: Live) => void): () => void;
}
