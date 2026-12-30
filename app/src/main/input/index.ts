import { fork } from 'node:child_process';
import type { PlatformInfo } from '../../shared/ipc';
import { createNativeAdapter } from './adapters';
import { InputController, type Guard } from './controller';
import { createPortalAdapter } from './portal';

interface Options { platform: PlatformInfo; guardFile: string; tokenFile: string; onChange: () => void; log: (message: string) => void }

function startGuard(file: string, log: Options['log']): Guard {
  // Nhóm tiến trình riêng: Ctrl+C trong terminal chỉ tới app chính, canh chừng vẫn sống để nhả chuột.
  const child = fork(file, [], { detached: true, stdio: ['ignore', 'inherit', 'inherit', 'ipc'], windowsHide: true });
  child.on('error', (error) => log(`tiến trình canh chừng lỗi: ${error.message}`));
  child.on('exit', (code) => log(`tiến trình canh chừng thoát, mã ${code}`));
  return {
    hold: (buttons) => { if (child.connected) child.send([...buttons]); },
    stop: () => { if (child.connected) child.disconnect(); },
  };
}

/** Chọn cách điều khiển theo nền tảng đang chạy, kiểm tra lúc chạy chứ không giả định theo bản phân phối. */
export function createInput({ platform, guardFile, tokenFile, onChange, log }: Options): InputController {
  if (platform.os === 'linux' && platform.session === 'wayland') return new InputController(createPortalAdapter(tokenFile, log), null, onChange, log);
  const adapter = createNativeAdapter(platform.os);
  return new InputController(adapter, adapter && startGuard(guardFile, log), onChange, log);
}
