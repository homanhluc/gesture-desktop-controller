import { describe, expect, it } from 'vitest';
import { codesOf } from '../src/engines/device/keycodes';
import { actionSchema, GROUPS, isCloseApp, isRepeating, keysOf, PRESET_IDS, presetsIn } from '../src/shared/actions';
import { chordOf, isChord, KEYS, printChord } from '../src/shared/keys';

const press = (code: string, held: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}) => chordOf({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...held });

describe('[F1] việc gán cho cử chỉ riêng', () => {
  it('tổ hợp là vài phím bổ trợ khác nhau rồi đúng một phím thường', () => {
    for (const good of [['A'], ['Ctrl', 'C'], ['Ctrl', 'Alt', 'Shift', 'Meta', 'F12']]) expect(isChord(good), good.join()).toBe(true);
    for (const bad of [[], ['Ctrl'], ['A', 'B'], ['C', 'Ctrl'], ['Ctrl', 'Ctrl', 'C'], ['Hyper', 'C'], ['Ctrl', 'c']]) expect(isChord(bad), bad.join()).toBe(false);
  });

  it('bấm trên bàn phím thật thì đọc ra đúng tổ hợp, mới bấm phím bổ trợ thì chưa tính', () => {
    expect(press('KeyZ', { ctrlKey: true, shiftKey: true })).toEqual(['Ctrl', 'Shift', 'Z']);
    expect(press('ArrowLeft', { altKey: true })).toEqual(['Alt', 'Left']);
    expect(press('ControlLeft', { ctrlKey: true })).toBeNull();
    expect(press('Lang1')).toBeNull();
    expect(printChord(['Meta', 'Left'], 'linux')).toBe('Super+←');
    expect(printChord(['Meta', 'S'], 'darwin')).toBe('⌘ S');
  });

  it('mọi việc có sẵn đều bấm được trên hệ điều hành mà nó hiện ra', () => {
    for (const os of ['win32', 'linux', 'darwin'] as const) {
      const ids = GROUPS.flatMap((group) => presetsIn(group, os));
      expect(ids.length, os).toBeGreaterThan(15);
      for (const id of ids) {
        const keys = keysOf({ preset: id }, os)!;
        if (keys === 'native') continue;
        expect(isChord(keys), `${id} ${os}`).toBe(true);
        expect(codesOf(keys, (c) => (os === 'win32' ? c.vk : os === 'linux' ? c.keysym : c.mac)), `${id} ${os}`).toHaveLength(keys.length);
      }
    }
    expect(PRESET_IDS.every((id) => GROUPS.some((group) => presetsIn(group, 'linux').includes(id)))).toBe(true);
    expect(presetsIn('media', 'darwin')).toEqual([]);
  });

  it('phím nào cũng có mã cho Linux và Windows', () => {
    for (const key of KEYS) expect([codesOf([key], (c) => c.keysym), codesOf([key], (c) => c.vk)].flat(), key).toHaveLength(2);
  });

  it('tổ hợp tự gõ mà tắt cả ứng dụng thì cũng là đóng ứng dụng; đóng một tab hay phím khác thì không', () => {
    for (const keys of [['Alt', 'F4'], ['Ctrl', 'Q'], ['Ctrl', 'Shift', 'Q'], ['Meta', 'Q'], ['Shift', 'Ctrl', 'Q']]) expect(isCloseApp({ keys }), keys.join()).toBe(true);
    for (const keys of [['F4'], ['Alt', 'F5'], ['Ctrl', 'W'], ['Q'], ['Ctrl', 'C']]) expect(isCloseApp({ keys }), keys.join()).toBe(false);
    expect(PRESET_IDS.filter((preset) => isCloseApp({ preset }))).toEqual(['closeApp']);
  });

  it('chỉ âm lượng và cỡ chữ mới làm lại khi giữ, và file cài đặt sửa bậy không lọt qua', () => {
    expect(PRESET_IDS.filter((preset) => isRepeating({ preset }))).toEqual(['volumeUp', 'volumeDown', 'zoomIn', 'zoomOut']);
    for (const bad of [{ preset: 'format' }, { keys: ['Ctrl'] }, { keys: ['rm'] }, {}]) expect(actionSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
});
