import { describe, expect, it } from 'vitest';
import { assign, blockerOf, canAssign, choices, comboOf, mappingOf } from '../src/renderer/ui/assign';
import { findConflicts, type Action, type Mapping } from '../src/shared/config';
import { createMapping, createProfiles } from '../src/shared/defaults';
import { describeAction } from '../src/shared/describe';
import { GESTURES, POSES, SWIPES, FINGERS, type Gesture } from '../src/shared/gestures';
import { parseKeys } from '../src/shared/keys';

const profile = (id: string): Mapping[] => createProfiles('linux').find((p) => p.id === id)!.mappings;
const ACTIONS = choices('linux').flatMap(([, actions]) => actions);
const nameOf = (action: Action, trigger: Gesture[] = ['Finger_Index']) => describeAction({ action, trigger }, 'linux')[0];
const offered = (mappings: Mapping[], trigger: Gesture[]) => ACTIONS.filter((a) => canAssign(mappings, trigger, a)).map((action) => nameOf(action));
const MUTE: Action = { type: 'media', key: 'mute' };

describe('gán việc cho cử chỉ', () => {
  it('đổi việc thì giữ id và lấy thông số hợp với việc mới', () => {
    const before = profile('airMouse');
    const after = assign(before, ['Open_Palm'], MUTE);
    expect(mappingOf(after, ['Open_Palm'])).toEqual(createMapping('pause', ['Open_Palm'], MUTE));
    expect(after.filter((m) => m.id !== 'pause')).toEqual(before.filter((m) => m.id !== 'pause'));
    expect(after.map((m) => m.id)).toEqual(before.map((m) => m.id));
  });

  it('cử chỉ chưa có việc thì thêm mapping mới, bật lại cử chỉ đang tắt thì dùng lại mapping cũ', () => {
    const added = assign(profile('airMouse'), ['ILoveYou'], MUTE);
    expect(added.at(-1)).toEqual(createMapping('ILoveYou', ['ILoveYou'], MUTE));
    const enabled = assign(profile('airMouse'), ['Thumb_Up'], MUTE);
    expect(enabled.filter((m) => m.trigger.includes('Thumb_Up'))).toEqual([createMapping('double', ['Thumb_Up'], MUTE)]);
  });

  it('không làm gì thì chỉ tắt đi; cử chỉ vốn chưa có việc thì không đổi gì', () => {
    const before = profile('airMouse');
    expect(mappingOf(assign(before, ['Finger_Index'], null), ['Finger_Index'])).toEqual({ ...mappingOf(before, ['Finger_Index'])!, enabled: false });
    expect(assign(before, ['ILoveYou'], null)).toEqual(before);
  });

  it('mọi việc được đưa ra đều lưu được, ở mọi chế độ và mọi cử chỉ', () => {
    for (const { id, mappings } of createProfiles('linux')) {
      for (const gesture of GESTURES) {
        for (const action of ACTIONS.filter((a) => canAssign(mappings, [gesture], a))) expect(findConflicts(assign(mappings, [gesture], action)), `${id} ${gesture} ${action.type}`).toEqual([]);
      }
    }
  });

  it('chạm ngón và thế tay gán được mọi việc, còn vuốt thì không giữ chuột hay đổi ứng dụng được', () => {
    for (const gesture of [...FINGERS, ...POSES]) expect(offered(profile('airMouse'), [gesture]), gesture).toHaveLength(ACTIONS.length);
    for (const swipe of SWIPES) expect(offered(profile('airMouse'), [swipe]), swipe).toEqual(ACTIONS.map((a) => nameOf(a)).filter((name) => name !== 'do.mouseHold.left' && name !== 'do.switchApp'));
  });

  it('cử chỉ đang nằm trong một chuỗi thì chưa gán riêng được, và chỉ ra đúng chuỗi đó; tắt chuỗi là gán được', () => {
    const custom = profile('custom');
    for (const gesture of ['Closed_Fist', 'Swipe_Left'] as const) {
      expect(offered(custom, [gesture]), gesture).toEqual([]);
      expect(blockerOf(custom, [gesture])?.id, gesture).toBe('sequence');
      expect(blockerOf(assign(custom, ['Closed_Fist', 'Swipe_Left'], null), [gesture]), gesture).toBeUndefined();
    }
    expect(blockerOf(custom, ['ILoveYou'])).toBeUndefined();
  });

  it('ngược lại, bật lại chuỗi khi cử chỉ trong đó đã có việc riêng thì cũng chỉ ra cử chỉ ấy', () => {
    const off = assign(profile('custom'), ['Closed_Fist', 'Swipe_Left'], null);
    const busy = assign(off, ['Closed_Fist'], MUTE);
    expect(blockerOf(busy, ['Closed_Fist', 'Swipe_Left'])?.trigger).toEqual(['Closed_Fist']);
  });

  it('mỗi việc trong ô chọn có một tên riêng, và phím nào cũng gửi được, trên cả ba hệ điều hành', () => {
    for (const os of ['linux', 'darwin', 'win32'] as const) {
      const actions = choices(os).flatMap(([, all]) => all);
      expect(new Set(actions.map((action) => describeAction({ action, trigger: ['Finger_Index'] }, os)[0])).size, os).toBe(actions.length);
      for (const action of actions) if (action.type === 'keys') expect(parseKeys(action.keys), action.keys).not.toBeNull();
    }
    expect(choices('darwin').flatMap(([, all]) => all)).toContainEqual({ type: 'keys', keys: 'Super+Left' });
  });
});

describe('ghi phím tắt', () => {
  const press = (key: string, code: string, ...held: ('ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey')[]) =>
    comboOf({ key, code, ctrlKey: held.includes('ctrlKey'), shiftKey: held.includes('shiftKey'), altKey: held.includes('altKey'), metaKey: held.includes('metaKey') });

  it.each([
    ['Ctrl+T', press('t', 'KeyT', 'ctrlKey')], ['Ctrl+Shift+T', press('T', 'KeyT', 'ctrlKey', 'shiftKey')], ['Shift+1', press('!', 'Digit1', 'shiftKey')],
    ['Alt+Left', press('ArrowLeft', 'ArrowLeft', 'altKey')], ['Space', press(' ', 'Space')], ['Escape', press('Escape', 'Escape')], ['F5', press('F5', 'F5')],
    ['Super+L', press('l', 'KeyL', 'metaKey')], ['1', press('1', 'Numpad1')],
    // Bàn phím Pháp: phím ở chỗ Q gõ ra A. Bộ gõ tiếng Việt: chỉ còn mã phím.
    ['Ctrl+A', press('a', 'KeyQ', 'ctrlKey')], ['Ctrl+W', press('Process', 'KeyW', 'ctrlKey')], ['Alt+Q', press('œ', 'KeyQ', 'altKey')],
  ])('%s', (expected, combo) => expect(combo).toBe(expected));

  it('mới giữ phím bổ trợ, hoặc phím app không gửi được, thì chưa ghi', () => {
    expect(press('Control', 'ControlLeft', 'ctrlKey')).toBeNull();
    expect(press('Shift', 'ShiftLeft', 'ctrlKey', 'shiftKey')).toBeNull();
    expect(press('[', 'BracketLeft', 'ctrlKey')).toBeNull();
    expect(press('AudioVolumeUp', 'AudioVolumeUp')).toBeNull();
  });
});
