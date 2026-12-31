import type { Key } from '../../shared/keys';

/** Mã của một phím: keysym dùng cho X11 và Wayland, `vk` của Windows, `mac` của macOS. */
interface KeyCode { keysym: number; vk: number; isExtended?: true; mac?: number }

const LETTER_MAC = { A: 0, S: 1, D: 2, F: 3, H: 4, G: 5, Z: 6, X: 7, C: 8, V: 9, B: 11, Q: 12, W: 13, E: 14, R: 15, Y: 16, T: 17, O: 31, U: 32, I: 34, P: 35, L: 37, J: 38, K: 40, N: 45, M: 46 };
const DIGIT_MAC = [29, 18, 19, 20, 21, 23, 22, 26, 28, 25];
const FUNCTION_MAC = [122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111];

const CODES: Readonly<Record<Key, KeyCode>> = {
  Ctrl: { keysym: 0xffe3, vk: 0x11, mac: 0x3b }, Alt: { keysym: 0xffe9, vk: 0x12, mac: 0x3a }, Shift: { keysym: 0xffe1, vk: 0x10, mac: 0x38 }, Meta: { keysym: 0xffeb, vk: 0x5b, isExtended: true, mac: 0x37 },
  ...Object.fromEntries(Object.entries(LETTER_MAC).map(([k, mac]) => [k, { keysym: k.toLowerCase().charCodeAt(0), vk: k.charCodeAt(0), mac }])),
  ...Object.fromEntries(DIGIT_MAC.map((mac, n) => [String(n), { keysym: 0x30 + n, vk: 0x30 + n, mac }])),
  ...Object.fromEntries(FUNCTION_MAC.map((mac, n) => [`F${n + 1}`, { keysym: 0xffbe + n, vk: 0x70 + n, mac }])),
  Enter: { keysym: 0xff0d, vk: 0x0d, mac: 36 }, Tab: { keysym: 0xff09, vk: 0x09, mac: 48 }, Space: { keysym: 0x20, vk: 0x20, mac: 49 }, Escape: { keysym: 0xff1b, vk: 0x1b, mac: 53 },
  Backspace: { keysym: 0xff08, vk: 0x08, mac: 51 }, Delete: { keysym: 0xffff, vk: 0x2e, isExtended: true, mac: 117 },
  Home: { keysym: 0xff50, vk: 0x24, isExtended: true, mac: 115 }, End: { keysym: 0xff57, vk: 0x23, isExtended: true, mac: 119 },
  PageUp: { keysym: 0xff55, vk: 0x21, isExtended: true, mac: 116 }, PageDown: { keysym: 0xff56, vk: 0x22, isExtended: true, mac: 121 },
  Left: { keysym: 0xff51, vk: 0x25, isExtended: true, mac: 123 }, Up: { keysym: 0xff52, vk: 0x26, isExtended: true, mac: 126 },
  Right: { keysym: 0xff53, vk: 0x27, isExtended: true, mac: 124 }, Down: { keysym: 0xff54, vk: 0x28, isExtended: true, mac: 125 },
  '-': { keysym: 0x2d, vk: 0xbd, mac: 27 }, '=': { keysym: 0x3d, vk: 0xbb, mac: 24 }, '[': { keysym: 0x5b, vk: 0xdb, mac: 33 }, ']': { keysym: 0x5d, vk: 0xdd, mac: 30 }, '\\': { keysym: 0x5c, vk: 0xdc, mac: 42 },
  ';': { keysym: 0x3b, vk: 0xba, mac: 41 }, "'": { keysym: 0x27, vk: 0xde, mac: 39 }, ',': { keysym: 0x2c, vk: 0xbc, mac: 43 }, '.': { keysym: 0x2e, vk: 0xbe, mac: 47 }, '/': { keysym: 0x2f, vk: 0xbf, mac: 44 }, '`': { keysym: 0x60, vk: 0xc0, mac: 50 },
  PrintScreen: { keysym: 0xff61, vk: 0x2c, isExtended: true },
  VolumeDown: { keysym: 0x1008ff11, vk: 0xae, isExtended: true }, VolumeMute: { keysym: 0x1008ff12, vk: 0xad, isExtended: true }, VolumeUp: { keysym: 0x1008ff13, vk: 0xaf, isExtended: true },
  PlayPause: { keysym: 0x1008ff14, vk: 0xb3, isExtended: true }, PreviousTrack: { keysym: 0x1008ff16, vk: 0xb1, isExtended: true }, NextTrack: { keysym: 0x1008ff17, vk: 0xb0, isExtended: true },
};

/** Mã của cả tổ hợp trên một hệ điều hành; rỗng khi có phím mà hệ đó không gửi được, để không bấm một nửa. */
export function codesOf<T>(keys: readonly Key[], read: (code: KeyCode) => T | undefined): T[] {
  const codes = keys.map((key) => (CODES[key] ? read(CODES[key]) : undefined));
  return codes.includes(undefined) ? [] : (codes as T[]);
}
