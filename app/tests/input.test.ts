import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SwitchStep } from '../src/engines/action/interaction';
import type { Command } from '../src/engines/session';
import { switchKeyOf } from '../src/engines/device';
import { InputController } from '../src/engines/device/controller';
import { createPortalAdapter } from '../src/engines/device/portal';
import { InputError, type InputAdapter } from '../src/engines/device/types';
import type { Button } from '../src/shared/config';
import type { Point } from '../src/shared/geometry';
import { LAYOUTS } from './displays';

/** Portal giả: cấp quyền ngay, còn mỗi lệnh điều khiển thì chờ tới khi bài kiểm tra cho trả lời. */
const portal = vi.hoisted(() => ({ sent: [] as string[], replies: [] as (() => void)[], sessions: 0 }));
vi.mock('@homebridge/dbus-native', () => ({
  default: {
    createClient: () => {
      const listeners: ((message: object) => void)[] = [];
      const results: Record<string, () => unknown> = {
        CreateSession: () => [['session_handle', ['s', [`/phiên/${++portal.sessions}`]]]],
        Start: () => [['streams', ['a', [[[7, [['size', ['(ii)', [[1920, 1200]]]]]]]]]]],
      };
      return {
        name: ':1.1',
        connection: { on: (event: string, listener: (message: object) => void) => { if (event === 'message') listeners.push(listener); }, end: () => {} },
        invoke: ({ member, body }: { member: string; body: unknown[] }, done: (error: null, ...result: unknown[]) => void) => {
          if (member.startsWith('Notify')) return void (portal.sent.push(`${body[0]} ${member} ${body.slice(2).join()}`), portal.replies.push(() => done(null)));
          done(null, 2);
          const token = (body.at(-1) as [string, [string, string]][])[0]?.[1]?.[1];
          if (token?.startsWith('gdc')) listeners.forEach((listen) => listen({ path: `/org/freedesktop/portal/desktop/request/1_1/${token}`, member: 'Response', body: [0, results[member]?.() ?? []] }));
        },
      };
    },
  },
}));

const DISPLAYS = LAYOUTS['bố cục máy thật']!;
const FRAME_MS = 33;
const move = (x: number, y = 2200): Command => ({ type: 'move', at: { x, y } });
const press = (isDown: boolean): Command => ({ type: 'button', button: 'left', isDown, clicks: 1 });
const apps = (...steps: SwitchStep[]): Command[] => steps.map((step) => ({ type: 'switchApp', step }));

/** Hệ điều hành giả: ghi lại từng điểm con trỏ đi qua và từng lần bấm, theo đúng thứ tự gửi đi. */
function createRig(backend: InputAdapter['backend'] = 'x11', hasGuard = false) {
  const sent: (Point | string)[] = [];
  const messages: string[] = [];
  /** Nút chuột báo kèm mỗi lần di con trỏ, để hệ điều hành biết là đang kéo. */
  const dragged: (Button | null)[] = [];
  const calls = { start: 0, stop: 0 };
  let isBroken = false;
  let brokenKey: string | null = null;
  let grant: { resolve: () => void; reject: (error: Error) => void } | null = null;
  const adapter: InputAdapter = {
    backend, position: () => null, scroll: () => { sent.push('cuộn'); }, media: () => {},
    key: (name, isDown) => { if (name === brokenKey) throw new InputError('error', 'hỏng'); sent.push(`${name} ${isDown ? 'xuống' : 'lên'}`); },
    start: () => { calls.start++; return backend === 'portal' ? new Promise<void>((resolve, reject) => { grant = { resolve, reject }; }) : Promise.resolve(); },
    // Đóng kết nối làm lần xin quyền đang chờ bị từ chối, giống portal thật.
    stop: async () => { calls.stop++; grant?.reject(new InputError('error', 'portal.closed')); },
    move: (p, button) => { if (isBroken) throw new InputError('error', 'hỏng'); sent.push(p); dragged.push(button); }, button: (b, isDown) => { sent.push(`${b} ${isDown ? 'xuống' : 'lên'}`); },
  };
  const guard = { hold: (held: readonly string[]) => { sent.push(`canh chừng: ${held.join() || 'trống'}`); }, stop: () => {} };
  const input = new InputController(adapter, hasGuard ? guard : null, () => {}, (m) => { messages.push(m); }, 'Super');
  const xs = () => sent.flatMap((s) => (typeof s === 'string' ? [] : [s.x]));
  return { sent, messages, dragged, calls, input, xs, allow: () => grant!.resolve(), breakDown: () => { isBroken = true; }, breakKey: (name: string) => { brokenKey = name; }, close: () => adapter.onClosed!('portal.closed') };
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

describe('[E3] thứ tự lệnh qua portal', () => {
  const settle = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
  const open = async () => {
    const adapter = createPortalAdapter(join(tmpdir(), 'không-có', 'token'), () => {});
    await adapter.start(DISPLAYS);
    portal.sent.length = portal.replies.length = 0;
    return { adapter, session: `/phiên/${portal.sessions}` };
  };

  it('[B2] lệnh sau chỉ được gửi khi portal đã nhận xong lệnh trước', async () => {
    const { adapter, session } = await open();
    adapter.button('right', true, 1, null);
    adapter.button('right', false, 1, null);
    await settle();
    expect(portal.sent).toEqual([`${session} NotifyPointerButton 273,1`]);
    portal.replies[0]!();
    await settle();
    expect(portal.sent).toEqual([`${session} NotifyPointerButton 273,1`, `${session} NotifyPointerButton 273,0`]);
  });

  it('phiên cũ còn lệnh không bao giờ được trả lời thì phiên mới vẫn chạy, và lệnh cũ không lọt sang', async () => {
    const { adapter } = await open();
    adapter.key('Super', true);
    adapter.key('Tab', true);
    await settle();
    await adapter.stop();
    await adapter.start(DISPLAYS);
    portal.sent.length = 0;
    adapter.key('A', true);
    await settle();
    expect(portal.sent).toEqual([`/phiên/${portal.sessions} NotifyKeyboardKeysym 97,1`]);
  });
});

describe('[E4] bảng chọn ứng dụng', () => {
  const OPENED = ['Super xuống', 'Tab xuống', 'Tab lên'];
  const started = async (...steps: SwitchStep[]) => {
    const rig = createRig();
    await rig.input.start(DISPLAYS);
    rig.input.execute(apps(...steps));
    return rig;
  };

  it('mở là giữ phím rồi gõ Tab, trỏ tiếp là gõ thêm Tab, trỏ lùi thì kèm Shift, đóng là nhả phím', async () => {
    const { sent } = await started('open', 'next', 'previous', 'close');
    expect(sent).toEqual([...OPENED, 'Tab xuống', 'Tab lên', 'Shift xuống', 'Tab xuống', 'Tab lên', 'Shift lên', 'Super lên']);
  });

  it('chưa mở thì trỏ hay đóng không gửi gì, đang mở thì không mở chồng', async () => {
    expect((await started('next', 'previous', 'close')).sent).toEqual([]);
    expect((await started('open', 'open')).sent).toEqual(OPENED);
    expect((await started('open', 'close', 'next', 'close')).sent).toEqual([...OPENED, 'Super lên']);
  });

  it('canh chừng được báo trước khi nhấn và sau khi nhả', async () => {
    const { input, sent } = createRig('x11', true);
    await input.start(DISPLAYS);
    input.execute(apps('open', 'close'));
    expect(sent).toEqual(['canh chừng: Super', ...OPENED, 'Super lên', 'canh chừng: trống']);
  });

  it('di con trỏ khi bảng đang mở không bị báo là đang kéo', async () => {
    const { input, dragged } = await started('open');
    input.execute([move(500)]);
    expect(dragged).toEqual([null]);
  });

  it('[S1] nhả, dừng, thoát app hay đổi màn hình đều nhả phím đang giữ', async () => {
    const exits: ((i: InputController) => unknown)[] = [(i) => i.releaseAll(), (i) => i.stop(), (i) => i.dispose(), (i) => i.displaysChanged(DISPLAYS)];
    for (const exit of exits) {
      const { input, sent } = await started('open');
      void exit(input);
      expect(sent).toEqual([...OPENED, 'Super lên']);
    }
  });

  it('[S1] một phím lỗi giữa chừng: các phím đã nhấn trước nó vẫn được nhả, và báo lỗi', async () => {
    const rig = await started('open');
    rig.sent.length = 0;
    rig.breakKey('Tab');
    rig.input.execute(apps('previous', 'next'));
    expect(rig.sent).toEqual(['Shift xuống', 'Shift lên', 'Super lên']);
    expect(rig.input.state.status).toBe('error');
  });

  it('[S1] hệ thống ngắt quyền khi bảng đang mở: bật lại là bắt đầu từ đầu, không coi như còn giữ', async () => {
    const { input, sent, allow, close } = createRig('portal');
    const start = async () => { const starting = input.start(DISPLAYS); allow(); await starting; };
    await start();
    input.execute(apps('open'));
    close();
    await start();
    sent.length = 0;
    input.execute(apps('next', 'open'));
    expect(sent).toEqual(OPENED);
  });

  it('macOS và GNOME chuyển ứng dụng bằng Super, nơi khác bằng Alt', () => {
    expect(switchKeyOf({ os: 'darwin', desktop: null })).toBe('Super');
    expect(switchKeyOf({ os: 'linux', desktop: 'ubuntu:GNOME' })).toBe('Super');
    expect(switchKeyOf({ os: 'linux', desktop: 'KDE' })).toBe('Alt');
    expect(switchKeyOf({ os: 'linux', desktop: null })).toBe('Alt');
    expect(switchKeyOf({ os: 'win32', desktop: null })).toBe('Alt');
  });
});
