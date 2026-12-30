import { createDarwinAdapter } from './darwin';
import type { InputAdapter } from './types';
import { createWin32Adapter } from './win32';
import { createX11Adapter } from './x11';

/** Adapter dùng API đồng bộ của hệ điều hành; nút chuột do chúng nhấn vẫn bị giữ nếu app chết đột ngột. */
export function createNativeAdapter(os: string): InputAdapter | null {
  if (os === 'win32') return createWin32Adapter();
  if (os === 'darwin') return createDarwinAdapter();
  return os === 'linux' ? createX11Adapter() : null;
}
