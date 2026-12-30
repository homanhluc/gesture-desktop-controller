import { describe, expect, it } from 'vitest';
import { configSchema, findConflicts, type Action, type Mapping } from '../src/shared/config';
import { createDefaultConfig, createMapping } from '../src/shared/defaults';
import { TAP, type Gesture } from '../src/shared/gestures';

const SCROLL: Action = { type: 'scroll' };
const LEFT: Action = { type: 'mouseHold', button: 'left' };
const RIGHT_CLICK: Action = { type: 'click', button: 'right', count: 1 };
const MUTE: Action = { type: 'media', key: 'mute' };
const map = (id: string, trigger: Gesture | Gesture[], action: Action, overrides: Partial<Mapping> = {}) => createMapping(id, [trigger].flat(), action, overrides);
const codes = (...mappings: Mapping[]) => findConflicts(mappings).map((c) => c.code);

describe('[M2] xung đột giữa các cử chỉ', () => {
  it('bộ mặc định của mọi chế độ hợp lệ và không xung đột', () => {
    const parsed = configSchema.safeParse(createDefaultConfig());
    expect(parsed.error?.issues ?? []).toEqual([]);
    for (const profile of parsed.data!.profiles) expect(findConflicts(profile.mappings), profile.name).toEqual([]);
  });

  it('hai thao tác cùng một cử chỉ thì bị chặn, trừ khi một cái đang tắt', () => {
    const [a, b] = [map('a', 'Pinch', LEFT), map('b', 'Pinch', RIGHT_CLICK)];
    expect(findConflicts([a, b])).toEqual([{ code: 'mapping.duplicate', ids: ['a', 'b'] }]);
    expect(codes(a, { ...b, enabled: false })).toEqual([]);
  });

  it('chạm hai ngón đi được cùng cuộn hai ngón, vì chưa đưa tay thì chưa cuộn', () => {
    expect(codes(map('tap', TAP, RIGHT_CLICK), map('scroll', 'Victory', SCROLL))).toEqual([]);
  });

  it('chạm hai ngón lẫn với việc khác gán cho giơ hai ngón, trừ khi phải giữ lâu hơn hẳn một cú chạm', () => {
    const tap = map('tap', TAP, RIGHT_CLICK);
    expect(codes(tap, map('v', 'Victory', MUTE, { holdMs: 400 }))).toEqual(['mapping.tapOverlap']);
    expect(codes(tap, map('v', 'Victory', MUTE, { holdMs: 1000 }))).toEqual([]);
  });

  it('giữ chuột và cuộn hai ngón cần lúc nhả, nên không gán cho chạm, vuốt hay chuỗi cử chỉ', () => {
    for (const trigger of [TAP, 'Swipe_Left', ['Closed_Fist', 'Pinch']] as (Gesture | Gesture[])[]) expect(codes(map('hold', trigger, LEFT)), String(trigger)).toEqual(['mapping.needsEnd']);
    for (const trigger of [TAP, ['Closed_Fist', 'Victory']] as (Gesture | Gesture[])[]) expect(codes(map('scroll', trigger, SCROLL)), String(trigger)).toEqual(['mapping.needsEnd']);
  });

  it('vuốt thì cuộn được, vì một cú vuốt cuộn đúng một đoạn', () => {
    for (const swipe of ['Swipe_Up', 'Swipe_Down', 'Swipe_Left', 'Swipe_Right'] as const) expect(codes(map('flick', swipe, SCROLL)), swipe).toEqual([]);
  });

  it('cử chỉ vừa dùng riêng vừa nằm trong chuỗi, và hai chuỗi chồng lên nhau, đều bị chặn', () => {
    expect(codes(map('fist', 'Closed_Fist', MUTE), map('undo', ['Closed_Fist', 'Swipe_Left'], RIGHT_CLICK))).toEqual(['mapping.usedInSequence']);
    expect(codes(map('a', ['Closed_Fist', 'Swipe_Left'], MUTE), map('b', ['Closed_Fist', 'Swipe_Left', 'Swipe_Right'], RIGHT_CLICK))).toEqual(['mapping.sequenceOverlap']);
  });

  it('thế tay giữ quá ngắn, hoặc tạm dừng quá nhanh, đều bị chặn vì dễ kích hoạt nhầm', () => {
    expect(codes(map('v', 'Victory', MUTE, { holdMs: 100 }))).toEqual(['mapping.holdTooShort']);
    expect(codes(map('p', 'Open_Palm', { type: 'togglePause' }, { holdMs: 500 }))).toEqual(['mapping.pauseTooShort']);
  });
});
