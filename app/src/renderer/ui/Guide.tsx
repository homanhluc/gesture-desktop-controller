import { CLOSE_HOLD_MS } from '../../shared/gestures';
import { Hand, type Pose } from './Hand';
import { useApp, useLive } from './store';

const POSES: readonly Pose[] = ['move', 'index', 'middle', 'scroll', 'burst', 'victory', 'rest'];

/** Các việc làm được và cách nghỉ. Tay đang làm việc nào thì dòng đó sáng lên. */
export function Guide({ onPoint }: { onPoint: (pose: Pose | null) => void }) {
  const { state: { platform }, t } = useApp();
  const doing = useLive<Pose | null>(({ touch, phase, sign, isAway }) => (phase === 'paused' || sign ? null : isAway ? 'rest' : phase === 'scrolling' ? 'scroll' : phase === 'closing' ? 'victory' : touch === 'both' ? null : (touch ?? (phase === 'move' ? 'move' : phase === 'tracking' ? 'rest' : null))), null);
  return (
    <ul className="guide" onPointerLeave={() => onPoint(null)}>
      {POSES.map((pose) => (
        <li key={pose} className={`${pose} ${pose === doing ? 'lit' : ''}`} onPointerEnter={() => onPoint(pose)}>
          <Hand pose={pose} />
          <div>
            <h2>{t(`guide.${pose}`)}</h2>
            <p>{t(`guide.${pose}.how`, { seconds: CLOSE_HOLD_MS / 1000 })}{pose === 'burst' && ` ${t(platform.os === 'darwin' ? 'guide.burst.mac' : 'guide.burst.win')}`}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
