import { join } from 'node:path';
import { BrowserWindow, screen, type BrowserWindowConstructorOptions } from 'electron';
import type { Display } from '../engines/pointer';
import type { Point, Rect } from '../shared/geometry';
import type { EngineCommand, OverlayView } from '../shared/ipc';
import { ORIGIN } from './assets';

/** Dấu cạnh con trỏ. Cửa sổ đủ rộng cho chữ dài nhất, `gap` là khoảng chừa cho hình con trỏ. */
const HUD = { width: 240, height: 28, gap: 20 };
/** Dấu đi theo con trỏ mỗi chừng này mili giây, bằng một nhịp màn hình 60 Hz. */
const FOLLOW_MS = 16;
const PRELOAD = join(import.meta.dirname, '../preload');
const ICON = join(import.meta.dirname, '../renderer/icons/app.png');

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
    // Không có cửa sổ thì không có camera nào để tắt. Dựng nó chỉ để bảo tắt thì engine sập xong lại được dựng, rồi sập tiếp.
    if (!this.window && command.type === 'stop') return;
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
      this.pending = [];
      if (!window.isDestroyed()) window.destroy();
      this.onCrash(reason);
    });
    return window;
  }
}

export class UiWindow {
  private window: BrowserWindow | null = null;
  constructor(private readonly onClosed: () => void) {}

  get isOpen(): boolean { return this.window?.isVisible() ?? false; }
  owns(id: number): boolean { return this.window?.webContents.id === id; }
  send(channel: 'state' | 'live', value: unknown): void { this.window?.webContents.send(channel, value); }

  show(): void {
    if (this.window) {
      if (this.window.isMinimized()) this.window.restore();
      this.window.show();
      return this.window.focus();
    }
    const window = open('ui', { width: 1120, height: 760, minWidth: 900, minHeight: 620, autoHideMenuBar: true, backgroundColor: '#f4f4f1', title: 'Gesture Desktop Controller', icon: ICON });
    window.once('ready-to-show', () => window.show());
    // Đóng cửa sổ thì huỷ luôn để trả bộ nhớ; điều khiển vẫn chạy, mở lại hay thoát ở khay hệ thống.
    window.on('closed', () => { this.window = null; this.onClosed(); });
    this.window = window;
  }
}

/** Dấu nằm dưới bên phải con trỏ; sát mép màn thì lật sang bên kia để không bị cắt. */
export function besidePointer({ x, y }: Point, screenArea: Rect): Rect {
  const isLeft = x + HUD.gap + HUD.width > screenArea.x + screenArea.width;
  const isAbove = y + HUD.gap + HUD.height > screenArea.y + screenArea.height;
  return { x: Math.round(isLeft ? x - HUD.gap - HUD.width : x + HUD.gap), y: Math.round(isAbove ? y - HUD.gap - HUD.height : y + HUD.gap), width: HUD.width, height: HUD.height };
}

type HudView = Extract<OverlayView, { type: 'hud' }>;

/** Dấu cạnh con trỏ và hướng dẫn hiệu chỉnh, luôn nằm trên cùng. */
export class Overlays {
  private hud: BrowserWindow | null = null;
  private hudKey = '';
  private hudAt: Rect | null = null;
  private follow: NodeJS.Timeout | undefined;
  private guide: BrowserWindow | null = null;
  private measuring: Extract<OverlayView, { type: 'calibration' }> | null = null;

  /** `pointer` là chỗ con trỏ đang đứng, theo toạ độ của Electron. */
  constructor(private readonly pointer: () => Point) {}

  owns(id: number): boolean { return this.guide?.webContents.id === id; }

  showHud(view: HudView | null): void {
    if (!view) return this.closeHud();
    const key = JSON.stringify(view);
    if (this.hud && key === this.hudKey) return;
    this.hudKey = key;
    this.hud ??= this.openHud();
    this.hud.webContents.send('overlay', view);
  }

  private openHud(): BrowserWindow {
    const window = openFloating(HUD, () => { [this.hudKey, this.hudAt] = ['', null]; window.showInactive(); });
    this.follow = setInterval(() => this.followPointer(window), FOLLOW_MS);
    return window;
  }

  private closeHud(): void {
    clearInterval(this.follow);
    this.hud?.destroy();
    [this.hud, this.hudAt] = [null, null];
  }

  private followPointer(window: BrowserWindow): void {
    const at = this.pointer();
    const next = besidePointer(at, screen.getDisplayNearestPoint(at).bounds);
    if (window.isDestroyed() || (next.x === this.hudAt?.x && next.y === this.hudAt.y)) return;
    this.hudAt = next;
    window.setBounds(next);
    // Lật bên thì ba chấm cũng phải sang mép kia của cửa sổ, để luôn nằm sát con trỏ.
    window.webContents.send('overlay', { type: 'side', isLeft: next.x < at.x });
  }

  /** Phủ kín một màn, và nhận bàn phím để Esc huỷ được. Mở ở màn nào thì ở yên màn đó tới lúc đo xong. */
  showCalibration(view: Extract<OverlayView, { type: 'calibration' }> | null, display: Display | undefined): void {
    if (!view || (!this.guide && !display)) {
      this.guide?.destroy();
      this.guide = null;
      return;
    }
    this.measuring = view;
    this.guide ??= this.openGuide(display!);
    this.guide.webContents.send('overlay', view);
  }

  private openGuide({ bounds }: Display): BrowserWindow {
    const window = open('overlay', { ...overlayOptions, ...bounds, backgroundColor: '#1b1b1a', enableLargerThanScreen: true });
    window.setAlwaysOnTop(true, 'screen-saver');
    // Lời hướng dẫn đầu tiên tới trước khi trang tải xong nên bị mất: gửi lại, đừng để màn hình trống tới khi camera có hình.
    window.webContents.on('did-finish-load', () => { window.setBounds(bounds); window.show(); window.webContents.send('overlay', this.measuring); });
    return window;
  }
}
