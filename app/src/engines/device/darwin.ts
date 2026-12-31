import koffi from 'koffi';
import type { Button } from '../../shared/config';
import type { Point } from '../../shared/geometry';
import type { Key } from '../../shared/keys';
import { codesOf } from './keycodes';
import { InputError, type InputAdapter } from './types';

const HID_TAP = 0;
const CLICK_STATE = 1;
const EVENT = { moved: 5, left: { down: 1, up: 2, drag: 6 }, right: { down: 3, up: 4, drag: 7 } };
const BUTTONS: Record<Button, number> = { left: 0, right: 1 };
/** kCGScrollEventUnitPixel: cuộn theo điểm ảnh thì mượt, không nhảy từng dòng. */
const SCROLL_PIXELS = 0;
const PIXELS_PER_NOTCH = 40;
/** Cờ của phím bổ trợ. macOS đọc cờ kèm theo từng sự kiện chứ không tự nhớ phím nào đang giữ. */
const FLAGS: Readonly<Record<Key, number>> = { Shift: 0x20000, Ctrl: 0x40000, Alt: 0x80000, Meta: 0x100000 };
/** Phím mũi tên và phím F thật luôn kèm cờ Fn, thiếu nó macOS không nhận phím tắt. */
const FN = 0x800000;
const WITH_FN = /^(F\d+|Left|Up|Right|Down|Home|End|PageUp|PageDown|Delete)$/;
/** Phím tắt mặc định của Mission Control. */
const MISSION_CONTROL: readonly Key[] = ['Ctrl', 'Up'];
/** Thoát hẳn ứng dụng, vì trên macOS đóng cửa sổ thì ứng dụng vẫn chạy. */
const QUIT: readonly Key[] = ['Meta', 'Q'];

function load() {
  const services = koffi.load('/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices');
  const foundation = koffi.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation');
  const CGPoint = koffi.struct({ x: 'double', y: 'double' });
  return {
    isTrusted: services.func('AXIsProcessTrusted', 'bool', []),
    empty: services.func('CGEventCreate', 'void *', ['void *']),
    location: services.func('CGEventGetLocation', CGPoint, ['void *']),
    mouse: services.func('CGEventCreateMouseEvent', 'void *', ['void *', 'uint32', CGPoint, 'uint32']),
    wheel: services.func('CGEventCreateScrollWheelEvent2', 'void *', ['void *', 'uint32', 'uint32', 'int32', 'int32', 'int32']),
    key: services.func('CGEventCreateKeyboardEvent', 'void *', ['void *', 'uint16', 'bool']),
    setFlags: services.func('CGEventSetFlags', 'void', ['void *', 'uint64']),
    setField: services.func('CGEventSetIntegerValueField', 'void', ['void *', 'uint32', 'int64']),
    post: services.func('CGEventPost', 'void', ['uint32', 'void *']),
    release: foundation.func('CFRelease', 'void', ['void *']),
  };
}
let library: ReturnType<typeof load> | null = null;
const lib = () => (library ??= load());

/** macOS qua CGEvent. Cần quyền Accessibility; hệ điều hành lặng lẽ bỏ qua lệnh nếu thiếu quyền nên phải hỏi trước. */
export function createDarwinAdapter(): InputAdapter {
  const post = (event: unknown) => {
    lib().post(HID_TAP, event);
    lib().release(event);
  };
  const position = (): Point => {
    const event = lib().empty(null);
    const at = lib().location(event) as Point;
    lib().release(event);
    return { x: at.x, y: at.y };
  };

  const key = (code: number, isDown: boolean, flags: number) => {
    const event = lib().key(null, code, isDown);
    lib().setFlags(event, flags);
    post(event);
  };

  /** Nhấn lần lượt rồi nhả ngược lại; lỗi ở cú nào thì mọi phím vẫn được nhả. */
  const chord = (keys: readonly Key[]) => {
    const codes = codesOf(keys, ({ mac }) => mac);
    /** Cờ khi `n` phím đầu đang giữ, kèm cờ riêng của phím thứ `at`. */
    const flagsOf = (n: number, at: number) => keys.slice(0, n).reduce((sum, k) => sum | (FLAGS[k] ?? 0), WITH_FN.test(keys[at]!) ? FN : 0);
    const release = (n: number): void => {
      if (n < 0) return;
      try {
        key(codes[n]!, false, flagsOf(n, n));
      } finally {
        release(n - 1);
      }
    };
    try {
      codes.forEach((code, n) => key(code, true, flagsOf(n + 1, n)));
    } finally {
      release(codes.length - 1);
    }
  };

  // Sự kiện cuộn chỉ nhận số điểm ảnh nguyên nên phần lẻ được cộng dồn.
  let remainder = 0;

  return {
    backend: 'darwin',
    async start() {
      remainder = 0;
      if (!lib().isTrusted()) throw new InputError('needsPermission', 'darwin.accessibility');
    },
    async stop() {},
    position,
    move(at, button) {
      post(lib().mouse(null, button ? EVENT[button].drag : EVENT.moved, at, button ? BUTTONS[button] : 0));
    },
    button(button, isDown, clicks, at) {
      const event = lib().mouse(null, isDown ? EVENT[button].down : EVENT[button].up, at ?? position(), BUTTONS[button]);
      lib().setField(event, CLICK_STATE, clicks);
      post(event);
    },
    scroll(notches) {
      // macOS tính số dương là cuộn lên.
      const pixels = remainder - notches * PIXELS_PER_NOTCH;
      const whole = Math.trunc(pixels);
      remainder = pixels - whole;
      if (whole !== 0) post(lib().wheel(null, SCROLL_PIXELS, 1, whole, 0, 0));
    },
    openApps: () => chord(MISSION_CONTROL),
    closeApp: () => chord(QUIT),
    keys: chord,
  };
}
