import { describe, expect, it, vi } from 'vitest';
import { besidePointer, EngineWindow } from '../src/main/windows';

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

describe('dấu cạnh con trỏ', () => {
  const screenArea = { x: 1920, y: 0, width: 1280, height: 800 };
  const isInside = (r: ReturnType<typeof besidePointer>) => r.x >= screenArea.x && r.y >= screenArea.y && r.x + r.width <= screenArea.x + screenArea.width && r.y + r.height <= screenArea.y + screenArea.height;

  it('nằm trọn trong màn và không đè lên đầu con trỏ, kể cả ở bốn góc', () => {
    for (const x of [1920, 2500, 3199]) for (const y of [0, 400, 799]) {
      const badge = besidePointer({ x, y }, screenArea);
      expect(isInside(badge)).toBe(true);
      expect(x < badge.x || x > badge.x + badge.width).toBe(true);
    }
  });
});
