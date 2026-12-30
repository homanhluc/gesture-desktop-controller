import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { globalShortcut } from 'electron';
import type { Config } from '../shared/config';
import type { PlatformInfo, ShortcutStatus } from '../shared/ipc';
import { parseKeys } from '../shared/keys';
import { launchCommand } from './autostart';

export type ShortcutName = 'toggle' | 'stop';
export const FLAGS: Record<ShortcutName, string> = { toggle: '--toggle', stop: '--stop' };
const NAMES = Object.keys(FLAGS) as ShortcutName[];

const LIST = 'org.gnome.settings-daemon.plugins.media-keys';
const FOLDER = '/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings';
const pathOf = (name: ShortcutName) => `${FOLDER}/gesture-desktop-${name}/`;
const GNOME_MODIFIERS: Record<string, string> = { Ctrl: '<Control>', Shift: '<Shift>', Alt: '<Alt>', Super: '<Super>' };
const run = promisify(execFile);
const gsettings = async (...args: string[]) => (await run('gsettings', args)).stdout.trim();

/** "Ctrl+Alt+G" → "<Control><Alt>g" theo cú pháp phím tắt của GNOME. */
export function toGnomeBinding(keys: string): string {
  const { modifiers, key } = parseKeys(keys)!;
  return modifiers.map((m) => GNOME_MODIFIERS[m]).join('') + (key.length === 1 ? key.toLowerCase() : key);
}
/** gsettings in danh sách kiểu "['/a/', '/b/']" hoặc "@as []". */
export const parsePaths = (text: string): string[] => [...text.matchAll(/'([^']+)'/g)].map((m) => m[1]!);
const printPaths = (paths: readonly string[]) => `[${paths.map((p) => `'${p}'`).join(', ')}]`;
const shellQuote = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;

/**
 * Phím tắt toàn hệ thống. Windows, macOS và X11 cho app tự đăng ký. Wayland thì không,
 * nên người dùng bấm một nút để app thêm hai phím tắt vào phần Bàn phím của GNOME.
 */
export class Shortcuts {
  private isInstalled = false;
  status: Record<ShortcutName, ShortcutStatus> = { toggle: 'unsupported', stop: 'unsupported' };
  constructor(private readonly platform: PlatformInfo, private readonly onPress: (name: ShortcutName) => void, private readonly log: (message: string) => void) {}

  private get isGnome(): boolean { return /gnome|unity/i.test(this.platform.desktop ?? ''); }

  async register(shortcuts: Config['shortcuts']): Promise<void> {
    if (this.platform.session !== 'wayland') {
      globalShortcut.unregisterAll();
      const entries = NAMES.map((name) => {
        const isRegistered = globalShortcut.register(shortcuts[name], () => this.onPress(name));
        if (!isRegistered) this.log(`phím tắt ${shortcuts[name]} đã bị ứng dụng khác dùng`);
        return [name, isRegistered ? 'registered' : 'taken'] as const;
      });
      this.status = Object.fromEntries(entries) as Record<ShortcutName, ShortcutStatus>;
      return;
    }
    const paths = this.isGnome ? parsePaths(await gsettings('get', LIST, 'custom-keybindings').catch(() => '')) : [];
    this.isInstalled = NAMES.every((name) => paths.includes(pathOf(name)));
    // Người dùng đã cài rồi thì đổi phím trong app cũng phải đổi theo ở GNOME.
    if (this.isInstalled) await this.write(shortcuts);
    const status: ShortcutStatus = this.isInstalled ? 'registered' : this.isGnome ? 'needsSetup' : 'unsupported';
    this.status = { toggle: status, stop: status };
  }

  /** Chỉ chạy khi người dùng bấm nút, vì nó sửa cài đặt bàn phím của hệ thống. */
  async install(shortcuts: Config['shortcuts']): Promise<void> {
    const paths = parsePaths(await gsettings('get', LIST, 'custom-keybindings'));
    await this.write(shortcuts);
    await gsettings('set', LIST, 'custom-keybindings', printPaths([...new Set([...paths, ...NAMES.map(pathOf)])]));
    await this.register(shortcuts);
  }

  async uninstall(shortcuts: Config['shortcuts']): Promise<void> {
    const paths = parsePaths(await gsettings('get', LIST, 'custom-keybindings'));
    await gsettings('set', LIST, 'custom-keybindings', printPaths(paths.filter((p) => !NAMES.some((name) => p === pathOf(name)))));
    for (const name of NAMES) await gsettings('reset-recursively', `${LIST}.custom-keybinding:${pathOf(name)}`);
    await this.register(shortcuts);
  }

  private async write(shortcuts: Config['shortcuts']): Promise<void> {
    for (const name of NAMES) {
      const schema = `${LIST}.custom-keybinding:${pathOf(name)}`;
      await gsettings('set', schema, 'name', `Gesture Desktop: ${name}`);
      // gsettings đọc giá trị như một chuỗi GVariant, nên lệnh có dấu nháy phải bọc trong nháy kép.
      await gsettings('set', schema, 'command', JSON.stringify(launchCommand([FLAGS[name]]).map(shellQuote).join(' ')));
      await gsettings('set', schema, 'binding', toGnomeBinding(shortcuts[name]));
    }
  }
}
