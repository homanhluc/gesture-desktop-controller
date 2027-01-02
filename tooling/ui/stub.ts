// Tiến trình chính giả cho giao diện: nạp trang và lưu cấu hình bằng chính mã của app, còn trạng thái, số liệu tay và overlay do bài thử đặt.
// Nhờ vậy xem được mọi tình huống (mất camera, thiếu quyền, từng bước hiệu chỉnh) mà không cần camera hay bàn tay.
import { join } from 'node:path';
import { app, BrowserWindow, ipcMain, type BrowserWindowConstructorOptions } from 'electron';
import { ORIGIN, restrictPermissions, serveAssets } from '../../app/src/main/assets';
import { loadConfig, saveConfig } from '../../app/src/main/store';
import { configSchema, type Config } from '../../app/src/shared/config';
import type { AppState, Live, OverlayView } from '../../app/src/shared/ipc';

const FILE = join(app.getPath('userData'), 'config.json');
const display = (id: string, name: string, x: number, y: number, width: number, height: number): AppState['displays'][number] => ({
  id, name, isPrimary: id === 'laptop', isInternal: id === 'laptop', pixels: { x, y, width, height }, bounds: { x, y, width, height }, scale: 1, mirrorOf: null, rotation: 0,
});

/** Các ca tìm nút bằng lời tiếng Việt, nên không theo ngôn ngữ mặc định của app. */
let config: Config = { ...loadConfig(FILE).config, language: 'vi' };
/** Máy thường gặp nhất: một màn, một camera. Nhiều hơn thì ca thử tự cắm thêm bằng `plug`. */
let state: Omit<AppState, 'config'> = {
  mode: 'off', status: 'ready', targetId: 'laptop', notices: [], recording: null, lesson: null,
  camera: { status: 'off', label: null, width: 0, height: 0, fps: 0, devices: [{ id: '1', label: 'Integrated Camera' }], detail: null },
  input: { backend: 'x11', status: 'idle', reason: null, missingDisplays: [] },
  displays: [display('laptop', 'eDP-1', 0, 1080, 1920, 1200)],
  shortcuts: { toggle: 'registered', stop: 'registered' }, platform: { os: 'linux', session: 'x11', desktop: 'GNOME', release: '6.5', version: '0.1.0', hasLens: true, hasSight: true },
};
/** Mọi lời gọi từ giao diện, để bài thử biết nút nào gọi gì và main có từ chối cấu hình nào không. */
const calls: unknown[][] = [];
let ui: BrowserWindow;
let overlay: BrowserWindow | null = null;

function open(page: 'ui' | 'overlay', options: BrowserWindowConstructorOptions): BrowserWindow {
  const window = new BrowserWindow({ ...options, webPreferences: { preload: join(import.meta.dirname, `../preload/${page}.cjs`), contextIsolation: true, sandbox: true } });
  void window.loadURL(`${ORIGIN}/${page}/index.html`);
  return window;
}
const refresh = () => ui.webContents.send('state', { ...state, config });

Object.assign(globalThis, {
  stub: {
    calls: () => calls,
    set: (change: Partial<AppState>) => { state = { ...state, ...change }; refresh(); },
    plug: () => {
      state = {
        ...state, displays: [...state.displays, display('desk', 'HDMI-1', 0, 0, 1920, 1080), display('tall', 'DP-3', 1920, 0, 1080, 1920)],
        camera: { ...state.camera, devices: [...state.camera.devices, { id: '2', label: 'Logitech BRIO Ultra HD Pro Webcam' }] },
      };
      refresh();
    },
    live: (live: Live) => ui.webContents.send('live', live),
    resize: (width: number, height: number) => ui.setContentSize(width, height),
    /** Vẽ một cảnh lên lớp phủ cỡ đó; null là đóng lại. */
    overlay: async (view: OverlayView | null, width = 1920, height = 1200) => {
      if (!view) {
        overlay?.destroy();
        overlay = null;
        return;
      }
      if (!overlay) {
        overlay = open('overlay', { frame: false, enableLargerThanScreen: true, backgroundColor: '#1b1b1a' });
        await new Promise((resolve) => { overlay!.webContents.once('did-finish-load', resolve); });
        overlay.setBounds({ x: 0, y: 0, width, height });
      }
      overlay.webContents.send('overlay', view);
    },
  },
});

ipcMain.on('overlay:cancel', () => calls.push(['cancel']));
ipcMain.handle('api', (_, method: string, args: unknown[]) => {
  if (method === 'getState') return { ...state, config };
  calls.push([method, ...(method === 'saveConfig' ? [] : args)]);
  if (method === 'setupShortcuts') return { ok: false, detail: 'gsettings: command not found' };
  if (method === 'dismissNotice') { state = { ...state, notices: state.notices.filter((n) => n.id !== args[0]) }; refresh(); }
  if (method !== 'saveConfig') return undefined;
  const result = configSchema.safeParse(args[0]);
  if (!result.success) {
    calls.push(['rejected', ...result.error.issues.map((issue) => issue.message)]);
    return { ok: false, problems: [] };
  }
  config = result.data;
  saveConfig(FILE, config);
  refresh();
  return { ok: true, problems: [] };
});

void app.whenReady().then(() => {
  serveAssets(join(import.meta.dirname, '../renderer'));
  restrictPermissions();
  ui = open('ui', { width: 1120, height: 760, autoHideMenuBar: true, backgroundColor: '#f4f4f1' });
});
