import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { HandSample } from '../src/engines/gesture';
import { initialSession, stepSession, type Act } from '../src/engines/session';
import { distance, type Point } from '../src/shared/geometry';
import { unpackHand, type PackedHand } from '../src/shared/recording';
import { LAYOUTS } from './displays';
import samples from './fixtures/hands.json';

/** Bàn tay ảo quay qua MediaPipe thật, mỗi động tác ở nhiều góc tay. Tạo lại: tooling/virtual-hand/touches.mjs. */
interface Scene { touch: string; view: unknown; frames: { t: number; hand: PackedHand }[] }
const scenes = JSON.parse(gunzipSync(readFileSync(new URL('../../tooling/score/touches.json.gz', import.meta.url))).toString()) as Scene[];
const displays = LAYOUTS['bố cục máy thật']!;
const ASPECT = 16 / 9;
const FRAME_MS = 33;

function play(hands: readonly { t: number; hand: HandSample }[]) {
  let state = initialSession();
  return hands.map(({ t, hand }) => {
    const { state: next, view } = stepSession(state, [hand], t + 1000, { config: { hand: 'right', speed: 1, displayId: null, range: null }, displays, aspect: ASPECT, isPaused: false });
    state = next;
    return { act: view.act, phase: view.phase, at: next.cursor.position };
  });
}
const actsOf = (steps: ReturnType<typeof play>) => steps.flatMap(({ act }): Act[] => (act ? [act] : []));
const handsOf = ({ frames }: Scene) => frames.map(({ t, hand }) => ({ t, hand: unpackHand(hand) }));
const named = (touch: string) => scenes.filter((s) => s.touch === touch);

describe('đang chỉ thì chạm thẳng vào ngón cái', () => {
  const EXPECTED: Record<string, Act[]> = { sword: [], swordIndex: ['left'], swordMiddle: ['right'], swordBoth: ['close'], swordScrollUp: ['scroll'], swordScrollDown: ['scroll'] };
  it.each(Object.entries(EXPECTED))('%s cho đúng %j ở mọi góc tay', (touch, expected) => {
    expect(named(touch).length).toBeGreaterThan(0);
    expect(named(touch).map((s) => actsOf(play(handsOf(s))))).toEqual(named(touch).map(() => expected));
  });

  it('bấm chuột trái thì con trỏ còn ở chỗ đang ngắm', () => {
    const off = named('swordIndex').map((s) => {
      const steps = play(handsOf(s));
      const press = steps.findIndex((x) => x.act === 'left');
      const aimed = steps.slice(0, press).find((x) => x.phase === 'move' && x.at)?.at as Point;
      return distance(steps[press]!.at!, aimed);
    });
    expect(Math.max(...off)).toBeLessThan(12);
  });
});

describe('chỉ ngón trỏ duỗi thẳng mới dẫn con trỏ', () => {
  interface Sample { name: string; landmarks: number[][]; world: number[][] }
  const vec = ([x, y, z]: number[]) => ({ x: x!, y: y!, z: z! });
  const still = (name: string): HandSample => { const { landmarks, world } = (samples as Sample[]).find((s) => s.name === name)!; return { side: 'Right', label: 'None', score: 1, landmarks: landmarks.map(vec), world: world.map(vec) }; };
  /** Để tay yên một lúc rồi đưa ngang: con trỏ đi được bao xa. */
  const travelled = (hand: HandSample) => {
    const steps = play(Array.from({ length: 60 }, (_, i) => ({ t: i * FRAME_MS, hand: { ...hand, landmarks: hand.landmarks.map((p) => ({ ...p, x: p.x - Math.max(0, i - 20) * 0.003 })) } })));
    const at = steps.flatMap((s) => (s.at ? [s.at] : []));
    return at.length > 0 ? distance(at[0]!, at.at(-1)!) : 0;
  };
  /** Kéo đầu ngón trỏ về gần gốc theo đúng hướng đang chỉ: nhìn vẫn thẳng hàng, nhưng ngón ngắn hơn ba đốt của nó. */
  const curledInLine = (hand: HandSample): HandSample => {
    const [base, pip, tip] = [hand.world[5]!, hand.world[6]!, hand.world[8]!];
    const toward = (k: number) => ({ x: base.x + (tip.x - base.x) * k, y: base.y + (tip.y - base.y) * k, z: base.z + (tip.z - base.z) * k });
    return { ...hand, world: hand.world.map((p, i) => (i === 7 ? { ...pip, z: pip.z - 0.02 } : i === 8 ? toward(0.7) : p)) };
  };

  it.each(['point', 'victory'])('%s: ngón trỏ thẳng, ngón giữa ra sao cũng dẫn được', (name) => { expect(travelled(still(name))).toBeGreaterThan(100); });
  it.each(['ready', 'fist', 'grip'])('%s: ngón trỏ cong thì con trỏ đứng yên', (name) => { expect(travelled(still(name))).toBe(0); });
  it('ngón co lại mà đầu ngón vẫn thẳng hàng với bàn tay thì không dẫn', () => { expect(travelled(curledInLine(still('point')))).toBe(0); });
});

describe('bung cả bàn tay để chọn ứng dụng', () => {
  interface Sample { name: string; landmarks: number[][]; world: number[][] }
  const sample = (name: string) => (samples as Sample[]).find((s) => s.name === name)!;
  /** Trộn hai thế tay: 0 là `a`, 1 là `b`. */
  const blend = (a: Sample, b: Sample, k: number): HandSample => {
    const mix = (from: number[][], to: number[][]) => from.map((p, i) => { const [x, y, z] = p.map((v, n) => v + (to[i]![n]! - v) * k); return { x: x!, y: y!, z: z! }; });
    return { side: 'Right', label: 'None', score: 1, landmarks: mix(a.landmarks, b.landmarks), world: mix(a.world, b.world) };
  };
  /** Giữ từng thế `ms` mili giây, đổi thế trong `changeMs`. */
  const perform = (...poses: [name: string, ms: number, changeMs?: number][]) => {
    const hands = poses.flatMap(([name, ms, changeMs = 130], i) => {
      const from = sample(poses[i - 1]?.[0] ?? name);
      const count = Math.round((ms + changeMs) / FRAME_MS);
      return Array.from({ length: count }, (_, n) => blend(from, sample(name), Math.min(1, ((n + 1) * FRAME_MS) / changeMs)));
    });
    return actsOf(play(hands.map((hand, i) => ({ t: i * FRAME_MS, hand }))));
  };

  it.each(['fist', 'ready', 'point'])('từ %s bung ra: chọn ứng dụng đúng một lần dù giữ lâu, co lại bung nữa thì thêm một lần', (from) => {
    expect(perform([from, 700], ['palm', 2000])).toEqual(['apps']);
    expect(perform([from, 700], ['palm', 500], [from, 500], ['palm', 500])).toEqual(['apps', 'apps']);
  });
  it('giơ sẵn bàn tay xoè vào khung hình thì không tính', () => { expect(perform(['palm', 2000])).toEqual([]); });
  it('mở ra từ từ thì không tính', () => { expect(perform(['fist', 700], ['palm', 500, 3000])).toEqual([]); });

  // Dùng cảnh chụm ba thật, rồi thay phần nhả bằng bàn tay bung.
  const pinchThenBurst = (heldMs: number) => named('swordBoth').map((scene) => {
    const hands = handsOf(scene);
    const start = hands.findIndex((_, i) => play(hands.slice(0, i + 1)).at(-1)!.phase === 'pressed');
    const kept = hands.filter(({ t }) => t <= hands[start]!.t + heldMs);
    const last = kept.at(-1)!;
    const [from, palm] = [{ name: '', landmarks: last.hand.landmarks.map((p) => [p.x, p.y, p.z]), world: last.hand.world.map((p) => [p.x, p.y, p.z]) }, sample('palm')];
    // Mở tại chỗ: dời bàn tay xoè về đúng cổ tay đang chụm.
    const here = { ...palm, landmarks: palm.landmarks.map((p) => p.map((v, n) => v + from.landmarks[0]![n]! - palm.landmarks[0]![n]!)) };
    const opening = Array.from({ length: 20 }, (_, i) => ({ t: last.t + (i + 1) * FRAME_MS, hand: { ...blend(from, here, Math.min(1, (i + 1) / 4)), side: last.hand.side } }));
    return actsOf(play([...kept, ...opening]));
  });
  it('chụm rồi bung ngay là chọn ứng dụng', () => { expect(pinchThenBurst(400)).toEqual(named('swordBoth').map(() => ['apps'])); });
  it('chụm giữ đã đóng ứng dụng thì mở tay ra không làm gì thêm', () => { expect(pinchThenBurst(2300)).toEqual(named('swordBoth').map(() => ['close'])); });
});
