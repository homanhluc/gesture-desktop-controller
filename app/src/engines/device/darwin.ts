import koffi from 'koffi';
import type { Button } from '../../shared/config';
import type { Point } from '../../shared/geometry';
import { KEYS, MODIFIERS, type MediaKey } from '../../shared/keys';
import { InputError, type InputAdapter } from './types';

const HID_TAP = 0;
const SCROLL_PIXELS = 0;
const CLICK_STATE = 1;
const EVENT = { moved: 5, left: { down: 1, up: 2, drag: 6 }, right: { down: 3, up: 4, drag: 7 }, middle: { down: 25, up: 26, drag: 27 } };
const BUTTONS: Record<Button, number> = { left: 0, right: 1, middle: 2 };
const FLAGS: Record<string, number> = { Ctrl: 0x40000, Shift: 0x20000, Alt: 0x80000, Super: 0x100000 };
const MEDIA: Record<MediaKey, number> = { playPause: 16, next: 17, previous: 18, volumeUp: 0, volumeDown: 1, mute: 7 };
const SYSTEM_DEFINED = 14;
const MEDIA_SUBTYPE = 8;
const KEY_STATE = { down: 0xa, up: 0xb };
/** Một nấc bánh xe chuột thường tương đương chừng này pixel trên macOS. */
const PIXELS_PER_NOTCH = 40;

function load() {
  const services = koffi.load('/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices');
  const foundation = koffi.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation');
  const objc = koffi.load('/usr/lib/libobjc.A.dylib');
  koffi.load('/System/Library/Frameworks/AppKit.framework/AppKit');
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
    getClass: objc.func('objc_getClass', 'void *', ['str']),
    selector: objc.func('sel_registerName', 'void *', ['str']),
    // Phím media không có mã bàn phím: macOS nhận chúng qua NSEvent kiểu systemDefined.
    systemEvent: objc.func('objc_msgSend', 'void *', ['void *', 'void *', 'uint64', CGPoint, 'uint64', 'double', 'int64', 'void *', 'int16', 'int64', 'int64']),
    cgEvent: objc.func('objc_msgSend', 'void *', ['void *', 'void *']),
  };
}
let library: ReturnType<typeof load> | null = null;
const lib = () => (library ??= load());

/** macOS qua CGEvent. Cần quyền Accessibility; hệ điều hành lặng lẽ bỏ qua lệnh nếu thiếu quyền nên phải hỏi trước. */
export function createDarwinAdapter(): InputAdapter {
  const held = new Set<string>();
  let remainder = { x: 0, y: 0 };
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

  return {
    backend: 'darwin',
    async start() {
      held.clear();
      remainder = { x: 0, y: 0 };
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
    scroll(dx, dy) {
      const total = { x: remainder.x - dx * PIXELS_PER_NOTCH, y: remainder.y - dy * PIXELS_PER_NOTCH };
      const whole = { x: Math.trunc(total.x), y: Math.trunc(total.y) };
      remainder = { x: total.x - whole.x, y: total.y - whole.y };
      if (whole.x !== 0 || whole.y !== 0) post(lib().wheel(null, SCROLL_PIXELS, 2, whole.y, whole.x, 0));
    },
    key(name, isDown) {
      const codes = KEYS[name] ?? MODIFIERS[name];
      if (!codes) return;
      if (name in FLAGS) isDown ? held.add(name) : held.delete(name);
      const event = lib().key(null, codes[1], isDown);
      lib().setFlags(event, [...held].reduce((flags, m) => flags | FLAGS[m]!, 0));
      post(event);
    },
    media(key) {
      for (const state of [KEY_STATE.down, KEY_STATE.up]) {
        const event = lib().systemEvent(lib().getClass('NSEvent'), lib().selector('otherEventWithType:location:modifierFlags:timestamp:windowNumber:context:subtype:data1:data2:'),
          SYSTEM_DEFINED, { x: 0, y: 0 }, state << 8, 0, 0, null, MEDIA_SUBTYPE, (MEDIA[key] << 16) | (state << 8), -1);
        lib().post(HID_TAP, lib().cgEvent(event, lib().selector('CGEvent')));
      }
    },
  };
}
