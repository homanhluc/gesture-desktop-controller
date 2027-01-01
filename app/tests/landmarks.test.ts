import { describe, expect, it } from 'vitest';
import { extractFeatures } from '../src/engines/gesture/landmarks';
import hands from './fixtures/hands.json';

/** Landmark do MediaPipe thật trả về (bàn tay ảo nhiều góc nhìn + ảnh người thật). Tạo lại: tooling/virtual-hand/fixtures.mjs */
type Sample = { name: string; photo?: boolean; aspect: number; label: string; score: number; hand: string; landmarks: number[][]; world: number[][] };
const vec = ([x, y, z]: number[]) => ({ x: x!, y: y!, z: z! });
const samples = (hands as Sample[]).map((s) => ({
  name: s.name, photo: Boolean(s.photo),
  features: extractFeatures({ side: s.hand as 'Left' | 'Right', landmarks: s.landmarks.map(vec), world: s.world.map(vec), label: s.label, score: s.score }, s.aspect),
}));
const named = (...names: string[]) => samples.filter((s) => names.includes(s.name)).map((s) => s.features);
/** Đã chạm và đã tách hẳn, theo `ON` và `APART_GAP` trong engines/gesture/touch.ts. */
const [TOUCHING, APART] = [0.22, 0.28];

describe('[A5] khoảng cách từ ngón cái tới ngón trỏ và ngón giữa', () => {
  it('hai ngón chạm nhau thì sát ở mọi góc nhìn, ngón còn lại vẫn cách xa', () => {
    for (const { gaps } of named('pinch', 'pinchOpen', 'touchIndex')) expect([gaps[0] < TOUCHING, gaps[1] > APART]).toEqual([true, true]);
    for (const { gaps } of named('touchMiddle')) expect([gaps[0] > APART, gaps[1] < TOUCHING]).toEqual([true, true]);
  });

  it('[A6] tay thả lỏng, đang chỉ hay xoè đều là đã tách', () => {
    for (const { gaps } of named('ready', 'point', 'palm')) expect(gaps[0]).toBeGreaterThan(APART);
    for (const { gaps } of named('ready', 'palm')) expect(gaps[1]).toBeGreaterThan(APART);
  });
});

describe('hình học', () => {
  it('ngón trỏ thẳng dài gần bằng ba đốt cộng lại, co thì ngắn hơn hẳn', () => {
    const straightness = (...names: string[]) => named(...names).map(({ index }) => index.reach / index.bones);
    expect(Math.min(...straightness('point', 'victory', 'palm'))).toBeGreaterThan(0.9);
    expect(Math.max(...straightness('fist', 'grip'))).toBeLessThan(0.8);
  });

  it('ngón trỏ chỉ dọc theo bàn tay thì lệch ít, đang chụm hay nắm thì lệch nhiều', () => {
    expect(Math.max(...named('point', 'victory', 'palm').map((f) => f.bend))).toBeLessThan(50);
    expect(Math.min(...named('pinch', 'pinchOpen', 'touchIndex', 'fist').map((f) => f.bend))).toBeGreaterThan(60);
  });

  it('chỉ bàn tay xoè hết cỡ mới vừa thẳng, vừa rộng, ngón út vừa xa ngón cái', () => {
    const isWide = ({ splay }: ReturnType<typeof extractFeatures>) => splay.straight > 0.88 && splay.fan > 0.9 && splay.thumb > 1.3;
    expect(named('palm').every(isWide)).toBe(true);
    for (const { name, features } of samples.filter((s) => s.name !== 'palm')) expect(isWide(features), name).toBe(false);
  });

  it('[A2] tay phải của người dùng được báo là Right với ảnh webcam không lật gương', () => {
    expect(new Set(samples.filter((s) => !s.photo).map((s) => s.features.side))).toEqual(new Set(['Right']));
  });

  it('xoay bàn tay quanh trục đứng: khe ngón giữa trên hình đổi, khe trong không gian thì không', () => {
    const solid = (hands as Sample[]).find((s) => s.name === 'ready')!.world.map(vec);
    const turned = (degrees: number) => {
      const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
      const world = solid.map(({ x, y, z }) => ({ x: x * cos + z * sin, y, z: z * cos - x * sin }));
      return extractFeatures({ side: 'Right', landmarks: world, world, label: '', score: 1 }, 1);
    };
    const [front, aside] = [turned(0), turned(-30)];
    expect(front.gaps[1] - aside.gaps[1]).toBeGreaterThan(0.3);
    expect(aside.middleGap).toBeCloseTo(front.middleGap, 9);
  });

  it('cỡ lòng bàn tay thay đổi theo khoảng cách, khoảng cách ngón thì không', () => {
    const pinches = named('pinch').sort((a, b) => a.palm.y - b.palm.y);
    const [far, near] = [pinches[0]!, pinches.at(-1)!];
    expect(near.palm.y / far.palm.y).toBeGreaterThan(1.5);
    expect(Math.abs(near.gaps[0] - far.gaps[0])).toBeLessThan(0.1);
  });
});
