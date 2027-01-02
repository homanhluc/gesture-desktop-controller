import { describe, expect, it } from 'vitest';
import { headAt, rangeFor, remember } from '../src/engines/pointer/posture';
import type { Posture, Range } from '../src/shared/config';

const reach = (x: number): Range => ({ right: { x, y: 0 }, down: { x: 0, y: 0.5 }, rest: { x: 0.5, y: 0.5 } });
const at = (x: number, y: number, width: number): Posture => ({ head: { x, y }, range: reach(width) });
// Hai chỗ đầu hay gặp trong bản ghi thật.
const [LYING, SITTING] = [at(0.88, 0.53, 2), at(1.37, 0.18, 1)];
const KNOWN = [LYING, SITTING];

describe('[P9] tầm tay theo tư thế', () => {
  it('chỗ của đầu tính theo chiều cao khung hình, ở giữa khuôn mặt', () => {
    expect(headAt({ x: 0.4, y: 0.4, width: 0.1, height: 0.2 }, 2)).toEqual({ x: 0.9, y: 0.5 });
  });

  it('đầu về chỗ nào thì lấy tầm tay của chỗ đó, đang đúng rồi thì thôi', () => {
    expect(rangeFor(KNOWN, LYING.range, { x: 1.3, y: 0.22 })).toEqual(SITTING.range);
    expect(rangeFor(KNOWN, SITTING.range, { x: 0.93, y: 0.6 })).toEqual(LYING.range);
    expect(rangeFor(KNOWN, LYING.range, { x: 0.8, y: 0.66 })).toBeNull();
  });

  it('chỗ lạ, chỗ lưng chừng, hay tầm tay không rõ đo ở đâu thì giữ nguyên', () => {
    expect(rangeFor(KNOWN, LYING.range, { x: 1.65, y: 0.92 })).toBeNull();
    const middle = { x: (LYING.head.x + SITTING.head.x) / 2 - 0.01, y: (LYING.head.y + SITTING.head.y) / 2 };
    expect([rangeFor(KNOWN, LYING.range, middle), rangeFor(KNOWN, SITTING.range, middle)]).toEqual([null, null]);
    expect([rangeFor(KNOWN, reach(3), SITTING.head), rangeFor(KNOWN, null, SITTING.head), rangeFor([], LYING.range, SITTING.head)]).toEqual([null, null, null]);
  });

  it('đo lại ở cùng tư thế thì thay số cũ, tư thế khác thì nhớ thêm, nhiều quá thì bỏ lần cũ nhất', () => {
    expect(remember(KNOWN, at(0.92, 0.6, 1.5))).toEqual([at(0.92, 0.6, 1.5), SITTING]);
    expect(remember([SITTING], LYING)).toEqual(KNOWN);
    const many = Array.from({ length: 8 }, (_, i) => at(i, 0, 1 + i)).reduce<Posture[]>(remember, []);
    expect(many.map(({ head }) => head.x)).toEqual([7, 6, 5, 4, 3, 2]);
  });
});
