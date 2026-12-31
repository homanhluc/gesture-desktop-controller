import { USUAL_JOBS, type BoundSign, type Command, type Jobs } from '../engines/session';
import { holdFor, isCloseApp, isRepeating, keysOf, type Action, type NativeId } from '../shared/actions';
import type { Config } from '../shared/config';
import { CLOSE_HOLD_MS, SWAPPABLE, type Swappable } from '../shared/gestures';

export interface Bound { signs: readonly BoundSign[]; jobs: Jobs }

const NATIVE: Readonly<Record<NativeId, readonly Command[]>> = { rightClick: USUAL_JOBS.middle, chooseApp: USUAL_JOBS.burst, closeApp: USUAL_JOBS.victory };
const isNative = (id: string): id is NativeId => Object.hasOwn(NATIVE, id);

/** Lệnh làm việc này trên máy này. Rỗng khi không có việc, hoặc máy này không làm được. */
function commandsOf(action: Action | null, os: string): readonly Command[] {
  if (!action) return [];
  if ('preset' in action && isNative(action.preset)) return NATIVE[action.preset];
  const keys = keysOf(action, os);
  return keys && keys !== 'native' ? [{ type: 'keys', keys }] : [];
}

/**
 * Cài đặt của người dùng thành lệnh của máy này. Thao tác có sẵn mà đã đổi thế tay thì thành một cử chỉ riêng, thế cũ không làm gì nữa.
 * Việc mà máy này không làm được thì bỏ qua, mẫu vẫn còn trong cài đặt.
 */
export function bind({ signs, gestures }: Pick<Config, 'signs' | 'gestures'>, os: string): Bound {
  const posed = SWAPPABLE.flatMap((id) => { const { action, takes } = gestures[id]; return action && takes ? [{ id, action, takes }] : []; });
  const jobFor = (id: Swappable) => (gestures[id].takes ? [] : commandsOf(gestures[id].action, os));
  const [victory, { action: victoryAction }] = [jobFor('victory'), gestures.victory];
  return {
    signs: [...posed, ...signs].flatMap(({ id, action, takes }) => {
      const commands = commandsOf(action, os);
      return commands.length > 0 ? [{ id, takes, commands, repeats: isRepeating(action), ...(isCloseApp(action) && { holdMs: CLOSE_HOLD_MS }) }] : [];
    }),
    jobs: { middle: jobFor('middle'), burst: jobFor('burst'), victory, hold: victoryAction && victory.length > 0 ? holdFor(victoryAction) : null },
  };
}
