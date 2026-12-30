import { describe, expect, it } from 'vitest';
import { CALIBRATION_STEPS } from '../src/engines/pointer';
import { choices } from '../src/renderer/ui/assign';
import type { Action, Button } from '../src/shared/config';
import { describeAction } from '../src/shared/describe';
import { GESTURES, SWIPES, type Gesture } from '../src/shared/gestures';
import { translate } from '../src/shared/i18n';
import { ENGINES } from '../src/shared/ipc';
import { MEDIA_KEYS } from '../src/shared/keys';
import en from '../src/shared/locales/en.json';
import vi from '../src/shared/locales/vi.json';
import { POINTER_POINTS } from '../src/shared/points';

const SYSTEMS = ['linux', 'win32', 'darwin'] as const;
const BUTTONS: Button[] = ['left', 'right', 'middle'];
const ACTIONS: Action[] = [
  ...BUTTONS.flatMap((button): Action[] => [{ type: 'mouseHold', button }, { type: 'click', button, count: 1 }, { type: 'click', button, count: 2 }]),
  ...MEDIA_KEYS.map((key): Action => ({ type: 'media', key })),
  ...(['left', 'right', 'up', 'down', 'next'] as const).map((to): Action => ({ type: 'display', to })),
  { type: 'keys', keys: 'Ctrl+C' }, { type: 'keys', keys: 'Alt+Left' }, { type: 'switchApp' }, { type: 'togglePause' }, { type: 'scroll' },
];

describe('[U1] lời văn', () => {
  it('tiếng Việt và tiếng Anh có cùng bộ mã, không mã nào để trống', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(vi).sort());
    for (const [key, text] of [...Object.entries(vi), ...Object.entries(en)]) expect(text.trim(), key).not.toBe('');
  });

  it('chỗ điền giống nhau ở hai ngôn ngữ', () => {
    const slots = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const [key, text] of Object.entries(vi)) expect(slots((en as Record<string, string>)[key]!), key).toEqual(slots(text));
  });

  it('mọi cử chỉ và mọi thao tác đều có lời mô tả', () => {
    const mappings: { trigger: Gesture[]; action: Action }[] = [...ACTIONS.map((action) => ({ trigger: ['Victory' as Gesture], action })), ...SWIPES.map((swipe) => ({ trigger: [swipe as Gesture], action: { type: 'scroll' } as Action }))];
    for (const mapping of mappings) expect(vi, JSON.stringify(mapping)).toHaveProperty([describeAction(mapping, 'linux')[0]]);
    for (const gesture of [...GESTURES, 'Point']) expect(vi, gesture).toHaveProperty([`gesture.${gesture}`]);
  });

  it('mọi điểm dẫn, bước hiệu chỉnh, lời nhắc và engine đều có tên', () => {
    const keys = [
      ...POINTER_POINTS.flatMap((point) => [`point.${point}`, `point.short.${point}`]), ...ENGINES.map((name) => `engine.${name}`),
      ...[...CALIBRATION_STEPS, 'easy', 'noHand', 'tooClose', 'wrongWay', 'done', 'saved'].map((name) => `calibration.${name}`),
    ];
    for (const key of keys) expect(vi).toHaveProperty([key]);
  });

  it('mọi việc chọn được đều có tên riêng, không hai việc nào trùng tên trong danh sách', () => {
    for (const os of SYSTEMS) {
      const groups = choices(os);
      const names = groups.flatMap(([, actions]) => actions.map((action) => describeAction({ action, trigger: ['Victory'] }, os)));
      for (const [key] of names) expect(vi, os).toHaveProperty([key]);
      for (const language of ['vi', 'en'] as const) expect(new Set(names.map((name) => translate(language, ...name))).size, `${os} ${language}`).toBe(names.length);
      for (const [group] of groups) expect(vi).toHaveProperty([`choice.${group}`]);
    }
  });

  it('không còn lời nào của cử chỉ đã bỏ', () => {
    const named = Object.keys(vi).flatMap((key) => key.match(/^(?:gesture|how)\.(.+)$/)?.[1] ?? []);
    const known = ['Point', ...GESTURES, ...ACTIONS.map((a) => a.type)];
    expect(named.filter((name) => !known.includes(name))).toEqual([]);
  });

  it('phím hay dùng được gọi theo việc nó làm trên đúng hệ điều hành, phím khác thì hiện tên phím', () => {
    const of = (keys: string, os: (typeof SYSTEMS)[number]) => translate('vi', ...describeAction({ trigger: ['Finger_Pinky'], action: { type: 'keys', keys } }, os));
    expect(of('Alt+Left', 'linux')).toBe('Quay lại trang trước');
    expect(of('Super+Left', 'darwin')).toBe('Quay lại trang trước');
    expect(of('Alt+Left', 'darwin')).toBe('Phím Alt+Left');
    expect(of('Ctrl+Shift+K', 'win32')).toBe('Phím Ctrl+Shift+K');
  });
});
