import { describe, expect, it } from 'vitest';
import { extractFeatures, type HandFeatures } from '../src/engines/gesture/landmarks';
import { POSES, type Pose } from '../src/shared/gestures';
import hands from './fixtures/hands.json';

/** Landmark do MediaPipe thật trả về (bàn tay ảo nhiều góc nhìn + ảnh người thật). Tạo lại: harness/virtual-hand/fixtures.mjs */
type Sample = { name: string; photo?: boolean; aspect: number; label: string; score: number; hand: string; landmarks: number[][]; world: number[][] };
const vec = ([x, y, z]: number[]) => ({ x: x!, y: y!, z: z! });
const samples = (hands as Sample[]).map((s) => ({
  name: s.name, photo: Boolean(s.photo),
  features: extractFeatures({ side: s.hand as 'Left' | 'Right', landmarks: s.landmarks.map(vec), world: s.world.map(vec), label: s.label, score: s.score }, s.aspect),
}));
const named = (...names: string[]) => samples.filter((s) => names.includes(s.name));
const EXPECTED: Record<string, Pose> = { palm: 'Open_Palm', victory: 'Victory', fist: 'Closed_Fist', ily: 'ILoveYou', thumbUp: 'Thumb_Up', thumbDown: 'Thumb_Down' };
const best = (f: HandFeatures) => [...POSES].sort((a, b) => f.poses[b] - f.poses[a])[0]!;

/** Ngưỡng mặc định trong shared/defaults.ts và độ trễ hysteresis trong core/gesture.ts. */
const POSE_THRESHOLD = 0.55;
const PRESS = 0.5;
const RELEASE = 0.35;

describe('[A4] thế tay: nhãn MediaPipe kết hợp hình học', () => {
  it.each(Object.entries(EXPECTED))('%s được nhận đúng ở mọi góc nhìn và ảnh thật', (name, pose) => {
    const list = named(name);
    const recognized = list.filter(({ features }) => best(features) === pose && features.poses[pose] >= POSE_THRESHOLD);
    // Cho phép trượt vài góc nhìn khó: bỏ sót thì người dùng làm lại, nhận nhầm mới gây hại.
    expect(recognized.length / list.length).toBeGreaterThanOrEqual(0.8);
    expect(list.filter((s) => s.photo).every((s) => recognized.includes(s))).toBe(true);
  });

  it('[A6] không ca nào bị nhận nhầm sang thế tay khác, kể cả tay thả lỏng và các bước chuyển tiếp', () => {
    for (const { name, features } of samples) {
      const triggered = POSES.filter((p) => features.poses[p] >= POSE_THRESHOLD && p !== EXPECTED[name]);
      expect(triggered, name).toEqual([]);
    }
  });

  it('hai ngón xét bằng hình học: MediaPipe bỏ nhãn hơn nửa số khung tay thật mà vẫn phải nhận', () => {
    const unlabelled = (hands as Sample[]).filter((s) => s.name === 'victory').map((s) => extractFeatures({ side: 'Right', landmarks: s.landmarks.map(vec), world: s.world.map(vec), label: 'None', score: 0 }, s.aspect));
    expect(unlabelled.filter((f) => f.poses.Victory >= POSE_THRESHOLD).length / unlabelled.length).toBeGreaterThanOrEqual(0.8);
  });

  it('[A6] chỉ có nhãn của bộ phân loại mà hình học không khớp thì không đủ để kích hoạt', () => {
    const point = (hands as Sample[]).find((s) => s.name === 'point')!;
    const lying = extractFeatures({ side: 'Right', landmarks: point.landmarks.map(vec), world: point.world.map(vec), label: 'Victory', score: 0.99 }, point.aspect);
    expect(lying.poses.Victory).toBeLessThan(POSE_THRESHOLD);
  });
});

describe('[A5] chụm ngón', () => {
  it('hai ngón chạm nhau vượt ngưỡng nhấn ở mọi góc nhìn', () => {
    for (const { features } of named('pinch', 'pinchOpen')) expect(features.pinchConfidence).toBeGreaterThanOrEqual(PRESS);
  });
  it('mới khép một nửa đã dưới ngưỡng nhả, nên nhấn/nhả không nhấp nháy', () => {
    for (const { features } of named('closing25', 'closing50')) expect(features.pinchConfidence).toBeLessThan(RELEASE);
  });
  it('[A6] không thế tay nào khác bị nhầm thành chụm, kể cả nắm tay', () => {
    for (const { name, features } of named('point', ...Object.keys(EXPECTED))) expect(features.pinchConfidence, name).toBeLessThan(RELEASE);
  });
  it('[A6] bàn tay thả lỏng, ngón cái kề ngón trỏ, không đủ để nhấn', () => {
    for (const { features } of named('relaxed')) expect(features.pinchConfidence).toBeLessThan(PRESS);
  });
});

describe('hình học', () => {
  it('thế chỉ: ngón trỏ duỗi, ngón giữa gập; tay xoè chỉ đúng với bàn tay mở', () => {
    for (const { features } of named('point', 'closing25', 'closing50')) expect([features.isIndexExtended, features.others[0] < 1]).toEqual([true, true]);
    for (const { features } of named('palm')) expect(features.isOpen).toBe(true);
    for (const { name, features } of named('point', 'victory', 'fist', 'ily', 'pinch')) expect(features.isOpen, name).toBe(false);
  });

  it('[A2] tay phải của người dùng được báo là Right với ảnh webcam không lật gương', () => {
    expect(new Set(samples.filter((s) => !s.photo).map((s) => s.features.side))).toEqual(new Set(['Right']));
  });

  it('cỡ lòng bàn tay thay đổi theo khoảng cách, tỉ lệ chụm thì không', () => {
    const pinches = named('pinch').map((s) => s.features).sort((a, b) => a.palm.y - b.palm.y);
    const [far, near] = [pinches[0]!, pinches.at(-1)!];
    expect(near.palm.y / far.palm.y).toBeGreaterThan(1.5);
    expect(Math.abs(near.pinch - far.pinch)).toBeLessThan(0.1);
  });
});
