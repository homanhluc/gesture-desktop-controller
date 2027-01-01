import koffi from 'koffi';
import { shell, systemPreferences } from 'electron';
import { isZoomShortcutOn } from '../engines/device';
import { isLensOn, type Config } from '../shared/config';

/** Hai tính năng này trên macOS còn cần người dùng bật thêm một thứ trong Cài đặt hệ thống. */
export type DarwinNeed = 'screenAccess' | 'zoomShortcut';
const PAGES: Record<DarwinNeed, string> = {
  screenAccess: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
  zoomShortcut: 'x-apple.systempreferences:com.apple.preference.universalaccess?Seeing_Zoom',
};

/** Xin quyền nhìn màn hình. Có xin thì macOS mới ghi tên app vào danh sách để người dùng bật. */
function requestScreenAccess(): boolean {
  return koffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics').func('CGRequestScreenCaptureAccess', 'bool', [])() as boolean;
}

/** Vừa bật tính năng nào thì xem nó còn thiếu gì. */
export function needsOf(before: Config, next: Config): DarwinNeed[] {
  const isSightNew = next.autoFocus && !before.autoFocus;
  const isLensNew = isLensOn(next, 'darwin') && !isLensOn(before, 'darwin');
  return [
    ...(isSightNew && systemPreferences.getMediaAccessStatus('screen') !== 'granted' && !requestScreenAccess() ? ['screenAccess' as const] : []),
    ...(isLensNew && !isZoomShortcutOn() ? ['zoomShortcut' as const] : []),
  ];
}
export const openPage = (need: DarwinNeed): Promise<void> => shell.openExternal(PAGES[need]);
