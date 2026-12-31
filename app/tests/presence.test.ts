import { describe, expect, it } from 'vitest';
import type { HandSample } from '../src/engines/gesture';
import { initialPresence, stepPresence, type PresenceState } from '../src/engines/gesture/presence';
import type { Rect } from '../src/shared/geometry';
import heads from './fixtures/heads.json';

/** Khung mặt và khớp tay do đúng hai model của app đọc ra từ ảnh người thật. */
const photo = (name: string, hand = 0) => {
  const { aspect, head, hands } = heads.find((h) => h.name === name)!;
  const { side, landmarks, world } = hands[hand]!;
  const points = (list: number[][]) => list.map(([x, y, z]) => ({ x: x!, y: y!, z: z! }));
  return { aspect, head, hand: { side, label: 'None', score: 1, landmarks: points(landmarks), world: points(world) } as HandSample };
};
const shift = (hand: HandSample, x: number, y: number): HandSample => ({ ...hand, landmarks: hand.landmarks.map((p) => ({ ...p, x: p.x + x, y: p.y + y })) });

/** Phát khung hình như lúc chạy: mặt được dò vài lần mỗi giây. */
class Watch {
  state: PresenceState = initialPresence();
  t = 0;
  constructor(private readonly aspect: number) {}
  show(ms: number, hand: HandSample | null, head: Rect | null, isHolding = false): this {
    for (let i = 0; i * 33 < ms; i++) this.state = stepPresence(this.state, hand ? [hand] : [], i % 8 === 0 ? head : undefined, this.aspect, (this.t += 33), isHolding);
    return this;
  }
}

describe('tay có đang rảnh để điều khiển không', () => {
  it('chống cằm, tì má: đang làm việc khác', () => {
    for (const name of ['chin', 'cheek']) {
      const { aspect, head, hand } = photo(name);
      expect(new Watch(aspect).show(500, null, head).show(300, hand, head).state.isAway, name).toBe(true);
    }
  });

  it('tay ở cạnh người, ngoài vùng đầu, thì vẫn điều khiển được', () => {
    const { aspect, head, hand } = photo('forehead', 0);
    expect(new Watch(aspect).show(500, null, head).show(300, hand, head).state.isAway).toBe(false);
  });

  it('tay giơ ra trước mặt thì vẫn điều khiển được, dù chỉ gần camera hơn mặt một chút', () => {
    const { aspect, head, hand } = photo('cheek');
    const wrist = hand.landmarks[0]!;
    for (const bigger of [1.1, 1.25, 2.2]) {
      const close = { ...hand, landmarks: hand.landmarks.map((p) => ({ ...p, x: wrist.x + (p.x - wrist.x) * bigger, y: wrist.y + (p.y - wrist.y) * bigger })) };
      expect(new Watch(aspect).show(500, null, head).show(1000, close, head).state.isAway, `${bigger}`).toBe(false);
    }
  });

  it('tay nhỏ ngang lúc chống cằm mà ngón đứng ngang trán trở lên thì vẫn điều khiển được', () => {
    const { aspect, head, hand } = photo('chin');
    const raised = shift(hand, 0, -1.1 * head!.height);
    expect(new Watch(aspect).show(500, null, head).show(1000, raised, head).state.isAway).toBe(false);
  });

  it('model tưởng chính bàn tay là mặt thì không chặn bàn tay đó', () => {
    for (const name of ['fakePoint', 'fakeThumb']) {
      const { aspect, head, hand } = photo(name);
      expect(new Watch(aspect).show(2000, hand, head).state).toMatchObject({ isAway: false, head: null });
    }
  });

  it('tay che kín làm mất mặt thì vẫn nhớ đầu ở đâu, bao lâu cũng được', () => {
    const { aspect, head, hand } = photo('cheek');
    expect(new Watch(aspect).show(500, null, head).show(20_000, hand, null).state.isAway).toBe(true);
  });

  it('người đi khỏi thì thôi nhớ', () => {
    const { aspect, head } = photo('cheek');
    expect(new Watch(aspect).show(500, null, head).show(4000, null, null).state.head).toBeNull();
  });

  it('rời đầu rồi, tay yên lại một nhịp mới điều khiển tiếp; đang hạ xuống thì chưa', () => {
    const { aspect, head, hand } = photo('chin');
    const watch = new Watch(aspect).show(500, null, head).show(300, hand, head);
    for (let i = 1; i <= 20; i++) watch.show(33, shift(hand, 0.02 * i, 0), head);
    expect(watch.state.isAway).toBe(true);
    expect(watch.show(200, shift(hand, 0.4, 0), head).state.isAway).toBe(true);
    expect(watch.show(500, shift(hand, 0.4, 0), head).state.isAway).toBe(false);
  });

  it('một khung hình lướt qua mặt thì không sao, và đang kéo thì không bị cắt ngang', () => {
    const { aspect, head, hand } = photo('cheek');
    expect(new Watch(aspect).show(500, null, head).show(66, hand, head).state.isAway).toBe(false);
    expect(new Watch(aspect).show(500, null, head).show(1000, hand, head, true).state.isAway).toBe(false);
  });
});
