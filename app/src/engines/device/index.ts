import { fork } from 'node:child_process';
import type { PlatformInfo } from '../../shared/ipc';
import { createNativeAdapter } from './adapters';
import { InputController, type Guard } from './controller';
import { createPortalAdapter } from './portal';
import type { SwitchKey } from './types';

/** Đưa lệnh tới từng hệ điều hành, và chỉnh phần cứng camera. Chỗ duy nhất biết đang chạy trên Windows, macOS, X11 hay Wayland. */
export type { InputController } from './controller';
export { FREE_FRAME_RATE, holdFrameRate, restoreFrameRate, stepFrameRateHold } from './webcam';
export { readX11Monitors, type X11Monitor } from './x11';

interface Options { platform: PlatformInfo; guardFile: string; tokenFile: string; onChange: () => void; log: (message: string) => void }

function startGuard(file: string, log: Options['log']): Guard {
  // Nhóm tiến trình riêng: Ctrl+C trong terminal chỉ tới app chính, canh chừng vẫn sống để nhả chuột.
  const child = fork(file, [], { detached: true, stdio: ['ignore', 'inherit', 'inherit', 'ipc'], windowsHide: true });
  child.on('error', (error) => log(`tiến trình canh chừng lỗi: ${error.message}`));
  child.on('exit', (code) => log(`tiến trình canh chừng thoát, mã ${code}`));
  return {
    hold: (held) => { if (child.connected) child.send([...held]); },
    stop: () => { if (child.connected) child.disconnect(); },
  };
}

/** GNOME để Alt+Tab cho từng cửa sổ, còn chuyển ứng dụng thì dùng Super+Tab, giống Cmd+Tab của macOS. */
export const switchKeyOf = ({ os, desktop }: Pick<PlatformInfo, 'os' | 'desktop'>): SwitchKey => (os === 'darwin' || desktop?.includes('GNOME') ? 'Super' : 'Alt');

/** Chọn cách điều khiển theo nền tảng đang chạy, kiểm tra lúc chạy chứ không giả định theo bản phân phối. */
export function createInput({ platform, guardFile, tokenFile, onChange, log }: Options): InputController {
  const switchKey = switchKeyOf(platform);
  if (platform.os === 'linux' && platform.session === 'wayland') return new InputController(createPortalAdapter(tokenFile, log), null, onChange, log, switchKey);
  const adapter = createNativeAdapter(platform.os);
  return new InputController(adapter, adapter && startGuard(guardFile, log), onChange, log, switchKey);
}
