/**
 * Tên phím dùng trong cấu hình → mã phím native từng hệ điều hành.
 * [Windows virtual-key, macOS keycode (bố cục ANSI), X11 keysym]
 */
type KeyCodes = readonly [win: number, mac: number, keysym: number];

const NAMED: Record<string, KeyCodes> = {
  Enter: [0x0d, 0x24, 0xff0d], Escape: [0x1b, 0x35, 0xff1b], Tab: [0x09, 0x30, 0xff09],
  Space: [0x20, 0x31, 0x20], Backspace: [0x08, 0x33, 0xff08], Delete: [0x2e, 0x75, 0xffff],
  Left: [0x25, 0x7b, 0xff51], Up: [0x26, 0x7e, 0xff52], Right: [0x27, 0x7c, 0xff53], Down: [0x28, 0x7d, 0xff54],
  Home: [0x24, 0x73, 0xff50], End: [0x23, 0x77, 0xff57], PageUp: [0x21, 0x74, 0xff55], PageDown: [0x22, 0x79, 0xff56],
};
const MAC_LETTERS: Record<string, number> = {
  A: 0x00, B: 0x0b, C: 0x08, D: 0x02, E: 0x0e, F: 0x03, G: 0x05, H: 0x04, I: 0x22, J: 0x26, K: 0x28, L: 0x25, M: 0x2e,
  N: 0x2d, O: 0x1f, P: 0x23, Q: 0x0c, R: 0x0f, S: 0x01, T: 0x11, U: 0x20, V: 0x09, W: 0x0d, X: 0x07, Y: 0x10, Z: 0x06,
};
const MAC_DIGITS = [0x1d, 0x12, 0x13, 0x14, 0x15, 0x17, 0x16, 0x1a, 0x1c, 0x19];
const MAC_FUNCTION = [0x7a, 0x78, 0x63, 0x76, 0x60, 0x61, 0x62, 0x64, 0x65, 0x6d, 0x67, 0x6f];

export const KEYS: Readonly<Record<string, KeyCodes>> = {
  ...NAMED,
  ...Object.fromEntries(Object.entries(MAC_LETTERS).map(([k, mac]) => [k, [k.charCodeAt(0), mac, k.charCodeAt(0) + 32] as const])),
  ...Object.fromEntries(MAC_DIGITS.map((mac, n) => [String(n), [0x30 + n, mac, 0x30 + n] as const])),
  ...Object.fromEntries(MAC_FUNCTION.map((mac, n) => [`F${n + 1}`, [0x70 + n, mac, 0xffbe + n] as const])),
};

export const MODIFIERS: Readonly<Record<string, KeyCodes>> = {
  Ctrl: [0x11, 0x3b, 0xffe3], Shift: [0x10, 0x38, 0xffe1], Alt: [0x12, 0x3a, 0xffe9], Super: [0x5b, 0x37, 0xffeb],
};

export const MEDIA_KEYS = ['playPause', 'next', 'previous', 'volumeUp', 'volumeDown', 'mute'] as const;
export type MediaKey = (typeof MEDIA_KEYS)[number];

export interface KeyCombo { modifiers: string[]; key: string }

/** Đọc "Ctrl+Shift+T". Trả null nếu có tên phím không biết hoặc thiếu phím chính. */
export function parseKeys(text: string): KeyCombo | null {
  const parts = text.split('+').map((p) => p.trim());
  const key = parts.pop() ?? '';
  const isValid = Object.hasOwn(KEYS, key) && parts.every((p) => Object.hasOwn(MODIFIERS, p)) && new Set(parts).size === parts.length;
  return isValid ? { modifiers: parts, key } : null;
}
