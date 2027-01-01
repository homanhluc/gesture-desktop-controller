import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HostLens } from '../src/engines/device/lens';
import { createDarwinMagnifier, createWin32Magnifier, isZoomShortcutOn, offsetFor } from '../src/engines/device/magnifier';
import { isLensOn, LENS_ZOOM } from '../src/shared/config';
import type { Point } from '../src/shared/geometry';

describe('[L3] kính lúp của Windows', () => {
  const fake = (level = 1) => {
    const [mouse, calls]: [Point, number[][]] = [{ x: 400, y: 300 }, []];
    return {
      mouse, calls,
      lib: {
        initialize: () => 1, uninitialize: () => { calls.push([]); return 1; }, transform: (...args: number[]) => { calls.push(args); return 1; },
        read: (out: number[]) => { out[0] = level; return 1; }, cursor: (out: Point) => { Object.assign(out, mouse); return 1; },
      } as unknown as Parameters<typeof createWin32Magnifier>[0],
    };
  };
  afterEach(() => { vi.useRealTimers(); });

  it('điểm đang trỏ vẫn hiện đúng chỗ cũ, kể cả ở màn bên trái màn chính', () => {
    for (const at of [0, 960, 1919, -1500]) expect(Math.abs((at - offsetFor(at, LENS_ZOOM)) * LENS_ZOOM - at), `${at}`).toBeLessThanOrEqual(LENS_ZOOM / 2);
  });
  it('mở thì phóng quanh con trỏ và đi theo nó; đóng thì về mức 1 rồi thôi hẳn', async () => {
    vi.useFakeTimers();
    const { lib, mouse, calls } = fake();
    const magnifier = createWin32Magnifier(lib);
    expect(magnifier.open()).toBe('open');
    vi.advanceTimersByTime(200);
    expect(calls).toEqual([[LENS_ZOOM, offsetFor(400, LENS_ZOOM), offsetFor(300, LENS_ZOOM)]]);
    mouse.x = 900;
    vi.advanceTimersByTime(20);
    expect(calls.at(-1)).toEqual([LENS_ZOOM, offsetFor(900, LENS_ZOOM), offsetFor(300, LENS_ZOOM)]);
    await magnifier.close();
    mouse.x = 100;
    vi.advanceTimersByTime(200);
    expect(calls.slice(-2)).toEqual([[1, 0, 0], []]);
  });
  it('người dùng đang tự phóng to thì để nguyên, lúc đóng cũng không đụng vào', async () => {
    const { lib, calls } = fake(2);
    const magnifier = createWin32Magnifier(lib);
    expect(magnifier.open()).toBe('taken');
    await magnifier.close();
    expect(calls).toEqual([[]]);
  });
});

describe('[L4] kính lúp của macOS', () => {
  const mac = (isZoomed = false, isShortcutOn = true, delay = 0) => {
    const state = { isZoomed, presses: 0 };
    const press = () => { state.presses++; setTimeout(() => { state.isZoomed = !state.isZoomed; }, delay); };
    return { state, magnifier: createDarwinMagnifier(() => state.isZoomed, () => isShortcutOn, press) };
  };
  const wait = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });

  it('chưa bật phím tắt thì không bấm gì, chỉ báo; người dùng đang tự phóng thì để nguyên', async () => {
    for (const [{ magnifier, state }, reply] of [[mac(false, false), 'shortcutOff'], [mac(true), 'taken']] as const) {
      expect(magnifier.open()).toBe(reply);
      await magnifier.close();
      expect(state.presses).toBe(0);
    }
  });
  it('vừa mở đã đóng, máy chưa kịp báo: vẫn chờ rồi thu lại được', async () => {
    const { magnifier, state } = mac(false, true, 120);
    magnifier.open();
    await magnifier.close();
    await wait(150);
    expect(state).toEqual({ isZoomed: false, presses: 2 });
  });
  it('người dùng đã tự thu lại thì không bấm nữa, kẻo thành phóng to', async () => {
    const { magnifier, state } = mac();
    magnifier.open();
    await wait(20);
    state.isZoomed = false;
    await magnifier.close();
    expect(state).toEqual({ isZoomed: false, presses: 1 });
  });
});

describe('[L5] tiến trình giữ kính lúp', () => {
  /** Ghi lại mọi lệnh nhận được, và lúc đường nối đứt. */
  const HOST = "const fs = require('fs'); const note = (line) => fs.appendFileSync(__filename + '.log', line + '\\n'); process.on('message', (isOn) => { note(isOn); if (isOn) process.send('shortcutOff'); }); process.on('disconnect', () => { note('đứt'); process.exit(0); });";
  it('chỉ gửi khi đổi, và lời từ chối tới được app', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'host-'));
    const file = join(folder, 'host.cjs');
    writeFileSync(file, HOST);
    const replies: unknown[] = [];
    const lens = new HostLens(file, (reply) => replies.push(reply));
    for (const isOn of [false, true, true, false, false]) lens.show(isOn);
    await vi.waitFor(() => expect(readFileSync(`${file}.log`, 'utf8').trim().split('\n')).toEqual(['true', 'false']), 20_000);
    await vi.waitFor(() => expect(replies).toEqual(['shortcutOff']), 20_000);
    (lens as unknown as { child: { disconnect(): void } }).child.disconnect();
    await vi.waitFor(() => expect(readFileSync(`${file}.log`, 'utf8')).toContain('đứt'), 20_000);
    rmSync(folder, { recursive: true, force: true });
  });
  it('bật sẵn trên Linux, còn Windows và macOS thì người dùng phải tự bật', () => {
    expect(['linux', 'win32', 'darwin'].map((os) => isLensOn({ lens: null }, os))).toEqual([true, false, false]);
    expect([isLensOn({ lens: false }, 'linux'), isLensOn({ lens: true }, 'win32')]).toEqual([false, true]);
  });
});

describe.runIf(process.platform === 'darwin')('[L6] trên macOS thật', () => {
  it('hai câu hỏi về thu phóng trả lời được', () => {
    expect(typeof isZoomShortcutOn()).toBe('boolean');
    expect(['taken', 'shortcutOff']).toContain(createDarwinMagnifier(undefined, () => false, () => { throw new Error('không được bấm'); }).open());
  });
});
