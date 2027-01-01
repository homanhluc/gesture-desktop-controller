import { z } from 'zod';
import { AT_ONCE, CLOSE_HOLD, VICTORY_HOLD, WHEEL_HOLD, type Hold, type Posed } from './gestures';
import { translate, type Language } from './i18n';
import { chordSchema, printChord, type Key } from './keys';

type Os = 'win32' | 'darwin' | 'linux';
interface Preset {
  group: 'media' | 'window' | 'web' | 'page' | 'edit' | 'press';
  /** Tổ hợp của từng hệ điều hành. Không có là máy đó không làm được bằng phím. `native` thì engine device tự biết cách, máy nào cũng làm được. */
  keys: Partial<Record<Os, readonly Key[]>> | 'native';
  /** Giữ thế tay thì làm lại đều đều. */
  repeats?: true;
}
/** Windows và Linux dùng Ctrl ở chỗ macOS dùng Command. */
const command = (...rest: Key[]): Preset['keys'] => ({ win32: ['Ctrl', ...rest], linux: ['Ctrl', ...rest], darwin: ['Meta', ...rest] });
const same = (...keys: Key[]): Preset['keys'] => ({ win32: keys, linux: keys, darwin: keys });
/** macOS không nhận phím nhạc và âm lượng gửi dưới dạng phím thường. */
const media = (key: Key): Preset['keys'] => ({ win32: [key], linux: [key] });

export const PRESETS = {
  volumeUp: { group: 'media', keys: media('VolumeUp'), repeats: true },
  volumeDown: { group: 'media', keys: media('VolumeDown'), repeats: true },
  mute: { group: 'media', keys: media('VolumeMute') },
  playPause: { group: 'media', keys: media('PlayPause') },
  nextTrack: { group: 'media', keys: media('NextTrack') },
  previousTrack: { group: 'media', keys: media('PreviousTrack') },
  quickWheel: { group: 'window', keys: 'native' },
  modeWheel: { group: 'window', keys: 'native' },
  chooseApp: { group: 'window', keys: 'native' },
  closeApp: { group: 'window', keys: 'native' },
  switchApp: { group: 'window', keys: { win32: ['Alt', 'Tab'], linux: ['Alt', 'Tab'], darwin: ['Meta', 'Tab'] } },
  // Xếp cửa sổ thì macOS không có phím nào gửi được từ ngoài.
  snapLeft: { group: 'window', keys: { win32: ['Meta', 'Left'], linux: ['Meta', 'Left'] } },
  snapRight: { group: 'window', keys: { win32: ['Meta', 'Right'], linux: ['Meta', 'Right'] } },
  maximize: { group: 'window', keys: { win32: ['Meta', 'Up'], linux: ['Meta', 'Up'] } },
  minimize: { group: 'window', keys: { win32: ['Meta', 'Down'], linux: ['Meta', 'H'], darwin: ['Meta', 'M'] } },
  showDesktop: { group: 'window', keys: { win32: ['Meta', 'D'], linux: ['Meta', 'D'], darwin: ['F11'] } },
  screenshot: { group: 'window', keys: { win32: ['Shift', 'Meta', 'S'], linux: ['PrintScreen'], darwin: ['Shift', 'Meta', '5'] } },
  fullscreen: { group: 'window', keys: { win32: ['F11'], linux: ['F11'], darwin: ['Ctrl', 'Meta', 'F'] } },
  back: { group: 'web', keys: { win32: ['Alt', 'Left'], linux: ['Alt', 'Left'], darwin: ['Meta', '['] } },
  forward: { group: 'web', keys: { win32: ['Alt', 'Right'], linux: ['Alt', 'Right'], darwin: ['Meta', ']'] } },
  newTab: { group: 'web', keys: command('T') },
  closeTab: { group: 'web', keys: command('W') },
  nextTab: { group: 'web', keys: same('Ctrl', 'Tab') },
  previousTab: { group: 'web', keys: same('Ctrl', 'Shift', 'Tab') },
  reopenTab: { group: 'web', keys: command('Shift', 'T') },
  reload: { group: 'web', keys: command('R') },
  // Bút trình chiếu cũng gửi đúng hai phím này, nên phần mềm trình chiếu nào cũng hiểu.
  nextPage: { group: 'page', keys: same('PageDown') },
  previousPage: { group: 'page', keys: same('PageUp') },
  zoomIn: { group: 'page', keys: command('='), repeats: true },
  zoomOut: { group: 'page', keys: command('-'), repeats: true },
  zoomReset: { group: 'page', keys: command('0') },
  startSlides: { group: 'page', keys: { win32: ['F5'], linux: ['F5'], darwin: ['Shift', 'Meta', 'Enter'] } },
  resumeSlides: { group: 'page', keys: { win32: ['Shift', 'F5'], linux: ['Shift', 'F5'], darwin: ['Meta', 'Enter'] } },
  blackScreen: { group: 'page', keys: same('B') },
  copy: { group: 'edit', keys: command('C') },
  cut: { group: 'edit', keys: command('X') },
  paste: { group: 'edit', keys: command('V') },
  undo: { group: 'edit', keys: command('Z') },
  redo: { group: 'edit', keys: { win32: ['Ctrl', 'Y'], linux: ['Ctrl', 'Shift', 'Z'], darwin: ['Shift', 'Meta', 'Z'] } },
  selectAll: { group: 'edit', keys: command('A') },
  save: { group: 'edit', keys: command('S') },
  find: { group: 'edit', keys: command('F') },
  rightClick: { group: 'press', keys: 'native' },
  enter: { group: 'press', keys: same('Enter') },
  escape: { group: 'press', keys: same('Escape') },
  space: { group: 'press', keys: same('Space') },
} as const satisfies Record<string, Preset>;
export type PresetId = keyof typeof PRESETS;
export type NativeId = { [Id in PresetId]: (typeof PRESETS)[Id]['keys'] extends 'native' ? Id : never }[PresetId];
export const GROUPS = ['media', 'window', 'web', 'page', 'edit', 'press'] as const satisfies readonly Preset['group'][];
const table: Record<PresetId, Preset> = PRESETS;
export const PRESET_IDS = Object.keys(PRESETS) as PresetId[];

/** Việc gán cho một cử chỉ: chọn sẵn trong danh sách, hoặc một tổ hợp phím tự bấm. */
export const actionSchema = z.union([z.object({ preset: z.enum(PRESET_IDS as [PresetId, ...PresetId[]]) }), z.object({ keys: chordSchema })]);
export type Action = z.infer<typeof actionSchema>;

/** Các việc máy này làm được trong một nhóm. */
export const presetsIn = (group: Preset['group'], os: string): PresetId[] => PRESET_IDS.filter((id) => table[id].group === group && keysOf({ preset: id }, os));
/** null khi hệ điều hành này không làm được, ví dụ file cài đặt chép từ máy khác sang. */
export function keysOf(action: Action, os: string): readonly Key[] | 'native' | null {
  if ('keys' in action) return action.keys;
  const { keys } = table[action.preset];
  return keys === 'native' ? keys : (keys[os as Os] ?? null);
}
/** Những tổ hợp tắt cả ứng dụng, ở hệ điều hành này hay hệ điều hành khác. */
const QUITS: readonly (readonly Key[])[] = [['Alt', 'F4'], ['Ctrl', 'Q'], ['Ctrl', 'Shift', 'Q'], ['Meta', 'Q'], ['Shift', 'Meta', 'Q']];
const isSameChord = (a: readonly Key[], b: readonly Key[]) => a.length === b.length && a.every((key) => b.includes(key));
/** Việc duy nhất mà nhầm là mất thứ đang làm, nên bằng thế tay nào cũng phải giữ lâu mới ra. Chọn sẵn hay tự gõ tổ hợp thì cũng như nhau. */
export const isCloseApp = (action: Action): boolean => ('keys' in action ? QUITS.some((quit) => isSameChord(quit, action.keys)) : action.preset === 'closeApp');
/** Việc này mở vòng nào: app tự vẽ vòng, không gửi gì ra ngoài cho tới lúc người dùng lấy một ô. null là không mở vòng. */
export function ringOf(action: Action | null): 'quick' | 'modes' | null {
  if (!action || 'keys' in action) return null;
  return action.preset === 'quickWheel' ? 'quick' : action.preset === 'modeWheel' ? 'modes' : null;
}
/** Giơ chữ V hay bốn ngón bao lâu thì ra việc này. */
export const holdFor = (action: Action, pose: Posed): Hold => (isCloseApp(action) ? CLOSE_HOLD : !ringOf(action) ? VICTORY_HOLD : pose === 'four' ? AT_ONCE : WHEEL_HOLD);
export const isRepeating = (action: Action): boolean => 'preset' in action && table[action.preset].repeats === true;
export const actionName = (action: Action, language: Language, os: string): string => ('keys' in action ? printChord(action.keys, os) : translate(language, `do.${action.preset}`));
