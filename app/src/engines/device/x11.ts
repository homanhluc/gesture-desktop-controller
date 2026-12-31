import koffi from 'koffi';
import type { Button } from '../../shared/config';
import type { Point } from '../../shared/geometry';
import { codesOf } from './keycodes';
import { InputError, type InputAdapter } from './types';

const BUTTONS: Record<Button, number> = { left: 1, right: 3 };
/** X11 coi mỗi nấc con lăn là một cú bấm nút 4 (lên) hoặc 5 (xuống). */
const WHEEL = { up: 4, down: 5 };
/** Keysym của phím Win bên trái, dùng chung cho X11 và portal của Wayland. */
export const SUPER_KEYSYM = 0xffeb;
/** Alt trái và F4: phím tắt đóng cửa sổ mặc định trên Linux. */
export const CLOSE_KEYSYMS = [0xffe9, 0xffc1] as const;

export interface X11Monitor { name: string; isPrimary: boolean; x: number; y: number; width: number; height: number }

function load() {
  const x = koffi.load('libX11.so.6');
  const xtst = koffi.load('libXtst.so.6');
  const xrandr = koffi.load('libXrandr.so.2');
  const Monitor = koffi.struct({
    name: 'ulong', primary: 'int', automatic: 'int', noutput: 'int', x: 'int', y: 'int', width: 'int', height: 'int', mwidth: 'int', mheight: 'int', outputs: 'void *',
  });
  return {
    Monitor,
    open: x.func('void *XOpenDisplay(const char *name)'),
    close: x.func('int XCloseDisplay(void *display)'),
    root: x.func('ulong XDefaultRootWindow(void *display)'),
    flush: x.func('int XFlush(void *display)'),
    sync: x.func('int XSync(void *display, int discard)'),
    keycode: x.func('uint8 XKeysymToKeycode(void *display, ulong keysym)'),
    atomName: x.func('char *XGetAtomName(void *display, ulong atom)'),
    queryPointer: x.func('int XQueryPointer(void *display, ulong window, _Out_ ulong *root, _Out_ ulong *child, _Out_ int *rootX, _Out_ int *rootY, _Out_ int *x, _Out_ int *y, _Out_ uint *mask)'),
    hasTest: xtst.func('int XTestQueryExtension(void *display, _Out_ int *event, _Out_ int *error, _Out_ int *major, _Out_ int *minor)'),
    fakeMotion: xtst.func('int XTestFakeMotionEvent(void *display, int screen, int x, int y, ulong delay)'),
    fakeButton: xtst.func('int XTestFakeButtonEvent(void *display, uint button, int isPress, ulong delay)'),
    fakeKey: xtst.func('int XTestFakeKeyEvent(void *display, uint keycode, int isPress, ulong delay)'),
    getMonitors: xrandr.func('void *XRRGetMonitors(void *display, ulong window, int active, _Out_ int *count)'),
    freeMonitors: xrandr.func('void XRRFreeMonitors(void *monitors)'),
  };
}
let library: ReturnType<typeof load> | null = null;
const lib = () => (library ??= load());

/** Tên cổng (DP-1, HDMI-1…) và vị trí thật của từng màn. Electron trên Linux không cho biết tên cổng. */
export function readX11Monitors(): X11Monitor[] {
  const api = lib();
  const display = api.open(null);
  if (!display) return [];
  try {
    const count = [0];
    const list = api.getMonitors(display, api.root(display), 1, count);
    if (!list) return [];
    const monitors = koffi.decode(list, koffi.array(api.Monitor, count[0]!)) as { name: number; primary: number; x: number; y: number; width: number; height: number }[];
    const result = monitors.map((m) => ({ name: String(api.atomName(display, m.name)), isPrimary: m.primary !== 0, x: m.x, y: m.y, width: m.width, height: m.height }));
    api.freeMonitors(list);
    return result;
  } finally {
    api.close(display);
  }
}

/** X11 qua phần mở rộng XTEST: không cần quyền đặc biệt, có hiệu lực với mọi cửa sổ X11. */
export function createX11Adapter(): InputAdapter {
  let display: unknown = null;
  // XTEST chỉ có nấc cuộn nguyên nên phần lẻ được cộng dồn.
  let remainder = 0;
  /** Nhấn lần lượt rồi nhả ngược lại; nhấn hỏng giữa chừng vẫn nhả đủ. */
  const chord = (...keysyms: readonly number[]) => {
    const codes = keysyms.map((keysym) => lib().keycode(display, keysym) as number);
    if (codes.includes(0)) return;
    try {
      for (const code of codes) lib().fakeKey(display, code, 1, 0);
    } finally {
      for (const code of codes.toReversed()) lib().fakeKey(display, code, 0, 0);
      lib().flush(display);
    }
  };

  return {
    backend: 'x11',
    async start() {
      if (display) return;
      let opened: unknown;
      try {
        opened = lib().open(null);
      } catch (error) {
        throw new InputError('unsupported', 'x11.libraryMissing', String(error));
      }
      if (!opened) throw new InputError('unsupported', 'x11.noDisplay');
      if (!lib().hasTest(opened, [0], [0], [0], [0])) {
        lib().close(opened);
        throw new InputError('unsupported', 'x11.noXtest');
      }
      display = opened;
      remainder = 0;
    },
    async stop() {
      if (display) lib().close(display);
      display = null;
    },
    position(): Point | null {
      if (!display) return null;
      const [x, y] = [[0], [0]];
      const isOk = lib().queryPointer(display, lib().root(display), [0], [0], x, y, [0], [0], [0]);
      return isOk ? { x: x[0]!, y: y[0]! } : null;
    },
    move(at) {
      lib().fakeMotion(display, -1, Math.round(at.x), Math.round(at.y), 0);
      lib().flush(display);
    },
    button(button, isDown) {
      lib().fakeButton(display, BUTTONS[button], isDown ? 1 : 0, 0);
      lib().flush(display);
    },
    scroll(notches) {
      const steps = Math.trunc(remainder + notches);
      remainder += notches - steps;
      const wheel = steps > 0 ? WHEEL.down : WHEEL.up;
      for (let i = 0; i < Math.abs(steps); i++) {
        lib().fakeButton(display, wheel, 1, 0);
        lib().fakeButton(display, wheel, 0, 0);
      }
      lib().flush(display);
    },
    openApps: () => chord(SUPER_KEYSYM),
    closeApp: () => chord(...CLOSE_KEYSYMS),
    keys: (keys) => chord(...codesOf(keys, (code) => code.keysym)),
  };
}
