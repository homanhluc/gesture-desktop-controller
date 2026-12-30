import { findConflicts, type Action, type Mapping } from '../../shared/config';
import { createMapping } from '../../shared/defaults';
import { namedKeys } from '../../shared/describe';
import type { Gesture } from '../../shared/gestures';
import type { PlatformInfo } from '../../shared/ipc';
import { MEDIA_KEYS, parseKeys } from '../../shared/keys';

export const PAUSE: Action = { type: 'togglePause' };

/** Những việc chọn được cho một cử chỉ, theo nhóm. Phím hay dùng có sẵn, để gán được mà không phải với tới bàn phím. */
export function choices(os: PlatformInfo['os']): (readonly [group: string, actions: readonly Action[]])[] {
  const keys = Object.keys(namedKeys(os)).map((combo): Action => ({ type: 'keys', keys: combo }));
  const BROWSING = 4;
  return [
    ['mouse', [{ type: 'mouseHold', button: 'left' }, { type: 'click', button: 'right', count: 1 }, { type: 'click', button: 'left', count: 2 }, { type: 'click', button: 'middle', count: 1 }]],
    ['page', [{ type: 'scroll' }, { type: 'switchApp' }, ...keys.slice(0, BROWSING)]],
    ['keys', keys.slice(BROWSING)],
    ['media', MEDIA_KEYS.map((key): Action => ({ type: 'media', key }))],
    ['display', (['left', 'right', 'up', 'down', 'next'] as const).map((to): Action => ({ type: 'display', to }))],
  ];
}

const isSame = (a: readonly Gesture[], b: readonly Gesture[]) => a.join() === b.join();

/** Việc đang gán cho đúng cử chỉ hoặc chuỗi đó, kể cả khi đang tắt. */
export function mappingOf(mappings: readonly Mapping[], trigger: readonly Gesture[]): Mapping | undefined {
  const same = mappings.filter((m) => isSame(m.trigger, trigger));
  return same.find((m) => m.enabled) ?? same[0];
}

/** Gán việc khác cho một cử chỉ. null là không làm gì. Mapping đang có thì giữ nguyên id. */
export function assign(mappings: readonly Mapping[], trigger: readonly Gesture[], action: Action | null): Mapping[] {
  const current = mappingOf(mappings, trigger);
  if (!action) return mappings.map((m) => (m === current ? { ...m, enabled: false } : m));
  const next = createMapping(current?.id ?? trigger.join('+'), [...trigger], action);
  return current ? mappings.map((m) => (m === current ? next : m)) : [...mappings, next];
}

export const canAssign = (mappings: readonly Mapping[], trigger: readonly Gesture[], action: Action): boolean => findConflicts(assign(mappings, trigger, action)).length === 0;

/** Việc hợp với mọi loại cử chỉ, nên còn xung đột thì chỉ có thể do cử chỉ đó đang vướng chỗ khác. */
const ANYWHERE: Action = { type: 'media', key: 'mute' };

/** Chuỗi hoặc cử chỉ riêng đang giữ chỗ, làm cử chỉ này chưa gán được việc nào. */
export function blockerOf(mappings: readonly Mapping[], trigger: readonly Gesture[]): Mapping | undefined {
  const next = assign(mappings, trigger, ANYWHERE);
  const ids = findConflicts(next).flatMap((conflict) => conflict.ids);
  return next.find((m) => ids.includes(m.id) && !isSame(m.trigger, trigger));
}

const KEY_NAMES: Record<string, string> = { ' ': 'Space', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down' };
type Press = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey'>;

/** Tổ hợp vừa bấm, viết theo tên phím trong cấu hình. null khi mới giữ phím bổ trợ, hoặc là phím app không gửi được. */
export function comboOf({ key, code, ctrlKey, shiftKey, altKey, metaKey }: Press): string | null {
  // Shift+1 cho ra "!", bộ gõ tiếng Việt cho ra "Process": lúc đó tên phím nằm ở mã phím.
  const name = /^[a-z]$/i.test(key) ? key.toUpperCase() : (/^(?:Key|Digit)(.)$/.exec(code)?.[1] ?? KEY_NAMES[key] ?? key);
  const combo = [ctrlKey && 'Ctrl', shiftKey && 'Shift', altKey && 'Alt', metaKey && 'Super', name].filter(Boolean).join('+');
  return parseKeys(combo) ? combo : null;
}
