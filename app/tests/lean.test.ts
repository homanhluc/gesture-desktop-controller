import { describe, expect, it } from 'vitest';
import { initialLean, LEAN_SLACK, stepLean, type LeanState } from '../src/engines/pointer/lean';
import { random } from './random';

const FRAME_MS = 33;
/** Đổi cỡ bàn tay dần dần rồi giữ, theo logarit. */
class Forearm {
  state: LeanState = initialLean();
  readonly seen: number[] = [];
  private t = 0;
  private size = Math.log(0.12);
  private readonly next = random(4);
  to(change: number, ms: number, slack: number = LEAN_SLACK.aiming, noise = 0): this {
    const [from, frames] = [this.size, Math.round(ms / FRAME_MS)];
    for (let i = 1; i <= frames; i++) {
      this.size = from + (change * i) / frames;
      this.t += FRAME_MS;
      this.state = stepLean(this.state, Math.exp(this.size + (this.next() - 0.5) * noise), this.t, slack);
      this.seen.push(this.state.steady);
    }
    return this;
  }
  away(ms: number): this { this.t += ms; return this; }
}

describe('ngả cẳng tay', () => {
  it('tới trước là số dương, ra sau là số âm, về chỗ cũ là về gần 0', () => {
    const arm = new Forearm().to(0, 200).to(0.4, 500).to(0, 500);
    expect(arm.state.steady).toBeCloseTo(0.4, 1);
    expect(arm.to(-0.8, 700).to(0, 500).state.steady).toBeCloseTo(-0.4, 1);
    expect(Math.abs(arm.to(0.4, 500).to(0, 500).state.steady)).toBeLessThan(0.05);
  });

  it('tay yên mà cỡ đo rung 2% thì đứng im', () => {
    const arm = new Forearm().to(0, 500);
    arm.seen.length = 0;
    arm.to(0, 3000, LEAN_SLACK.aiming, 0.04);
    expect(Math.max(...arm.seen) - Math.min(...arm.seen)).toBeLessThan(0.005);
  });

  it('khép ngón để bấm làm cỡ nhảy thì bỏ qua, mở ra rồi ngả tiếp từ đúng chỗ cũ', () => {
    const arm = new Forearm().to(0, 200).to(0.3, 400).to(0, 400);
    const before = arm.state.steady;
    arm.to(-0.15, 100, LEAN_SLACK.tapping).to(0.15, 100, LEAN_SLACK.tapping).to(0, 300, LEAN_SLACK.tapping);
    expect(arm.state.steady).toBe(before);
    expect(arm.to(0.3, 400).to(0, 400).state.steady).toBeCloseTo(before + 0.3, 1);
  });

  it('đang nhấn thì cỡ tay tự đổi 0,08 không thành kéo', () => {
    const arm = new Forearm().to(0, 300);
    expect(arm.to(0.08, 300, LEAN_SLACK.pressed).to(0, 300, LEAN_SLACK.pressed).state.steady).toBe(0);
  });

  it('vắng tay lâu thì tính lại từ đầu', () => {
    expect(new Forearm().to(0, 200).to(0.4, 400).away(3000).to(0, 100).state.steady).toBe(0);
  });
});
