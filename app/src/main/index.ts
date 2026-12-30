import { join } from 'node:path';
import { app, powerMonitor, screen, shell, systemPreferences } from 'electron';
import { createInput, FREE_FRAME_RATE, holdFrameRate, restoreFrameRate, stepFrameRateHold, type InputController } from '../engines/device';
import { displayAt, layoutSignature, nearestDisplay, usable, type Display } from '../engines/pointer';
import { activeProfile, type Config } from '../shared/config';
import type { AppState, ControlMode, EngineFrame, Live, Notice, NoticeCode, OverlayView } from '../shared/ipc';
import { packHand } from '../shared/recording';
import { parseConfig, serveApi, serveEngine, serveOverlay, type Handlers } from './api';
import { restrictPermissions, serveAssets } from './assets';
import { HIDDEN_FLAG, setAutostart } from './autostart';
import { Controller } from './controller';
import { readDisplays, watchDisplays } from './displays';
import { createLog } from './log';
import { MetricsWindow } from './metrics';
import { readPlatform } from './platform';
import { openRecorder, RECORD_FLAG } from './recorder';
import { FLAGS, Shortcuts, type ShortcutName } from './shortcuts';
import { defaultConfig, loadConfig, saveConfig } from './store';
import { createTray } from './tray';
import { EngineWindow, Overlays, UiWindow } from './windows';

const USAGE_MS = 2000;
const MAX_NOTICES = 6;
const HUD_HOLD_STEPS = 20;
const MAX_ENGINE_RESTARTS = 3;
const ENGINE_RESTART_WINDOW_MS = 60_000;

const platform = readPlatform(app.getVersion());
// Máy không có GPU dùng được (máy ảo, driver bị chặn) vẫn cần WebGL để đưa ảnh vào model. Cờ này bị coi là kém an toàn
// với trang web lạ; app chỉ nạp trang của chính nó.
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
// GNOME ngừng báo nhịp vẽ cho cửa sổ bị che kín, mỗi lần vẽ phải chờ 1 giây và kéo cả phần nhận tay chạy cùng GPU đứng theo.
if (process.platform === 'linux') app.commandLine.appendSwitch('disable-gpu-vsync');

function main(): void {
  const data = app.getPath('userData');
  const configFile = join(data, 'config.json');
  const heldCameraFile = join(data, 'camera-held');
  const loaded = loadConfig(configFile);
  let config = loaded.config;
  let displays: readonly Display[] = [];
  let notices: readonly Notice[] = [];
  let noticeId = 0;
  let engineCrashes: readonly number[] = [];
  let lastLive: Live | null = null;

  const log = createLog(join(data, 'logs'), () => config.logging);
  const warn = (message: string) => log.write('warn', message);
  const metrics = new MetricsWindow();
  const recordFolder = process.argv.find((a) => a.startsWith(RECORD_FLAG))?.slice(RECORD_FLAG.length);
  const recorder = recordFolder ? openRecorder(recordFolder, warn) : null;
  let recordedMode: ControlMode = 'off';
  const overlays = new Overlays();
  const ui = new UiWindow(() => config.closeToTray, () => app.quit());

  const buildState = (): AppState => ({
    config, mode: controller.mode, status: controller.status, camera: controller.camera, input: input.state, displays: [...displays], layout: layoutSignature(displays),
    targetId: controller.targetId, shortcuts: shortcuts.status, platform, notices: [...notices], recording: recorder?.folder ?? null,
  });
  const refresh = () => {
    const state = buildState();
    if (state.mode !== recordedMode) recorder?.write({ type: 'mode', mode: state.mode });
    recordedMode = state.mode;
    ui.send('state', state);
    updateTray(state);
    updateHud();
  };
  const notify = (code: NoticeCode, detail: string | null = null) => {
    log.write('info', `thông báo: ${code}${detail ? ` ${detail}` : ''}`);
    notices = [...notices.filter((n) => n.code !== code), { id: ++noticeId, code, detail }].slice(-MAX_NOTICES);
    recorder?.write({ type: 'notice', code });
    refresh();
  };

  /** Màn đang điều khiển, chưa rõ thì là màn đang có con trỏ. */
  const displayInUse = (): Display | undefined => {
    const usableDisplays = usable(displays);
    const at = lastLive?.cursor;
    return usableDisplays.find((d) => d.id === controller.targetId) ?? (at ? (displayAt(usableDisplays, at) ?? nearestDisplay(usableDisplays, at)) : undefined) ?? usableDisplays.find((d) => d.isPrimary);
  };
  /** Thanh trạng thái nằm ở màn đang điều khiển, nên chuyển màn là thấy nó nhảy theo. */
  const updateHud = () => {
    const isHidden = controller.mode === 'off' || controller.mode === 'calibrating';
    if (isHidden) overlays.closeSwitch();
    if (isHidden || !config.showHud) return overlays.showHud(null, undefined);
    const display = displayInUse();
    const view: Extract<OverlayView, { type: 'hud' }> = {
      type: 'hud', language: config.language, mode: controller.mode, status: controller.status, phase: lastLive?.phase ?? 'idle', label: lastLive?.label ?? null,
      hold: Math.round((lastLive?.hold ?? 0) * HUD_HOLD_STEPS) / HUD_HOLD_STEPS, display: displays.length > 1 ? (display?.name ?? null) : null,
    };
    overlays.showHud(view, display);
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

  const controller: Controller = new Controller({
    input, metrics, config: () => config, saveConfig: (next) => applyConfig(next), displays: () => displays, now: () => performance.now(),
    pointer: () => (process.platform === 'linux' ? screen.dipToScreenPoint(screen.getCursorScreenPoint()) : null),
    out: {
      engine: (command) => engine.send(command),
      stateChanged: () => refresh(),
      live: (live) => {
        lastLive = live;
        updateHud();
        if (ui.isOpen) ui.send('live', live);
      },
      frame: (frame, live, commands, latencyMs) => recorder?.write({
        type: 'frame', t: Math.round(frame.t * 10) / 10, aspect: frame.aspect, inferenceMs: Math.round(frame.inferenceMs * 10) / 10, latencyMs, brightness: frame.brightness,
        hands: frame.hands.map(packHand), phase: live.phase, label: live.label, confidence: Math.round(live.confidence * 1e3) / 1e3, cursor: live.cursor, commands,
      }),
      switched: (display) => {
        overlays.showSwitch(display, usable(displays), config.language);
        updateHud();
      },
      calibration: (view) => {
        const { pointer, mappings } = activeProfile(config);
        const stopWith = mappings.find((m) => m.enabled && m.action.type === 'togglePause')?.trigger ?? [];
        overlays.showCalibration(view && { type: 'calibration', language: config.language, point: pointer.point, stopWith, ...view }, displayInUse());
        ui.send('calibration', view);
      },
      notice: (code, detail) => notify(code, detail ?? null),
      log: (message) => log.write('info', message),
    },
  });

  const press = (name: ShortcutName) => (name === 'stop' ? void controller.emergencyStop() : controller.toggle());
  const shortcuts = new Shortcuts(platform, press, warn);

  function applyConfig(next: Config): void {
    const before = config;
    config = next;
    recorder?.write({ type: 'config', config });
    saveConfig(configFile, next);
    controller.configChanged(before, next);
    if (before.launchAtLogin !== next.launchAtLogin) setAutostart(next.launchAtLogin);
    if (JSON.stringify(before.shortcuts) !== JSON.stringify(next.shortcuts)) void shortcuts.register(next.shortcuts).then(refresh);
    refresh();
  }

  const updateDisplays = () => {
    const next = readDisplays(platform.os);
    if (layoutSignature(next) === layoutSignature(displays)) return;
    const isFirst = displays.length === 0;
    displays = next;
    recorder?.write({ type: 'displays', displays });
    log.write('info', `màn hình: ${layoutSignature(next)}`);
    if (isFirst) return;
    controller.displaysChanged();
    notify('displaysChanged');
  };

  const handlers: Handlers = {
    getState: async () => buildState(),
    control: async (action) => {
      if (action === 'start' || action === 'test' || action === 'calibrate') {
        if (platform.os === 'darwin' && !(await systemPreferences.askForMediaAccess('camera'))) return controller.onEngine({ type: 'camera', status: 'denied', label: null, width: 0, height: 0, fps: 0, detail: null, id: null });
        return action === 'start' ? controller.start() : action === 'test' ? controller.test() : controller.calibrate();
      }
      if (action === 'pause') return controller.pause();
      if (action === 'resume') return controller.resume();
      if (action === 'cancelCalibration') return controller.cancelCalibration();
      return action === 'emergencyStop' ? controller.emergencyStop() : controller.stop();
    },
    saveConfig: async (raw) => {
      const result = parseConfig(raw);
      if (!result.ok) return result;
      applyConfig(result.config);
      return { ok: true };
    },
    resetConfig: async () => {
      await controller.stop();
      applyConfig({ ...defaultConfig(), onboarded: true, language: config.language });
    },
    selectDisplay: async (id) => controller.selectDisplay(id),
    refreshDisplays: async () => { updateDisplays(); refresh(); },
    requestPermission: async () => {
      if (platform.os === 'darwin') systemPreferences.isTrustedAccessibilityClient(true);
      else await controller.start();
    },
    setupShortcuts: async () => {
      try {
        await shortcuts.install(config.shortcuts);
        refresh();
        return { ok: true, detail: null };
      } catch (error) {
        warn(`không cài được phím tắt: ${String(error)}`);
        return { ok: false, detail: String(error) };
      }
    },
    removeShortcuts: async () => { await shortcuts.uninstall(config.shortcuts); refresh(); },
    listCameras: async () => engine.send({ type: 'listDevices' }),
    dismissNotice: async (id) => { notices = notices.filter((n) => n.id !== id); refresh(); },
    markProblem: async () => { recorder?.write({ type: 'mark' }); },
    readLog: async () => log.read(),
    clearLog: async () => log.clear(),
    openLogFolder: async () => { await shell.openPath(log.folder); },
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
  void shortcuts.register(config.shortcuts).then(refresh);
  if (loaded.backup) notify(loaded.upgradedFrom === null ? 'configReset' : 'configUpgraded', loaded.backup);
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
  if (!(process.argv.includes(HIDDEN_FLAG) || config.startMinimized)) ui.show();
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
