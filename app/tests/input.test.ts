import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Command } from '../src/engines/session';
import { InputController } from '../src/engines/device/controller';
import { createDarwinAdapter } from '../src/engines/device/darwin';
import { createPortalAdapter } from '../src/engines/device/portal';
import { InputError, type InputAdapter } from '../src/engines/device/types';
import { createWin32Adapter } from '../src/engines/device/win32';
import { createX11Adapter } from '../src/engines/device/x11';
import type { Button } from '../src/shared/config';
import type { Point } from '../src/shared/geometry';
import { layout, LAYOUTS } from './displays';

/** Portal giả: cấp quyền ngay, còn mỗi lệnh điều khiển thì chờ tới khi bài kiểm tra cho trả lời. */
const portal = vi.hoisted(() => ({ sent: [] as string[], replies: [] as ((error?: object) => void)[], sessions: 0, empty: 0, /** Activities của GNOME đang mở hay không; null là máy không chạy GNOME. */ overview: null as boolean | null, /** Khác null thì GNOME chưa trả lời, câu trả lời nằm chờ ở đây. */ held: null as (() => void)[] | null }));
vi.mock('@homebridge/dbus-native', () => ({
  default: {
    createClient: () => {
      const listeners: ((message: object) => void)[] = [];
      const results: Record<string, () => unknown> = {
        CreateSession: () => [['session_handle', ['s', [`/phiên/${++portal.sessions}`]]]],
        Start: () => (portal.empty > 0 ? (portal.empty--, []) : [['streams', ['a', [[[7, [['size', ['(ii)', [[1920, 1200]]]]]]]]]]]),
      };
      return {
        name: ':1.1',
        connection: { on: (event: string, listener: (message: object) => void) => { if (event === 'message') listeners.push(listener); }, end: () => {} },
        invoke: ({ member, body }: { member: string; body: unknown[] }, done: (error: object | null, ...result: unknown[]) => void) => {
          if (member.startsWith('Notify')) return void (portal.sent.push(`${body[0]} ${member} ${body.slice(2).join()}`), portal.replies.push((error) => done(error ?? null)));
          if (body[0] === 'org.gnome.Shell') {
            if (portal.held) return void portal.held.push(() => done({ name: 'org.freedesktop.DBus.Error.ServiceUnknown', message: [] }));
            if (portal.overview === null) return done({ name: 'org.freedesktop.DBus.Error.ServiceUnknown', message: [] });
            if (member === 'Get') return done(null, ['b', [portal.overview]]);
            portal.overview = (body[2] as [string, boolean])[1];
            portal.sent.push(`Activities ${portal.overview ? 'mở' : 'đóng'}`);
            return done(null);
          }
          done(null, 2);
          const token = (body.at(-1) as [string, [string, string]][])[0]?.[1]?.[1];
          if (!token?.startsWith('gdc')) return;
          const response = { path: `/org/freedesktop/portal/desktop/request/1_1/${token}`, member: 'Response', body: [0, results[member]?.() ?? []] };
          listeners.forEach((listen) => listen(response));
        },
      };
    },
  },
}));

/** Thư viện hệ điều hành giả: ghi lại mọi lời gọi; `impl` thay kết quả của một hàm. */
const native = vi.hoisted(() => ({ calls: [] as unknown[][], impl: {} as Record<string, (...args: any[]) => unknown> }));
vi.mock('koffi', () => {
  // Ba kiểu khai báo: cả câu C, ('__stdcall', tên, …) và (tên, …).
  const nameOf = (args: string[]) => (args.length === 1 ? /(\w+)\s*\(/.exec(args[0]!)![1]! : args[0] === '__stdcall' ? args[1]! : args[0]!);
  const func = (...declaration: string[]) => {
    const name = nameOf(declaration);
    return (...args: unknown[]) => { native.calls.push([name, ...args]); return native.impl[name] ? native.impl[name](...args) : 1; };
  };
  const type = () => ({});
  return { default: { load: () => ({ func }), struct: type, union: type, pointer: type, out: type, inout: type, array: type, sizeof: () => 40, decode: () => [] } };
});

const DISPLAYS = LAYOUTS['bố cục máy thật']!;
const FRAME_MS = 33;
const move = (x: number, y = 2200): Command => ({ type: 'move', at: { x, y } });
const press = (isDown: boolean, button: Button = 'left'): Command => ({ type: 'button', button, isDown, clicks: 1 });
const apps: Command = { type: 'apps' };

/** Hệ điều hành giả: ghi lại từng điểm con trỏ đi qua và từng lần bấm, theo đúng thứ tự gửi đi. */
function createRig(backend: InputAdapter['backend'] = 'x11') {
  const sent: (Point | string)[] = [];
  const messages: string[] = [];
  /** Nút chuột báo kèm mỗi lần di con trỏ, để hệ điều hành biết là đang kéo. */
  const dragged: (Button | null)[] = [];
  const calls = { start: 0, stop: 0 };
  /** Việc nào đang bị hệ điều hành từ chối. */
  const broken = { move: false, down: false, up: false, apps: false };
  let grant: { resolve: () => void; reject: (error: Error) => void } | null = null;
  const refuse = (what: keyof typeof broken) => { if (broken[what]) throw new InputError('error', 'hỏng'); };
  const adapter: InputAdapter = {
    backend, position: () => null,
    start: () => { calls.start++; return backend === 'portal' ? new Promise<void>((resolve, reject) => { grant = { resolve, reject }; }) : Promise.resolve(); },
    // Đóng kết nối làm lần xin quyền đang chờ bị từ chối, giống portal thật.
    stop: async () => { calls.stop++; grant?.reject(new InputError('error', 'portal.closed')); },
    move: (p, button) => { refuse('move'); sent.push(p); dragged.push(button); },
    button: (b, isDown) => { refuse(isDown ? 'down' : 'up'); sent.push(`${b} ${isDown ? 'xuống' : 'lên'}`); },
    scroll: (notches) => { sent.push(`cuộn ${notches}`); },
    openApps: () => { refuse('apps'); sent.push('apps'); },
    closeApp: () => { sent.push('đóng ứng dụng'); },
    keys: (keys) => { sent.push(keys.join('+')); },
  };
  const guard = { hold: (held: readonly Button[]) => { sent.push(`canh chừng: ${held.join() || 'trống'}`); }, stop: () => { sent.push('canh chừng: dừng'); } };
  const input = new InputController(adapter, guard, () => {}, (m) => { messages.push(m); });
  const xs = () => sent.flatMap((s) => (typeof s === 'string' ? [] : [s.x]));
  /** Những gì tới hệ điều hành, không kể lời báo cho tiến trình canh chừng. */
  const os = () => sent.filter((s) => typeof s !== 'string' || !s.startsWith('canh'));
  return { sent, os, messages, dragged, calls, broken, input, xs, allow: () => grant!.resolve(), close: () => adapter.onClosed!('portal.closed') };
}
const started = async () => {
  const rig = createRig();
  await rig.input.start(DISPLAYS);
  return rig;
};

beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
afterEach(() => { vi.useRealTimers(); });

describe('[B1] con trỏ đi mượt giữa hai khung hình camera', () => {
  const moving = async () => {
    const rig = await started();
    rig.input.execute([move(500)]);
    vi.advanceTimersByTime(FRAME_MS);
    rig.sent.length = 0;
    return rig;
  };

  it('chia mỗi quãng thành nhiều bước đều nhau thay vì nhảy một phát', async () => {
    const { input, xs } = await moving();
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
    const { input, xs, sent } = await moving();
    input.execute([move(560)]);
    vi.advanceTimersByTime(300);
    expect(xs().at(-1)).toBe(560);
    sent.length = 0;
    vi.advanceTimersByTime(1000);
    expect(sent).toEqual([]);
  });

  it('[B2] bấm chuột hay mở ứng dụng: con trỏ tới đúng chỗ trước, sau đó không trôi thêm', async () => {
    for (const command of [press(true), apps]) {
      const { input, os } = await moving();
      input.execute([move(560), command]);
      vi.advanceTimersByTime(200);
      expect(os()).toEqual([{ x: 560, y: 2200 }, command.type === 'apps' ? 'apps' : 'left xuống']);
    }
  });

  it('sang màn khác thì nhảy thẳng, không đi qua vùng trống giữa hai màn', async () => {
    const { input, sent } = await moving();
    input.execute([move(2460, 960)]);
    vi.advanceTimersByTime(200);
    expect(sent).toEqual([{ x: 2460, y: 960 }]);
  });

  it('nghỉ một lúc rồi điều khiển tiếp: tới thẳng chỗ mới, không kéo con trỏ về chỗ cũ trước', async () => {
    const { input, sent } = await moving();
    vi.advanceTimersByTime(2000);
    input.execute([move(1500)]);
    expect(sent).toEqual([{ x: 1500, y: 2200 }]);
  });

  it('[S1] hệ điều hành từ chối lệnh di chuyển thì không gửi tiếp cú bấm đi kèm', async () => {
    const rig = await moving();
    rig.broken.move = true;
    rig.input.execute([move(560), press(true)]);
    vi.advanceTimersByTime(200);
    expect(rig.sent).toEqual([]);
    expect(rig.input.state.status).toBe('error');
  });

  it('[S1] nhả hoặc dừng là con trỏ đứng lại ngay', async () => {
    for (const halt of [(i: InputController) => i.releaseAll(), (i: InputController) => void i.stop()]) {
      const { input, sent } = await moving();
      input.execute([move(900)]);
      vi.advanceTimersByTime(10);
      halt(input);
      sent.length = 0;
      vi.advanceTimersByTime(200);
      expect(sent).toEqual([]);
    }
  });
});

describe('[S1] nút đang giữ', () => {
  const holding = async () => {
    const rig = await started();
    rig.input.execute([press(true)]);
    return rig;
  };

  it('canh chừng được báo trước khi nhấn và sau khi nhả', async () => {
    const { input, sent } = await holding();
    input.execute([press(false)]);
    expect(sent).toEqual(['canh chừng: left', 'left xuống', 'left lên', 'canh chừng: trống']);
  });

  it('chỉ nhả nút do chính app nhấn, và không nhấn chồng', async () => {
    const { input, os } = await started();
    input.execute([press(false), press(true), press(true), press(false), press(false)]);
    expect(os()).toEqual(['left xuống', 'left lên']);
  });

  it('di khi đang giữ thì báo là đang kéo', async () => {
    const { input, dragged } = await holding();
    input.execute([move(500)]);
    expect(dragged).toEqual(['left']);
  });

  it('nhả, dừng, thoát app hay đổi màn hình đều nhả nút', async () => {
    const exits: ((i: InputController) => unknown)[] = [(i) => i.releaseAll(), (i) => i.stop(), (i) => i.dispose(), (i) => i.displaysChanged(DISPLAYS)];
    for (const exit of exits) {
      const { input, os } = await holding();
      void exit(input);
      expect(os()).toEqual(['left xuống', 'left lên']);
    }
  });

  it('nhả không được thì vẫn nhớ: canh chừng còn biết, và lần bật lại thì nhả', async () => {
    const rig = await holding();
    rig.broken.move = rig.broken.up = true;
    rig.input.execute([move(500)]);
    expect(rig.input.state.status).toBe('error');
    expect(rig.sent).toEqual(['canh chừng: left', 'left xuống', 'canh chừng: left']);
    expect(rig.messages.some((m) => m.startsWith('không nhả được'))).toBe(true);
    rig.broken.move = rig.broken.up = false;
    rig.sent.length = 0;
    await rig.input.start(DISPLAYS);
    expect(rig.sent).toEqual(['left lên', 'canh chừng: trống']);
  });

  it('thoát app khi còn nút nhả không được: canh chừng nhận danh sách đó rồi mới dừng', async () => {
    const rig = await holding();
    rig.broken.up = true;
    rig.sent.length = 0;
    rig.input.dispose();
    expect(rig.sent).toEqual(['canh chừng: left', 'canh chừng: dừng']);
  });

  it('nhấn bị từ chối giữa chừng thì vẫn gửi cú nhả, rồi báo lỗi', async () => {
    const rig = await started();
    rig.broken.down = true;
    rig.input.execute([press(true)]);
    expect(rig.os()).toEqual(['left lên']);
    expect(rig.input.state.status).toBe('error');
  });

  it('mở chỗ chọn ứng dụng bị lỗi: nhả mọi nút và báo lỗi, không ném ra ngoài', async () => {
    const rig = await holding();
    rig.broken.apps = true;
    rig.input.execute([apps, press(true, 'right')]);
    expect(rig.os()).toEqual(['left xuống', 'left lên']);
    expect(rig.input.state.status).toBe('error');
  });

  it('hệ thống ngắt quyền khi đang kéo: bật lại là bắt đầu từ đầu, không coi như còn giữ', async () => {
    const rig = createRig('portal');
    const start = async () => { const starting = rig.input.start(DISPLAYS); rig.allow(); await starting; };
    await start();
    rig.input.execute([press(true)]);
    rig.close();
    expect(rig.input.state).toMatchObject({ status: 'needsConsent', reason: 'portal.closed' });
    expect(rig.sent.at(-1)).toBe('canh chừng: trống');
    await start();
    rig.sent.length = 0;
    rig.input.execute([press(true)]);
    expect(rig.os()).toEqual(['left xuống']);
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

/** Cho các lời hẹn trong hàng đợi lệnh chạy hết. */
const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
const openPortal = async (errors: string[] = []) => {
  const adapter = createPortalAdapter(join(tmpdir(), 'không-có', 'token'), (m) => errors.push(m));
  await adapter.start(DISPLAYS);
  portal.sent.length = portal.replies.length = 0;
  return { adapter, session: `/phiên/${portal.sessions}` };
};
/** Phím Super bên trái. */
const SUPER = 0xffeb;
const ALT = 0xffe9;

describe('lần trước chỉ cho phép một số màn', () => {
  /** Portal giả luôn chỉ cấp màn ở góc (0, 0), là màn A. */
  const TWO = layout('A 1920x1200+0+0 primary', 'B 1920x1080+1920+0');
  const asked = async (saved: string, wanted: string | null) => {
    const folder = mkdtempSync(join(tmpdir(), 'portal-'));
    if (saved) writeFileSync(join(folder, 'token'), saved);
    const before = portal.sessions;
    await createPortalAdapter(join(folder, 'token'), () => {}).start(TWO, wanted);
    rmSync(folder, { recursive: true });
    return portal.sessions - before;
  };

  it('quyền cũ thiếu màn đang cần thì hỏi lại đúng một lần; không thiếu, hoặc vừa hỏi xong, thì thôi', async () => {
    expect(await asked('mã cũ', null)).toBe(2);
    expect(await asked('mã cũ', 'B')).toBe(2);
    expect(await asked('mã cũ', 'A')).toBe(1);
    expect(await asked('', null)).toBe(1);
  });

  it('màn được phép lần trước đã rút hết thì hỏi lại ngay; hộp thoại vừa hiện mà không chọn màn nào thì báo', async () => {
    portal.empty = 1;
    expect(await asked('mã cũ', null)).toBe(2);
    portal.empty = 1;
    await expect(asked('', null)).rejects.toThrow('portal.noDisplays');
    portal.empty = 2;
    await expect(asked('mã cũ', null)).rejects.toThrow('portal.noDisplays');
  });

  it('màn đang chọn trong cài đặt đã rút thì xét các màn còn lại', async () => {
    expect(await asked('mã cũ', 'màn đã rút')).toBe(2);
  });
});

describe('[E3] thứ tự lệnh qua portal', () => {
  it('[B2] lệnh sau chỉ được gửi khi portal đã nhận xong lệnh trước', async () => {
    const { adapter, session } = await openPortal();
    adapter.button('right', true, 1, null);
    adapter.button('right', false, 1, null);
    await settle();
    expect(portal.sent).toEqual([`${session} NotifyPointerButton 273,1`]);
    portal.replies[0]!();
    await settle();
    expect(portal.sent).toEqual([`${session} NotifyPointerButton 273,1`, `${session} NotifyPointerButton 273,0`]);
  });

  it('phiên cũ còn lệnh không bao giờ được trả lời thì phiên mới vẫn chạy, và lệnh cũ không lọt sang', async () => {
    const { adapter } = await openPortal();
    adapter.button('left', true, 1, null);
    adapter.button('left', false, 1, null);
    await settle();
    await adapter.stop();
    await adapter.start(DISPLAYS);
    portal.sent.length = 0;
    adapter.button('right', true, 1, null);
    await settle();
    expect(portal.sent).toEqual([`/phiên/${portal.sessions} NotifyPointerButton 273,1`]);
  });
});

describe('[E4] mở chỗ chọn ứng dụng: nhấn và nhả trọn vẹn trên từng nền tảng', () => {
  beforeEach(() => {
    native.calls.length = 0;
    native.impl = {};
  });
  const callsOf = (...names: string[]) => native.calls.filter(([name]) => names.includes(name as string));

  describe('X11', () => {
    const open = async () => {
      native.impl.XKeysymToKeycode = () => 133;
      native.impl.XOpenDisplay = () => 'màn';
      const adapter = createX11Adapter();
      await adapter.start([]);
      native.calls.length = 0;
      return adapter;
    };
    const keys = () => callsOf('XTestFakeKeyEvent', 'XFlush').map(([name, , code, isDown]) => (name === 'XFlush' ? 'flush' : `${code} ${isDown}`));

    it('nhấn rồi nhả phím Super, gửi đi ngay', async () => {
      (await open()).openApps();
      expect(native.calls[0]).toEqual(['XKeysymToKeycode', 'màn', SUPER]);
      expect(keys()).toEqual(['133 1', '133 0', 'flush']);
    });

    it('đóng ứng dụng là Alt+F4: nhấn Alt trước, nhả Alt sau cùng', async () => {
      const adapter = await open();
      native.impl.XKeysymToKeycode = (_display, keysym) => (keysym === ALT ? 64 : 70);
      adapter.closeApp();
      expect(keys()).toEqual(['64 1', '70 1', '70 0', '64 0', 'flush']);
    });

    it('nhấn bị lỗi vẫn gửi cú nhả', async () => {
      const adapter = await open();
      native.impl.XTestFakeKeyEvent = (_display, _code, isDown) => { if (isDown) throw new Error('hỏng'); return 1; };
      expect(() => adapter.openApps()).toThrow('hỏng');
      expect(keys()).toEqual(['133 1', '133 0', 'flush']);
    });
  });

  describe('Windows', () => {
    const LEFT_WIN = 0x5b;
    const sentKeys = () => callsOf('SendInput').map(([, , inputs]) => (inputs as { u: { ki: { wVk: number; dwFlags: number } } }[]).map(({ u: { ki } }) => `${ki.wVk} ${ki.dwFlags & 2 ? 'lên' : 'xuống'}`));

    it('nhấn và nhả phím Win trong cùng một lời gọi', () => {
      native.impl.SendInput = (count) => count;
      createWin32Adapter().openApps();
      expect(sentKeys()).toEqual([[`${LEFT_WIN} xuống`, `${LEFT_WIN} lên`]]);
    });

    it('đóng ứng dụng là Alt+F4 trong cùng một lời gọi', () => {
      native.impl.SendInput = (count) => count;
      createWin32Adapter().closeApp();
      expect(sentKeys()).toEqual([['18 xuống', '115 xuống', '115 lên', '18 lên']]);
    });

    it('Windows chỉ nhận một nửa: gửi lại cú nhả rồi mới báo lỗi', () => {
      native.impl.SendInput = () => 1;
      expect(() => createWin32Adapter().openApps()).toThrow(InputError);
      expect(sentKeys()).toEqual([[`${LEFT_WIN} xuống`, `${LEFT_WIN} lên`], [`${LEFT_WIN} lên`]]);
    });
  });

  describe('macOS', () => {
    const [CTRL, UP] = [0x3b, 0x7e];
    const posted = () => callsOf('CGEventPost').map(([, , event]) => `${(event as { code: number }).code} ${(event as { isDown: boolean }).isDown ? 'xuống' : 'lên'}`);
    beforeEach(() => { native.impl.CGEventCreateKeyboardEvent = (_source, code, isDown) => ({ code, isDown }); });
    const ALL = [`${CTRL} xuống`, `${UP} xuống`, `${UP} lên`, `${CTRL} lên`];

    it('Ctrl+mũi tên lên, phím mũi tên kèm cờ Fn, nhả hết', () => {
      createDarwinAdapter().openApps();
      expect(posted()).toEqual(ALL);
      expect(callsOf('CGEventSetFlags').map(([, , flags]) => flags)).toEqual([0x40000, 0x840000, 0x840000, 0]);
    });

    it('đóng ứng dụng là Cmd+Q, nhả hết', () => {
      createDarwinAdapter().closeApp();
      expect(posted()).toEqual(['55 xuống', '12 xuống', '12 lên', '55 lên']);
      expect(callsOf('CGEventSetFlags').map(([, , flags]) => flags)).toEqual([0x100000, 0x100000, 0x100000, 0]);
    });

    it('lỗi ở bất kỳ cú nào thì các phím vẫn được nhả', () => {
      for (const failing of [0, 1, 2]) {
        native.calls.length = 0;
        let count = 0;
        native.impl.CGEventPost = () => { if (count++ === failing) throw new Error('hỏng'); };
        expect(() => createDarwinAdapter().openApps(), `cú ${failing}`).toThrow('hỏng');
        expect(posted().slice(-2), `cú ${failing}`).toEqual(ALL.slice(2));
      }
    });
  });

  describe('Wayland', () => {
    const keysym = (session: string, isDown: number) => `${session} NotifyKeyboardKeysym ${SUPER},${isDown}`;

    it('cú nhả đi sau khi portal đã nhận cú nhấn', async () => {
      const { adapter, session } = await openPortal();
      adapter.openApps();
      await settle();
      expect(portal.sent).toEqual([keysym(session, 1)]);
      portal.replies[0]!();
      await settle();
      expect(portal.sent).toEqual([keysym(session, 1), keysym(session, 0)]);
    });

    it('cú nhấn bị từ chối thì cú nhả vẫn được gửi', async () => {
      const errors: string[] = [];
      const { adapter, session } = await openPortal(errors);
      adapter.openApps();
      await settle();
      portal.replies[0]!({ name: 'lỗi', message: 'hỏng' });
      await settle();
      expect(portal.sent).toEqual([keysym(session, 1), keysym(session, 0)]);
      expect(errors).toHaveLength(1);
    });

    it('máy không chạy GNOME: Super vẫn đi trước lệnh gửi sau nó', async () => {
      const { adapter, session } = await openPortal();
      adapter.openApps();
      adapter.scroll(1);
      for (let i = 0; i < 3; i++) { await settle(); portal.replies[i]?.(); }
      expect(portal.sent).toEqual([keysym(session, 1), keysym(session, 0), `${session} NotifyPointerAxis 0,10`]);
    });

    it('chưa kịp gõ Super mà phiên đã đổi thì không gõ vào phiên mới', async () => {
      const { adapter } = await openPortal();
      portal.held = [];
      adapter.openApps();
      await settle();
      const [answer] = portal.held;
      portal.held = null;
      await adapter.stop();
      await adapter.start(DISPLAYS);
      portal.sent.length = 0;
      answer!();
      await settle();
      expect(portal.sent).toEqual([]);
    });

    // GNOME không nhận phím Super lúc một menu trên thanh trên cùng đang mở.
    describe('trên GNOME thì mở thẳng Activities, không gõ phím', () => {
      beforeEach(() => { portal.overview = false; });
      afterEach(() => { portal.overview = null; });

      it('đang đóng thì mở, đang mở thì đóng, sau khi lệnh trước đã xong', async () => {
        const errors: string[] = [];
        const { adapter, session } = await openPortal(errors);
        adapter.button('left', false, 1, null);
        adapter.openApps();
        adapter.openApps();
        await settle();
        expect(portal.sent).toEqual([`${session} NotifyPointerButton 272,0`]);
        portal.replies[0]!();
        await settle();
        expect(portal.sent.slice(1)).toEqual(['Activities mở', 'Activities đóng']);
        expect(errors).toEqual([]);
      });

      it('phiên đã dừng thì thôi', async () => {
        const { adapter } = await openPortal();
        adapter.openApps();
        await adapter.stop();
        await settle();
        expect(portal.sent).toEqual([]);
      });
    });
  });
});

describe('[E5] cuộn dọc: số dương là cuộn xuống, phần lẻ không mất', () => {
  beforeEach(() => {
    native.calls.length = 0;
    native.impl = {};
  });
  const callsOf = (name: string) => native.calls.filter(([n]) => n === name);
  const scroll = (adapter: InputAdapter, ...notches: number[]) => notches.forEach((n) => adapter.scroll(n));

  const parts = (sent: readonly unknown[]) => sent.flatMap((s) => (typeof s === 'string' && s.startsWith('cuộn ') ? [Number(s.slice(5))] : []));

  it('con trỏ tới đúng chỗ rồi mới cuộn, một lệnh được chia nhỏ cho trang trôi liền mà tổng vẫn đủ', async () => {
    const { input, os } = await started();
    input.execute([move(500)]);
    input.execute([move(560), { type: 'scroll', notches: 2 }]);
    await vi.advanceTimersByTimeAsync(500);
    const sent = os();
    expect(sent.findIndex((s) => typeof s === 'string' && s.startsWith('cuộn'))).toBeGreaterThan(sent.findIndex((s) => typeof s === 'object' && (s as Point).x === 560));
    expect(parts(sent).length).toBeGreaterThan(5);
    expect(parts(sent).reduce((sum, n) => sum + n, 0)).toBeCloseTo(2, 5);
  });

  it('nhả mọi thứ thì trang dừng ngay, không cuộn nốt', async () => {
    const { input, os } = await started();
    input.execute([{ type: 'scroll', notches: 5 }]);
    input.releaseAll();
    await vi.advanceTimersByTimeAsync(60);
    expect(parts(os())).toEqual([]);
  });

  it('X11: đủ một nấc mới bấm nút bánh xe, lên là 4, xuống là 5', async () => {
    native.impl.XOpenDisplay = () => 'màn';
    const adapter = createX11Adapter();
    await adapter.start([]);
    const wheel = () => callsOf('XTestFakeButtonEvent').map(([, , button, isDown]) => `${button} ${isDown}`);
    scroll(adapter, 0.6);
    expect(wheel()).toEqual([]);
    scroll(adapter, 0.6);
    expect(wheel()).toEqual(['5 1', '5 0']);
    native.calls.length = 0;
    scroll(adapter, -2.5);
    expect(wheel()).toEqual(['4 1', '4 0', '4 1', '4 0']);
  });

  it('Windows: gửi phần nguyên của 120 đơn vị một nấc, cuộn xuống là số âm', () => {
    native.impl.SendInput = (count) => count;
    const adapter = createWin32Adapter();
    scroll(adapter, 0.25, -1, 0.001);
    const sent = callsOf('SendInput').map(([, , inputs]) => (inputs as { u: { mi: { mouseData: number; dwFlags: number } } }[]).map(({ u: { mi } }) => [mi.mouseData | 0, mi.dwFlags]));
    expect(sent).toEqual([[[-30, 0x0800]], [[120, 0x0800]]]);
  });

  it('macOS: cuộn theo điểm ảnh, cộng dồn phần lẻ', () => {
    const adapter = createDarwinAdapter();
    scroll(adapter, 0.01, 0.02, -1);
    expect(callsOf('CGEventCreateScrollWheelEvent2').map(([, , units, count, pixels]) => [units, count, pixels])).toEqual([[0, 1, -1], [0, 1, 39]]);
  });

  it('Wayland: gửi thẳng số lẻ, mười đơn vị một nấc, không cuộn ngang', async () => {
    const { adapter, session } = await openPortal();
    adapter.scroll(-0.25);
    await settle();
    expect(portal.sent).toEqual([`${session} NotifyPointerAxis 0,-2.5`]);
  });
});

describe('[F1] phím tắt tự gán: trọn một tổ hợp trên từng nền tảng', () => {
  beforeEach(() => {
    native.calls.length = 0;
    native.impl = {};
  });
  const callsOf = (name: string) => native.calls.filter(([n]) => n === name);
  const REDO = ['Ctrl', 'Shift', 'Z'];

  it('X11: nhấn theo thứ tự, nhả ngược lại; bàn phím không có phím đó thì không bấm một nửa', async () => {
    native.impl.XOpenDisplay = () => 'màn';
    native.impl.XKeysymToKeycode = (_display, keysym) => ({ 0xffe3: 37, 0xffe1: 50, 0x7a: 52 })[keysym as number] ?? 0;
    const adapter = createX11Adapter();
    await adapter.start([]);
    const keys = () => callsOf('XTestFakeKeyEvent').map(([, , code, isDown]) => `${code} ${isDown}`);
    adapter.keys(['Ctrl', 'F9']);
    expect(keys()).toEqual([]);
    adapter.keys(REDO);
    expect(keys()).toEqual(['37 1', '50 1', '52 1', '52 0', '50 0', '37 0']);
  });

  it('Windows: trong một lời gọi, phím mũi tên và phím nhạc mang cờ mở rộng', () => {
    native.impl.SendInput = (count) => count;
    const sent = () => callsOf('SendInput').map(([, , inputs]) => (inputs as { u: { ki: { wVk: number; dwFlags: number } } }[]).map(({ u: { ki } }) => [ki.wVk, ki.dwFlags]));
    createWin32Adapter().keys(['Alt', 'Left']);
    createWin32Adapter().keys(['VolumeUp']);
    expect(sent()).toEqual([[[0x12, 0], [0x25, 1], [0x25, 3], [0x12, 2]], [[0xaf, 1], [0xaf, 3]]]);
  });

  it('macOS: cờ cộng dồn theo phím đang giữ; phím nhạc không gửi được thì không gửi gì', () => {
    native.impl.CGEventCreateKeyboardEvent = (_source, code, isDown) => ({ code, isDown });
    createDarwinAdapter().keys(['Shift', 'Meta', 'Z']);
    expect(callsOf('CGEventPost').map(([, , event]) => (event as { code: number }).code)).toEqual([56, 55, 6, 6, 55, 56]);
    expect(callsOf('CGEventSetFlags').map(([, , flags]) => flags)).toEqual([0x20000, 0x120000, 0x120000, 0x120000, 0x20000, 0]);
    native.calls.length = 0;
    createDarwinAdapter().keys(['VolumeUp']);
    expect(native.calls).toEqual([]);
  });

  it('Wayland: đi qua hàng đợi như mọi lệnh khác', async () => {
    const { adapter, session } = await openPortal();
    adapter.keys(['Ctrl', 'C']);
    for (let i = 0; i < 4; i++) { await settle(); portal.replies[i]?.(); }
    await settle();
    expect(portal.sent).toEqual([[0xffe3, 1], [0x63, 1], [0x63, 0], [0xffe3, 0]].map((args) => `${session} NotifyKeyboardKeysym ${args}`));
  });
});
