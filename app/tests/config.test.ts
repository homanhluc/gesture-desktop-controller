import { describe, expect, it } from 'vitest';
import { CONFIG_VERSION, configSchema, defaultConfig, isUsableRange, SPEED, type Range } from '../src/shared/config';

const RANGE: Range = { right: { x: 1.4, y: 0.1 }, down: { x: -0.1, y: 0.8 }, rest: { x: 0.5, y: 0.6 } };
const parse = (change: object) => configSchema.safeParse({ ...defaultConfig(), ...change });

describe('[D1] cấu hình bản 6', () => {
  it('mặc định: tiếng Việt, tay phải, tốc độ 1, màn chính, camera mặc định, hiện ba chấm, chưa đo tầm tay', () => {
    expect(defaultConfig()).toEqual({ version: CONFIG_VERSION, language: 'vi', hand: 'right', speed: 1, displayId: null, cameraId: null, quality: 'low', showHud: true, range: null, signs: [] });
    expect(configSchema.parse({ version: CONFIG_VERSION })).toEqual(defaultConfig());
  });

  it('nhận giá trị ở hai đầu, chặn giá trị ngoài khoảng và bản khác', () => {
    for (const speed of [SPEED.min, SPEED.max]) expect(parse({ speed }).success, `${speed}`).toBe(true);
    for (const bad of [{ speed: SPEED.min - 0.1 }, { speed: SPEED.max + 0.1 }, { hand: 'any' }, { language: 'fr' }, { displayId: 'x'.repeat(201) }, { cameraId: 3 }, { quality: 'max' }, { showHud: 'no' }, { version: CONFIG_VERSION - 1 }]) {
      expect(parse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it('tầm tay quá hẹp, ngược chiều hoặc hai trục trùng hướng đều không lưu được', () => {
    expect(parse({ range: RANGE }).success).toBe(true);
    for (const change of [{ right: { x: 0.1, y: 0 } }, { right: { x: -2, y: 0 } }, { down: { x: 0, y: -1.4 } }, { down: { x: 2, y: 0.3 } }]) {
      const range = { ...RANGE, ...change };
      expect(isUsableRange(range), JSON.stringify(change)).toBe(false);
      expect(parse({ range }).success, JSON.stringify(change)).toBe(false);
    }
    expect(parse({ range: { ...RANGE, rest: { x: 2, y: 0 } } }).success).toBe(false);
  });
});
