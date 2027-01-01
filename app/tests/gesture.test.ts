import { describe, expect, it } from 'vitest';
import { initialGesture, stepGesture } from '../src/engines/gesture/gesture';
import type { HandSample } from '../src/engines/gesture/landmarks';
import { isCurling, isFistHeld, isLyingFlat, isOpen, touching, touchOf, type HandTrace } from '../src/engines/gesture/touch';
import { ASPECT, FRAME_MS, Player, shape, swingIndex, type Shape } from './player';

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
    const trail: HandTrace[] = gaps.map((gap, i) => ({ t: i * FRAME_MS, center: { x: 0.5, y: 0.5 }, gaps: [gap, 0.5], reaches: [1, 1], spread: 0.4, bend: 20, across: { x: 1, y: 0, z: 0 } }));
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

describe('ngón khép và co theo từng khung hình', () => {
  /** Mỗi khung hình là khe tới ngón cái và độ duỗi của ngón trỏ. */
  const trailOf = (steps: readonly (readonly [gap: number, reach: number])[]): HandTrace[] =>
    steps.map(([gap, reach], i) => ({ t: i * FRAME_MS, center: { x: 0.5, y: 0.5 }, gaps: [gap, 0.6], reaches: [reach, Math.min(reach, 0.8)], spread: 0.4, bend: 20, across: { x: 1, y: 0, z: 0 } }));
  const times = (n: number, gap: number, reach: number) => Array.from({ length: n }, () => [gap, reach] as const);
  const letsGo = (steps: Parameters<typeof trailOf>[0]) => { const trail = trailOf(steps); return trail.some((_, i) => isOpen(0, 0, trail.slice(0, i + 1))); };

  it('[S1] đang giữ mà nắm tay lại nghỉ là buông, dù ngón co vào chứ không mở ra', () => {
    expect(letsGo([...times(8, 0.16, 1.05), [0.32, 0.77], ...times(15, 0.33, 0.7)])).toBe(true);
  });

  it('kéo mà ngón co như nắm tay nhưng còn dính ngón cái thì vẫn đang kéo', () => {
    expect(letsGo([...times(8, 0.16, 1.05), ...times(60, 0.22, 0.73)])).toBe(false);
  });

  it.each([
    ['ngón trỏ', 0, [[0.1, 0.95], [0.42, 0.74]], false],
    ['ngón trỏ, rồi duỗi lại ngay', 0, [[0.1, 0.95], [0.42, 0.74], [0.6, 1.2]], true],
    ['ngón giữa', 1, [[0.1, 0.95], [0.42, 0.83]], false],
    ['ngón giữa, ngón trỏ vẫn chĩa', 1, [[0.1, 1.1], [0.42, 1.1]], true],
  ] as const)('khe rộng ra mà cả hai ngón đang cuộn vào lòng thì chưa phải nhấc lên: %s', (_, finger, steps, isLifted) => {
    const trail = trailOf(steps).map((p) => ({ ...p, gaps: [p.gaps[0], p.gaps[0]] as const }));
    expect(isOpen(finger, 0, trail)).toBe(isLifted);
  });

  const isTouched = (...gaps: number[]) => {
    const trail = trailOf([...times(8, gaps[0]!, 1.15), ...gaps.map((gap) => [gap, 1.1] as const)]);
    const hand = { ...shapeless, gaps: trail.at(-1)!.gaps, reaches: trail.at(-1)!.reaches };
    return touching(hand, trail, 0).includes(0);
  };
  const shapeless = pointing().hold(66).last.frame.state.hand!;

  it('chạm khẽ: khép rõ rồi dừng lại gần ngón cái là nhận, chưa cần sát hẳn', () => {
    expect(isTouched(0.42, 0.33, 0.25, 0.24)).toBe(true);
  });

  it('chưa dừng, dừng còn xa, hoặc chỉ trôi lại gần từ từ thì chưa phải chạm', () => {
    expect(isTouched(0.42, 0.33, 0.24)).toBe(false);
    expect(isTouched(0.42, 0.33, 0.28, 0.28)).toBe(false);
    expect(isTouched(0.33, 0.31, 0.3, 0.29, 0.28, 0.27, 0.26, 0.25, 0.245, 0.24)).toBe(false);
  });
});

describe('chuột phải: ngón giữa chạm trong khi ngón trỏ nằm gần đó', () => {
  type Look = { index?: number; bend?: number; reach?: number; spread?: number };
  /** Ngón giữa đi qua các khe này, sau nửa giây duỗi thẳng cách xa ngón cái. Số đo lấy theo bản ghi 31/12 04-27-16, sáu cú chuột phải liền không ăn. */
  const closing = (gaps: readonly number[], { index = 0.28, bend = 55, reach = 1.02, spread = 0.25 }: Look = {}) => {
    const far = Array.from({ length: 15 }, () => 0.65);
    const trail: HandTrace[] = [...far, ...gaps].map((gap, i) => ({ t: i * FRAME_MS, center: { x: 0.5, y: 0.5 }, gaps: [index, gap], reaches: [1.2, i < far.length ? 1.15 : reach], spread, bend, across: { x: 1, y: 0, z: 0 } }));
    const { gaps: now, reaches } = trail.at(-1)!;
    return { trail, since: far.length * FRAME_MS, hand: { ...pointing().hold(66).last.frame.state.hand!, gaps: now, reaches, spread, bend } };
  };
  const isTouched = (...of: Parameters<typeof closing>) => { const { hand, trail } = closing(...of); return touching(hand, trail, 0).includes(1); };
  const kindOf = (...of: Parameters<typeof closing>) => { const { hand, trail, since } = closing(...of); return touchOf(1, hand, trail, since); };

  it('chạm khẽ: khép rõ rồi khựng lại ở gần ngón cái là nhận', () => {
    expect(isTouched([0.45, 0.27, 0.25])).toBe(true);
  });

  it.each([
    ['chưa khựng lại', [0.45, 0.33, 0.26], {}],
    ['khựng lại còn xa', [0.45, 0.31, 0.3], {}],
    ['chỉ trôi lại gần từ từ', [0.6, 0.55, 0.5, 0.45, 0.42, 0.39, 0.36, 0.33, 0.31, 0.29, 0.27, 0.26], {}],
    ['ngón trỏ cũng cong xuống', [0.45, 0.27, 0.25], { bend: 70 }],
    ['ngón giữa đang cuộn vào lòng, xa hẳn ngón trỏ', [0.45, 0.27, 0.25], { bend: 45, spread: 1.15 }],
  ] as const)('%s thì chưa phải chạm', (_, gaps, look) => {
    expect(isTouched(gaps, look)).toBe(false);
  });

  it('ngón trỏ còn chĩa thì là chuột phải dù nằm sát đó; cong xuống theo thì là chụm cả ba', () => {
    expect(kindOf([0.4, 0.18, 0.15, 0.15, 0.16, 0.15, 0.15, 0.15])).toBe('middle');
    expect(kindOf([0.4, 0.18, 0.15, 0.15, 0.16, 0.15, 0.15, 0.15], { bend: 70 })).toBe('both');
    expect(kindOf([0.4, 0.18, 0.15, 0.15, 0.16, 0.15, 0.15, 0.15], { index: 0.12 })).toBe('both');
  });

  it('ngón trỏ thẳng hẳn che mất ngón giữa nên model tưởng nó co: vẫn nhận; ngón trỏ không thẳng thì không', () => {
    expect(isTouched([0.36, 0.18, 0.05], { index: 0.72, bend: 21, reach: 0.81 })).toBe(true);
    expect(isTouched([0.36, 0.18, 0.05], { index: 0.72, bend: 48, reach: 0.81 })).toBe(false);
  });
});

describe('nắm tay nghỉ, co ngón và bàn tay nằm', () => {
  it('nắm ngay sau cú chạm thì sớm được coi là buông; chụm vững rồi mới co thì là đang kéo bằng ngón cong', () => {
    expect(isFistHeld(0, null, 5000)).toBe(false);
    expect([isFistHeld(0, 300, 400), isFistHeld(0, 300, 450)]).toEqual([false, true]);
    expect([isFistHeld(0, 2000, 2900), isFistHeld(0, 2000, 3200)]).toEqual([false, true]);
  });

  it('hai ngón cùng cuộn vào lòng là đang nắm lại; chuột phải thì ngón trỏ còn duỗi nên không phải', () => {
    expect([isCurling(0, { reaches: [0.77, 0.69] }), isCurling(1, { reaches: [0.77, 0.69] })]).toEqual([true, true]);
    expect(isCurling(1, { reaches: [0.9, 0.7] })).toBe(false);
  });

  it('đang chạm thì một khung hình thấy bàn tay hơi nằm không làm mất cú chạm, còn nằm hẳn thì vẫn bỏ', () => {
    const hand = (flatness: number) => ({ ...pointing().hold(66).last.frame.state.hand!, flatness });
    expect([isLyingFlat(hand(1.06), true), isLyingFlat(hand(1.06), false), isLyingFlat(hand(1.3), true)]).toEqual([false, true, true]);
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

describe('[B1] ngón chúc 50 độ: góc khớp đứng yên là đang chỉ, góc còn đổi là đang duỗi hay gập dở', () => {
  const TILTED = { down: 36 };
  /** Ngón đã gập hẳn xuống, không còn là đang chỉ. */
  const dropped = () => pointing().aim({ down: 80 }, 200).hold(300).reset();

  it('ngón giữ nguyên góc thì nhận, dù cả bàn tay đang lật và đang được đưa đi', () => {
    const p = dropped().aim(TILTED, 100).bend({ twist: 30 }, 200).move({ x: 0.7, y: 0.5 }, 200);
    expect(p.last.frame.state.hand!.bend).toBeCloseTo(50, 0);
    expect(p.last.frame.state.aiming.isOn).toBe(true);
  });

  it('ngón còn đang duỗi ra thì chưa', () => {
    expect(isAiming(dropped().aim({ down: 32 }, 600))).not.toContain(true);
  });

  it('vừa nhả cú bấm thì chờ thêm nửa giây, kẻo con trỏ trôi khỏi chỗ vừa bấm', () => {
    const p = pointing().to('pinch').hold(200).reset().to('point', FRAME_MS).aim(TILTED, FRAME_MS).hold(900);
    const [released, aimed] = [p.steps.find((s) => s.frame.touch === null)!, p.steps.find((s) => s.frame.state.aiming.isOn)!];
    expect(p.last.frame.state.hand!.bend).toBeCloseTo(50, 0);
    expect(aimed.t - released.t).toBeGreaterThanOrEqual(500);
  });

  it('còn đang giữ cú chạm thì chưa nhận, không thì vừa nhả ra con trỏ đã chạy ngay', () => {
    const { steps } = dropped().aim(TILTED, 100).hold(500);
    const before = steps[steps.findIndex((s) => s.frame.state.aiming.isOn) - 1]!.frame.state;
    const aimsWith = (contact: typeof before.contact) => stepGesture({ ...before, contact }, [swingIndex(shape('point'), { side: 0, ...TILTED })], before.t + FRAME_MS, ASPECT, 'right').state.aiming.isOn;
    expect(aimsWith(null)).toBe(true);
    expect(aimsWith({ finger: 1, touch: 'middle', since: before.t - 900, fistSince: null })).toBe(false);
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
