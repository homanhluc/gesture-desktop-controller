import { describe, expect, it } from 'vitest';
import { activeProfile, calibrationFor, configSchema, findConflicts, LIMITS, type Action, type Calibration, type Config, type Mapping } from '../src/shared/config';
import { createDefaultConfig, createMapping } from '../src/shared/defaults';
import { FINGERS, type Gesture } from '../src/shared/gestures';
import { POINTER_POINTS } from '../src/shared/points';

const SCROLL: Action = { type: 'scroll' };
const LEFT: Action = { type: 'mouseHold', button: 'left' };
const SWITCH: Action = { type: 'switchApp' };
const RIGHT_CLICK: Action = { type: 'click', button: 'right', count: 1 };
const MUTE: Action = { type: 'media', key: 'mute' };
const map = (id: string, trigger: Gesture | Gesture[], action: Action, overrides: Partial<Mapping> = {}) => createMapping(id, [trigger].flat(), action, overrides);
const codes = (...mappings: Mapping[]) => findConflicts(mappings).map((c) => c.code);

describe('[M2] xung đột giữa các cử chỉ', () => {
  it('bộ mặc định của mọi chế độ hợp lệ và không xung đột', () => {
    const parsed = configSchema.safeParse(createDefaultConfig('linux'));
    expect(parsed.error?.issues ?? []).toEqual([]);
    for (const profile of parsed.data!.profiles) expect(findConflicts(profile.mappings), profile.name).toEqual([]);
  });

  it('hai thao tác cùng một cử chỉ thì bị chặn, trừ khi một cái đang tắt', () => {
    const [a, b] = [map('a', 'Finger_Index', LEFT), map('b', 'Finger_Index', RIGHT_CLICK)];
    expect(findConflicts([a, b])).toEqual([{ code: 'mapping.duplicate', ids: ['a', 'b'] }]);
    expect(codes(a, { ...b, enabled: false })).toEqual([]);
  });

  it('mỗi ngón chạm ngón cái là một cử chỉ riêng, không vướng nhau và không vướng thế hai ngón', () => {
    expect(codes(...FINGERS.map((touch, i) => map(String(i), touch, MUTE)), map('v', 'Victory', RIGHT_CLICK))).toEqual([]);
    expect(codes(map('a', 'Finger_Ring', SWITCH), map('b', 'Finger_Ring', MUTE))).toEqual(['mapping.duplicate']);
  });

  it('giữ chuột và đổi ứng dụng cần lúc nhả, nên không gán cho vuốt hay chuỗi cử chỉ; cuộn thì vuốt được', () => {
    for (const action of [LEFT, SWITCH, SCROLL]) {
      for (const trigger of [...FINGERS, 'Victory'] as const) expect(codes(map('m', trigger, action)), `${action.type} ${trigger}`).toEqual([]);
      expect(codes(map('m', ['Closed_Fist', 'Finger_Index'], action)), action.type).toEqual(['mapping.needsEnd']);
    }
    for (const action of [LEFT, SWITCH]) expect(codes(map('m', 'Swipe_Left', action)), action.type).toEqual(['mapping.needsEnd']);
  });

  it('vuốt thì cuộn được, vì một cú vuốt cuộn đúng một đoạn', () => {
    for (const swipe of ['Swipe_Up', 'Swipe_Down', 'Swipe_Left', 'Swipe_Right'] as const) expect(codes(map('flick', swipe, SCROLL)), swipe).toEqual([]);
  });

  it('cử chỉ vừa dùng riêng vừa nằm trong chuỗi, và hai chuỗi chồng lên nhau, đều bị chặn', () => {
    expect(codes(map('fist', 'Closed_Fist', MUTE), map('undo', ['Closed_Fist', 'Swipe_Left'], RIGHT_CLICK))).toEqual(['mapping.usedInSequence']);
    expect(codes(map('a', ['Closed_Fist', 'Swipe_Left'], MUTE), map('b', ['Closed_Fist', 'Swipe_Left', 'Swipe_Right'], RIGHT_CLICK))).toEqual(['mapping.sequenceOverlap']);
  });

  it('chạm ngón được phép giữ rất ngắn, còn thế tay thì không', () => {
    for (const touch of FINGERS) expect(codes(map('t', touch, MUTE, { holdMs: LIMITS.pinchHoldMs.min })), touch).toEqual([]);
  });

  it('thế tay giữ quá ngắn, hoặc tạm dừng quá nhanh, đều bị chặn vì dễ kích hoạt nhầm', () => {
    expect(codes(map('v', 'Victory', MUTE, { holdMs: 100 }))).toEqual(['mapping.holdTooShort']);
    expect(codes(map('p', 'Open_Palm', { type: 'togglePause' }, { holdMs: 500 }))).toEqual(['mapping.pauseTooShort']);
  });
});

describe('điểm dẫn con trỏ và tầm tay', () => {
  const REACH: Calibration = { point: 'thumb', right: { x: 2, y: 0.1 }, down: { x: -0.1, y: 1.4 }, rest: { x: 0.5, y: 0.6 }, createdAt: '2026-12-30T12:21:08.481Z' };
  const parse = (change: object) => configSchema.safeParse({ ...createDefaultConfig('linux'), ...change });
  const follow = (point: string) => parse({ profiles: createDefaultConfig('linux').profiles.map((p) => ({ ...p, pointer: { ...p.pointer, point } })) });

  it('mặc định theo tâm bàn tay, và chọn được cả bảy điểm', () => {
    expect(activeProfile(parse({}).data!).pointer.point).toBe('palm');
    for (const point of POINTER_POINTS) expect(follow(point).success, point).toBe(true);
    expect(follow('elbow').success).toBe(false);
  });

  it('mỗi điểm có tầm tay riêng, điểm chưa đo thì không có', () => {
    const config: Config = parse({ calibrations: [REACH, { ...REACH, point: 'palm', right: { x: 1, y: 0 } }] }).data!;
    expect(calibrationFor(config, 'thumb')).toEqual(REACH);
    expect(calibrationFor(config, 'palm')?.right.x).toBe(1);
    expect(calibrationFor(config, 'index')).toBeNull();
  });

  it('tầm tay quá hẹp, ngược chiều hoặc hai trục trùng hướng đều không lưu được', () => {
    for (const bad of [{ right: { x: 0.1, y: 0 } }, { right: { x: -2, y: 0 } }, { down: { x: 0, y: -1.4 } }, { down: { x: 2, y: 0.3 } }]) {
      expect(parse({ calibrations: [{ ...REACH, ...bad }] }).success, JSON.stringify(bad)).toBe(false);
    }
  });
});
