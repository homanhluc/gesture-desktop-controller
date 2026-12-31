import { describe, expect, it } from 'vitest';
import { calibrationStep, startCalibration, stepCalibration, type CalibrationState } from '../src/engines/pointer/calibration';
import { isUsableRange } from '../src/shared/config';
import type { Point } from '../src/shared/geometry';
import { random } from './random';

const PALM = { x: 0.1, y: 0.18 };
const HOME = { x: 0.45, y: 0.7 };
const FRAME_MS = 33;

/** Người dùng làm theo hướng dẫn. Quãng đi tính theo lòng bàn tay từ chỗ nghỉ. */
class Guided {
  state: CalibrationState = startCalibration();
  readonly problems = new Set<string>();
  private at: Point = { x: 0, y: 0 };
  /** Logarit của việc bàn tay to lên mấy lần so với lúc nghỉ. */
  private size = 0;
  private t = 1000;
  private readonly next = random(9);
  private readonly nextSize = random(5);

  go(x: number, y: number, ms = 400): this {
    const [from, frames] = [this.at, Math.round(ms / FRAME_MS)];
    for (let i = 1; i <= frames; i++) this.feed({ x: from.x + ((x - from.x) * i) / frames, y: from.y + ((y - from.y) * i) / frames });
    this.at = { x, y };
    return this;
  }
  /** Ngả cẳng tay: bàn tay ở nguyên chỗ trong hình, chỉ to nhỏ đi. */
  lean(size: number, ms = 400): this {
    const [from, frames] = [this.size, Math.round(ms / FRAME_MS)];
    for (let i = 1; i <= frames; i++) { this.size = from + ((size - from) * i) / frames; this.feed(this.at); }
    return this;
  }
  hold(ms = 1200): this { return this.go(this.at.x, this.at.y, ms); }
  lose(ms: number): this {
    for (let i = 0; i < ms / FRAME_MS; i++) this.state = stepCalibration(this.state, null, (this.t += FRAME_MS));
    return this;
  }
  get step() { return calibrationStep(this.state); }

  private feed(p: Point): void {
    const shake = () => (this.next() - 0.5) * 0.03;
    this.t += FRAME_MS;
    const scale = Math.exp(this.size + (this.nextSize() - 0.5) * 0.04);
    this.state = stepCalibration(this.state, { control: { x: HOME.x + (p.x + shake()) * PALM.x, y: HOME.y + (p.y + shake()) * PALM.y }, palm: { x: PALM.x * scale, y: PALM.y * scale } }, this.t);
    if (this.state.problem) this.problems.add(this.state.problem);
  }
}
const rested = () => new Guided().hold(2700);

describe('[D3] đo tầm tay thoải mái', () => {
  it('nghỉ, trái, phải, lên, xuống: ra đúng quãng tay đã đi, trừ bớt một chút để không phải với hết tầm', () => {
    const { state } = rested().go(-0.5, 0).hold().go(0.9, 0).hold().go(0, -0.6).hold().go(0, 0.2).hold();
    const { right, down, rest } = state.range!;
    expect(right.x).toBeCloseTo(1.4 * 0.9, 1);
    expect(down.y).toBeCloseTo(0.8 * 0.9, 1);
    // Chỗ nghỉ ở 0,5 / 1,4 chiều ngang và 0,6 / 0,8 chiều dọc, tính lại theo tầm đã trừ bớt.
    expect(rest.x).toBeCloseTo(0.5 + (0.5 / 1.4 - 0.5) / 0.9, 1);
    expect(rest.y).toBeCloseTo(0.5 + (0.6 / 0.8 - 0.5) / 0.9, 1);
    expect(isUsableRange(state.range!)).toBe(true);
  });

  it('cổ tay xoay theo vòng cung, tay nằm nghiêng: vẫn đo được', () => {
    const { state, problems } = rested().go(-0.5, 0.25).hold().go(0.6, 0.2).hold().go(0.1, -0.5).hold().go(-0.1, 0.35).hold();
    expect(state.range).not.toBeNull();
    expect(problems.size).toBe(0);
  });

  it('quãng tay rất nhỏ cũng nhận: người đang nằm chỉ cần nhích cổ tay', () => {
    expect(rested().go(-0.3, 0).hold().go(0.3, 0).hold().go(0, -0.2).hold().go(0, 0.2).hold().state.range).not.toBeNull();
  });

  it('ngón đã thẳng lên từ lúc nghỉ nên không lên thêm được: nhắc rồi vẫn ở yên thì lấy chỗ nghỉ làm chỗ cao nhất, không bắt nâng tay', () => {
    const guided = rested().go(-0.4, 0).hold().go(0.4, 0).hold().go(0, 0).hold(4000);
    expect([guided.step, guided.state.problem]).toEqual(['up', 'tooClose']);
    expect(guided.hold(2500).step).toBe('down');
    expect(guided.go(0, 0.5).hold().state.range!.rest.y).toBeCloseTo(0, 1);
  });

  it('tới bước lên mà ngón còn để ở bên phải thì chờ mãi, không lấy nhầm chỗ đó làm chỗ cao nhất', () => {
    expect(rested().go(-0.4, 0).hold().go(0.4, 0).hold(9000).step).toBe('up');
  });

  it('chống khuỷu, ngả ra sau là lên, tới trước là xuống: đo theo cỡ tay', () => {
    const { state, problems } = rested().go(-0.5, 0).hold().go(0.5, 0).hold().go(0, 0).lean(-0.2).hold().lean(0.3).hold();
    expect(state.range!.lean).toBeGreaterThan(0);
    expect(state.range!.down.y).toBeCloseTo(0.5 * state.range!.lean! * 0.9, 0);
    expect(problems.size).toBe(0);
  });

  it('nâng tay lên xuống mà cỡ tay đổi chút ít thì vẫn là nâng tay', () => {
    const { state } = rested().go(-0.5, 0).hold().go(0.5, 0).hold().go(0, -0.6).lean(-0.08).hold().lean(0.05).go(0, 0.2).hold();
    expect(state.range!.lean).toBeUndefined();
    expect(state.range!.down.y).toBeCloseTo(0.8 * 0.9, 1);
  });

  it('lần đặt tay đầu chờ đủ lâu để đọc hướng dẫn', () => {
    expect(new Guided().hold(1500).step).toBe('rest');
    expect(rested().step).toBe('left');
  });

  it('đứng yên ở chỗ cũ để đọc thì chưa bị nhắc ngay, đứng mãi mới nhắc', () => {
    const guided = rested().hold(2000);
    expect(guided.problems.size).toBe(0);
    guided.hold(2500);
    expect(guided.state.problem).toBe('tooClose');
    expect(guided.step).toBe('left');
  });

  it('đi sai hướng thì chỉ nhắc; đi lại cho đúng là đo tiếp, không phải làm lại từ đầu', () => {
    const guided = rested().go(0.6, 0).hold();
    expect(guided.state.problem).toBe('wrongWay');
    expect(guided.go(-0.5, 0).hold().step).toBe('right');
  });

  it('bên phải còn quá gần bên trái thì nhắc đi xa hơn', () => {
    const guided = rested().go(-0.5, 0).hold().go(-0.2, 0).hold();
    expect(guided.state.problem).toBe('tooClose');
    expect(guided.go(0.4, 0).hold().step).toBe('up');
  });

  it('mất tay giữa chừng: các bước đã đo vẫn còn, và chỗ đang giữ phải giữ lại từ đầu', () => {
    const guided = rested().go(-0.5, 0).hold(600).lose(500);
    expect([guided.step, guided.state.hand]).toEqual(['left', null]);
    guided.hold(500);
    expect(guided.step).toBe('left');
    expect(guided.hold(500).step).toBe('right');
  });

  it('tay còn đang đi thì không ghi', () => {
    const guided = rested();
    for (let i = 0; i < 6; i++) guided.go(i % 2 ? -0.3 : -0.8, 0, 500);
    expect(guided.step).toBe('left');
  });
});
