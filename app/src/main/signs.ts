import type { BoundSign } from '../engines/session';
import { isRepeating, keysOf } from '../shared/actions';
import type { Config } from '../shared/config';

/** Mẫu cử chỉ kèm phím của máy này. Việc mà máy này không làm được thì bỏ qua, mẫu vẫn còn trong cài đặt. */
export const bindSigns = (signs: Config['signs'], os: string): BoundSign[] => signs.flatMap(({ id, action, takes }) => {
  const keys = keysOf(action, os);
  return keys ? [{ id, takes, keys, repeats: isRepeating(action) }] : [];
});
