import { z } from 'zod';
import { CLOSE_HOLD, VICTORY_HOLD, type Hold } from './gestures';
import { translate, type Language } from './i18n';
import { chordSchema, printChord, type Key } from './keys';

type Os = 'win32' | 'darwin' | 'linux';
interface Preset {
  group: 'media' | 'window' | 'web' | 'edit' | 'press';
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
  chooseApp: { group: 'window', keys: 'native' },
  closeApp: { group: 'window', keys: 'native' },
  switchApp: { group: 'window', keys: { win32: ['Alt', 'Tab'], linux: ['Alt', 'Tab'], darwin: ['Meta', 'Tab'] } },
  showDesktop: { group: 'window', keys: { win32: ['Meta', 'D'], linux: ['Meta', 'D'], darwin: ['F11'] } },
  screenshot: { group: 'window', keys: { win32: ['Shift', 'Meta', 'S'], linux: ['PrintScreen'], darwin: ['Shift', 'Meta', '5'] } },
  fullscreen: { group: 'window', keys: { win32: ['F11'], linux: ['F11'], darwin: ['Ctrl', 'Meta', 'F'] } },
  back: { group: 'web', keys: { win32: ['Alt', 'Left'], linux: ['Alt', 'Left'], darwin: ['Meta', '['] } },
  forward: { group: 'web', keys: { win32: ['Alt', 'Right'], linux: ['Alt', 'Right'], darwin: ['Meta', ']'] } },
  newTab: { group: 'web', keys: command('T') },
  closeTab: { group: 'web', keys: command('W') },
  nextTab: { group: 'web', keys: same('Ctrl', 'Tab') },
  previousTab: { group: 'web', keys: same('Ctrl', 'Shift', 'Tab') },
  copy: { group: 'edit', keys: command('C') },
  paste: { group: 'edit', keys: command('V') },
  undo: { group: 'edit', keys: command('Z') },
  redo: { group: 'edit', keys: { win32: ['Ctrl', 'Y'], linux: ['Ctrl', 'Shift', 'Z'], darwin: ['Shift', 'Meta', 'Z'] } },
  selectAll: { group: 'edit', keys: command('A') },
  save: { group: 'edit', keys: command('S') },
  rightClick: { group: 'press', keys: 'native' },
  enter: { group: 'press', keys: same('Enter') },
  escape: { group: 'press', keys: same('Escape') },
  space: { group: 'press', keys: same('Space') },
} as const satisfies Record<string, Preset>;
export type PresetId = keyof typeof PRESETS;
export type NativeId = { [Id in PresetId]: (typeof PRESETS)[Id]['keys'] extends 'native' ? Id : never }[PresetId];
export const GROUPS = ['media', 'window', 'web', 'edit', 'press'] as const satisfies readonly Preset['group'][];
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
/** Việc duy nhất mà nhầm là mất thứ đang làm, nên bằng thế tay nào cũng phải giữ lâu mới ra. */
export const isCloseApp = (action: Action): boolean => 'preset' in action && action.preset === 'closeApp';
/** Giơ chữ V bao lâu thì ra việc này. */
export const holdFor = (action: Action): Hold => (isCloseApp(action) ? CLOSE_HOLD : VICTORY_HOLD);
export const isRepeating = (action: Action): boolean => 'preset' in action && table[action.preset].repeats === true;
export const actionName = (action: Action, language: Language, os: string): string => ('keys' in action ? printChord(action.keys, os) : translate(language, `do.${action.preset}`));
