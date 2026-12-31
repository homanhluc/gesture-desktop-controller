import { z } from 'zod';

/** Phím bổ trợ. Meta là phím Win, trên macOS là Command. */
export const MODIFIERS = ['Ctrl', 'Alt', 'Shift', 'Meta'] as const;
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const DIGITS = [...'0123456789'];
const FUNCTIONS = Array.from({ length: 12 }, (_, i) => `F${i + 1}`);
const NAMED = ['Enter', 'Tab', 'Space', 'Escape', 'Backspace', 'Delete', 'Home', 'End', 'PageUp', 'PageDown', 'Left', 'Up', 'Right', 'Down'];
const SYMBOLS = [...'-=[]\\;\',./`'];
/** Phím của bàn phím nhiều nút, thường không bấm được bằng tổ hợp nào. */
const EXTRAS = ['PrintScreen', 'VolumeUp', 'VolumeDown', 'VolumeMute', 'PlayPause', 'NextTrack', 'PreviousTrack'];
export const KEYS: readonly string[] = [...MODIFIERS, ...LETTERS, ...DIGITS, ...FUNCTIONS, ...NAMED, ...SYMBOLS, ...EXTRAS];
/** Tên một phím trong KEYS. */
export type Key = string;

const isModifier = (key: Key) => (MODIFIERS as readonly Key[]).includes(key);
/** Một tổ hợp bấm được: vài phím bổ trợ khác nhau, rồi đúng một phím thường ở cuối. */
export const isChord = (keys: readonly Key[]): boolean =>
  keys.length > 0 && keys.every((key) => KEYS.includes(key)) && new Set(keys).size === keys.length && !isModifier(keys.at(-1)!) && keys.slice(0, -1).every(isModifier);
export const chordSchema = z.array(z.string()).max(MODIFIERS.length + 1).refine(isChord, 'keys.invalid');

const CODES: Readonly<Record<string, Key>> = {
  ...Object.fromEntries([...LETTERS.map((k) => [`Key${k}`, k]), ...DIGITS.map((k) => [`Digit${k}`, k]), ...FUNCTIONS.map((k) => [k, k]), ...NAMED.map((k) => [k, k])]),
  ArrowLeft: 'Left', ArrowUp: 'Up', ArrowRight: 'Right', ArrowDown: 'Down', NumpadEnter: 'Enter',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backquote: '`',
};
interface KeyPress { code: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }
/** Tổ hợp vừa bấm trên bàn phím thật. null khi mới bấm phím bổ trợ, hoặc phím không hỗ trợ. */
export function chordOf({ code, ctrlKey, altKey, shiftKey, metaKey }: KeyPress): Key[] | null {
  const key = CODES[code];
  return key ? [...MODIFIERS.filter((_, i) => [ctrlKey, altKey, shiftKey, metaKey][i]), key] : null;
}

const MAC_NAMES: Record<string, string> = { Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Meta: '⌘' };
const ARROWS: Record<string, string> = { Left: '←', Up: '↑', Right: '→', Down: '↓' };
export const printChord = (keys: readonly Key[], os: string): string =>
  keys.map((key) => ARROWS[key] ?? (os === 'darwin' ? MAC_NAMES[key] : key === 'Meta' ? (os === 'win32' ? 'Win' : 'Super') : undefined) ?? key).join(os === 'darwin' ? ' ' : '+');
