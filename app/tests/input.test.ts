import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Command } from '../src/core/session';
import { InputController } from '../src/main/input/controller';
import { InputError, type InputAdapter } from '../src/main/input/types';
import type { Point } from '../src/shared/geometry';
import { LAYOUTS } from './displays';

const DISPLAYS = LAYOUTS['bố cục máy thật']!;
const FRAME_MS = 33;
const move = (x: number, y = 2200): Command => ({ type: 'move', at: { x, y } });
const press = (isDown: boolean): Command => ({ type: 'button', button: 'left', isDown, clicks: 1 });

/** Hệ điều hành giả: ghi lại từng điểm con trỏ đi qua và từng lần bấm, theo đúng thứ tự gửi đi. */
function createRig(backend: InputAdapter['backend'] = 'x11') {
  const sent: (Point | string)[] = [];
  const messages: string[] = [];
  const calls = { start: 0, stop: 0 };
  let isBroken = false;
  let grant: { resolve: () => void; reject: (error: Error) => void } | null = null;
  const adapter: InputAdapter = {
    backend, position: () => null, scroll: () => { sent.push('cuộn'); }, key: () => {}, media: () => {},
    start: () => { calls.start++; return backend === 'portal' ? new Promise<void>((resolve, reject) => { grant = { resolve, reject }; }) : Promise.resolve(); },
    // Đóng kết nối làm lần xin quyền đang chờ bị từ chối, giống portal thật.
    stop: async () => { calls.stop++; grant?.reject(new InputError('error', 'portal.closed')); },
    move: (p) => { if (isBroken) throw new InputError('error', 'hỏng'); sent.push(p); }, button: (b, isDown) => { sent.push(`${b} ${isDown ? 'xuống' : 'lên'}`); },
  };
  const input = new InputController(adapter, null, () => {}, (m) => { messages.push(m); });
  const xs = () => sent.flatMap((s) => (typeof s === 'string' ? [] : [s.x]));
  return { sent, messages, calls, input, xs, allow: () => grant!.resolve(), breakDown: () => { isBroken = true; } };
}

beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
afterEach(() => { vi.useRealTimers(); });

describe('[B1] con trỏ đi mượt giữa hai khung hình camera', () => {
  const started = async () => {
    const rig = createRig();
    await rig.input.start(DISPLAYS);
    rig.input.execute([move(500)]);
    vi.advanceTimersByTime(FRAME_MS);
    rig.sent.length = 0;
    return rig;
  };

  it('chia mỗi quãng thành nhiều bước đều nhau thay vì nhảy một phát', async () => {
    const { input, xs } = await started();
    for (let i = 1; i <= 10; i++) {
      input.execute([move(500 + i * 60)]);
      vi.advanceTimersByTime(FRAME_MS);
    }
    const steps = xs().slice(1).map((x, i) => x - xs()[i]!);
    expect(steps.length).toBeGreaterThan(30);
    expect(Math.max(...steps)).toBeLessThan(25);
    expect(steps.every((s) => s >= 0)).toBe(true);
  });

  it('tới đúng đích rồi thôi gửi', async () => {
    const { input, xs, sent } = await started();
    input.execute([move(560)]);
    vi.advanceTimersByTime(100);
    expect(xs().at(-1)).toBe(560);
    sent.length = 0;
    vi.advanceTimersByTime(1000);
    expect(sent).toEqual([]);
  });

  it('[B2] bấm chuột: con trỏ tới đúng chỗ trước khi nhấn, sau đó không trôi thêm', async () => {
    const { input, sent } = await started();
    input.execute([move(560), press(true)]);
    vi.advanceTimersByTime(200);
    expect(sent).toEqual([{ x: 560, y: 2200 }, 'left xuống']);
  });

  it('sang màn khác thì nhảy thẳng, không đi qua vùng trống giữa hai màn', async () => {
    const { input, sent } = await started();
    input.execute([move(2460, 960)]);
    vi.advanceTimersByTime(200);
    expect(sent).toEqual([{ x: 2460, y: 960 }]);
  });

  it('nghỉ một lúc rồi điều khiển tiếp: tới thẳng chỗ mới, không kéo con trỏ về chỗ cũ trước', async () => {
    const { input, sent } = await started();
    vi.advanceTimersByTime(2000);
    input.execute([move(1500)]);
    expect(sent).toEqual([{ x: 1500, y: 2200 }]);
  });

  it('[S1] hệ điều hành từ chối lệnh di chuyển thì không gửi tiếp cú bấm đi kèm', async () => {
    const rig = await started();
    rig.breakDown();
    rig.input.execute([move(560), press(true)]);
    vi.advanceTimersByTime(200);
    expect(rig.sent).toEqual([]);
    expect(rig.input.state.status).toBe('error');
  });

  it('[S1] nhả hoặc dừng là con trỏ đứng lại ngay', async () => {
    for (const halt of [(i: InputController) => i.releaseAll(), (i: InputController) => void i.stop()]) {
      const { input, sent } = await started();
      input.execute([move(900)]);
      vi.advanceTimersByTime(10);
      halt(input);
      sent.length = 0;
      vi.advanceTimersByTime(200);
      expect(sent).toEqual([]);
    }
  });
});

describe('[E3] xin quyền trên Wayland', () => {
  it('bấm Bật nhiều lần trong lúc hộp thoại đang mở chỉ xin một lần', async () => {
    const { input, calls, allow } = createRig('portal');
    const all = [input.start(DISPLAYS), input.start(DISPLAYS)];
    allow();
    expect(await Promise.all(all)).toEqual([true, true]);
    expect(calls.start).toBe(1);
  });

  it('chủ động dừng trong lúc chờ không bị báo thành lỗi', async () => {
    const { input, messages } = createRig('portal');
    const starting = input.start(DISPLAYS);
    await input.stop();
    expect(await starting).toBe(false);
    expect(input.state).toMatchObject({ status: 'idle', reason: null });
    expect(messages).toEqual([]);
  });
});
