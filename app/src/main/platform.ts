import { release } from 'node:os';
import type { PlatformInfo } from '../shared/ipc';
import { hasProgram } from './programs';

export const isGnome = (os: PlatformInfo['os'], desktop: string | null): boolean => os === 'linux' && /gnome|unity/i.test(desktop ?? '');

/** Nhận diện lúc chạy: cùng một bản Ubuntu có thể đăng nhập bằng X11 hoặc Wayland. */
export function readPlatform(version: string, env: NodeJS.ProcessEnv = process.env): PlatformInfo {
  const os = process.platform === 'win32' || process.platform === 'darwin' ? process.platform : 'linux';
  const session = os !== 'linux' ? null : env.XDG_SESSION_TYPE === 'wayland' || (env.WAYLAND_DISPLAY && env.XDG_SESSION_TYPE !== 'x11') ? 'wayland' : 'x11';
  const desktop = env.XDG_CURRENT_DESKTOP ?? null;
  const hasLens = isGnome(os, desktop) && hasProgram('gsettings', env.PATH);
  return { os, session, desktop, release: release(), version, hasLens, hasSight: hasLens && session === 'wayland' && hasProgram('gst-launch-1.0', env.PATH) };
}
