import { describe, expect, it } from 'vitest';
import { initialGesture, stepGesture } from '../src/engines/gesture/gesture';
import type { HandSample } from '../src/engines/gesture/landmarks';
import { isOpen, type HandTrace } from '../src/engines/gesture/touch';
import { ASPECT, FRAME_MS, Player, shape, type Shape } from './player';

const pointing = () => new Player().to('point').hold(500).reset();
const relaxed = () => new Player().to('ready').hold(500).reset();
const isAiming = (p: Player) => p.steps.map((s) => s.frame.state.aiming.isOn);
/** Có lúc nào cú chạm đủ tin để làm việc không. */
const isMeant = (p: Player) => p.steps.some(({ frame }) => frame.touch !== null && !frame.isAccidental);

describe('[A5] chạm ngón cái', () => {
  it.each([['touchIndex', 'index'], ['touchMiddle', 'middle'], ['touchBoth', 'both']] as const)('%s rồi thả cho đúng một cú %s', (name, touch) => {
    const p = relaxed().to(name).hold(300);
    expect(p.last.frame.touch).toBe(touch);
    p.to('ready').hold(500);
    expect(p.last.frame.touch).toBeNull();
    expect(p.touches).toHaveLength(1);
  });

  it.each([[60], [100], [200], [350]])('khép trong %d ms vẫn nhận', (ms) => {
    expect(pointing().to('pinch', ms).hold(250).to('point', ms).hold(300).touches).toEqual(['index']);
  });

  it('nhận trong vòng ba khung hình kể từ lúc hai ngón chạm nhau', () => {
    const p = pointing().to('pinch', 100);
    const touched = p.last.t;
    p.hold(300);
    expect(p.steps.find((s) => s.frame.isNew)!.t - touched).toBeLessThanOrEqual(3 * (FRAME_MS + 6));
  });

  it('[B7] giữ rất lâu không sinh thêm cú nào', () => {
    expect(pointing().to('pinch').hold(10_000).touches).toEqual(['index']);
  });

  it('[S5] tay xuất hiện đã chụm sẵn thì không tính, phải mở ra trước', () => {
    const p = new Player().to('pinch').hold(1500);
    expect(p.touches).toEqual([]);
    expect(p.to('point').hold(300).to('pinch').hold(200).touches).toEqual(['index']);
  });
});

describe('[B4] giữ lâu rồi thả', () => {
  const held = (...gaps: number[]) => {
    const trail: HandTrace[] = gaps.map((gap, i) => ({ t: i * FRAME_MS, center: { x: 0.5, y: 0.5 }, gaps: [gap, 0.5], reaches: [1, 1], spread: 0.4, across: { x: 1, y: 0, z: 0 } }));
    return trail.some((_, i) => isOpen(0, 0, trail.slice(0, i + 1)));
  };
  const steady = (gap: number, frames = 30) => Array.from({ length: frames }, () => gap);
  const drift = (from: number, to: number, frames = 40) => Array.from({ length: frames }, (_, i) => from + ((to - from) * i) / frames);

  it('ngón lỏng dần mà không bật ra thì vẫn đang kéo; mở hẳn ra là thả', () => {
    expect(held(...drift(0.2, 0.39))).toBe(false);
    expect(held(...steady(0.15), 0.26, 0.37, 0.38, 0.38)).toBe(true);
    expect(held(...drift(0.2, 0.39), ...drift(0.39, 0.55))).toBe(true);
  });
});

describe('[A6] chạm mà không phải cố ý', () => {
  it.each(['palm', 'point', 'ready'] as Shape[])('từ %s nắm tay lại để nghỉ', (from) => {
    expect(isMeant(new Player().to(from).hold(500).reset().to('fist', 130).hold(2000))).toBe(false);
  });

  it('các ngón chồng lên nhau trong lúc cổ tay lật', () => {
    expect(relaxed().to('touchBoth').bend({ twist: 60 }, 120).last.frame).toMatchObject({ touch: 'both', isAccidental: true });
  });
});

describe('[B1] đang chỉ thì không bị coi là thôi chỉ vì những xáo trộn nhỏ', () => {
  it('ngón trỏ hơi co lại rồi duỗi ra', () => {
    expect(isAiming(pointing().to('closing25', 100).hold(200).to('point', 100).hold(200))).not.toContain(false);
  });

  it('một khung hình đoán nhầm thành nắm tay', () => {
    expect(isAiming(pointing().flash('fist').hold(300))).not.toContain(false);
  });

  it('[S6] bàn tay buông thõng thì không phải đang chỉ, dù ngón trỏ có duỗi', () => {
    expect(isAiming(pointing().bend({ roll: 165 }, 300).hold(200).reset().hold(500))).not.toContain(true);
  });
});

describe('[A5] mất và bám lại tay', () => {
  it('model bỏ sót vài khung hình thì vẫn giữ', () => {
    const p = pointing().to('pinch').hold(200).lose(66).hold(300);
    expect(p.touches).toEqual(['index']);
    expect(p.last.frame.touch).toBe('index');
    expect(p.steps.some((s) => s.frame.isLost)).toBe(false);
  });

  it('[S2] mất tay lâu thì báo mất đúng một lần, trong vòng 200 ms', () => {
    const p = pointing().to('pinch').hold(200);
    const lostAt = p.last.t;
    p.lose(2000);
    const lost = p.steps.filter((s) => s.frame.isLost);
    expect(lost).toHaveLength(1);
    expect(lost[0]!.t - lostAt).toBeLessThanOrEqual(200);
  });

  it('[A2] chỉ nhận tay đã chọn, và không nhảy sang tay khác khi đang bám', () => {
    const palm = shape('palm');
    const left: HandSample = { ...palm, side: 'Left', landmarks: palm.landmarks.map((p) => ({ ...p, x: p.x + 0.35 })) };
    const step = (state = initialGesture(), hands: HandSample[] = [left], t = 1000) => stepGesture(state, hands, t, ASPECT, 'right').state;
    const before = step();
    expect(before.tracking).toBe('none');
    const caught = step(before, [left, shape('point')], 1033);
    expect(caught.hand?.side).toBe('Right');
    expect(step(caught, [left], 1066).hand?.side).toBe('Right');
  });
});
