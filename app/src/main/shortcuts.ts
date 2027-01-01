import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { app, globalShortcut } from 'electron';
import { SHORTCUTS, type ShortcutName } from '../shared/config';
import type { PlatformInfo, ShortcutStatus } from '../shared/ipc';
import { isGnome } from './platform';

export const FLAGS: Record<ShortcutName, string> = { toggle: '--toggle', stop: '--stop' };
const NAMES = Object.keys(FLAGS) as ShortcutName[];
/** Hai phím của SHORTCUTS viết theo cú pháp của GNOME. */
export const GNOME_BINDINGS: Record<ShortcutName, string> = { toggle: '<Control><Alt>g', stop: '<Control><Alt>x' };

const LIST = 'org.gnome.settings-daemon.plugins.media-keys';
const FOLDER = '/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings';
const pathOf = (name: ShortcutName) => `${FOLDER}/gesture-desktop-${name}/`;
const run = promisify(execFile);
const gsettings = async (...args: string[]) => (await run('gsettings', args)).stdout.trim();

/** gsettings in danh sách kiểu "['/a/', '/b/']" hoặc "@as []". */
export const parsePaths = (text: string): string[] => [...text.matchAll(/'([^']+)'/g)].map((m) => m[1]!);
const printPaths = (paths: readonly string[]) => `[${paths.map((p) => `'${p}'`).join(', ')}]`;
const shellQuote = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;

/** Lệnh gọi lại đúng app này. Bản đóng gói chỉ cần file chạy; lúc phát triển cần thêm thư mục app. */
function launchCommand(flag: string): string[] {
  // AppImage chạy từ thư mục gắn tạm đổi tên mỗi lần, đường dẫn thật nằm trong biến môi trường.
  return [process.env.APPIMAGE ?? process.execPath, ...(app.isPackaged ? [] : [app.getAppPath()]), '--ozone-platform=x11', flag];
}

/**
 * Phím tắt toàn hệ thống. Windows, macOS và X11 cho app tự đăng ký. Wayland thì không,
 * nên người dùng bấm một nút để app thêm hai phím tắt vào phần Bàn phím của GNOME.
 */
export class Shortcuts {
  status: Record<ShortcutName, ShortcutStatus> = { toggle: 'unsupported', stop: 'unsupported' };
  constructor(private readonly platform: PlatformInfo, private readonly onPress: (name: ShortcutName) => void, private readonly log: (message: string) => void) {}

  async register(): Promise<void> {
    if (this.platform.session !== 'wayland') {
      const entries = NAMES.map((name) => {
        const isRegistered = globalShortcut.register(SHORTCUTS[name], () => this.onPress(name));
        if (!isRegistered) this.log(`phím tắt ${SHORTCUTS[name]} đã bị ứng dụng khác dùng`);
        return [name, isRegistered ? 'registered' : 'taken'] as const;
      });
      this.status = Object.fromEntries(entries) as Record<ShortcutName, ShortcutStatus>;
      return;
    }
    const hasGnome = isGnome(this.platform.os, this.platform.desktop);
    const paths = hasGnome ? parsePaths(await gsettings('get', LIST, 'custom-keybindings').catch(() => '')) : [];
    const isInstalled = NAMES.every((name) => paths.includes(pathOf(name)));
    // App chuyển chỗ thì lệnh đã ghi vào GNOME phải đổi theo.
    if (isInstalled) await this.write();
    const status: ShortcutStatus = isInstalled ? 'registered' : hasGnome ? 'needsSetup' : 'unsupported';
    this.status = { toggle: status, stop: status };
  }

  /** Chỉ chạy khi người dùng bấm nút, vì nó sửa cài đặt bàn phím của hệ thống. */
  async install(): Promise<void> {
    const paths = parsePaths(await gsettings('get', LIST, 'custom-keybindings'));
    await this.write();
    await gsettings('set', LIST, 'custom-keybindings', printPaths([...new Set([...paths, ...NAMES.map(pathOf)])]));
    await this.register();
  }

  private async write(): Promise<void> {
    for (const name of NAMES) {
      const schema = `${LIST}.custom-keybinding:${pathOf(name)}`;
      await gsettings('set', schema, 'name', `Gesture Desktop: ${name}`);
      // gsettings đọc giá trị như một chuỗi GVariant, nên lệnh có dấu nháy phải bọc trong nháy kép.
      await gsettings('set', schema, 'command', JSON.stringify(launchCommand(FLAGS[name]).map(shellQuote).join(' ')));
      await gsettings('set', schema, 'binding', GNOME_BINDINGS[name]);
    }
  }
}
