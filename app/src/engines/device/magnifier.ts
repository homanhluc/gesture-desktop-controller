import koffi from 'koffi';
import { LENS_ZOOM } from '../../shared/config';
import type { Point } from '../../shared/geometry';
import type { Key } from '../../shared/keys';
import { createDarwinAdapter } from './darwin';

/** `shortcutOff`: macOS chưa bật phím tắt thu phóng. `taken`: người dùng đang tự phóng to, để nguyên. */
export type Opened = 'open' | 'taken' | 'shortcutOff';
/** Kính lúp có sẵn của Windows hay macOS. Chạy trong tiến trình riêng (`lensHost.ts`), để app có bị giết thì màn hình vẫn thu lại. */
export interface Magnifier { open(): Opened; close(): Promise<void> }

const FOLLOW_MS = 10;

/** Dời màn hình đã phóng sao cho điểm `at` vẫn hiện đúng chỗ cũ. Windows tính từ góc trái trên của màn chính, nên màn nằm bên trái hay phía trên cũng đúng. */
export const offsetFor = (at: number, zoom: number): number => Math.round(at - at / zoom);

function loadWin32() {
  const [magnification, user32] = [koffi.load('Magnification.dll'), koffi.load('user32.dll')];
  const Place = koffi.struct({ x: 'int32', y: 'int32' });
  return {
    initialize: magnification.func('__stdcall', 'MagInitialize', 'int', []),
    uninitialize: magnification.func('__stdcall', 'MagUninitialize', 'int', []),
    transform: magnification.func('__stdcall', 'MagSetFullscreenTransform', 'int', ['float', 'int', 'int']),
    read: magnification.func('__stdcall', 'MagGetFullscreenTransform', 'int', [koffi.out('float *'), koffi.out('int *'), koffi.out('int *')]),
    cursor: user32.func('__stdcall', 'GetCursorPos', 'int', [koffi.out(koffi.pointer(Place))]),
  };
}

/** Windows 8 trở lên: Magnification API. Tự bám theo con trỏ, vì Windows chỉ phóng đúng vùng được bảo. Chuột gửi bằng SendInput vẫn rơi đúng chỗ, chỉ bút và cảm ứng mới cần đổi toạ độ. */
export function createWin32Magnifier(lib = loadWin32()): Magnifier {
  let timer: NodeJS.Timeout | null = null;
  const follow = (last: Point | null): Point | null => {
    const at = { x: 0, y: 0 };
    if (!lib.cursor(at) || (last?.x === at.x && last.y === at.y)) return last;
    return lib.transform(LENS_ZOOM, offsetFor(at.x, LENS_ZOOM), offsetFor(at.y, LENS_ZOOM)) ? at : null;
  };
  return {
    open() {
      if (timer) return 'open';
      if (!lib.initialize()) throw new Error('MagInitialize không chạy');
      const level = [1];
      if (lib.read(level, [0], [0]) && level[0]! > 1) {
        lib.uninitialize();
        return 'taken';
      }
      let last = follow(null);
      if (!last) {
        lib.uninitialize();
        throw new Error('MagSetFullscreenTransform không chạy');
      }
      timer = setInterval(() => { last = follow(last); }, FOLLOW_MS);
      return 'open';
    },
    async close() {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
      lib.transform(1, 0, 0);
      lib.uninitialize();
    },
  };
}

/** Phím tắt bật tắt thu phóng của macOS. */
const TOGGLE: readonly Key[] = ['Alt', 'Meta', '8'];
/** Số của phím tắt đó trong danh sách phím tắt hệ thống. */
const TOGGLE_ID = 15;
/** Màn hình phóng dần nên macOS báo trễ một chút. */
const SETTLE = { everyMs: 50, times: 20 };

function loadDarwin() {
  const services = koffi.load('/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices');
  return { isZoomed: services.func('UAZoomEnabled', 'bool', []), isShortcutOn: services.func('CGSIsSymbolicHotKeyEnabled', 'bool', ['int']) };
}
let darwin: ReturnType<typeof loadDarwin> | null = null;
export const isZoomShortcutOn = (): boolean => (darwin ??= loadDarwin()).isShortcutOn(TOGGLE_ID) as boolean;

/**
 * macOS không có hàm nào để app tự phóng to, chỉ có phím tắt ⌥⌘8 mà người dùng phải bật trước trong Trợ năng. Chưa bật thì không bấm, vì phím sẽ rơi vào ứng dụng đang dùng.
 * Phóng to mấy lần là do cài đặt của máy.
 */
export function createDarwinMagnifier(
  isZoomed: () => boolean = () => (darwin ??= loadDarwin()).isZoomed() as boolean, isShortcutOn = isZoomShortcutOn,
  press: (keys: readonly Key[]) => void = createDarwinAdapter().keys,
): Magnifier {
  let isOurs = false;
  return {
    open() {
      if (isOurs) return 'open';
      if (isZoomed()) return 'taken';
      if (!isShortcutOn()) return 'shortcutOff';
      press(TOGGLE);
      isOurs = true;
      return 'open';
    },
    async close() {
      if (!isOurs) return;
      isOurs = false;
      // Vừa mở đã đóng thì máy còn chưa kịp báo là đang phóng. Chờ mà vẫn không phóng là người dùng đã tự tắt: bấm nữa thành bật lại.
      for (let i = 0; i < SETTLE.times && !isZoomed(); i++) await new Promise((resolve) => { setTimeout(resolve, SETTLE.everyMs); });
      if (isZoomed()) press(TOGGLE);
    },
  };
}
