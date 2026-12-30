import { describe, expect, it } from 'vitest';
import type { Action, Button } from '../src/shared/config';
import { describeAction } from '../src/shared/describe';
import { GESTURES, SWIPES, type Gesture } from '../src/shared/gestures';
import { MEDIA_KEYS } from '../src/shared/keys';
import en from '../src/shared/locales/en.json';
import vi from '../src/shared/locales/vi.json';

const BUTTONS: Button[] = ['left', 'right', 'middle'];
const ACTIONS: Action[] = [
  ...BUTTONS.flatMap((button): Action[] => [{ type: 'mouseHold', button }, { type: 'click', button, count: 1 }, { type: 'click', button, count: 2 }]),
  ...MEDIA_KEYS.map((key): Action => ({ type: 'media', key })),
  ...(['left', 'right', 'up', 'down', 'next'] as const).map((to): Action => ({ type: 'display', to })),
  { type: 'keys', keys: 'Ctrl+C' }, { type: 'togglePause' }, { type: 'scroll' },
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
    for (const mapping of mappings) expect(vi, JSON.stringify(mapping)).toHaveProperty([describeAction(mapping)[0]]);
    for (const gesture of [...GESTURES, 'Point']) expect(vi, gesture).toHaveProperty([`gesture.${gesture}`]);
  });
});
