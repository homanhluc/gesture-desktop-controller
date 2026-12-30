import { describe, expect, it } from 'vitest';
import { calibrationStatus, calibrationTargets, fitCalibration, initialDwell, stepDwell, type CalibrationSample } from '../src/core/calibration';
import { toDesktop } from '../src/core/cursor';
import { displayAt, type Display } from '../src/core/topology';
import { boundingBox, distance, type Point } from '../src/shared/geometry';
import { layout, LAYOUTS } from './displays';
import { random } from './player';

const PALM = { x: 0.146, y: 0.26 };
/** Người dùng giả định: ánh xạ thật từ tay sang desktop là một phép affine bất kỳ, cộng rung tay. */
const pointAt = (displays: readonly Display[], toHand: (u: number, v: number) => Point, noise = 0, seed = 5): CalibrationSample[] => {
  const next = random(seed);
  const xs = displays.flatMap((d) => [d.pixels.x, d.pixels.x + d.pixels.width]);
  const ys = displays.flatMap((d) => [d.pixels.y, d.pixels.y + d.pixels.height]);
  const [x, y, w, h] = [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
  return calibrationTargets(displays).map((target) => {
    const hand = toHand((target.x - x) / w, (target.y - y) / h);
    return { control: { x: hand.x + (next() - 0.5) * noise, y: hand.y + (next() - 0.5) * noise }, palm: PALM, target };
  });
};
const upright = (u: number, v: number) => ({ x: 0.45 + 0.35 * u, y: 0.15 + 0.35 * v });

describe('[C5] mục tiêu hiệu chỉnh', () => {
  it.each(Object.entries(LAYOUTS))('%s: năm điểm đều nằm trong một màn thật, không điểm nào rơi vào vùng trống', (_, displays) => {
    const targets = calibrationTargets(displays);
    expect(targets).toHaveLength(5);
    for (const t of targets) expect(displayAt(displays, t)).toBeDefined();
    expect(new Set(targets.map((t) => `${t.x},${t.y}`)).size).toBe(5);
  });
});

describe('[D3] tính hiệu chỉnh', () => {
  it.each([
    ['camera đặt thẳng', upright],
    ['camera đặt nghiêng 12 độ', (u: number, v: number) => ({ x: 0.5 + 0.34 * (u - 0.5) - 0.07 * (v - 0.5), y: 0.35 + 0.07 * (u - 0.5) + 0.33 * (v - 0.5) })],
    ['camera bị lật gương sẵn', (u: number, v: number) => ({ x: 0.8 - 0.35 * u, y: 0.15 + 0.35 * v })],
  ])('%s: chỉ vào đâu con trỏ tới đúng đó, dù tay có rung', (_, toHand) => {
    const displays = LAYOUTS['bố cục máy thật']!;
    const fit = fitCalibration(pointAt(displays, toHand, 0.006), displays);
    if (!fit.ok) throw new Error(fit.problem);
    for (const { control, target } of pointAt(displays, toHand)) expect(distance(toDesktop(control, 1, fit.matrix, boundingBox(displays.map((d) => d.pixels))), target)).toBeLessThan(60);
  });

  it('hệ số tương đối: đi một lòng bàn tay ứng đúng số pixel đo được', () => {
    const displays = layout('A 1920x1080+0+0 primary');
    const fit = fitCalibration(pointAt(displays, (u, v) => ({ x: 0.4 + u * PALM.x * 2, y: 0.2 + v * PALM.y * (2 * 1080) / 1920 })), displays);
    expect(fit.ok && fit.gain).toBeCloseTo(960, -1);
  });

  it('từ chối thay vì lưu kết quả vô nghĩa', () => {
    const displays = layout('A 1920x1080+0+0 primary');
    const good = pointAt(displays, upright);
    expect(fitCalibration(good.slice(0, 3), displays)).toEqual({ ok: false, problem: 'calibration.tooFew' });
    expect(fitCalibration(pointAt(displays, (u, v) => ({ x: 0.5 + 0.03 * u, y: 0.5 + 0.03 * v })), displays)).toEqual({ ok: false, problem: 'calibration.tooSmall' });
    expect(fitCalibration(pointAt(displays, (u) => ({ x: 0.3 + 0.4 * u, y: 0.3 + 0.4 * u })), displays)).toEqual({ ok: false, problem: 'calibration.tooSmall' });
    const shuffled = good.map((s, i) => ({ ...s, target: good[(i + 2) % good.length]!.target }));
    expect(fitCalibration(shuffled, displays)).toEqual({ ok: false, problem: 'calibration.inaccurate' });
  });
});

describe('[D3] giữ yên để ghi điểm', () => {
  const run = (path: (i: number) => Point | null, frames: number) => {
    let state = initialDwell();
    const samples: { i: number; control: Point }[] = [];
    for (let i = 0; i < frames; i++) {
      const control = path(i);
      const step = stepDwell(state, control && { control, palm: PALM }, 1000 + i * 33);
      state = step.state;
      if (step.sample) samples.push({ i, control: step.sample.control });
    }
    return samples;
  };

  it('giữ yên khoảng một giây ghi đúng một mẫu, đứng tiếp không ghi thêm', () => {
    const samples = run(() => ({ x: 0.5, y: 0.5 }), 120);
    expect(samples).toHaveLength(1);
    expect(samples[0]!.i * 33).toBeGreaterThanOrEqual(850);
  });
  it('tay còn đang di chuyển hoặc mất tay thì không ghi', () => {
    expect(run((i) => ({ x: 0.2 + i * 0.004, y: 0.5 }), 120)).toEqual([]);
    expect(run((i) => (i % 20 === 0 ? null : { x: 0.5, y: 0.5 }), 200)).toEqual([]);
  });
  it('sang mục tiêu kế tiếp thì ghi mẫu mới ở vị trí mới', () => {
    const samples = run((i) => ({ x: i < 60 ? 0.4 : 0.6, y: 0.5 }), 130);
    expect(samples.map((s) => s.control.x)).toEqual([0.4, 0.6]);
  });
});

describe('[C6] hiệu chỉnh cũ', () => {
  const saved = [{ scope: 'desktop', cameraId: 'cam', aspect: 1.78, layout: 'L1', matrix: [1, 0, 0, 0, 1, 0], gain: 900, error: 10, createdAt: '' }];
  it.each([['desktop', 'cam', 'L1', 'valid'], ['desktop', 'cam', 'L2', 'layoutChanged'], ['desktop', 'cam2', 'L1', 'cameraChanged'], ['DP-1', 'cam', 'L1', 'none']])('%s / %s / %s là %s', (scope, camera, now, status) => {
    expect(calibrationStatus(saved, scope, camera, now)).toBe(status);
  });
});
