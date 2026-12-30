import { join } from 'node:path';
import { BrowserWindow, screen, type BrowserWindowConstructorOptions } from 'electron';
import type { Display } from '../core/topology';
import { boundingBox, center, type Rect } from '../shared/geometry';
import type { CalibrationView, EngineCommand, OverlayView } from '../shared/ipc';
import { ORIGIN } from './assets';

const HUD = { width: 300, height: 52, margin: 14 };
const SWITCH = { width: 420, height: 440 };
const PRELOAD = join(import.meta.dirname, '../preload');

function open(page: 'ui' | 'engine' | 'overlay', options: BrowserWindowConstructorOptions): BrowserWindow {
  const window = new BrowserWindow({
    ...options, show: false,
    webPreferences: { preload: join(PRELOAD, `${page}.cjs`), contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, spellcheck: false, ...options.webPreferences },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  void window.loadURL(`${ORIGIN}/${page}/index.html`);
  return window;
}

const overlayOptions: BrowserWindowConstructorOptions = {
  frame: false, resizable: false, movable: false, minimizable: false, maximizable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, roundedCorners: false,
};

/** Lớp phủ trong suốt mà chuột bấm xuyên qua, nên không bao giờ chặn cú bấm của người dùng. */
function openFloating({ width, height }: { width: number; height: number }, onLoad: () => void): BrowserWindow {
  const window = open('overlay', { ...overlayOptions, width, height, transparent: true, focusable: false });
  window.setIgnoreMouseEvents(true);
  window.setAlwaysOnTop(true, 'screen-saver');
  window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  window.webContents.on('did-finish-load', onLoad);
  return window;
}

/** Cửa sổ ẩn giữ camera và model. Hỏng thì dựng lại, tối đa vài lần để không lặp vô hạn. */
export class EngineWindow {
  private window: BrowserWindow | null = null;
  private pending: EngineCommand[] = [];
  private isLoaded = false;
  constructor(private readonly onCrash: (reason: string) => void) {}

  send(command: EngineCommand): void {
    this.window ??= this.create();
    if (this.isLoaded) this.window.webContents.send('engine', command);
    else this.pending.push(command);
  }
  owns(id: number): boolean { return this.window?.webContents.id === id; }

  private create(): BrowserWindow {
    const window = open('engine', { webPreferences: { backgroundThrottling: false } });
    window.webContents.on('did-finish-load', () => {
      this.isLoaded = true;
      for (const command of this.pending.splice(0)) window.webContents.send('engine', command);
    });
    window.webContents.on('render-process-gone', (_, { reason }) => {
      this.window = null;
      this.isLoaded = false;
      if (!window.isDestroyed()) window.destroy();
      this.onCrash(reason);
    });
    return window;
  }
}

export class UiWindow {
  private window: BrowserWindow | null = null;
  constructor(private readonly shouldHide: () => boolean, private readonly onClosed: () => void) {}

  get isOpen(): boolean { return this.window?.isVisible() ?? false; }
  owns(id: number): boolean { return this.window?.webContents.id === id; }
  send(channel: 'state' | 'live' | 'calibration', value: unknown): void { this.window?.webContents.send(channel, value); }

  show(): void {
    if (this.window) {
      if (this.window.isMinimized()) this.window.restore();
      this.window.show();
      return this.window.focus();
    }
    const window = open('ui', { width: 1120, height: 760, minWidth: 900, minHeight: 620, autoHideMenuBar: true, backgroundColor: '#f4f5f2', title: 'Gesture Desktop Controller' });
    window.once('ready-to-show', () => window.show());
    // Đóng cửa sổ thì huỳ luôn để trả bộ nhớ; điều khiển vẫn chạy ở khay nếu người dùng chọn vậy.
    window.on('closed', () => {
      this.window = null;
      if (!this.shouldHide()) this.onClosed();
    });
    this.window = window;
  }
}

function switchView(target: Display, displays: readonly Display[], language: OverlayView['language']): OverlayView {
  const box = boundingBox(displays.map((d) => d.pixels));
  const share = ({ x, y, width, height }: Rect): Rect => ({ x: (x - box.x) / box.width, y: (y - box.y) / box.height, width: width / box.width, height: height / box.height });
  return { type: 'switch', language, name: target.name, aspect: box.width / box.height, monitors: displays.map((d) => ({ ...share(d.pixels), isTarget: d.id === target.id })) };
}

/** Thanh trạng thái, báo đổi màn và mục tiêu hiệu chỉnh, luôn nằm trên cùng. */
export class Overlays {
  private hud: BrowserWindow | null = null;
  private hudKey = '';
  private banner: BrowserWindow | null = null;
  private flash = () => {};
  private targets = new Map<string, BrowserWindow>();

  owns(id: number): boolean { return [...this.targets.values()].some((w) => w.webContents.id === id); }

  showHud(view: Extract<OverlayView, { type: 'hud' }> | null, display: Display | undefined): void {
    if (!view || !display) {
      this.hud?.destroy();
      this.hud = null;
      return;
    }
    const key = JSON.stringify([view, display.id, display.bounds]);
    if (this.hud && key === this.hudKey) return;
    this.hudKey = key;
    this.hud ??= openFloating(HUD, () => { this.hudKey = ''; this.hud?.showInactive(); });
    const { x, y, width } = display.bounds;
    const bounds = { x: Math.round(x + (width - HUD.width) / 2), y: y + HUD.margin, width: HUD.width, height: HUD.height };
    if (JSON.stringify(this.hud.getBounds()) !== JSON.stringify(bounds)) this.hud.setBounds(bounds);
    this.hud.webContents.send('overlay', view);
  }

  /** Hiện thoáng qua ở giữa màn vừa chuyển tới, đúng chỗ con trỏ bắt đầu, để mắt tìm thấy con trỏ ngay. */
  showSwitch(target: Display, displays: readonly Display[], language: OverlayView['language']): void {
    const middle = center(target.bounds);
    this.flash = () => {
      this.banner?.setBounds({ x: Math.round(middle.x - SWITCH.width / 2), y: Math.round(middle.y - SWITCH.height / 2), width: SWITCH.width, height: SWITCH.height });
      this.banner?.showInactive();
      this.banner?.webContents.send('overlay', switchView(target, displays, language));
    };
    if (!this.banner) this.banner = openFloating(SWITCH, () => this.flash());
    else if (!this.banner.webContents.isLoading()) this.flash();
  }

  closeSwitch(): void {
    this.banner?.destroy();
    this.banner = null;
  }

  showCalibration(view: CalibrationView | null, region: readonly Display[], language: OverlayView['language']): void {
    if (!view) {
      for (const window of this.targets.values()) window.destroy();
      this.targets.clear();
      return;
    }
    for (const display of region) {
      const window = this.targets.get(display.id) ?? this.openTarget(display);
      window.webContents.send('overlay', this.targetView(view, display, language));
    }
  }

  private openTarget(display: Display): BrowserWindow {
    const window = open('overlay', { ...overlayOptions, ...display.bounds, backgroundColor: '#12201c', enableLargerThanScreen: true });
    window.setAlwaysOnTop(true, 'screen-saver');
    window.webContents.on('did-finish-load', () => { window.setBounds(display.bounds); window.show(); });
    this.targets.set(display.id, window);
    return window;
  }

  private targetView(view: CalibrationView, display: Display, language: OverlayView['language']): OverlayView {
    const target = view.targets[Math.min(view.index, view.targets.length - 1)]!;
    const { x, y, width, height } = display.pixels;
    const isHere = target.x >= x && target.y >= y && target.x < x + width && target.y < y + height;
    return {
      type: 'calibration', language, index: view.index, total: view.targets.length, progress: view.progress, problem: view.problem, isDone: view.error !== null,
      target: isHere ? { x: (target.x - x) / width, y: (target.y - y) / height } : null,
    };
  }
}

export const cursorNow = () => screen.getCursorScreenPoint();
