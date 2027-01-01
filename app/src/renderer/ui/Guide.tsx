import { useState } from 'react';
import { actionName, ringOf } from '../../shared/actions';
import { isSwappable, SWAPPABLE, type Swappable } from '../../shared/gestures';
import type { Live } from '../../shared/ipc';
import { CurrentHand, type Pose } from './Hand';
import { Sampling } from './Signs';
import { useApp, useLive } from './store';
import { Swap, useHow } from './Swap';

const POSES: readonly Pose[] = ['move', 'index', 'middle', 'scroll', 'burst', 'victory', 'four', 'rest'];

/** Cú chạm ngón giữa, khác với thế tay người dùng đã đặt để thay nó. */
const TOUCH_MIDDLE = 'touchMiddle';
/** Tay đang làm việc của dòng nào. Vòng đang mở thì chỉ biết là vòng nào, vì thao tác mở nó đã xong từ trước. */
function doingIn({ touch, phase, sign, isAway, wheel }: Live): string | null {
  if (phase === 'paused') return null;
  if (sign) return sign;
  if (isAway) return 'rest';
  if (wheel) return wheel.ring === 'quick' ? 'quick' : 'modes';
  if (phase === 'scrolling') return 'scroll';
  if (touch) return touch === 'both' ? null : touch === 'middle' ? TOUCH_MIDDLE : touch;
  return phase === 'move' ? 'move' : phase === 'tracking' ? 'rest' : null;
}

interface ListProps { onPoint: (pose: Pose | null) => void; onSwap: (id: Swappable) => void }

/** Các việc làm được và cách nghỉ. Tay đang làm việc nào thì dòng đó sáng lên. */
function List({ onPoint, onSwap }: ListProps) {
  const { state: { config: { gestures, language }, platform }, t } = useApp();
  const how = useHow();
  const doing = useLive(doingIn, null);
  // Vòng đang mở thì sáng dòng đã mở nó. Chuột phải đã đổi sang thế khác thì chạm ngón giữa không còn là việc của dòng đó nữa.
  const opener = doing && SWAPPABLE.find((id) => ringOf(gestures[id].action) === doing);
  const lit = opener || (doing === TOUCH_MIDDLE ? (gestures.middle.takes ? null : 'middle') : doing);
  const jobName = (id: Swappable) => { const { action } = gestures[id]; return action ? actionName(action, language, platform.os) : t('swap.nothing'); };
  return (
    <ul className="guide" onPointerLeave={() => onPoint(null)}>
      {POSES.map((pose) => (
        <li key={pose} className={`${pose} ${pose === lit ? 'lit' : ''}`} onPointerEnter={() => onPoint(pose)}>
          <CurrentHand pose={pose} />
          <div>
            <h2>{isSwappable(pose) ? jobName(pose) : t(`guide.${pose}`)}</h2>
            {isSwappable(pose) && <button type="button" aria-label={t('swap.openFor', { job: jobName(pose) })} onClick={() => onSwap(pose)}>{t('swap.open')}</button>}
            <p>{isSwappable(pose) ? how(pose) : t(`guide.${pose}.how`)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Trang Cách dùng: danh sách thao tác, và chỗ đổi việc hay thế tay của những thao tác đổi được. */
export function Guide({ onPoint }: { onPoint: (pose: Pose | null) => void }) {
  const { state: { lesson } } = useApp();
  const [swapping, setSwapping] = useState<Swappable | null>(null);
  if (lesson?.type === 'sample') return <Sampling {...lesson} />;
  const open = (id: Swappable | null) => {
    setSwapping(id);
    onPoint(id);
  };
  return swapping ? <Swap id={swapping} onClose={() => open(null)} /> : <List onPoint={onPoint} onSwap={open} />;
}
