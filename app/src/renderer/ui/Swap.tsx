import { useState } from 'react';
import { actionName, holdFor, isCloseApp, ringOf, type Action } from '../../shared/actions';
import { isTooQuick, USUAL, type Config } from '../../shared/config';
import { CLOSE_HOLD_MS, CLOSE_HOLD, isPosed, type Swappable } from '../../shared/gestures';
import { CurrentHand } from './Hand';
import { Picker } from './Signs';
import { useApp } from './store';
import { WheelEditor } from './WheelEditor';

/** Cách làm một thao tác đổi được, theo thế tay và việc đang gán cho nó. */
export function useHow(): (id: Swappable) => string {
  const { state: { config: { gestures, language }, platform }, t } = useApp();
  return (id) => {
    if (isTooQuick({ gestures }, id)) return t('guide.tooQuick');
    const { action, takes } = gestures[id];
    const isClosing = action !== null && isCloseApp(action);
    if (takes) return isClosing ? t('guide.own.close', { seconds: CLOSE_HOLD_MS / 1000 }) : t('guide.own.how');
    if (isPosed(id) && !isClosing && !ringOf(action)) return t(`guide.${id}.quick`);
    if (id === 'four' && ringOf(action)) return t('guide.four.now');
    const seconds = ((action && isPosed(id) ? holdFor(action, id) : CLOSE_HOLD).raised / 1000).toLocaleString(language);
    const isAppChooser = id === 'burst' && action && 'preset' in action && action.preset === 'chooseApp';
    return t(`guide.${id}.how`, { seconds }) + (isAppChooser ? ` ${t(platform.os === 'darwin' ? 'guide.burst.mac' : 'guide.burst.win')}` : '');
  };
}

interface SwapProps { id: Swappable; onClose: () => void }

/** Đổi một thao tác có sẵn: giữ thế tay mà đổi việc, hoặc giữ việc mà đổi thế tay. Chọn xong là có hiệu lực ngay và về lại danh sách. */
export function Swap({ id, onClose }: SwapProps) {
  const { state: { config: { gestures, language }, platform }, t, update } = useApp();
  const how = useHow();
  const { action, takes } = gestures[id];
  const ring = ringOf(action);
  const [page, setPage] = useState<'wheel' | 'ways' | 'jobs'>(ring ? 'wheel' : 'ways');
  const save = (change: Partial<Config['gestures'][Swappable]>) => {
    update({ gestures: { ...gestures, [id]: { action, takes, ...change } } });
    onClose();
  };
  const repose = (kept: Action) => {
    void window.app.recordSign(kept, id);
    onClose();
  };
  if (page === 'wheel' && ring) return <WheelEditor ring={ring} onClose={onClose} onMore={() => setPage('ways')} />;
  if (page === 'jobs') return <Picker title={t('swap.pick')} isInstant={!isPosed(id) && !takes} canOpenWheel onPick={(next) => save({ action: next })} onBack={() => setPage('ways')} />;

  const usual = USUAL[id];
  const isUsual = !takes && JSON.stringify(action) === JSON.stringify(usual);
  return (
    <div className="signs swap">
      <header>
        <CurrentHand pose={id} />
        <div>
          <h2>{action ? actionName(action, language, platform.os) : t('swap.nothing')}</h2>
          <p>{how(id)}</p>
        </div>
      </header>
      <button type="button" className="way" onClick={() => setPage('jobs')}>{t('swap.job')}<small>{t('swap.job.how')}</small></button>
      {action && <button type="button" className="way" onClick={() => repose(action)}>{t('swap.pose')}<small>{t('swap.pose.how')}</small></button>}
      {action && <button type="button" onClick={() => save({ action: null, takes: null })}>{t('swap.nothing')}</button>}
      {!isUsual && <button type="button" onClick={() => save({ action: usual, takes: null })}>{t('swap.reset', { job: actionName(usual, language, platform.os) })}</button>}
      <div className="foot"><button type="button" onClick={onClose}>{t('action.back')}</button></div>
    </div>
  );
}
