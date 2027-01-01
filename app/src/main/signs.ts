import { NATIVE_JOBS, type BoundSign, type Job, type Jobs, type Rings, type Slot } from '../engines/session';
import { holdFor, isCloseApp, isRepeating, keysOf, type Action, type NativeId } from '../shared/actions';
import { isTooQuick, type Config, type Slots } from '../shared/config';
import { CLOSE_GRIP_MS, CLOSE_HOLD_MS, SWAPPABLE, type Posed, type Swappable } from '../shared/gestures';
import { MODES, type Mode } from '../shared/wheel';

/** Ô nào trống, hoặc là việc máy này không làm được, thì trong `rings` là null. */
export interface Bound { signs: readonly BoundSign[]; jobs: Jobs; rings: Rings }

const isNative = (id: string): id is NativeId => Object.hasOwn(NATIVE_JOBS, id);

/** Việc này làm thế nào trên máy này. Rỗng khi không có việc, hoặc máy này không làm được. */
function jobsOf(action: Action | null, os: string): readonly Job[] {
  if (!action) return [];
  if ('preset' in action && isNative(action.preset)) return NATIVE_JOBS[action.preset];
  const keys = keysOf(action, os);
  return keys && keys !== 'native' ? [{ type: 'keys', keys }] : [];
}

function slotOf(action: Action | null, os: string): Slot | null {
  const jobs = jobsOf(action, os);
  return action && jobs.length > 0 ? { jobs, holdMs: isCloseApp(action) ? CLOSE_GRIP_MS : 0, repeats: isRepeating(action) } : null;
}

/** Vòng chế độ có một ô cho mỗi chế độ, lấy ô nào thì mở vòng việc của chế độ đó. Chế độ không còn việc nào làm được trên máy này thì để trống ô. */
function ringsOf({ wheel, modes }: Pick<Config, 'wheel' | 'modes'>, os: string): Rings {
  const slotsOf = (actions: Slots) => actions.map((action) => slotOf(action, os));
  const entry = (mode: Mode): Slot | null => (slotsOf(modes[mode]).some(Boolean) ? { jobs: [{ type: 'wheel', ring: mode }], holdMs: 0, repeats: false } : null);
  return { quick: slotsOf(wheel), modes: MODES.map(entry), ...Object.fromEntries(MODES.map((mode) => [mode, slotsOf(modes[mode])])) };
}

/**
 * Cài đặt của người dùng thành lệnh của máy này. Thao tác có sẵn mà đã đổi thế tay thì thành một cử chỉ riêng, thế cũ không làm gì nữa.
 * Việc mà máy này không làm được thì bỏ qua, mẫu vẫn còn trong cài đặt.
 */
export function bind({ signs, gestures, ...wheels }: Pick<Config, 'signs' | 'gestures' | 'wheel' | 'modes'>, os: string): Bound {
  const posed = SWAPPABLE.flatMap((id) => { const { action, takes } = gestures[id]; return action && takes ? [{ id, action, takes }] : []; });
  const jobFor = (id: Swappable) => (gestures[id].takes || isTooQuick({ gestures }, id) ? [] : jobsOf(gestures[id].action, os));
  const jobs = { middle: jobFor('middle'), burst: jobFor('burst'), victory: jobFor('victory'), four: jobFor('four') };
  const holdOf = (id: Posed) => { const { action } = gestures[id]; return action && jobs[id].length > 0 ? holdFor(action, id) : null; };
  return {
    signs: [...posed, ...signs].flatMap(({ id, action, takes }) => {
      const commands = jobsOf(action, os);
      return commands.length > 0 ? [{ id, takes, commands, repeats: isRepeating(action), ...(isCloseApp(action) && { holdMs: CLOSE_HOLD_MS }) }] : [];
    }),
    jobs: { ...jobs, holds: { victory: holdOf('victory'), four: holdOf('four') } },
    rings: ringsOf(wheels, os),
  };
}
