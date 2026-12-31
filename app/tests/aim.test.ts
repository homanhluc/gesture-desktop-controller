import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Glide } from '../src/engines/device/glide';
import { initialSession, stepSession, type Command } from '../src/engines/session';
import { contains, distance, type Point } from '../src/shared/geometry';
import { LAYOUTS } from './displays';
import { loadRealHand } from './realHand';

/** Phiên điều khiển chạy trên 44 giây tay thật: con trỏ được vẽ ở đâu so với chỗ thật. */
const displays = LAYOUTS['bố cục máy thật']!;
const { aspect, frames } = loadRealHand();
function play() {
  let state = initialSession();
  let shown: Point | null = null;
  return frames.map(({ t, hands }) => {
    const { state: next, commands } = stepSession(state, hands, t, { config: { hand: 'right', speed: 1, displayId: null, range: null }, displays, aspect, isPaused: false });
    state = next;
    const moves = commands.filter((c): c is Extract<Command, { type: 'move' }> => c.type === 'move');
    shown = moves.at(-1)?.at ?? shown;
    return { hasHand: hands.length > 0, commands, moves, shown, position: next.cursor.position };
  });
}

describe('con trỏ trong cả phiên', () => {
  const steps = play();

  it('có bấm, và mọi lệnh bấm hay nhả đều rơi đúng chỗ con trỏ thật chứ không phải chỗ vẽ đi trước', () => {
    const acts = steps.filter((s) => s.commands.some((c) => c.type !== 'move'));
    expect(acts.length).toBeGreaterThan(5);
    // Chưa vào thế dẫn lần nào thì app chưa động tới con trỏ: bấm ngay tại chỗ chuột thật đang đứng.
    for (const { shown, position } of acts) expect(shown && position ? distance(shown, position) : Number(shown !== position)).toBeLessThan(0.5);
  });

  it('con trỏ được vẽ luôn nằm trong một màn, không rơi vào khoảng trống giữa các màn', () => {
    expect(steps.flatMap((s) => s.moves).every((m) => displays.some((d) => contains(d.pixels, m.at)))).toBe(true);
  });

  it('không thấy tay thì chỉ trả con trỏ về chỗ thật một lần rồi thôi, để người dùng cầm chuột', () => {
    const moved = steps.filter((s, i) => !s.hasHand && !steps[i - 1]?.hasHand && s.moves.length > 0);
    expect(moved).toEqual([]);
  });
});

/** Con trỏ đi ngang đều, mỗi khung hình 40 px, khung hình tới cách nhau `gaps` mili giây. Trả về quãng đi mỗi bước. */
function strides(gaps: readonly number[]): number[] {
  const xs: number[] = [];
  const glide = new Glide((p) => xs.push(p.x));
  gaps.forEach((ms, i) => {
    glide.to({ x: i * 40, y: 0 }, false);
    vi.advanceTimersByTime(ms);
  });
  glide.halt();
  return xs.slice(1).map((x, i) => x - xs[i]!);
}

describe('con trỏ trôi liền giữa hai khung hình', () => {
  beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
  afterEach(() => { vi.useRealTimers(); });

  it('khung hình tới trễ 13 ms, như một phần hai mươi số khung hình thật: con trỏ chậm lại chứ không đứng khựng', () => {
    const steps = strides([33, 33, 33, 46, 33, 33]).slice(12);
    expect(Math.min(...steps)).toBeGreaterThan(40 / 33);
  });

  it('tay dừng đột ngột thì tới đúng đích, lố không quá một phần mười quãng một khung hình', () => {
    const xs: number[] = [];
    const glide = new Glide((p) => xs.push(p.x));
    for (const x of [0, 40, 80, 120, 120]) {
      glide.to({ x, y: 0 }, false);
      vi.advanceTimersByTime(33);
    }
    vi.advanceTimersByTime(300);
    expect(xs.at(-1)).toBe(120);
    expect(Math.max(...xs)).toBeLessThanOrEqual(124);
  });

  it('lao vào mép màn: trôi trước đích cũng dừng ở pixel cuối, không lọt sang màn bên cạnh', () => {
    const xs: number[] = [];
    const glide = new Glide((p) => xs.push(p.x));
    for (const x of [0, 40, 80, 99, 99]) {
      glide.to({ x, y: 0 }, false, { x: 0, y: 0, width: 100, height: 100 });
      vi.advanceTimersByTime(33);
    }
    vi.advanceTimersByTime(300);
    expect(Math.max(...xs)).toBe(99);
  });

  /** Con trỏ tới 100, im một lúc, chuột thật đưa nó tới `mouse`, rồi tay đi tiếp từ đó. null là hệ điều hành không nói con trỏ ở đâu. */
  const resume = (mouse: number | null) => {
    const xs: number[] = [];
    const glide = new Glide((p) => xs.push(p.x), () => (mouse === null ? null : { x: mouse, y: 0 }));
    glide.to({ x: 100, y: 0 }, false);
    vi.advanceTimersByTime(1000);
    xs.length = 0;
    glide.to({ x: (mouse ?? 100) + 20, y: 0 }, false);
    vi.advanceTimersByTime(300);
    return xs;
  };

  it('chuột thật vừa đưa con trỏ đi chỗ khác: tay trôi tiếp từ chỗ đó, không giật về chỗ cũ', () => {
    const xs = resume(350);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(350);
    expect(xs.at(-1)).toBe(370);
  });

  it('nghỉ rồi đi tiếp thì bước đầu là bước nhỏ, không nhảy', () => {
    for (const xs of [resume(100), resume(null)]) {
      expect(xs[0]! - 100).toBeLessThan(2);
      expect(xs.at(-1)).toBe(120);
    }
  });
});
