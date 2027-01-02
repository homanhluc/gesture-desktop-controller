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
/** Lấy bớt khung hình để còn `rate` hình mỗi giây. */
const slowed = (hands: ReturnType<typeof handsOf>, rate: number) => Array.from({ length: Math.floor((hands.at(-1)!.t * rate) / 1000) }, (_, n) => ({ t: (n * 1000) / rate, hand: hands.findLast((h) => h.t <= (n * 1000) / rate)!.hand }));

describe('từng cử chỉ của tay ảo ra đúng một việc', () => {
  const EXPECTED: Record<string, Act[]> = { sword: [], swordIndex: ['left'], swordMiddle: ['middle'], swordBoth: [], swordScrollUp: [], swordScrollDown: [], thumbScrollUp: ['scroll'], thumbScrollDown: ['scroll'], victory: ['victory'], victoryMove: [] };
  it.each(Object.entries(EXPECTED))('%s cho đúng %j ở mọi góc tay', (touch, expected) => {
    expect(named(touch).length).toBeGreaterThan(0);
    expect(named(touch).map((s) => actsOf(play(handsOf(s))))).toEqual(named(touch).map(() => expected));
  });

  // Ngày 31/12 app từng đóng cửa sổ đang dùng: trỏ và giữa vẫn thẳng, ngón cái chờ sẵn hơn 2 giây rồi mới bấm phải, trông giống chữ V.
  it('ngón cái chờ thật lâu rồi mới bấm phải thì không phải chữ V', () => {
    const acts = named('poised').flatMap((s) => actsOf(play(handsOf(s))));
    expect(acts).not.toContain('victory');
    expect(acts).toContain('middle');
  });

  // Webcam thiếu sáng cho 17 hình mỗi giây và hay hụt khung hình. Hụt đúng lúc các ngón khép vào thì cú chụm từng biến thành đè và kéo chuột trái cả nghìn pixel.
  it.each([1, 2])('17 hình mỗi giây, hụt %i khung hình ở bất kỳ chỗ nào: chụm ba vẫn không ra việc gì', (lost) => {
    for (const touch of ['swordScrollDown', 'scrollDown', 'both']) {
      const wrong = named(touch).flatMap((s, view) => {
        const hands = slowed(handsOf(s), 17);
        return hands.flatMap((_, i) => { const acts = actsOf(play(hands.toSpliced(i, lost))); return acts.length > 0 ? [`góc ${view}, hụt từ khung ${i}: ${acts}`] : []; });
      });
      expect(wrong, touch).toEqual([]);
    }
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

describe('đang nghỉ thì bung ba ngón để chọn ứng dụng', () => {
  interface Sample { name: string; landmarks: number[][]; world: number[][] }
  const stored = (name: string) => (samples as Sample[]).find((s) => s.name === name)!;
  /** Nắm lỏng: ngón duỗi nhất ở 0,83, giữa hai ngưỡng của thế nghỉ, nên engine không coi là nghỉ. */
  const loosened = (key: 'landmarks' | 'world') => stored('fist')[key].map((p, i) => p.map((v, n) => v + (stored('burst')[key][i]![n]! - v) * 0.25));
  const LOOSE: Sample = { name: 'loose', landmarks: loosened('landmarks'), world: loosened('world') };
  const sample = (name: string) => (name === LOOSE.name ? LOOSE : stored(name));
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

  it('nắm nghỉ rồi bung ba ngón: chọn ứng dụng đúng một lần dù giữ lâu, co lại bung nữa thì thêm một lần', () => {
    expect(perform(['fist', 700], ['burst', 3000])).toEqual(['burst']);
    expect(perform(['fist', 700], ['burst', 500], ['fist', 500], ['burst', 500])).toEqual(['burst', 'burst']);
  });
  // Ngày 02/01 người dùng đánh dấu sai: nắm lỏng nửa giây rồi bung, hai lần liền không ra gì.
  it('nắm lỏng rồi bung cũng tính, đúng một lần', () => {
    expect(perform(['point', 700], ['loose', 300], ['burst', 3000])).toEqual(['burst']);
    expect(perform(['point', 700], ['loose', 300], ['burst', 500], ['loose', 300], ['burst', 500])).toEqual(['burst', 'burst']);
  });
  it('ngón chỉ lướt qua thế nắm lỏng thì không tính', () => { expect(perform(['point', 700], ['loose', 0, 66], ['burst', 2000, 66])).toEqual([]); });
  it('nắm lỏng rồi giơ chữ V thì vẫn là chữ V', () => { expect(perform(['loose', 700], ['victory', 1000])).toEqual(['victory']); });
  it('vừa bấm xong, ngón còn cong mà mở tay ra thì không phải bung', () => { expect(perform(['ready', 700], ['pinch', 66], ['loose', 150], ['burst', 1000])).toEqual(['left']); });
  it.each(['ready', 'point', 'pinch'])('từ %s bung ra thì không tính, vì chưa nghỉ', (from) => { expect(perform([from, 700], ['burst', 2000])).not.toContain('burst'); });
  it('nghỉ xong mở cả bàn tay ra, hay giơ chữ V, thì không phải bung', () => {
    expect(perform(['fist', 700], ['palm', 2000])).toEqual([]);
    expect(perform(['fist', 700], ['victory', 1000])).toEqual(['victory']);
  });
  it('bung rồi để nguyên thì không bị hiểu là giơ chữ V để đóng ứng dụng', () => { expect(perform(['point', 700], ['burst', 4000])).toEqual([]); });
  it('giơ sẵn ba ngón vào khung hình thì không tính', () => { expect(perform(['burst', 2000])).toEqual([]); });
  it('mở ra từ từ thì không tính', () => { expect(perform(['fist', 700], ['burst', 500, 3000])).toEqual([]); });
});
