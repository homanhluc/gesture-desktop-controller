import { describe, expect, it } from 'vitest';
import { advance, DEFAULT_GAIN, initialCursor, stepCursor, toDesktop, type CursorContext, type CursorState } from '../src/core/cursor';
import { displayAt, usable, type Display } from '../src/core/topology';
import type { Profile } from '../src/shared/config';
import { boundingBox, distance, type Point } from '../src/shared/geometry';
import { createProfiles } from '../src/shared/defaults';
import { LAYOUTS } from './displays';

const FRAME_MS = 33;
const PALM = { x: 0.1, y: 0.18 };
const POINTER = { ...createProfiles()[0]!.pointer, mode: 'absolute' as const };
/** Vùng khung hình mà người dùng đã hiệu chỉnh để phủ hết vùng điều khiển. */
const area = { x: 0.2, y: 0.2, width: 0.6, height: 0.5 };
const matrix = [1 / area.width, 0, -area.x / area.width, 0, 1 / area.height, -area.y / area.height];
const at = (u: number, v: number): Point => ({ x: area.x + u * area.width, y: area.y + v * area.height });

const context = (region: Display[], overrides: Partial<CursorContext> = {}): CursorContext => ({
  region: usable(region), gap: 'nearest', matrix, gain: DEFAULT_GAIN, displaySensitivity: {}, ...overrides,
});

function run(path: Point[], ctx: CursorContext, pointer: Partial<Profile['pointer']> = {}, start: CursorState = initialCursor()) {
  const positions: Point[] = [];
  let state = start;
  path.forEach((control, i) => {
    state = stepCursor(state, { t: start.t + (i + 1) * FRAME_MS, control, palm: PALM, isFrozen: false, follow: 1 }, { ...POINTER, ...pointer }, ctx);
    positions.push(state.position!);
  });
  return { state, positions };
}
const hold = (p: Point, frames = 60) => Array.from({ length: frames }, () => p);
const line = (a: Point, b: Point, frames: number) => Array.from({ length: frames }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / (frames - 1), y: a.y + ((b.y - a.y) * i) / (frames - 1) }));

describe.each(Object.entries(LAYOUTS))('[C5][F2] bố cục: %s', (_name, displays) => {
  const ctx = context(displays);

  it('[C2] quét khắp khung hình: con trỏ luôn nằm trong một màn hình và tới được mọi màn', () => {
    const rows = Array.from({ length: 13 }, (_, i) => i / 12);
    const sweep = rows.flatMap((v, i) => line(at(i % 2, v), at(1 - (i % 2), v), 40));
    const { positions } = run(sweep, ctx, { maxSpeed: 30000 });
    const visited = new Set(positions.map((p) => displayAt(displays, p)?.id));
    expect(visited).not.toContain(undefined);
    expect(visited).toEqual(new Set(displays.map((d) => d.id)));
  });

  it('[C2] tốc độ con trỏ không bao giờ vượt giới hạn, kể cả khi băng qua vùng trống', () => {
    const { positions } = run([...hold(at(0, 0)), ...hold(at(1, 1)), ...hold(at(1, 0)), ...hold(at(0, 1))], ctx);
    const steps = positions.slice(1).map((p, i) => distance(p, positions[i]!));
    const gapHop = 200; // khe lớn nhất trong các bố cục thử là 80px, cho phép bước qua một lần
    expect(Math.max(...steps)).toBeLessThanOrEqual((POINTER.maxSpeed * FRAME_MS) / 1000 + gapHop);
  });

  it('[C3] chế độ một màn: cả 4 góc màn mục tiêu đều tới được, không lọt sang màn khác', () => {
    for (const target of usable(displays)) {
      const single = context([target]);
      const { x, y, width, height } = target.pixels;
      for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        const end = run([...hold(at(0.5, 0.5), 5), ...line(at(0.5, 0.5), at(u * 1.2 - 0.1, v * 1.2 - 0.1), 15), ...hold(at(u * 1.2 - 0.1, v * 1.2 - 0.1), 30)], single, { deadZone: 0 }).state.position!;
        expect(distance(end, { x: x + u * (width - 1), y: y + v * (height - 1) })).toBeLessThan(1);
      }
    }
  });

  it('chế độ tương đối: đẩy tay liên tục theo mọi hướng không bao giờ ra ngoài màn hình', () => {
    const stroke = [...line({ x: 0.3, y: 0.3 }, { x: 0.7, y: 0.7 }, 20), ...line({ x: 0.7, y: 0.7 }, { x: 0.3, y: 0.5 }, 20), ...line({ x: 0.3, y: 0.5 }, { x: 0.6, y: 0.2 }, 20)];
    const { positions } = run(Array.from({ length: 6 }, () => stroke).flat(), ctx, { mode: 'relative', sensitivity: 3 });
    expect(positions.every((p) => displayAt(displays, p))).toBe(true);
  });
});

describe('vùng trống giữa các màn hình', () => {
  const real = LAYOUTS['bố cục máy thật']!;
  const [edp, , dp] = real as [Display, Display, Display];

  it('đích trong vùng trống: trượt dọc cạnh màn hiện tại, không nhảy sang màn khác', () => {
    expect(advance({ x: 1900, y: 2500 }, { x: 2600, y: 2600 }, 1e6, real, 'nearest')).toEqual({ x: 1919, y: 2600 });
  });

  it('chính sách "hold": đứng yên khi đích ở vùng trống, vẫn đi tiếp khi đích hợp lệ', () => {
    const from = { x: 1900, y: 2500 };
    expect(advance(from, { x: 2600, y: 2600 }, 1e6, real, 'hold')).toEqual(from);
    expect(advance(from, { x: 500, y: 2600 }, 1e6, real, 'hold')).toEqual({ x: 500, y: 2600 });
  });

  it('đi từ laptop lên màn dọc: trượt lên hết cạnh rồi mới sang, không đi tắt qua vùng trống', () => {
    let p: Point = { x: 1919, y: 2500 };
    const path: Point[] = [];
    for (let i = 0; i < 40; i++) path.push((p = advance(p, { x: 2900, y: 1800 }, 120, real, 'nearest')));
    expect(path.every((q) => displayAt(real, q))).toBe(true);
    expect(displayAt(real, p)?.id).toBe(dp.id);
    expect(displayAt(real, path[0]!)?.id).toBe(edp.id);
  });

  it('hai màn cách nhau một khe, kéo ngang thẳng: bước qua khe chứ không kẹt', () => {
    const gapped = LAYOUTS['lệch cả hai trục']!;
    let p: Point = { x: 1919, y: 350 };
    for (let i = 0; i < 20; i++) p = advance(p, { x: 3000, y: 100 }, 200, gapped, 'nearest');
    expect(displayAt(gapped, p)?.id).toBe('B');
  });
});

describe('độ mượt và chống nhảy', () => {
  const ctx = context(LAYOUTS['ba màn cùng lúc']!);

  it('tay rung nhẹ khi đứng yên: con trỏ đứng im tuyệt đối', () => {
    const jitter = Array.from({ length: 120 }, (_, i) => ({ x: 0.5 + 0.0012 * Math.sin(i * 2.1), y: 0.45 + 0.0012 * Math.cos(i * 1.7) }));
    const settled = run(jitter, ctx).positions.slice(40);
    expect(Math.max(...settled.map((p) => distance(p, settled[0]!)))).toBeLessThan(2);
  });

  it('chế độ tuyệt đối: đóng băng thì đứng yên, thôi đóng băng thì lướt tới chỗ tay đang chỉ chứ không nhảy vọt', () => {
    const before = run(hold(at(0.4, 0.5)), ctx).state;
    const step = (s: CursorState, isFrozen: boolean) => stepCursor(s, { t: s.t + FRAME_MS, control: at(0.6, 0.5), palm: PALM, isFrozen, follow: 1 }, POINTER, ctx);
    let s = before;
    for (let i = 0; i < 10; i++) s = step(s, true);
    expect(s.position).toEqual(before.position);
    const glide = Array.from({ length: 30 }, () => (s = step(s, false)).position!.x);
    expect(glide[0]! - before.position!.x).toBeLessThan((POINTER.maxSpeed * FRAME_MS) / 1000 + 1);
    expect(glide.every((x, i) => i === 0 || x >= glide[i - 1]! - 1)).toBe(true);
    expect(glide.at(-1)! - before.position!.x).toBeGreaterThan(700);
  });

  it('chế độ tương đối: nhấc tay đặt lại chỗ khác lúc đóng băng không làm con trỏ di chuyển', () => {
    const a = run(line(at(0.5, 0.5), at(0.7, 0.5), 30), ctx, { mode: 'relative' }).state;
    let s = a;
    for (let i = 0; i < 30; i++) s = stepCursor(s, { t: s.t + FRAME_MS, control: at(0.2, 0.5), palm: PALM, isFrozen: true, follow: 1 }, { ...POINTER, mode: 'relative' }, ctx);
    s = stepCursor(s, { t: s.t + FRAME_MS, control: at(0.2, 0.5), palm: PALM, isFrozen: false, follow: 1 }, { ...POINTER, mode: 'relative' }, ctx);
    expect(distance(s.position!, a.position!)).toBeLessThan(3);
  });

  it('chế độ tương đối: cùng quãng tay thật, xa hay gần camera đều cho cùng quãng con trỏ', () => {
    const travel = (palm: Point) => {
      let s = initialCursor({ x: 2880, y: 540 });
      const span = palm.x * 2;
      line({ x: 0.5 - span / 2, y: 0.5 }, { x: 0.5 + span / 2, y: 0.5 }, 40).forEach((control, i) => {
        s = stepCursor(s, { t: (i + 1) * FRAME_MS, control, palm, isFrozen: false, follow: 1 }, { ...POINTER, mode: 'relative', acceleration: 0, deadZone: 0, smoothing: 0 }, ctx);
      });
      return s.position!.x - 2880;
    };
    const near = travel({ x: 0.16, y: 0.28 });
    const far = travel({ x: 0.08, y: 0.14 });
    expect(Math.abs(near - far) / near).toBeLessThan(0.08);
  });

  it('màn 200%: cùng cử động tay cho cùng quãng đường nhìn thấy (gấp đôi pixel vật lý)', () => {
    const [hidpi, normal] = [LAYOUTS['khác DPI scaling']![0]!, LAYOUTS['khác DPI scaling']![1]!];
    const travel = (d: Display) => {
      const from = { x: d.pixels.x + 200, y: d.pixels.y + 500 };
      return run(line({ x: 0.4, y: 0.5 }, { x: 0.5, y: 0.5 }, 30), context([d]), { mode: 'relative', acceleration: 0 }, initialCursor(from)).state.position!.x - from.x;
    };
    expect(travel(hidpi) / travel(normal)).toBeCloseTo(2, 1);
  });

  it('đã hiệu chỉnh: tâm vùng tay là tâm desktop, độ nhạy phóng quanh tâm', () => {
    const box = boundingBox(ctx.region.map((d) => d.pixels));
    const c = toDesktop(at(0.5, 0.5), 1, matrix, box);
    expect(c.x).toBeCloseTo(2880, -1);
    expect(toDesktop(at(0.5, 0.5), 2, matrix, box)).toEqual(c);
    expect(toDesktop(at(0.75, 0.5), 2, matrix, box).x).toBeCloseTo(5759, 0);
  });
});
