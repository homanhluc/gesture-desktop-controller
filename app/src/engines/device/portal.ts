import { readFile, writeFile } from 'node:fs/promises';
import dbus from '@homebridge/dbus-native';
import { displayAt, type Display } from '../pointer';
import type { Button } from '../../shared/config';
import type { Point, Rect } from '../../shared/geometry';
import { codesOf } from './keycodes';
import { InputError, type InputAdapter } from './types';
import { CLOSE_KEYSYMS, SUPER_KEYSYM } from './x11';

const DESTINATION = 'org.freedesktop.portal.Desktop';
const PATH = '/org/freedesktop/portal/desktop';
const REMOTE = 'org.freedesktop.portal.RemoteDesktop';
const SCREENCAST = 'org.freedesktop.portal.ScreenCast';
const SHELL = 'org.gnome.Shell';
const SHELL_PATH = '/org/gnome/Shell';
const PROPERTIES = 'org.freedesktop.DBus.Properties';
/** Mã nút theo linux/input-event-codes.h */
const BUTTONS: Record<Button, number> = { left: 0x110, right: 0x111 };
const KEYBOARD_AND_POINTER = 3;
const SOURCE_MONITOR = 1;
const PERSIST_UNTIL_REVOKED = 2;
/** Một nấc bánh xe theo quy ước cuộn mượt của Wayland. */
const UNITS_PER_NOTCH = 10;

type Dict = [key: string, variant: [signature: unknown, value: unknown[]]][];
type Option = [key: string, variant: [signature: string, value: unknown]];
interface Message { path?: string; member?: string; body?: unknown[] }
interface Bus {
  name?: string;
  connection: { on(event: string, listener: (value: never) => void): void; end(): void };
  invoke(message: object, callback: (error: { name: string; message: unknown } | null, ...result: unknown[]) => void): void;
}
interface Stream { node: number; rect: Rect }

const read = (dict: Dict, key: string): unknown => dict.find(([k]) => k === key)?.[1][1][0];

/** Ghép mỗi màn hình với luồng portal của nó. XWayland có thể dùng thang toạ độ khác compositor nên so cả hai. */
export function matchStreams(displays: readonly Display[], streams: readonly Stream[]): Map<string, Stream> {
  const isAt = (r: Rect, x: number, y: number) => Math.abs(r.x - x) < 2 && Math.abs(r.y - y) < 2;
  return new Map(displays.flatMap((d): [string, Stream][] => {
    const stream = streams.find((s) => isAt(s.rect, d.pixels.x, d.pixels.y)) ?? streams.find((s) => isAt(s.rect, d.pixels.x / d.scale, d.pixels.y / d.scale));
    return stream ? [[d.id, stream]] : [];
  }));
}

/**
 * Wayland không cho ứng dụng tự điều khiển chuột. Cách hợp lệ là portal RemoteDesktop:
 * người dùng đồng ý một lần trong hộp thoại hệ thống, mã khôi phục giúp các lần sau không phải hỏi lại.
 */
export function createPortalAdapter(tokenFile: string, onError: (message: string) => void): InputAdapter {
  let bus: Bus | null = null;
  let session: string | null = null;
  let displays: readonly Display[] = [];
  let streams: readonly Stream[] = [];
  let matched = new Map<string, Stream>();
  let requests = 0;

  const call = (iface: string, member: string, signature: string, body: unknown[], destination = DESTINATION, path = PATH) =>
    new Promise<unknown[]>((resolve, reject) => {
      if (!bus) return reject(new InputError('error', 'portal.closed'));
      bus.invoke({ destination, path, interface: iface, member, signature, body }, (error, ...result) => (error ? reject(new Error(`${member}: ${error.name ?? ''} ${String(error.message)}`)) : resolve(result)));
    });
  let queue: Promise<unknown> = Promise.resolve();
  /**
   * Bên gọi không phải chờ; lỗi thì ghi lại chứ không làm đứng vòng lặp. Portal xử lý mỗi lời gọi ở một luồng riêng nên
   * hai lệnh gửi liền nhau có thể tới ngược thứ tự và làm kẹt phím: lệnh trước xong mới gửi lệnh sau.
   */
  const enqueue = (act: (handle: string) => Promise<unknown>) => {
    const handle = session;
    if (handle) queue = queue.then(() => act(handle));
  };
  /** Phiên đã đổi thì thôi, để lệnh cũ không lọt sang phiên mới. */
  const send = async (handle: string, member: string, signature: string, args: readonly unknown[]) => {
    if (handle !== session) return;
    await call(REMOTE, member, signature, [handle, [], ...args]).catch((error: Error) => onError(error.message));
  };
  const notify = (member: string, signature: string, ...args: unknown[]) => enqueue((handle) => send(handle, member, signature, args));

  const chord = (...keysyms: readonly number[]) => {
    for (const keysym of keysyms) notify('NotifyKeyboardKeysym', 'oa{sv}iu', keysym, 1);
    for (const keysym of keysyms.toReversed()) notify('NotifyKeyboardKeysym', 'oa{sv}iu', keysym, 0);
  };

  /**
   * GNOME không nhận phím Super lúc một menu trên thanh trên cùng đang mở, nên bung tay bao nhiêu lần cũng không ra gì. Vì vậy mở thẳng Activities.
   * Máy không chạy GNOME thì không có dịch vụ này: gõ Super.
   */
  const toggleOverview = () => enqueue(async (handle) => {
    if (handle !== session) return;
    try {
      const [active] = await call(PROPERTIES, 'Get', 'ss', [SHELL, 'OverviewActive'], SHELL, SHELL_PATH) as [[signature: unknown, value: [boolean]]];
      if (handle !== session) return;
      await call(PROPERTIES, 'Set', 'ssv', [SHELL, 'OverviewActive', ['b', !active[1][0]]], SHELL, SHELL_PATH);
    } catch {
      for (const isDown of [1, 0]) await send(handle, 'NotifyKeyboardKeysym', 'oa{sv}iu', [SUPER_KEYSYM, isDown]);
    }
  });

  async function request(iface: string, member: string, signature: string, args: unknown[], options: Option[]): Promise<Dict> {
    const token = `gdc${++requests}`;
    const path = `${PATH}/request/${bus!.name!.slice(1).replaceAll('.', '_')}/${token}`;
    const response = new Promise<[number, Dict]>((resolve) => {
      bus!.connection.on('message', (m: Message) => { if (m.path === path && m.member === 'Response') resolve(m.body as [number, Dict]); });
    });
    await call('org.freedesktop.DBus', 'AddMatch', 's', [`type='signal',path='${path}'`], 'org.freedesktop.DBus', '/org/freedesktop/DBus');
    await call(iface, member, signature, [...args, [['handle_token', ['s', token]], ...options]]);
    const closed = new Promise<never>((_, reject) => bus!.connection.on('end', () => reject(new InputError('error', 'portal.closed'))));
    const [code, results] = await Promise.race([response, closed]);
    if (code !== 0) throw new InputError('needsConsent', 'portal.denied');
    return results;
  }

  async function connect(): Promise<void> {
    // Phiên trước bị hệ thống đóng thì kết nối của nó vẫn còn mở.
    bus?.connection.end();
    const client = (dbus as unknown as { createClient(): Bus }).createClient();
    bus = client;
    client.connection.on('error', (error: Error) => onError(`D-Bus: ${error.message}`));
    const [version] = await call('org.freedesktop.DBus.Properties', 'Get', 'ss', [REMOTE, 'version']).catch((error: Error) => {
      throw new InputError('unsupported', 'portal.missing', error.message);
    });
    if (!version) throw new InputError('unsupported', 'portal.missing');
  }

  /** `saved` là mã khôi phục của lần đồng ý trước; rỗng thì hệ thống hiện hộp thoại. */
  async function openSession(saved: string): Promise<void> {
    const created = await request(REMOTE, 'CreateSession', 'a{sv}', [], [['session_handle_token', ['s', 'gdc']]]);
    const handle = read(created, 'session_handle') as string;
    await request(REMOTE, 'SelectDevices', 'oa{sv}', [handle], [
      ['types', ['u', KEYBOARD_AND_POINTER]], ['persist_mode', ['u', PERSIST_UNTIL_REVOKED]], ...(saved ? [['restore_token', ['s', saved]] as Option] : []),
    ]);
    await request(SCREENCAST, 'SelectSources', 'oa{sv}', [handle], [['types', ['u', SOURCE_MONITOR]], ['multiple', ['b', true]]]);
    const started = await request(REMOTE, 'Start', 'osa{sv}', [handle, ''], []);
    const token = read(started, 'restore_token');
    if (typeof token === 'string') await writeFile(tokenFile, token, { mode: 0o600 });
    streams = ((read(started, 'streams') ?? []) as [number, Dict][]).map(([node, properties]) => {
      const [x, y] = (read(properties, 'position') ?? [0, 0]) as [number, number];
      const [width, height] = read(properties, 'size') as [number, number];
      return { node, rect: { x, y, width, height } };
    });
    // Lệnh còn chờ của phiên cũ có thể không bao giờ được trả lời, nên không để nó chặn phiên mới.
    [session, queue] = [handle, Promise.resolve()];
    bus!.connection.on('message', (m: Message) => { if (m.path === handle && m.member === 'Closed' && session === handle) { session = null; adapter.onClosed?.('portal.closed'); } });
    await call('org.freedesktop.DBus', 'AddMatch', 's', [`type='signal',path='${handle}'`], 'org.freedesktop.DBus', '/org/freedesktop/DBus');
  }

  const adapter: InputAdapter = {
    backend: 'portal',
    async start(current, wanted = null) {
      if (session) return adapter.updateDisplays!(current);
      const open = async (saved: string) => {
        await connect();
        await openSession(saved);
        adapter.updateDisplays!(current);
      };
      try {
        const saved = await readFile(tokenFile, 'utf8').catch(() => '');
        await open(saved);
        // Mã khôi phục cấp lại y như lần trước mà không hỏi. Lần trước chọn thiếu màn đang cần, hoặc các màn đó đã rút, thì phải hỏi lại, không thì bật lại bao nhiêu lần cũng vẫn thiếu.
        const isWanted = (id: string) => id === wanted || !current.some((d) => d.id === wanted);
        if (saved && (streams.length === 0 || adapter.missingDisplays!().some(isWanted))) {
          await adapter.stop();
          await open('');
        }
        if (streams.length === 0) throw new InputError('needsConsent', 'portal.noDisplays');
      } catch (error) {
        await adapter.stop();
        throw error;
      }
    },
    async stop() {
      session = null;
      // Đóng kết nối là compositor tự đóng phiên và nhả mọi nút đang giữ.
      bus?.connection.end();
      bus = null;
    },
    position: () => null,
    move(at: Point) {
      const display = displays.find((d) => at.x >= d.pixels.x && at.y >= d.pixels.y && at.x < d.pixels.x + d.pixels.width && at.y < d.pixels.y + d.pixels.height);
      const stream = display && matched.get(display.id);
      if (!display || !stream) return;
      const local = (value: number, origin: number, size: number, streamSize: number) => Math.min(streamSize - 0.01, ((value - origin) * streamSize) / size);
      notify('NotifyPointerMotionAbsolute', 'oa{sv}udd', stream.node,
        local(at.x, display.pixels.x, display.pixels.width, stream.rect.width), local(at.y, display.pixels.y, display.pixels.height, stream.rect.height));
    },
    button: (button, isDown) => notify('NotifyPointerButton', 'oa{sv}iu', BUTTONS[button], isDown ? 1 : 0),
    scroll: (notches) => notify('NotifyPointerAxis', 'oa{sv}dd', 0, notches * UNITS_PER_NOTCH),
    openApps: toggleOverview,
    closeApp: () => chord(...CLOSE_KEYSYMS),
    keys: (keys) => chord(...codesOf(keys, (code) => code.keysym)),
    updateDisplays(current) {
      displays = current;
      matched = matchStreams(current, streams);
    },
    view(at) {
      const display = session ? displayAt(displays, at) : undefined;
      const stream = display && matched.get(display.id);
      return stream ? { node: stream.node, pixels: display.pixels } : null;
    },
    missingDisplays: () => (session ? displays.filter((d) => d.mirrorOf === null && !matched.has(d.id)).map((d) => d.id) : []),
  };
  return adapter;
}
