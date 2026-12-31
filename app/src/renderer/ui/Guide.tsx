import { useState } from 'react';
import { actionName } from '../../shared/actions';
import { isSwappable, type Swappable } from '../../shared/gestures';
import { CurrentHand, type Pose } from './Hand';
import { Sampling } from './Signs';
import { useApp, useLive } from './store';
import { Swap, useHow } from './Swap';

const POSES: readonly Pose[] = ['move', 'index', 'middle', 'scroll', 'burst', 'victory', 'rest'];

interface ListProps { onPoint: (pose: Pose | null) => void; onSwap: (id: Swappable) => void }

/** Các việc làm được và cách nghỉ. Tay đang làm việc nào thì dòng đó sáng lên. */
function List({ onPoint, onSwap }: ListProps) {
  const { state: { config: { gestures, language }, platform }, t } = useApp();
  const how = useHow();
  const own = useLive((live) => live.sign, null);
  const doing = useLive<Pose | null>(({ touch, phase, sign, isAway }) => (phase === 'paused' || sign ? null : isAway ? 'rest' : phase === 'scrolling' ? 'scroll' : phase === 'closing' ? 'victory' : touch === 'both' ? null : (touch ?? (phase === 'move' ? 'move' : phase === 'tracking' ? 'rest' : null))), null);
  // Đã đổi sang thế khác thì thế cũ không còn là việc của dòng này nữa.
  const lit = own ?? (isSwappable(doing) && gestures[doing].takes ? null : doing);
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
