import type { InputController } from '../engines/device';
import type { HandSample } from '../engines/gesture';
import { calibrationStep, rangeFor, startCalibration, stepCalibration, usable, type CalibrationState, type Display, type Range } from '../engines/pointer';
import { initialSession, stepSession, type Command, type SessionContext, type SessionResult, type SessionState } from '../engines/session';
import { activeProfile, type Config } from '../shared/config';
import { center, type Point } from '../shared/geometry';
import type { AppStatus, CalibrationView, CameraState, ControlMode, EngineCommand, EngineFrame, EngineMessage, Live, NoticeCode } from '../shared/ipc';
import { MetricsWindow } from './metrics';

/** Không có khung hình mới lâu hơn mức này thì tự phát khung trống để phiên nhả mọi thao tác. */
export const STALL_MS = 250;
const TICK_MS = 50;
const CALIBRATION_DONE_MS = 2500;
const CAMERA_FAILED = new Set(['denied', 'missing', 'busy', 'error']);

export interface Outputs {
  engine(command: EngineCommand): void;
  stateChanged(): void;
  live(live: Live): void;
  frame(frame: EngineFrame, live: Live, commands: readonly Command[], latencyMs: number): void;
  switched(display: Display): void;
  calibration(view: CalibrationView | null): void;
  notice(code: NoticeCode, detail?: string): void;
  log(message: string): void;
}
export interface ControllerDeps {
  input: InputController;
  metrics: MetricsWindow;
  config: () => Config;
  saveConfig: (config: Config) => void;
  displays: () => readonly Display[];
  /** Vị trí con trỏ lúc bắt đầu, khi nền tảng không cho đọc liên tục. */
  pointer: () => Point | null;
  now: () => number;
  out: Outputs;
}

/** Trung tâm điều phối: nhận khung hình từ engine, chạy phiên điều khiển, gửi lệnh ra hệ điều hành. */
export class Controller {
  private modeNow: ControlMode = 'off';
  private session: SessionState = initialSession();
  private last: { t: number; at: number; aspect: number } | null = null;
  private view: SessionResult['view'] | null = null;
  private calibration: { state: CalibrationState; returnTo: ControlMode; doneAt: number | null } | null = null;
  /** Tăng mỗi lần dừng, để lần bật đang chờ người dùng đồng ý không tự chạy sau khi đã bấm dừng. */
  private stops = 0;
  private timer: NodeJS.Timeout | null = null;
  camera: CameraState = { status: 'off', label: null, width: 0, height: 0, fps: 0, devices: [], detail: null };

  constructor(private readonly deps: ControllerDeps) {}

  get mode(): ControlMode { return this.modeNow; }
  get targetId(): string | null { return this.session.targetId; }
  get status(): AppStatus {
    const { status } = this.deps.input.state;
    if (this.camera.status === 'denied' || status === 'needsPermission' || status === 'needsConsent') return 'permissionRequired';
    if (this.camera.status === 'error' || status === 'error') return 'error';
    if (this.modeNow === 'off') return 'ready';
    if (this.camera.status === 'lost' || this.camera.status === 'missing' || this.camera.status === 'busy') return 'cameraDisconnected';
    if (this.modeNow === 'paused') return 'paused';
    return this.view?.control ? 'active' : 'noHand';
  }

  async start(): Promise<void> {
    if (this.modeNow === 'on') return;
    if (this.modeNow === 'paused') return this.resume();
    const { stops } = this;
    const isReady = await this.deps.input.start(this.deps.displays());
    if (stops !== this.stops) return isReady ? this.deps.input.stop() : undefined;
    if (isReady && this.mode !== 'on') this.enter('on');
  }

  /** Chạy thật mọi bước trừ bước cuối: lệnh chỉ hiện trong vùng thử nghiệm của app. */
  test(): void {
    if (this.modeNow === 'off') this.enter('test');
  }

  pause(): void {
    if (this.modeNow !== 'on') return;
    this.release();
    this.setMode('paused');
  }

  resume(): void {
    if (this.modeNow === 'paused') this.setMode('on');
  }

  toggle(): void {
    if (this.modeNow === 'on') return this.pause();
    void this.start();
  }

  /** Nhả nút trước tiên và đồng bộ, rồi mới tắt camera và đóng kết nối. */
  async stop(): Promise<void> {
    this.stops++;
    this.release();
    this.closeCalibration();
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.deps.out.engine({ type: 'stop' });
    this.session = initialSession();
    this.view = null;
    this.last = null;
    this.setMode('off');
    await this.deps.input.stop();
  }

  async emergencyStop(): Promise<void> {
    const wasRunning = this.modeNow !== 'off';
    await this.stop();
    if (wasRunning) this.deps.out.notice('emergencyStopped');
  }

  /** Đo tầm tay thoải mái cho điểm đang dẫn con trỏ. Bấm lại lúc đang đo thì đo từ đầu. */
  calibrate(): void {
    this.release();
    this.calibration = { state: startCalibration(), returnTo: this.calibration?.returnTo ?? this.modeNow, doneAt: null };
    this.enter('calibrating');
    this.showCalibration();
  }

  cancelCalibration(): void { this.closeCalibration(); }

  selectDisplay(id: string): void {
    const display = usable(this.deps.displays()).find((d) => d.id === id);
    if (!display || activeProfile(this.deps.config()).displays.mode === 'unified') return;
    this.release();
    this.session = { ...this.session, targetId: id, cursor: { ...this.session.cursor, position: center(display.pixels) } };
    this.deps.out.switched(display);
    this.deps.out.stateChanged();
  }

  onEngine(message: EngineMessage): void {
    switch (message.type) {
      case 'frame': return this.onFrame(message.frame);
      case 'devices':
        this.camera = { ...this.camera, devices: message.devices };
        return this.deps.out.stateChanged();
      case 'camera': {
        const { type: _, id: __, ...state } = message;
        const wasLost = this.camera.status === 'lost';
        this.camera = { ...this.camera, ...state };
        this.deps.out.log(`camera: ${state.status}${state.detail ? ` (${state.detail})` : ''}`);
        if (state.status !== 'running') this.release();
        else if (wasLost) this.deps.out.notice('cameraRecovered');
        if (CAMERA_FAILED.has(state.status) && this.modeNow === 'calibrating') this.closeCalibration();
        return this.deps.out.stateChanged();
      }
    }
  }

  /** Tiến trình engine chết: nhả ngay. Dựng lại nếu mới hỏng vài lần, còn không thì tắt hẳn và báo lỗi. */
  onEngineCrash(canRestart: boolean): void {
    this.release();
    if (canRestart && this.modeNow !== 'off') return this.startEngine();
    void this.stop();
    this.camera = { ...this.camera, status: 'error', detail: 'engine.crashed' };
    this.deps.out.stateChanged();
  }

  displaysChanged(): void {
    const target = this.session.targetId;
    void this.deps.input.displaysChanged(this.deps.displays());
    if (this.modeNow === 'calibrating') this.closeCalibration();
    // Chạy ngay một khung trống với bố cục mới: phiên tự nhả nút và bỏ toạ độ cũ, không chờ khung hình kế tiếp.
    if (this.last) this.step([], this.elapsed(), this.last.aspect);
    if (target && !this.deps.displays().some((d) => d.id === target)) this.deps.out.notice('targetLost', target);
    this.deps.out.stateChanged();
  }

  configChanged(before: Config, after: Config): void {
    const [old, now] = [activeProfile(before), activeProfile(after)];
    const isChanged = (of: (p: typeof old, c: Config) => unknown) => JSON.stringify(of(old, before)) !== JSON.stringify(of(now, after));
    const hasNewDisplays = isChanged((p) => [p.id, p.displays]);
    const hasNewRange = isChanged((p, c) => [p.pointer.point, p.pointer.mode, rangeFor(c.calibrations, p.pointer.point)]);
    // Mapping đang giữ nút mà bị gỡ thì không còn cử chỉ nào kết thúc nó, nên phải nhả ngay.
    if (hasNewDisplays || hasNewRange || isChanged((p) => p.mappings)) this.release();
    if (hasNewDisplays) this.session = { ...this.session, targetId: null };
    // Điểm dẫn con trỏ hoặc tầm tay đổi: chỗ đặt tay cũ không còn đúng, con trỏ bắt đầu lại từ chỗ nghỉ.
    if (hasNewRange) this.session = { ...this.session, control: null, cursor: { ...initialSession().cursor, position: this.session.cursor.position } };
    const hasNewCamera = JSON.stringify([before.camera, before.vision]) !== JSON.stringify([after.camera, after.vision]);
    if (hasNewCamera && this.modeNow !== 'off') this.startEngine();
  }

  private enter(mode: ControlMode): void {
    if (this.modeNow === 'off' || this.camera.status !== 'running') this.startEngine();
    this.session = { ...initialSession(), cursor: { ...initialSession().cursor, position: this.deps.input.position() ?? this.deps.pointer() } };
    this.timer ??= setInterval(() => this.watchdog(), TICK_MS);
    this.setMode(mode);
  }

  private startEngine(): void {
    const { camera, vision } = this.deps.config();
    this.deps.metrics.reset();
    this.deps.out.engine({ type: 'start', camera, vision });
  }

  private setMode(mode: ControlMode): void {
    if (mode === this.modeNow) return;
    this.modeNow = mode;
    this.deps.out.log(`chế độ: ${mode}`);
    this.deps.out.stateChanged();
  }

  /** Nhả mọi nút và quên thao tác đang dở. Trạng thái cử chỉ giữ nguyên, nên tay còn chụm phải mở ra rồi chụm lại mới nhấn tiếp. */
  private release(): void {
    this.deps.input.releaseAll();
    this.session = { ...this.session, interaction: initialSession().interaction, trail: [], lastPress: null };
  }

  private elapsed(): number { return this.last ? this.last.t + (this.deps.now() - this.last.at) : 0; }

  private watchdog(): void {
    if (this.calibration?.doneAt && this.deps.now() - this.calibration.doneAt > CALIBRATION_DONE_MS) this.closeCalibration();
    if (!this.last || this.deps.now() - this.last.at < STALL_MS || this.modeNow === 'off') return;
    this.step([], this.elapsed(), this.last.aspect);
    this.emitLive([], null);
  }

  private onFrame(frame: EngineFrame): void {
    if (this.modeNow === 'off') return;
    // Engine khởi động lại thì đồng hồ của nó về 0.
    if (this.last && frame.t < this.last.t) {
      this.release();
      this.session = { ...this.session, gesture: initialSession().gesture };
    }
    this.last = { t: frame.t, at: this.deps.now(), aspect: frame.aspect };
    const { commands, times, deviceMs } = this.step(frame.hands, frame.t, frame.aspect);
    const latency = Date.now() - frame.arrivedAt;
    this.deps.metrics.add(frame.t, latency, { vision: frame.inferenceMs, ...times, device: deviceMs });
    this.deps.out.frame(frame, this.emitLive(commands, frame), commands, latency);
  }

  private step(hands: readonly HandSample[], t: number, aspect: number): Pick<SessionResult, 'commands' | 'times'> & { deviceMs: number } {
    const config = this.deps.config();
    const isControlling = this.modeNow === 'on' || this.modeNow === 'test';
    const context: SessionContext = {
      profile: activeProfile(config), displays: this.deps.displays(), calibrations: config.calibrations, displaySensitivity: config.displaySensitivity,
      hand: config.hand, aspect, isPaused: !isControlling, now: this.deps.now,
    };
    const result = stepSession(this.followMouse(), hands, t, context);
    const wasActive = this.view?.control != null;
    this.session = result.state;
    this.view = result.view;
    const sentAt = this.deps.now();
    if (this.modeNow === 'on') this.deps.input.execute(result.commands);
    const deviceMs = this.deps.now() - sentAt;
    if (this.modeNow === 'calibrating') this.stepCalibration(t);
    if (result.isPauseToggled) this.togglePause();
    if (result.switchedTo) this.announceSwitch(result.switchedTo);
    if (wasActive !== (result.view.control != null)) this.deps.out.stateChanged();
    return { commands: result.commands, times: result.times, deviceMs };
  }

  /** Cử chỉ tạm dừng. Đang hiệu chỉnh thì nó huỷ việc đó, để người đang nằm khỏi phải với tới bàn phím. */
  private togglePause(): void {
    if (this.modeNow === 'calibrating') return this.closeCalibration();
    if (this.modeNow === 'on') return this.pause();
    this.resume();
  }

  /** Không có tay thì người dùng có thể đang dùng chuột thật: lần điều khiển sau bắt đầu từ chỗ, và từ màn, có con trỏ. */
  private followMouse(): SessionState {
    const actual = this.view?.control ? null : this.deps.input.position();
    if (!actual) return this.session;
    const isSwitching = activeProfile(this.deps.config()).displays.mode === 'switching';
    return { ...this.session, targetId: isSwitching ? null : this.session.targetId, cursor: { ...this.session.cursor, position: actual } };
  }

  private announceSwitch(id: string): void {
    const display = this.deps.displays().find((d) => d.id === id);
    if (display) this.deps.out.switched(display);
    this.deps.out.stateChanged();
  }

  private stepCalibration(t: number): void {
    if (!this.calibration || this.calibration.doneAt) return;
    const { control, gesture: { hand, isPointing, lastSeen } } = this.session;
    const at = control && hand && isPointing && lastSeen === t ? { control: control.at, palm: hand.palm } : null;
    const state = stepCalibration(this.calibration.state, at, t);
    this.calibration = { ...this.calibration, state, doneAt: state.range ? this.deps.now() : null };
    if (state.range) this.saveRange(state.range);
    this.showCalibration();
  }

  private saveRange(range: Range): void {
    const config = this.deps.config();
    const { point } = activeProfile(config).pointer;
    this.deps.saveConfig({ ...config, calibrations: [...config.calibrations.filter((c) => c.point !== point), { point, ...range, createdAt: new Date().toISOString() }] });
    this.deps.out.log(`đã hiệu chỉnh tầm tay cho ${point}: ngang ${Math.hypot(range.right.x, range.right.y).toFixed(2)}, dọc ${Math.hypot(range.down.x, range.down.y).toFixed(2)} lòng bàn tay`);
  }

  private showCalibration(): void {
    if (!this.calibration) return;
    const { state } = this.calibration;
    this.deps.out.calibration({ step: calibrationStep(state), progress: state.progress, hand: state.hand, reached: state.reached, problem: state.problem });
  }

  private closeCalibration(): void {
    if (!this.calibration) return;
    const { returnTo } = this.calibration;
    this.calibration = null;
    this.deps.out.calibration(null);
    this.release();
    if (returnTo === 'off') void this.stop();
    else this.setMode(returnTo === 'on' && !this.deps.input.isReady ? 'paused' : returnTo);
  }

  private emitLive(commands: Command[], frame: EngineFrame | null): Live {
    const view = this.view;
    const live: Live = {
      phase: view?.phase ?? 'idle', label: view?.label ?? null, confidence: view?.confidence ?? 0, hold: view?.hold ?? 0, side: view?.side ?? null,
      hand: frame?.hands.find((h) => h.side === view?.side)?.landmarks ?? null, control: view?.control ?? null, zone: view?.zone ?? null, cursor: this.session.cursor.position,
      brightness: frame?.brightness ?? null, metrics: this.deps.metrics.current, commands: this.modeNow === 'test' ? commands : [],
    };
    this.deps.out.live(live);
    return live;
  }
}
