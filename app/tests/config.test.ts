import { describe, expect, it } from 'vitest';
import { CONFIG_VERSION, configSchema, defaultConfig, isUsableRange, SPEED, USUAL, USUAL_MODES, USUAL_WHEEL, type Range } from '../src/shared/config';
import { MODES, WHEEL_SLOTS } from '../src/shared/wheel';

const RANGE: Range = { right: { x: 1.4, y: 0.1 }, down: { x: -0.1, y: 0.8 }, rest: { x: 0.5, y: 0.6 } };
const GESTURES = { middle: { action: USUAL.middle, takes: null }, burst: { action: USUAL.burst, takes: null }, victory: { action: USUAL.victory, takes: null }, four: { action: USUAL.four, takes: null } };
const parse = (change: object) => configSchema.safeParse({ ...defaultConfig(), ...change });

describe('[D1] cấu hình', () => {
  it('mặc định: tiếng Việt, tay phải, tốc độ 1, màn chính, camera mặc định, hiện dấu cạnh con trỏ, chưa chọn kính lúp, chưa tự động focus, chưa đo tầm tay, vòng nào cũng có đủ sáu việc khác nhau', () => {
    expect(defaultConfig()).toEqual({ version: CONFIG_VERSION, language: 'vi', hand: 'right', speed: 1, displayId: null, cameraId: null, quality: 'low', showHud: true, lens: null, autoFocus: false, range: null, postures: [], signs: [], gestures: GESTURES, wheel: USUAL_WHEEL, modes: USUAL_MODES });
    for (const slots of [USUAL_WHEEL, ...MODES.map((mode) => USUAL_MODES[mode])]) expect(new Set(slots.map((action) => JSON.stringify(action))).size).toBe(WHEEL_SLOTS);
    expect(configSchema.parse({ version: CONFIG_VERSION })).toEqual(defaultConfig());
  });

  it('thao tác nào chưa đổi thì giữ việc ban đầu; không làm gì là một lựa chọn khác với chưa đổi', () => {
    const { gestures } = configSchema.parse({ version: CONFIG_VERSION, gestures: { victory: { action: null }, burst: { action: { preset: 'copy' } } } });
    expect(gestures).toEqual({ ...GESTURES, victory: { action: null, takes: null }, burst: { action: { preset: 'copy' }, takes: null } });
    for (const bad of [{ victory: { action: { preset: 'format' } } }, { middle: { takes: [] } }, { middle: { takes: [[1, 2]] } }, { burst: 'copy' }]) expect(parse({ gestures: bad }).success, JSON.stringify(bad)).toBe(false);
  });

  it('vòng chọn nhanh: đổi ô nào cũng được, để trống cũng được, nhưng luôn đúng sáu ô', () => {
    const wheel = [{ preset: 'save' as const }, null, { keys: ['Ctrl', 'K'] as const }, ...USUAL_WHEEL.slice(3)];
    expect(configSchema.parse({ version: CONFIG_VERSION, wheel }).wheel).toEqual(wheel);
    for (const bad of [[], USUAL_WHEEL.slice(1), [...USUAL_WHEEL, null], [{ preset: 'format' }, ...USUAL_WHEEL.slice(1)], 'copy']) {
      expect(parse({ wheel: bad }).success, JSON.stringify(bad)).toBe(false);
      expect(parse({ modes: { ...USUAL_MODES, media: bad } }).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it('chế độ nào chưa sửa thì giữ sáu việc ban đầu', () => {
    const media = [{ preset: 'mute' as const }, null, null, null, null, null];
    expect(configSchema.parse({ version: CONFIG_VERSION, modes: { media } }).modes).toEqual({ ...USUAL_MODES, media });
  });

  it('nhận giá trị ở hai đầu, chặn giá trị ngoài khoảng và bản khác', () => {
    for (const speed of [SPEED.min, SPEED.max]) expect(parse({ speed }).success, `${speed}`).toBe(true);
    for (const bad of [{ speed: SPEED.min - 0.1 }, { speed: SPEED.max + 0.1 }, { hand: 'any' }, { language: 'fr' }, { displayId: 'x'.repeat(201) }, { cameraId: 3 }, { quality: 'max' }, { showHud: 'no' }, { lens: 1 }, { autoFocus: 'yes' }, { version: CONFIG_VERSION - 1 }]) {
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
