import { describe, expect, it, vi } from 'vitest';
import { aroundPointer, besidePointer, EngineWindow, frameOf } from '../src/main/windows';
import { findTarget, objectsAround } from '../src/engines/pointer';
import type { Point, Rect } from '../src/shared/geometry';

const opened = vi.hoisted(() => [] as { crash: () => void }[]);
vi.mock('electron', () => ({
  screen: {},
  BrowserWindow: class {
    private readonly listeners: Record<string, (...args: unknown[]) => void> = {};
    webContents = { send: () => {}, setWindowOpenHandler: () => {}, on: (event: string, listener: (...args: unknown[]) => void) => { this.listeners[event] = listener; } };
    constructor() { opened.push({ crash: () => this.listeners['render-process-gone']!({}, { reason: 'crashed' }) }); }
    loadURL() { return Promise.resolve(); }
    isDestroyed() { return false; }
    destroy() {}
  },
}));
vi.mock('../src/main/assets', () => ({ ORIGIN: 'app://test' }));

describe('cửa sổ engine', () => {
  it('sập rồi nhận lệnh tắt thì không dựng lại; lệnh bật mới dựng cửa sổ mới', () => {
    // Đúng việc main làm khi engine sập quá nhiều lần: tắt hẳn.
    const engine: EngineWindow = new EngineWindow(() => engine.send({ type: 'stop' }));
    engine.send({ type: 'start', cameraId: null, quality: 'low' });
    opened[0]!.crash();
    expect(opened).toHaveLength(1);
    engine.send({ type: 'start', cameraId: null, quality: 'low' });
    expect(opened).toHaveLength(2);
  });
});

const inside = (r: Rect, area: Rect) => r.x >= area.x && r.y >= area.y && r.x + r.width <= area.x + area.width && r.y + r.height <= area.y + area.height;
/** Màn nhỏ, màn thường, màn dọc và màn 4K, không màn nào bắt đầu ở gốc toạ độ. */
const SCREENS: readonly Rect[] = [{ x: 1920, y: 0, width: 1280, height: 800 }, { x: 0, y: 1080, width: 1920, height: 1200 }, { x: 1920, y: -400, width: 1080, height: 1920 }, { x: -3840, y: 0, width: 3840, height: 2160 }];
const spots = ({ x, y, width, height }: Rect): Point[] => [0, 0.5, 1].flatMap((h) => [0, 0.5, 1].map((v) => ({ x: x + h * (width - 1), y: y + v * (height - 1) })));

describe('dấu cạnh con trỏ', () => {
  it('phần nhìn thấy nằm trọn trong màn và không đè lên đầu con trỏ, kể cả ở bốn góc; màn lớn thì to theo', () => {
    for (const screen of SCREENS) for (const at of spots(screen)) {
      const { x, y, width, height, isLeft, isAbove } = besidePointer(at, screen);
      const edge = Math.round((height * 30) / 116);
      const mark = { x: x + edge, y: y + edge, width: width - edge * 2, height: height - edge * 2 };
      expect(inside(mark, screen), JSON.stringify([at, mark])).toBe(true);
      expect(at.x < mark.x || at.x > mark.x + mark.width).toBe(true);
      expect([isLeft, isAbove]).toEqual([mark.x < at.x, mark.y < at.y]);
    }
    expect(besidePointer(SCREENS[3]!, SCREENS[3]!).height).toBeGreaterThan(besidePointer(SCREENS[1]!, SCREENS[1]!).height);
  });
});

describe('vòng chọn nhanh', () => {
  it('luôn hiện đủ cả vòng; con trỏ nằm dưới tên việc ở giữa vòng khi không sát mép', () => {
    for (const screen of SCREENS) for (const at of spots(screen)) {
      const wheel = aroundPointer(at, screen);
      expect(inside(wheel, screen), JSON.stringify([at, wheel])).toBe(true);
      expect(wheel.width).toBe(wheel.height);
    }
    const [screen] = SCREENS.slice(1);
    const at = { x: screen!.x + 900, y: screen!.y + 600 };
    const { x, y, width } = aroundPointer(at, screen!);
    expect(at.x).toBeCloseTo(x + width / 2, 0);
    expect((at.y - y) / width).toBeGreaterThan(0.55);
  });
});

describe('viền focus', () => {
  it('vẽ viền lên màn rồi nhìn lại thì vẫn thấy đúng vật đó, không nhỏ đi và không lấy viền làm vật', () => {
    const [width, height] = [1920, 1080];
    const data = new Uint8Array(width * height).fill(255);
    const fill = (x: number, y: number, w: number, h: number, shade: number) => { for (let row = y; row < y + h; row++) data.fill(shade, row * width + x, row * width + x + w); };
    const button = { x: 1000, y: 500, width: 24, height: 24 };
    const AT = { x: 1036, y: 528 };
    const look = () => findTarget(objectsAround({ data, width, height, stride: width, step: 1 }, AT, frameOf(button)), AT, { width, height });
    fill(1000, 500, 24, 24, 0);
    const before = look();
    expect(before).not.toBeNull();
    // Nét son dày 2 px ở mép ngoài, như trong overlay.css.
    fill(994, 494, 36, 36, 90);
    fill(996, 496, 32, 32, 255);
    fill(1000, 500, 24, 24, 0);
    expect(before).toEqual(look());
    expect(look()).toEqual(button);
  });
});
