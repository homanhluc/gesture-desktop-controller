import { describe, expect, it } from 'vitest';
import { looked, shouldFindHead, shouldLook, startPace } from '../src/engines/vision/pace';

/** Chạy `seconds` giây ở `fps` hình mỗi giây; trả về những lúc model phải chạy. */
function run(fps: number, seconds: number, hasHand: (t: number) => boolean): number[] {
  let pace = startPace(0);
  const looks: number[] = [];
  for (let n = 0; n <= fps * seconds; n++) {
    const t = (n * 1000) / fps;
    if (!shouldLook(pace, t)) continue;
    looks.push(t);
    pace = looked(pace, t, hasHand(t));
  }
  return looks;
}
const during = (looks: readonly number[], from: number, to: number) => looks.filter((t) => t >= from && t < to).length;

describe('nhịp dò tay', () => {
  it('đang thấy tay, hay mới mất tay dưới 5 giây, thì xem đủ mọi khung hình', () => {
    const looks = run(30, 14, (t) => t < 10_000);
    expect(during(looks, 0, 14_000)).toBe(30 * 14);
  });

  it('vắng tay lâu thì chỉ dò khoảng 10 lần mỗi giây', () => {
    expect(during(run(30, 20, () => false), 10_000, 20_000)).toBe(100);
  });

  it('tay trở lại thì thấy trong 100 ms và nhận đủ nhịp ngay từ đó', () => {
    const looks = run(30, 20, (t) => t >= 15_010);
    const back = looks.find((t) => t >= 15_010)!;
    expect(back - 15_010).toBeLessThanOrEqual(100);
    expect(during(looks, back, back + 1000)).toBe(30);
  });

  it('phòng tối, camera chỉ còn 10 hình mỗi giây, thì không bỏ hình nào', () => {
    expect(during(run(10, 20, () => false), 10_000, 20_000)).toBe(100);
  });

  it('dò khuôn mặt thưa: 4 lần mỗi giây khi có tay, 1 lần khi không', () => {
    const count = (hasHand: boolean) => {
      let [found, foundAt] = [0, -Infinity];
      for (let t = 0; t < 10_000; t += 33) if (shouldFindHead(foundAt, t, hasHand)) [found, foundAt] = [found + 1, t];
      return found;
    };
    expect(count(true)).toBeLessThanOrEqual(40);
    expect(count(true)).toBeGreaterThan(35);
    expect(count(false)).toBe(10);
  });
});
