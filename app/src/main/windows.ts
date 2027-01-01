import { join } from 'node:path';
import { BrowserWindow, screen, type BrowserWindowConstructorOptions } from 'electron';
import type { Display } from '../engines/pointer';
import type { Point, Rect } from '../shared/geometry';
import type { EngineCommand, OverlayView } from '../shared/ipc';
import { ORIGIN } from './assets';

/** Dấu cạnh con trỏ trên màn cao 1080, màn lớn hơn thì to theo. Cửa sổ đủ rộng cho chữ dài nhất, `gap` là khoảng chừa cho hình con trỏ, `edge` là lề quanh dấu cho vòng loang. */
const HUD = { width: 460, height: 116, edge: 30, gap: 20, screen: 1080, largest: 1.7 };
/** Cạnh của vòng chọn nhanh theo cạnh ngắn của màn hình. Con trỏ nằm dưới tâm vòng chừng `below`, để nó không che tên việc ở giữa. */
const WHEEL = { share: 0.58, smallest: 440, largest: 860, below: 0.075 };
/** Viền focus nằm ngoài vật, mép ngoài cách vật `pad`, nét son và mép trắng dày `line`. Khe còn lại phải đủ rộng để lúc bỏ qua viền không bỏ luôn mép của vật, không thì vật bị thấy nhỏ dần. Giọt nhỏ cạnh con trỏ kể cả viền trắng là `drop`, theo đơn vị của dấu. */
const FOCUS = { pad: 6, line: 3, drop: 26 };
/** Hình màn hình tới trễ, nên thứ app vừa vẽ còn nằm trong hình thêm chừng này. */
const SEEN_MS = 400;
/** Vòng đã đóng thì cửa sổ còn mở chừng này để diễn nốt. */
const WHEEL_LEAVE_MS = 480;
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
export function besidePointer({ x, y }: Point, screenArea: Rect): Rect & { isLeft: boolean; isAbove: boolean; scale: number } {
  const scale = Math.min(HUD.largest, Math.max(1, Math.min(screenArea.width, screenArea.height) / HUD.screen));
  const [width, height, edge] = [HUD.width, HUD.height, HUD.edge].map((length) => Math.round(length * scale)) as [number, number, number];
  // Lề quanh dấu trống trơn, nên được phép đè lên con trỏ và ra ngoài màn.
  const isLeft = x + HUD.gap + width - edge * 2 > screenArea.x + screenArea.width;
  const isAbove = y + HUD.gap + height - edge * 2 > screenArea.y + screenArea.height;
  return { x: Math.round(isLeft ? x - HUD.gap - width + edge : x + HUD.gap - edge), y: Math.round(isAbove ? y - HUD.gap - height + edge : y + HUD.gap - edge), width, height, isLeft, isAbove, scale };
}

/** Chỗ giọt nhỏ nằm trong cửa sổ của dấu: góc sát con trỏ. */
export function dropOf({ x, y, width, height, isLeft, isAbove, scale }: ReturnType<typeof besidePointer>): Rect {
  const [size, from] = [FOCUS.drop * scale, (HUD.edge - 4) * scale];
  return { x: isLeft ? x + width - from - size : x + from, y: isAbove ? y + height - from - size : y + from, width: size, height: size };
}

/** Bốn nét của viền quanh một vật. Chỉ nét viền là của app, còn bên trong vẫn là vật đó. */
export function frameOf({ x, y, width, height }: Rect): Rect[] {
  const [out, thick] = [FOCUS.pad + 1, FOCUS.line + 2];
  const [w, h] = [width + out * 2, height + out * 2];
  return [{ x: x - out, y: y - out, width: w, height: thick }, { x: x - out, y: y + height + out - thick, width: w, height: thick }, { x: x - out, y: y - out, width: thick, height: h }, { x: x + width + out - thick, y: y - out, width: thick, height: h }];
}

/** Vòng mở quanh con trỏ; sát mép màn thì lùi vào cho thấy đủ cả vòng. */
export function aroundPointer({ x, y }: Point, screenArea: Rect): Rect {
  const short = Math.min(screenArea.width, screenArea.height);
  const size = Math.round(Math.min(short, WHEEL.largest, Math.max(WHEEL.smallest, short * WHEEL.share)));
  const within = (at: number, from: number, length: number) => Math.round(Math.min(Math.max(at, from), from + length - size));
  return { x: within(x - size / 2, screenArea.x, screenArea.width), y: within(y - size * (0.5 + WHEEL.below), screenArea.y, screenArea.height), width: size, height: size };
}

type HudView = Extract<OverlayView, { type: 'hud' }>;
type WheelOverlay = Extract<OverlayView, { type: 'wheel' }>;

/** Dấu cạnh con trỏ, vòng chọn nhanh và hướng dẫn hiệu chỉnh, luôn nằm trên cùng. */
export class Overlays {
  private hud: BrowserWindow | null = null;
  private hudView: HudView | null = null;
  private hudKey = '';
  private hudAt: ReturnType<typeof besidePointer> | null = null;
  private follow: NodeJS.Timeout | undefined;
  private wheel: BrowserWindow | null = null;
  private wheelKey = '';
  private isWheelShown = false;
  private leaving: NodeJS.Timeout | undefined;
  private focus: BrowserWindow | null = null;
  private focusArea: Rect | null = null;
  private drawn: readonly { at: number; rects: readonly Rect[] }[] = [];
  private guide: BrowserWindow | null = null;
  private measuring: Extract<OverlayView, { type: 'calibration' }> | null = null;

  /** `pointer` là chỗ con trỏ đang đứng, theo toạ độ của Electron. */
  constructor(private readonly pointer: () => Point) {}

  owns(id: number): boolean { return this.guide?.webContents.id === id; }

  showHud(view: HudView | null): void {
    this.hudView = view;
    if (!view) return this.closeHud();
    // Vòng chọn nhanh đang nói thay cho nó.
    const shown: HudView = this.isWheelShown ? { ...view, phase: 'choosing' } : view;
    const key = JSON.stringify(shown);
    if (this.hud && key === this.hudKey) return;
    this.hudKey = key;
    this.hud ??= this.openHud();
    this.hud.webContents.send('overlay', shown);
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
    const { isLeft, isAbove, scale: _, ...bounds } = next;
    if (this.hudAt) this.remember([dropOf(this.hudAt)]);
    const before = this.hudAt;
    this.hudAt = next;
    window.setBounds(bounds);
    // Lật bên thì con dấu cũng phải sang góc kia của cửa sổ, để luôn nằm sát con trỏ.
    if (isLeft !== before?.isLeft || isAbove !== before.isAbove) window.webContents.send('overlay', { type: 'side', isLeft, isAbove });
  }

  /** `view` null là không điều khiển nữa: bỏ cửa sổ. Còn điều khiển thì cửa sổ được dựng sẵn và ẩn đi, vì nạp trang lúc mở thì vòng ra trễ. */
  showWheel(view: WheelOverlay | null): void {
    if (!view) {
      clearTimeout(this.leaving);
      this.wheel?.destroy();
      [this.wheel, this.wheelKey, this.isWheelShown] = [null, '', false];
      return;
    }
    this.wheel ??= openFloating({ width: WHEEL.smallest, height: WHEEL.smallest }, () => {});
    const key = view.wheel || view.picked ? JSON.stringify(view) : '';
    if (key === this.wheelKey) return;
    const wasOpen = this.wheelKey !== '';
    this.wheelKey = key;
    if (view.wheel && !wasOpen) this.openWheel(this.wheel);
    this.wheel.webContents.send('overlay', view);
    if (view.wheel || !wasOpen) return;
    clearTimeout(this.leaving);
    this.leaving = setTimeout(() => this.hideWheel(), WHEEL_LEAVE_MS);
  }

  private openWheel(window: BrowserWindow): void {
    clearTimeout(this.leaving);
    const at = this.pointer();
    window.setBounds(aroundPointer(at, screen.getDisplayNearestPoint(at).bounds));
    window.showInactive();
    this.isWheelShown = true;
  }

  private hideWheel(): void {
    this.wheel?.hide();
    this.isWheelShown = false;
    this.showHud(this.hudView);
  }

  /** Viền quanh vật mà cú bấm sẽ rơi vào. `area` null là không có vật nào, `isOn` false là không dùng tới: bỏ cửa sổ. */
  showFocus(isOn: boolean, area: Rect | null): void {
    if (!isOn) {
      this.focus?.destroy();
      [this.focus, this.focusArea, this.drawn] = [null, null, []];
      return;
    }
    this.focus ??= openFloating({ width: 1, height: 1 }, () => {});
    if (JSON.stringify(area) === JSON.stringify(this.focusArea)) return;
    if (this.focusArea) this.remember(frameOf(this.focusArea));
    this.focusArea = area;
    if (area) {
      const { pad } = FOCUS;
      this.focus.setBounds({ x: Math.round(area.x) - pad, y: Math.round(area.y) - pad, width: Math.round(area.width) + pad * 2, height: Math.round(area.height) + pad * 2 });
      this.focus.showInactive();
    }
    this.focus.webContents.send('overlay', { type: 'focus', isOn: area !== null });
  }

  /** Những gì app đang vẽ hay vừa vẽ lên màn, để lúc nhìn màn hình thì không tưởng đó là nút. */
  get marks(): readonly Rect[] {
    const now = Date.now();
    const current = [...(this.hudAt ? [dropOf(this.hudAt)] : []), ...(this.focusArea ? frameOf(this.focusArea) : [])];
    return [...current, ...this.drawn.filter((d) => now - d.at < SEEN_MS).flatMap((d) => d.rects)];
  }

  private remember(rects: readonly Rect[]): void {
    const now = Date.now();
    this.drawn = [...this.drawn.filter((d) => now - d.at < SEEN_MS), { at: now, rects }];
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
