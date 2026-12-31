import { useState } from 'react';
import { actionName, isCloseApp, type Action } from '../../shared/actions';
import { USUAL, type Config } from '../../shared/config';
import { CLOSE_HOLD_MS, type Swappable } from '../../shared/gestures';
import { CurrentHand } from './Hand';
import { Picker } from './Signs';
import { useApp } from './store';

/** Cách làm một thao tác đổi được, theo thế tay và việc đang gán cho nó. */
export function useHow(): (id: Swappable) => string {
  const { state: { config: { gestures }, platform }, t } = useApp();
  return (id) => {
    const { action, takes } = gestures[id];
    const seconds = CLOSE_HOLD_MS / 1000;
    const isClosing = action !== null && isCloseApp(action);
    if (takes) return isClosing ? t('guide.own.close', { seconds }) : t('guide.own.how');
    if (id === 'victory' && !isClosing) return t('guide.victory.quick');
    const isAppChooser = id === 'burst' && action && 'preset' in action && action.preset === 'chooseApp';
    return t(`guide.${id}.how`, { seconds }) + (isAppChooser ? ` ${t(platform.os === 'darwin' ? 'guide.burst.mac' : 'guide.burst.win')}` : '');
  };
}

interface SwapProps { id: Swappable; onClose: () => void }

/** Đổi một thao tác có sẵn: giữ thế tay mà đổi việc, hoặc giữ việc mà đổi thế tay. Chọn xong là có hiệu lực ngay và về lại danh sách. */
export function Swap({ id, onClose }: SwapProps) {
  const { state: { config: { gestures, language }, platform }, t, update } = useApp();
  const how = useHow();
  const [isPicking, setPicking] = useState(false);
  const { action, takes } = gestures[id];
  const save = (change: Partial<Config['gestures'][Swappable]>) => {
    update({ gestures: { ...gestures, [id]: { action, takes, ...change } } });
    onClose();
  };
  const repose = (kept: Action) => {
    void window.app.recordSign(kept, id);
    onClose();
  };
  if (isPicking) return <Picker title={t('swap.pick')} isInstant={id !== 'victory' && !takes} onPick={(next) => save({ action: next })} onBack={() => setPicking(false)} />;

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
      <button type="button" className="way" onClick={() => setPicking(true)}>{t('swap.job')}<small>{t('swap.job.how')}</small></button>
      {action && <button type="button" className="way" onClick={() => repose(action)}>{t('swap.pose')}<small>{t('swap.pose.how')}</small></button>}
      {action && <button type="button" onClick={() => save({ action: null, takes: null })}>{t('swap.nothing')}</button>}
      {!isUsual && <button type="button" onClick={() => save({ action: usual, takes: null })}>{t('swap.reset', { job: actionName(usual, language, platform.os) })}</button>}
      <div className="foot"><button type="button" onClick={onClose}>{t('action.back')}</button></div>
    </div>
  );
}
