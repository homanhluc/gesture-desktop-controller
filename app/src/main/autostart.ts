import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { app } from 'electron';

export const HIDDEN_FLAG = '--hidden';
const quote = (text: string) => `"${text.replace(/(["\\$`])/g, '\\$1')}"`;

/** Lệnh mở lại đúng app này. Bản đóng gói chỉ cần file chạy; lúc phát triển cần thêm thư mục app. */
export function launchCommand(flags: readonly string[]): string[] {
  const linux = process.platform === 'linux' ? ['--ozone-platform=x11'] : [];
  // AppImage chạy từ thư mục gắn tạm đổi tên mỗi lần, đường dẫn thật nằm trong biến môi trường.
  return [process.env.APPIMAGE ?? process.execPath, ...(app.isPackaged ? [] : [app.getAppPath()]), ...linux, ...flags];
}

/** Khởi động cùng hệ thống. Electron không hỗ trợ Linux nên dùng chuẩn XDG autostart. */
export function setAutostart(isEnabled: boolean): void {
  if (process.platform !== 'linux') return app.setLoginItemSettings({ openAtLogin: isEnabled, args: [HIDDEN_FLAG] });
  const folder = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'autostart');
  const file = join(folder, 'gesture-desktop-controller.desktop');
  if (!isEnabled) return rmSync(file, { force: true });
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, `[Desktop Entry]\nType=Application\nName=${app.getName()}\nExec=${launchCommand([HIDDEN_FLAG]).map(quote).join(' ')}\nX-GNOME-Autostart-enabled=true\n`);
}
