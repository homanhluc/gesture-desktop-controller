import type { InputController, Lens } from '../engines/device';
import { SAMPLE_TAKES, shapeOf, startSampling, stepSampling, type HandSample, type Sampling } from '../engines/gesture';
import { NO_AIM, calibrationStep, headAt, initialCursor, initialLean, rangeFor, remember, startCalibration, stepCalibration, targetOf, type CalibrationState, type Display } from '../engines/pointer';
import { closeWheel, initialSession, stepSession, type Command, type SessionContext, type SessionResult, type SessionState } from '../engines/session';
import type { Action } from '../shared/actions';
import { MAX_SIGNS, type Config, type Range } from '../shared/config';
import type { Point, Rect } from '../shared/geometry';
import { isSwappable } from '../shared/gestures';
import type { AppStatus, CalibrationView, CameraState, ControlMode, EngineCommand, EngineFrame, EngineMessage, Live } from '../shared/ipc';
import type { Cue, Lesson } from '../shared/lesson';
import { cueAt, makeRound, type CueCall } from './drill';
import type { Focus } from './focus';
import { MetricsWindow } from './metrics';
import type { Bound } from './signs';

/** Không có khung hình mới lâu hơn mức này thì tự phát khung trống để phiên nhả mọi thao tác. */
export const STALL_MS = 250;
const TICK_MS = 50;
const CALIBRATION_DONE_MS = 2500;
/** Đầu phải ở yên chỗ mới chừng này mới tính là đã đổi tư thế: cúi xuống một chút, hay model bắt nhầm khuôn mặt khác thì ngắn hơn. */
const POSTURE_MS = 4000;
const CAMERA_FAILED = new Set(['denied', 'missing', 'busy', 'error']);

export interface Outputs {
  engine(command: EngineCommand): void;
  stateChanged(): void;
  live(live: Live): void;
  frame(frame: EngineFrame, live: Live, commands: readonly Command[], latencyMs: number): void;
  calibration(view: CalibrationView | null): void;
  cue(call: CueCall, t: number): void;
  log(message: string): void;
}
export interface ControllerDeps {
  input: InputController;
  metrics: MetricsWindow;
  config: () => Config;
  saveConfig: (config: Config) => void;
  displays: () => readonly Display[];
  /** Thế tay tự đặt, việc của từng thao tác và của từng ô trong các vòng, đã đổi ra lệnh của máy này. */
  bound: () => Bound;
  /** Vị trí con trỏ lúc bắt đầu, khi nền tảng không cho đọc liên tục. */
  pointer: () => Point | null;
  now: () => number;
  /** Kính lúp của máy, null là máy này không có. */
  lens: Lens | null;
  /** Người dùng đang bật kính lúp, và máy chưa từ chối mở nó. */
  isLensOn: () => boolean;
  /** Nút hay chữ ở gần một điểm, null là máy này không cho nhìn màn hình. */
  focus: Pick<Focus, 'targetAt' | 'stop'> | null;
  out: Outputs;
}

/** Việc làm cùng người dùng mà không gửi lệnh nào: ghi mẫu cử chỉ, hoặc ra đề. */
type Task = { returnTo: ControlMode } & (
  | { type: 'sample'; action: Action; id: string | null; state: Sampling }
  | { type: 'drill'; round: readonly Cue[]; startedAt: number | null; call: CueCall }
);

/** Trung tâm điều phối: nhận khung hình từ engine, chạy phiên điều khiển, gửi lệnh ra hệ điều hành. */
export class Controller {
  private modeNow: ControlMode = 'off';
  private session: SessionState = initialSession();
  private last: { t: number; at: number; aspect: number } | null = null;
  private view: SessionResult['view'] | null = null;
  private calibration: { state: CalibrationState; returnTo: ControlMode; doneAt: number | null } | null = null;
  private task: Task | null = null;
  /** Tầm tay của tư thế đầu vừa chuyển tới, và từ lúc nào. */
  private nextRange: { range: Range; since: number } | null = null;
  /** Tăng mỗi lần dừng, để lần bật đang chờ người dùng đồng ý không tự chạy sau khi đã bấm dừng. */
  private stops = 0;
  private timer: NodeJS.Timeout | null = null;
  camera: CameraState = { status: 'off', label: null, width: 0, height: 0, fps: 0, devices: [], detail: null };

  constructor(private readonly deps: ControllerDeps) {}

  get mode(): ControlMode { return this.modeNow; }
  get status(): AppStatus {
    const { status } = this.deps.input.state;
    if (this.camera.status === 'denied' || status === 'needsPermission' || status === 'needsConsent') return 'permissionRequired';
    if (this.camera.status === 'error' || status === 'error') return 'error';
    if (this.modeNow === 'off') return 'ready';
    if (this.camera.status === 'lost' || this.camera.status === 'missing' || this.camera.status === 'busy') return 'cameraDisconnected';
    if (this.modeNow === 'paused') return 'paused';
    return this.view?.control || this.view?.isAway ? 'active' : 'noHand';
  }

  get lesson(): Lesson | null {
    if (this.task?.type === 'drill') return { type: 'drill', ...this.task.call };
    if (this.task?.type !== 'sample') return null;
    const { takes, problem, hold } = this.task.state;
    return { type: 'sample', take: takes.length + 1, of: SAMPLE_TAKES, problem, isHolding: hold !== null };
  }

  async start(): Promise<void> {
    // Đang bật mà hệ điều hành vừa từ chối lệnh thì bấm Bật lại là xin lại quyền.
    if (this.modeNow === 'on' && this.deps.input.isReady) return;
    // Bấm phím bật tắt lúc đang đo là thôi đo; bật thẳng thì lớp phủ hiệu chỉnh nằm lại che kín màn hình.
    if (this.modeNow === 'calibrating') return this.closeCalibration();
    if (this.task) return this.closeTask();
    if (this.modeNow === 'paused') return this.resume();
    const { stops } = this;
    const isReady = await this.deps.input.start(this.deps.displays(), this.deps.config().displayId);
    if (stops !== this.stops) return isReady ? this.deps.input.stop() : undefined;
    if (isReady && this.mode !== 'on') this.enter('on');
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
    this.task = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.deps.out.engine({ type: 'stop' });
    this.session = initialSession();
    this.view = null;
    this.last = null;
    this.setMode('off');
    await this.deps.input.stop();
  }

  /** Ghi mẫu cho một cử chỉ mới, ghi lại cử chỉ `id`, hoặc đặt thế tay khác cho thao tác có sẵn `id`. */
  recordSign(action: Action, id: string | null): void {
    const { signs } = this.deps.config();
    if (!isSwappable(id) && !signs.some((s) => s.id === id) && signs.length >= MAX_SIGNS) return;
    this.begin({ type: 'sample', action, id, state: startSampling(), returnTo: this.modeToReturn });
  }

  /** Ra đề từng việc để ghi dữ liệu có nhãn. */
  drill(): void {
    const round = makeRound(Math.random);
    this.begin({ type: 'drill', round, startedAt: null, call: cueAt(round, 0)!, returnTo: this.modeToReturn });
  }

  cancelLesson(): void { this.closeTask(); }

  private get modeToReturn(): ControlMode { return this.task?.returnTo ?? this.calibration?.returnTo ?? this.modeNow; }

  private begin(task: Task): void {
    this.release();
    this.closeCalibration();
    this.task = task;
    this.enter(task.type === 'sample' ? 'sampling' : 'drilling');
    this.deps.out.stateChanged();
  }

  /** Đo tầm tay thoải mái. Bấm lại lúc đang đo thì đo từ đầu. */
  calibrate(): void {
    this.release();
    this.calibration = { state: startCalibration(), returnTo: this.modeToReturn, doneAt: null };
    this.task = null;
    this.enter('calibrating');
    this.showCalibration();
  }

  cancelCalibration(): void { this.closeCalibration(); }

  onEngine(message: EngineMessage): void {
    switch (message.type) {
      case 'frame': return this.onFrame(message.frame);
      case 'devices':
        this.camera = { ...this.camera, devices: message.devices };
        return this.deps.out.stateChanged();
      case 'camera': {
        const { type: _, ...state } = message;
        this.camera = { ...this.camera, ...state };
        this.deps.out.log(`camera: ${state.status}${state.detail ? ` (${state.detail})` : ''}`);
        if (state.status !== 'running') this.release();
        if (CAMERA_FAILED.has(state.status) && this.modeNow === 'calibrating') this.closeCalibration();
        if (CAMERA_FAILED.has(state.status)) this.closeTask();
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
    void this.deps.input.displaysChanged(this.deps.displays(), this.deps.config().displayId);
    if (this.modeNow === 'calibrating') this.closeCalibration();
    // Chạy ngay một khung trống với bố cục mới: phiên tự nhả nút và bỏ toạ độ cũ, không chờ khung hình kế tiếp.
    if (this.last) this.step([], this.elapsed(), this.last.aspect);
    this.deps.out.stateChanged();
  }

  configChanged(before: Config, after: Config): void {
    const isChanged = (...keys: (keyof Config)[]) => keys.some((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
    // Việc đang làm dở là của cài đặt cũ. Đổi màn thì phiên tự lo.
    if (isChanged('hand', 'range', 'gestures', 'signs', 'wheel', 'modes', 'lens', 'autoFocus')) this.release();
    // Đổi tay thì quên hẳn bàn tay đang bám, không thì tay cũ còn điều khiển tới khi nó rời khung hình.
    if (isChanged('hand')) this.session = { ...initialSession(), cursor: initialCursor(this.session.cursor.position) };
    // Tầm tay đổi thì chỗ đặt tay cũ không còn đúng, con trỏ bắt đầu lại từ chỗ nghỉ.
    if (isChanged('range')) this.session = { ...this.session, cursor: initialCursor(this.session.cursor.position), lean: initialLean() };
    if ((before.cameraId !== after.cameraId || before.quality !== after.quality) && this.modeNow !== 'off') this.startEngine();
  }

  private enter(mode: ControlMode): void {
    if (this.modeNow === 'off' || this.camera.status !== 'running') this.startEngine();
    this.session = { ...initialSession(), cursor: initialCursor(this.deps.input.position() ?? this.deps.pointer()) };
    this.timer ??= setInterval(() => this.watchdog(), TICK_MS);
    this.setMode(mode);
  }

  private startEngine(): void {
    this.deps.metrics.reset();
    const { cameraId, quality } = this.deps.config();
    this.deps.out.engine({ type: 'start', cameraId, quality });
  }

  private setMode(mode: ControlMode): void {
    if (mode === this.modeNow) return;
    this.modeNow = mode;
    this.deps.out.log(`chế độ: ${mode}`);
    this.deps.out.stateChanged();
  }

  /** Nhả mọi nút, đóng vòng đang mở và quên thao tác đang dở. Trạng thái cử chỉ giữ nguyên, nên ngón còn chạm phải mở ra rồi chạm lại mới nhấn tiếp. */
  private release(): void {
    this.deps.input.releaseAll();
    this.session = { ...closeWheel(this.session), interaction: initialSession().interaction, trail: [], lastPress: null, isMagnified: false, focus: NO_AIM };
    this.deps.lens?.show(false);
    this.deps.focus?.stop();
  }

  private elapsed(): number { return this.last ? this.last.t + (this.deps.now() - this.last.at) : 0; }

  private watchdog(): void {
    if (this.calibration?.doneAt && this.deps.now() - this.calibration.doneAt > CALIBRATION_DONE_MS) this.closeCalibration();
    this.stepDrill();
    if (!this.last || this.deps.now() - this.last.at < STALL_MS || this.modeNow === 'off') return;
    this.step([], this.elapsed(), this.last.aspect);
    this.emitLive(null);
  }

  private onFrame(frame: EngineFrame): void {
    if (this.modeNow === 'off') return;
    // Engine khởi động lại thì đồng hồ của nó về 0.
    if (this.last && frame.t < this.last.t) {
      this.release();
      this.session = { ...this.session, gesture: initialSession().gesture };
    }
    this.last = { t: frame.t, at: this.deps.now(), aspect: frame.aspect };
    const { commands, times, deviceMs } = this.step(frame.hands, frame.t, frame.aspect, frame.head);
    const latency = Date.now() - frame.arrivedAt;
    this.deps.metrics.add(frame.t, latency, { vision: frame.inferenceMs, ...times, device: deviceMs });
    this.deps.out.frame(frame, this.emitLive(frame), commands, latency);
  }

  /** Dùng mọi màn mà trên Wayland có màn chưa được chia sẻ: lệnh tới đó bị bỏ, nên con trỏ không được sang. */
  private reachable(): readonly Display[] {
    const displays = this.deps.displays();
    const { missingDisplays } = this.deps.input.state;
    return this.deps.config().displayId === null && missingDisplays.length > 0 ? displays.filter((d) => !missingDisplays.includes(d.id)) : displays;
  }

  /** Màn đang chọn chưa được chia sẻ: Wayland bỏ lệnh di tới đó nhưng vẫn nhận lệnh bấm, nên cú bấm sẽ rơi ở màn cũ. Không gửi gì cho tới khi được chia sẻ. */
  private get isTargetMissing(): boolean {
    const { displayId } = this.deps.config();
    const target = displayId === null ? undefined : targetOf(this.deps.displays(), displayId);
    return target !== undefined && this.deps.input.state.missingDisplays.includes(target.id);
  }

  private step(hands: readonly HandSample[], t: number, aspect: number, head?: Rect | null): Pick<SessionResult, 'commands' | 'times'> & { deviceMs: number } {
    const { now } = this.deps;
    const result = stepSession(this.followMouse(), hands, t, { config: this.modeNow === 'calibrating' ? { ...this.deps.config(), range: null } : this.deps.config(), displays: this.reachable(), aspect, isPaused: this.modeNow !== 'on' || this.isTargetMissing, ...this.deps.bound(), head, now, ...this.aids() });
    const statusBefore = this.status;
    this.session = result.state;
    this.view = result.view;
    const sentAt = now();
    if (this.modeNow === 'on') this.deps.input.execute(result.commands);
    this.deps.lens?.show(result.state.isMagnified);
    const deviceMs = now() - sentAt;
    if (this.modeNow === 'calibrating') this.stepCalibration(t, aspect);
    if (this.modeNow === 'on' || this.modeNow === 'paused') this.stepPosture(aspect);
    if (this.task?.type === 'sample') this.stepSample(this.task, hands, t);
    if (statusBefore !== this.status) this.deps.out.stateChanged();
    return { commands: result.commands, times: result.times, deviceMs };
  }

  /** Hai thứ giúp bấm trúng đích nhỏ, nếu máy làm được và người dùng đang bật. */
  private aids(): Pick<SessionContext, 'hasLens' | 'targetAt'> {
    const { lens, focus } = this.deps;
    const config = this.deps.config();
    return { hasLens: lens !== null && this.deps.isLensOn(), ...(config.autoFocus && focus && { targetAt: (at: Point) => focus.targetAt(at) }) };
  }

  /** Không có tay thì người dùng có thể đang dùng chuột thật: nhớ chỗ con trỏ đang đứng, để lúc tay trở lại còn biết mà gửi lệnh di. */
  private followMouse(): SessionState {
    const actual = this.view?.control ? null : this.deps.input.position();
    return actual ? { ...this.session, cursor: { ...this.session.cursor, position: actual } } : this.session;
  }

  private stepSample(task: Extract<Task, { type: 'sample' }>, hands: readonly HandSample[], t: number): void {
    const { hand, tracking, lastSeen } = this.session.gesture;
    const sample = hand && tracking === 'ready' && lastSeen === t ? hands.find((h) => h.side === hand.side) : undefined;
    const config = this.deps.config();
    const others = this.deps.bound().signs.filter((s) => s.id !== task.id);
    const state = stepSampling(task.state, sample && hand ? { ...hand, shape: shapeOf(sample, config.hand) } : null, others, t);
    const before = JSON.stringify(this.lesson);
    this.task = { ...task, state };
    if (state.takes.length >= SAMPLE_TAKES) return this.saveSign(task, state);
    if (JSON.stringify(this.lesson) !== before) this.deps.out.stateChanged();
  }

  private saveSign({ id, action }: Extract<Task, { type: 'sample' }>, { takes }: Sampling): void {
    const config = this.deps.config();
    const sign = { action, takes: takes.map((take) => take.map((v) => Math.round(v * 1e3) / 1e3)) };
    const isKnown = config.signs.some((s) => s.id === id);
    this.closeTask();
    this.deps.saveConfig(isSwappable(id)
      ? { ...config, gestures: { ...config.gestures, [id]: sign } }
      : { ...config, signs: isKnown ? config.signs.map((s) => (s.id === id ? { ...sign, id: s.id } : s)) : [...config.signs, { ...sign, id: crypto.randomUUID() }] });
    this.deps.out.log(`đã ghi thế tay cho ${isSwappable(id) ? id : 'cử chỉ riêng'}: ${JSON.stringify(action)}`);
  }

  /** Đếm giờ từ khung hình đầu tiên, vì mở camera mất vài giây. */
  private stepDrill(): void {
    if (this.task?.type !== 'drill' || this.camera.status !== 'running' || !this.last) return;
    const startedAt = this.task.startedAt ?? this.deps.now();
    const call = cueAt(this.task.round, this.deps.now() - startedAt);
    if (!call) return this.closeTask();
    const isNew = call.n !== this.task.call.n;
    this.task = { ...this.task, startedAt, call };
    if (!isNew) return;
    this.deps.out.cue(call, this.elapsed());
    this.deps.out.stateChanged();
  }

  private closeTask(): void {
    if (!this.task) return;
    const { returnTo } = this.task;
    this.task = null;
    this.leaveTo(returnTo);
  }

  /** Về lại chế độ trước khi đo, ghi mẫu hay ra đề. */
  private leaveTo(mode: ControlMode): void {
    this.release();
    if (mode === 'off') void this.stop();
    else this.setMode(mode === 'on' && !this.deps.input.isReady ? 'paused' : mode);
  }

  /** Đổi tư thế thì dùng lại tầm tay đã đo ở tư thế đó. Chờ tới lúc tay nghỉ mới đổi, để con trỏ không đổi tốc độ giữa chừng. */
  private stepPosture(aspect: number): void {
    const { presence: { head }, gesture: { hand, resting }, interaction } = this.session;
    const { postures, range: current } = this.deps.config();
    const range = head && rangeFor(postures, current, headAt(head.box, aspect));
    if (!range) { this.nextRange = null; return; }
    const now = this.deps.now();
    if (this.nextRange?.range !== range) this.nextRange = { range, since: now };
    const isResting = (!hand || resting.isOn) && interaction.phase !== 'dragging' && interaction.phase !== 'pressed';
    if (!isResting || now - this.nextRange.since < POSTURE_MS) return;
    this.nextRange = null;
    this.saveRange(range);
  }

  private stepCalibration(t: number, aspect: number): void {
    if (!this.calibration || this.calibration.doneAt) return;
    const { hand, aiming, lastSeen, contact } = this.session.gesture;
    // Chụm ba đầu ngón là thôi, để người đang nằm khỏi phải với tới bàn phím.
    if (contact?.touch === 'both') return this.closeCalibration();
    // Đo đúng điểm mà con trỏ đi theo, không thì tầm tay lệch với lúc dùng.
    const control = this.view?.control;
    const at = hand && control && aiming.isOn && lastSeen === t ? { control, palm: hand.palm } : null;
    const state = stepCalibration(this.calibration.state, at, t);
    this.calibration = { ...this.calibration, state, doneAt: state.range ? this.deps.now() : null };
    if (state.range) {
      const { head } = this.session.presence;
      const { postures } = this.deps.config();
      this.saveRange(state.range, head ? remember(postures, { head: headAt(head.box, aspect), range: state.range }) : postures);
    }
    this.showCalibration();
  }

  private saveRange(range: Range, postures = this.deps.config().postures): void {
    this.deps.saveConfig({ ...this.deps.config(), range, postures });
    this.deps.out.log(`tầm tay: ngang ${Math.hypot(range.right.x, range.right.y).toFixed(2)}, dọc ${Math.hypot(range.down.x, range.down.y).toFixed(2)} lòng bàn tay`);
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
    this.leaveTo(returnTo);
  }

  private emitLive(frame: EngineFrame | null): Live {
    const { view } = this;
    const live: Live = {
      phase: view?.phase ?? 'idle', touch: view?.touch ?? null, act: view?.act ?? null, sign: view?.sign ?? null, isAway: view?.isAway ?? false, scroll: view?.scroll ?? 0,
      hand: frame?.hands.find((h) => h.side === view?.side)?.landmarks ?? null, control: view?.control ?? null, zone: view?.zone ?? null, cursor: this.session.wheel?.from ?? this.session.cursor.position,
      wheel: view?.wheel ?? null, picked: view?.picked ?? null, isMagnified: this.session.isMagnified, focus: this.session.focus.shown,
      brightness: frame?.brightness ?? null, metrics: this.deps.metrics.current,
    };
    this.deps.out.live(live);
    return live;
  }
}
