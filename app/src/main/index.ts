import { rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { app, powerMonitor, screen, shell, systemPreferences } from 'electron';
import { createInput, FREE_FRAME_RATE, GnomeLens, holdFrameRate, HostLens, restoreFrameRate, stepFrameRateHold, type InputController, type LensReply } from '../engines/device';
import { layoutSignature, targetOf, type Display } from '../engines/pointer';
import { actionName, isCloseApp, ringOf, type Action } from '../shared/actions';
import { isLensOn, jobOf, slotsOf, waitMs, type Config, type ShortcutName } from '../shared/config';
import { SWAPPABLE } from '../shared/gestures';
import { translate } from '../shared/i18n';
import type { AppState, ControlMode, EngineFrame, Live, Notice, NoticeCode, ShownSlot } from '../shared/ipc';
import { packHand } from '../shared/recording';
import { convert, type Point } from '../shared/geometry';
import { MODES, type RingId } from '../shared/wheel';
import { parseConfig, serveApi, serveEngine, serveOverlay, type Handlers } from './api';
import { restrictPermissions, serveAssets } from './assets';
import { Controller } from './controller';
import { needsOf, openPage } from './darwin';
import { Focus, shotEyes, streamEyes } from './focus';
import { isUnplugged, readDisplays, watchDisplays } from './displays';
import { createLog } from './log';
import { MetricsWindow } from './metrics';
import { readPlatform } from './platform';
import { openRecorder, RECORD_FLAG } from './recorder';
import { FLAGS, Shortcuts } from './shortcuts';
import { bind } from './signs';
import { loadConfig, saveConfig, upgradeNews } from './store';
import { createTray } from './tray';
import { EngineWindow, Overlays, UiWindow } from './windows';

const USAGE_MS = 2000;
const MAX_ENGINE_RESTARTS = 3;
const ENGINE_RESTART_WINDOW_MS = 60_000;
/** Trang quyền camera của từng hệ điều hành. */
const CAMERA_SETTINGS: Partial<Record<string, string>> = { win32: 'ms-settings:privacy-webcam', darwin: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Camera' };

/** Bản cũ cho chọn khởi động cùng máy. Tuỳ chọn đó đã bỏ, nên gỡ mục đã đăng ký, không thì người dùng hết chỗ tắt. */
function removeAutostart(): void {
  if (process.platform !== 'linux') return app.setLoginItemSettings({ openAtLogin: false });
  rmSync(join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'autostart/gesture-desktop-controller.desktop'), { force: true });
}

const platform = readPlatform(app.getVersion());
// Máy không có GPU dùng được (máy ảo, driver bị chặn) vẫn cần WebGL để đưa ảnh vào model. Cờ này bị coi là kém an toàn
// với trang web lạ; app chỉ nạp trang của chính nó.
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
// Cửa sổ bị che hay ở không gian làm việc khác thì XWayland giữ mỗi lần vẽ qua GPU 1 giây, kéo cả phần nhận tay chạy cùng GPU đứng theo.
// Vẽ cửa sổ bằng CPU thì không còn gì để chờ; WebGL của phần nhận tay vẫn chạy trên GPU.
if (process.platform === 'linux') app.commandLine.appendSwitch('disable-gpu-compositing');

function main(): void {
  const data = app.getPath('userData');
  const configFile = join(data, 'config.json');
  const heldCameraFile = join(data, 'camera-held');
  const loaded = loadConfig(configFile);
  let config = loaded.config;
  let bound = bind(config, platform.os);
  let displays: readonly Display[] = [];
  let notices: readonly Notice[] = [];
  let noticeId = 0;
  let engineCrashes: readonly number[] = [];
  let lastLive: Live | null = null;

  const log = createLog(join(data, 'logs'));
  const warn = (message: string) => log.write('warn', message);
  const metrics = new MetricsWindow();
  const recordFolder = process.argv.find((a) => a.startsWith(RECORD_FLAG))?.slice(RECORD_FLAG.length);
  const recorder = recordFolder ? openRecorder(recordFolder, warn) : null;
  let recordedMode: ControlMode = 'off';
  // Wayland không cho đọc con trỏ thật, nên ở đó dùng chỗ app vừa đưa nó tới.
  const overlays = new Overlays(() => (platform.session === 'wayland' && input.lastSent ? screen.screenToDipPoint(input.lastSent) : screen.getCursorScreenPoint()));
  // Đóng cửa sổ giữa chừng thì không còn ai đọc lời hướng dẫn: thôi ghi mẫu và thôi ra đề.
  const ui = new UiWindow(() => controller.cancelLesson());

  const buildState = (): AppState => ({
    config, mode: controller.mode, status: controller.status, camera: controller.camera, input: input.state, displays: [...displays],
    targetId: config.displayId === null ? null : (target()?.id ?? null), shortcuts: shortcuts.status, platform, notices: [...notices], recording: recorder?.folder ?? null, lesson: controller.lesson,
  });
  const refresh = () => {
    const state = buildState();
    if (state.mode !== recordedMode) recorder?.write({ type: 'mode', mode: state.mode });
    recordedMode = state.mode;
    ui.send('state', state);
    updateTray(state);
    updateOverlays();
  };
  const notify = (code: NoticeCode, detail: string | null = null) => {
    log.write('info', `thông báo: ${code}${detail ? ` ${detail}` : ''}`);
    notices = [...notices.filter((n) => n.code !== code), { id: ++noticeId, code, detail }];
    recorder?.write({ type: 'notice', code });
    refresh();
  };

  // macOS dùng một hệ toạ độ cho cả chuột lẫn cửa sổ, và Electron ở đó không có hai hàm đổi này.
  const toDip = (p: Point) => (platform.os === 'darwin' ? p : screen.screenToDipPoint(p));
  const toPixels = (p: Point) => (platform.os === 'darwin' ? p : screen.dipToScreenPoint(p));
  const target = () => targetOf(displays, config.displayId);
  const nameOf = (action: Action) => actionName(action, config.language, platform.os);
  /** Ô nào máy này không làm được việc của nó thì không vẽ. */
  const shownIn = (ring: RingId): (ShownSlot | null)[] => {
    const all = ring === 'modes' ? MODES.map((job) => ({ job, name: translate(config.language, `mode.${job}`), isHeld: false }))
      : slotsOf(config, ring).map((job) => job && { job, name: nameOf(job), isHeld: isCloseApp(job) });
    return all.map((shown, slot) => (bound.rings[ring]?.[slot] ? shown : null));
  };
  const updateOverlays = () => {
    const isRunning = controller.mode === 'on' || controller.mode === 'paused';
    const { phase = 'idle', touch = null, act = null, sign = null, scroll = 0, wheel = null, picked = null, isMagnified = false, focus = null } = lastLive ?? {};
    overlays.showFocus(isRunning && config.autoFocus && platform.hasSight, focus && convert(focus, toDip));
    // Không thao tác nào mở vòng thì khỏi dựng sẵn cửa sổ của nó.
    const hasWheel = SWAPPABLE.some((id) => ringOf(config.gestures[id].action));
    const ring = wheel?.ring ?? picked?.ring ?? 'quick';
    const title = ring === 'quick' || ring === 'modes' ? null : translate(config.language, `mode.${ring}`);
    overlays.showWheel(isRunning && hasWheel ? { type: 'wheel', language: config.language, title, slots: shownIn(ring), wheel, picked } : null);
    // Đang giơ thế nào thì nói tên việc của thế đó. Kính lúp mở thì dấu cũng bị phóng to và che mất chỗ đang ngắm, nên ẩn đi như lúc vòng mở. Chuột phải và ba ngón ra việc ngay nên chỉ cần hình.
    const action = jobOf(config, sign ?? (touch === 'middle' ? touch : act));
    overlays.showHud(isRunning && config.showHud ? {
      type: 'hud', language: config.language, status: controller.status, camera: controller.camera.status, phase: isMagnified ? 'choosing' : phase, touch, act, scroll,
      action, name: sign && action ? nameOf(action) : '', holdMs: waitMs(config, sign),
    } : null);
  };

  const input: InputController = createInput({
    platform, guardFile: join(import.meta.dirname, 'guard.js'), tokenFile: join(data, 'portal-token'), log: warn, onChange: () => refresh(),
  });

  const engine = new EngineWindow((reason) => {
    log.write('error', `engine dừng đột ngột: ${reason}`);
    const now = Date.now();
    engineCrashes = [...engineCrashes.filter((t) => now - t < ENGINE_RESTART_WINDOW_MS), now];
    controller.onEngineCrash(engineCrashes.length <= MAX_ENGINE_RESTARTS);
  });

  /** Máy không mở được kính lúp thì thôi thử, kẻo con trỏ chậm lại mà màn hình không phóng. Người dùng tắt bật lại trong Cài đặt thì thử lại. */
  let isLensRefused = false;
  const onLensFail = (reply: LensReply) => {
    isLensRefused = true;
    if (reply === 'shortcutOff') return notify('zoomShortcut');
    warn(`kính lúp lỗi: ${reply.error}`);
    notify('lensFailed');
  };

  const controller: Controller = new Controller({
    input, metrics, config: () => config, saveConfig: (next) => applyConfig(next), displays: () => displays, bound: () => bound, now: () => performance.now(),
    lens: !platform.hasLens ? null : platform.os === 'linux' ? new GnomeLens(warn) : new HostLens(join(import.meta.dirname, 'lens.js'), onLensFail),
    isLensOn: () => isLensOn(config, platform.os) && !isLensRefused,
    focus: platform.hasSight ? new Focus(platform.session === 'wayland' ? streamEyes(input, warn) : shotEyes(() => displays, warn), () => overlays.marks.map((mark) => convert(mark, toPixels))) : null,
    pointer: () => (process.platform === 'linux' ? screen.dipToScreenPoint(screen.getCursorScreenPoint()) : null),
    out: {
      engine: (command) => engine.send(command),
      stateChanged: () => refresh(),
      live: (live) => {
        lastLive = live;
        updateOverlays();
        if (ui.isOpen) ui.send('live', live);
      },
      frame: (frame, live, commands, latencyMs) => recorder?.write({
        type: 'frame', t: Math.round(frame.t * 10) / 10, aspect: frame.aspect, inferenceMs: Math.round(frame.inferenceMs * 10) / 10, latencyMs, brightness: frame.brightness,
        hands: frame.hands.map(packHand), ...(frame.head !== undefined && { head: frame.head }), phase: live.phase, touch: live.touch, cursor: live.cursor, commands,
        ...(live.wheel && { ring: live.wheel.ring, lit: live.wheel.lit }), ...(live.picked && { picked: live.picked }),
      }),
      calibration: (view) => overlays.showCalibration(view && { type: 'calibration', language: config.language, ...view }, target()),
      cue: ({ cue, ms }, t) => recorder?.write({ type: 'cue', cue, t: Math.round(t * 10) / 10, ms }),
      log: (message) => log.write('info', message),
    },
  });

  const press = (name: ShortcutName) => (name === 'stop' ? void controller.stop() : controller.toggle());
  const shortcuts = new Shortcuts(platform, press, warn);

  function applyConfig(next: Config): void {
    const before = config;
    config = next;
    bound = bind(config, platform.os);
    recorder?.write({ type: 'config', config });
    saveConfig(configFile, next);
    controller.configChanged(before, next);
    if (before.lens !== next.lens) isLensRefused = false;
    refresh();
    if (platform.os === 'darwin') askDarwin(before, next);
  }

  /** macOS còn đòi người dùng bật thêm gì thì nói rõ và mở đúng trang đó. */
  function askDarwin(before: Config, next: Config): void {
    try {
      for (const need of needsOf(before, next)) {
        notify(need);
        void openPage(need);
      }
    } catch (error) {
      warn(`không hỏi được quyền của macOS: ${String(error)}`);
    }
  }

  const updateDisplays = () => {
    const next = readDisplays(platform.os);
    if (layoutSignature(next) === layoutSignature(displays)) return;
    const isFirst = displays.length === 0;
    const isTargetLost = isUnplugged(config.displayId, displays, next);
    displays = next;
    recorder?.write({ type: 'displays', displays });
    log.write('info', `màn hình: ${layoutSignature(next)}`);
    if (isFirst) return;
    controller.displaysChanged();
    if (isTargetLost) notify('targetLost', config.displayId);
  };

  /** macOS chỉ mở camera sau khi người dùng cho phép. */
  const mayUseCamera = async () => {
    if (platform.os !== 'darwin' || (await systemPreferences.askForMediaAccess('camera'))) return true;
    controller.onEngine({ type: 'camera', status: 'denied', label: null, width: 0, height: 0, fps: 0, detail: null });
    return false;
  };

  const handlers: Handlers = {
    getState: async () => buildState(),
    control: async (action) => {
      switch (action) {
        case 'start':
        case 'calibrate':
        case 'drill':
          if (!(await mayUseCamera())) return;
          if (action === 'calibrate') return controller.calibrate();
          // Đề ra mà không ghi lại thì chỉ mất công người dùng.
          if (action === 'drill') return recorder ? controller.drill() : undefined;
          // Chưa có quyền Accessibility thì macOS tự mở hộp thoại dẫn tới đúng chỗ cấp quyền.
          if (platform.os === 'darwin') systemPreferences.isTrustedAccessibilityClient(true);
          return controller.start();
        case 'stop': return controller.stop();
        case 'pause': return controller.pause();
        case 'resume': return controller.resume();
        case 'cancelCalibration': return controller.cancelCalibration();
        case 'cancelLesson': return controller.cancelLesson();
        case 'quit': return app.quit();
      }
    },
    saveConfig: async (raw) => {
      const result = parseConfig(raw);
      if (!result.ok) return result;
      applyConfig(result.config);
      return { ok: true };
    },
    setupShortcuts: async () => {
      try {
        await shortcuts.install();
        refresh();
        return { ok: true, detail: null };
      } catch (error) {
        warn(`không cài được phím tắt: ${String(error)}`);
        return { ok: false, detail: String(error) };
      }
    },
    openCameraSettings: async () => {
      const page = CAMERA_SETTINGS[platform.os];
      if (page) await shell.openExternal(page);
    },
    dismissNotice: async (id) => { notices = notices.filter((n) => n.id !== id); refresh(); },
    markProblem: async () => { recorder?.write({ type: 'mark' }); },
    recordSign: async (action, id) => { if (await mayUseCamera()) controller.recordSign(action, id); },
  };

  recorder?.write({ type: 'start', version: platform.version, platform, config, displays: readDisplays(platform.os) });
  updateDisplays();
  const updateTray = createTray({
    show: () => ui.show(), start: () => void controller.start(), pause: () => controller.pause(), resume: () => controller.resume(),
    stop: () => void controller.stop(), quit: () => app.quit(),
  });
  // Lần trước app bị giết khi đang giữ nhịp camera thì giờ trả lại.
  restoreFrameRate(heldCameraFile);
  let frameRate = FREE_FRAME_RATE;
  const keepFrameRate = ({ t, hands }: EngineFrame) => {
    const before = frameRate.stage;
    frameRate = stepFrameRateHold(frameRate, t, hands.length > 0);
    if (frameRate.stage === before) return;
    if (frameRate.stage === 'trying') holdFrameRate(app.getAppMetrics().map((p) => p.pid), heldCameraFile);
    if (frameRate.stage === 'free') restoreFrameRate(heldCameraFile);
    log.write('info', `nhịp camera: ${{ trying: 'thử giữ cố định', held: 'giữ cố định, vẫn thấy tay', free: 'quá tối, trả lại cho camera tự chỉnh' }[frameRate.stage]}`);
  };
  serveApi((id) => ui.owns(id), handlers, warn);
  serveEngine((id) => engine.owns(id), (message) => {
    if (message.type === 'camera') {
      recorder?.write({ type: 'camera', status: message.status, label: message.label, width: message.width, height: message.height, fps: message.fps });
      restoreFrameRate(heldCameraFile);
      frameRate = FREE_FRAME_RATE;
    }
    if (message.type === 'frame') keepFrameRate(message.frame);
    controller.onEngine(message);
  });
  serveOverlay((id) => overlays.owns(id), () => controller.cancelCalibration());
  watchDisplays(updateDisplays);
  void shortcuts.register().then(refresh);
  if (loaded.upgradedFrom !== null) removeAutostart();
  const news = upgradeNews(loaded);
  if (news) notify(news, loaded.backup);
  log.write('info', `khởi động ${platform.version} trên ${platform.os} ${platform.release} ${platform.session ?? ''} ${platform.desktop ?? ''}`);

  setInterval(() => {
    const all = app.getAppMetrics();
    metrics.setUsage(all.reduce((s, p) => s + p.cpu.percentCPUUsage, 0), all.reduce((s, p) => s + p.memory.workingSetSize, 0) / 1024);
  }, USAGE_MS).unref();

  const stopForLock = () => { if (controller.mode !== 'off') void controller.stop().then(() => notify('screenLocked')); };
  powerMonitor.on('suspend', stopForLock);
  powerMonitor.on('lock-screen', stopForLock);
  app.on('second-instance', (_, argv) => {
    const name = (Object.keys(FLAGS) as ShortcutName[]).find((n) => argv.includes(FLAGS[n]));
    if (name) press(name);
    else ui.show();
  });
  app.on('activate', () => ui.show());
  // Nhả chuột đồng bộ trước khi thoát, kể cả khi hệ thống đang tắt máy.
  let isClosed = false;
  app.on('before-quit', (event) => {
    input.dispose();
    restoreFrameRate(heldCameraFile);
    void controller.stop();
    if (!recorder || isClosed) return;
    // Ghi nốt phần dữ liệu còn trong bộ đệm rồi mới thoát hẳn.
    event.preventDefault();
    isClosed = true;
    void recorder.close().then(() => app.quit());
  });
  process.on('uncaughtException', (error) => {
    input.releaseAll();
    log.write('error', `lỗi không lường trước: ${error.stack ?? error.message}`);
  });
  ui.show();
}

/** Trên Wayland, app chạy qua XWayland: chỉ ở đó cửa sổ mới tự đặt được vị trí và nằm trên cùng. */
const isMissingX11 = platform.session === 'wayland' && !app.commandLine.hasSwitch('ozone-platform');
if (isMissingX11) {
  app.relaunch({ args: [...process.argv.slice(1), '--ozone-platform=x11'] });
  app.exit(0);
} else if (!app.requestSingleInstanceLock() || process.argv.includes(FLAGS.stop)) {
  // App đang chạy đã nhận lệnh qua sự kiện second-instance; còn nếu chưa chạy thì không có gì để dừng.
  app.quit();
} else {
  // Mọi cửa sổ đóng không có nghĩa là thoát: app còn sống ở khay hệ thống.
  app.on('window-all-closed', () => {});
  void app.whenReady().then(() => {
    serveAssets(join(import.meta.dirname, '../renderer'));
    restrictPermissions();
    main();
  });
}
