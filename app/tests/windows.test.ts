import { describe, expect, it, vi } from 'vitest';
import { EngineWindow } from '../src/main/windows';

const opened = vi.hoisted(() => [] as { crash: () => void }[]);
vi.mock('electron', () => ({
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
    engine.send({ type: 'start', cameraId: null });
    opened[0]!.crash();
    expect(opened).toHaveLength(1);
    engine.send({ type: 'start', cameraId: null });
    expect(opened).toHaveLength(2);
  });
});
