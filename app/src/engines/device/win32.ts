import koffi from 'koffi';
import type { Button } from '../../shared/config';
import type { Point } from '../../shared/geometry';
import { codesOf } from './keycodes';
import { InputError, type InputAdapter } from './types';

const INPUT_MOUSE = 0;
const INPUT_KEYBOARD = 1;
const MOUSE = { move: 0x0001, wheel: 0x0800, virtualDesk: 0x4000, absolute: 0x8000 };
const BUTTONS: Record<Button, [down: number, up: number]> = { left: [0x0002, 0x0004], right: [0x0008, 0x0010] };
const KEY = { extended: 0x0001, up: 0x0002 };
const WIN_KEY = { code: 0x5b, flags: KEY.extended };
/** Alt rồi F4. */
const CLOSE_KEYS = [{ code: 0x12, flags: 0 }, { code: 0x73, flags: 0 }];
const WHEEL_DELTA = 120;
const METRIC = { x: 76, y: 77, width: 78, height: 79 };
const ABSOLUTE_RANGE = 65535;

function load() {
  const user32 = koffi.load('user32.dll');
  const kernel32 = koffi.load('kernel32.dll');
  const MouseInput = koffi.struct({ dx: 'int32', dy: 'int32', mouseData: 'uint32', dwFlags: 'uint32', time: 'uint32', dwExtraInfo: 'uintptr_t' });
  const KeyInput = koffi.struct({ wVk: 'uint16', wScan: 'uint16', dwFlags: 'uint32', time: 'uint32', dwExtraInfo: 'uintptr_t' });
  const Input = koffi.struct({ type: 'uint32', u: koffi.union({ mi: MouseInput, ki: KeyInput }) });
  const PointStruct = koffi.struct({ x: 'int32', y: 'int32' });
  return {
    size: koffi.sizeof(Input),
    sendInput: user32.func('__stdcall', 'SendInput', 'uint32', ['uint32', koffi.pointer(Input), 'int']),
    metric: user32.func('__stdcall', 'GetSystemMetrics', 'int', ['int']),
    cursor: user32.func('__stdcall', 'GetCursorPos', 'int', [koffi.out(koffi.pointer(PointStruct))]),
    lastError: kernel32.func('__stdcall', 'GetLastError', 'uint32', []),
  };
}
let library: ReturnType<typeof load> | null = null;
const lib = () => (library ??= load());

type Mouse = { dx: number; dy: number; mouseData: number; dwFlags: number };
const mouse = (input: Partial<Mouse>) => ({ type: INPUT_MOUSE, u: { mi: { dx: 0, dy: 0, mouseData: 0, dwFlags: 0, time: 0, dwExtraInfo: 0, ...input } } });
const keyboard = (wVk: number, dwFlags: number) => ({ type: INPUT_KEYBOARD, u: { ki: { wVk, wScan: 0, dwFlags, time: 0, dwExtraInfo: 0 } } });

function send(inputs: object[]): void {
  const sent = lib().sendInput(inputs.length, inputs, lib().size) as number;
  // Trả về 0 khi cửa sổ đang dùng chạy quyền cao hơn (UIPI) hoặc đang ở màn hình bảo mật.
  if (sent !== inputs.length) throw new InputError('error', 'win32.blocked', `SendInput gửi ${sent}/${inputs.length}, mã lỗi ${lib().lastError()}`);
}

function chord(keys: readonly { code: number; flags: number }[]): void {
  if (keys.length === 0) return;
  const ups = keys.toReversed().map(({ code, flags }) => keyboard(code, flags | KEY.up));
  try {
    send([...keys.map(({ code, flags }) => keyboard(code, flags)), ...ups]);
  } catch (error) {
    // SendInput có thể chỉ nhận các cú nhấn: gửi lại cú nhả để không phím nào kẹt.
    lib().sendInput(ups.length, ups, lib().size);
    throw error;
  }
}

/** Toạ độ vật lý của desktop ảo → thang 0..65535 mà SendInput yêu cầu, làm tròn để rơi đúng pixel. */
export function toAbsolute(at: Point, desk: { x: number; y: number; width: number; height: number }): Point {
  const scale = (v: number, origin: number, size: number) => Math.ceil(((Math.round(v) - origin) * (ABSOLUTE_RANGE + 1)) / size);
  return { x: scale(at.x, desk.x, desk.width), y: scale(at.y, desk.y, desk.height) };
}

/** Windows qua SendInput. Tiến trình Electron đã khai báo per-monitor DPI aware nên mọi số đo đều là pixel vật lý. */
export function createWin32Adapter(): InputAdapter {
  const desktop = () => ({ x: lib().metric(METRIC.x) as number, y: lib().metric(METRIC.y) as number, width: lib().metric(METRIC.width) as number, height: lib().metric(METRIC.height) as number });

  // mouseData chỉ nhận số nguyên nên phần lẻ được cộng dồn.
  let remainder = 0;

  return {
    backend: 'win32',
    async start() {
      remainder = 0;
      try {
        lib();
      } catch (error) {
        throw new InputError('unsupported', 'win32.libraryMissing', String(error));
      }
    },
    async stop() {},
    position() {
      const at = { x: 0, y: 0 };
      return lib().cursor(at) ? at : null;
    },
    move(at) {
      const { x, y } = toAbsolute(at, desktop());
      send([mouse({ dx: x, dy: y, dwFlags: MOUSE.move | MOUSE.absolute | MOUSE.virtualDesk })]);
    },
    button(button, isDown) {
      send([mouse({ dwFlags: BUTTONS[button][isDown ? 0 : 1] })]);
    },
    scroll(notches) {
      // Windows tính số dương là cuộn lên. mouseData là DWORD nên số âm gửi dạng bù hai.
      const units = remainder - notches * WHEEL_DELTA;
      const whole = Math.trunc(units);
      remainder = units - whole;
      if (whole !== 0) send([mouse({ mouseData: whole >>> 0, dwFlags: MOUSE.wheel })]);
    },
    openApps: () => chord([WIN_KEY]),
    closeApp: () => chord(CLOSE_KEYS),
    keys: (keys) => chord(codesOf(keys, ({ vk, isExtended }) => ({ code: vk, flags: isExtended ? KEY.extended : 0 }))),
  };
}
