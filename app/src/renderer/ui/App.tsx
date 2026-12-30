import { useState } from 'react';
import { createProfiles } from '../../shared/defaults';
import type { ControlAction } from '../../shared/ipc';
import { Desk } from './Desk';
import { Check, Row, Segmented } from './fields';
import { Guide } from './Guide';
import { Pointer } from './Pointer';
import { Stage } from './Stage';
import { useApp, useLive } from './store';

const act = (action: ControlAction) => () => void window.app.control(action);

function useHint(): string {
  const { state, profile, t } = useApp();
  const { mode, status, input } = state;
  if (input.reason && status !== 'active') return t(input.reason);
  if (input.missingDisplays.length > 0) return t('portal.partial', { names: input.missingDisplays.join(', ') });
  if (mode === 'test' || mode === 'calibrating') return t(`hint.${mode}`);
  const text = t(status === 'active' && !profile.pointer.enabled ? 'hint.gestures' : `hint.${status}`, { point: t(`point.${profile.pointer.point}`) });
  return text.startsWith('hint.') ? t(state.camera.detail ?? '') : text;
}

function Header() {
  const { state, t } = useApp();
  const phase = useLive((l) => l.phase, 'idle');
  const hint = useHint();
  const { mode, status } = state;
  const isBusy = mode === 'on' && status === 'active' && phase !== 'idle' && phase !== 'paused';
  return (
    <header className={`status ${mode === 'test' || mode === 'calibrating' ? 'test' : status}`}>
      <div aria-live="polite">
        <h1>{isBusy ? t(`phase.${phase}`) : t(`status.${mode === 'calibrating' ? mode : status}`)}</h1>
        <p>{hint}</p>
      </div>
      <nav>
        {mode === 'off' && <button type="button" onClick={act('test')}>{t('action.test')}</button>}
        {mode === 'off' && <button type="button" className="main" onClick={act('start')}>{t('action.start')}</button>}
        {mode === 'on' && <button type="button" onClick={act('pause')}>{t('action.pause')}</button>}
        {mode === 'paused' && <button type="button" className="main" onClick={act('resume')}>{t('action.resume')}</button>}
        {mode === 'calibrating' && <button type="button" onClick={act('cancelCalibration')}>{t('calibration.later')}</button>}
        {mode !== 'off' && <button type="button" className="stop" onClick={act('emergencyStop')}>{t('action.stop')}</button>}
      </nav>
    </header>
  );
}

/** Chế độ quyết định cả bảng cử chỉ lẫn con trỏ, nên nằm trên cả hai. */
function Mode() {
  const { state: { config, platform }, profile, t, update, updateProfile } = useApp();
  const [isSure, setSure] = useState(false);
  const original = createProfiles(platform.os).find((p) => p.id === profile.id);
  const reset = () => {
    setSure(!isSure);
    if (isSure && original) updateProfile({ pointer: original.pointer, scroll: original.scroll, mappings: original.mappings });
  };
  return (
    <div className="mode">
      <span>{t('quick.profile')}</span>
      <Segmented label={t('quick.profile')} value={config.profileId} options={config.profiles.map((p) => [p.id, p.name])} onChange={(profileId) => update({ profileId })} />
      {original && <button type="button" className={isSure ? 'sure' : ''} onClick={reset} onBlur={() => setSure(false)}>{t(isSure ? 'quick.resetSure' : 'quick.reset')}</button>}
    </div>
  );
}

function General() {
  const { state, t, update } = useApp();
  const { config, camera } = state;
  return (
    <section className="general">
      <h2>{t('quick.general')}</h2>
      <Row label={t('quick.hand')}><Segmented label={t('quick.hand')} value={config.hand} options={[['right', t('quick.right')], ['left', t('quick.left')], ['any', t('quick.any')]]} onChange={(hand) => update({ hand })} /></Row>
      {camera.devices.length > 1 && (
        <Row label={t('camera.choose')}>
          <select aria-label={t('camera.choose')} value={config.camera.id ?? ''} onChange={(e) => update({ camera: { ...config.camera, id: e.target.value || null } })}>
            <option value="">{t('camera.auto')}</option>
            {camera.devices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </Row>
      )}
      <Row label={t('quick.language')}><Segmented label={t('quick.language')} value={config.language} options={[['vi', 'Tiếng Việt'], ['en', 'English']]} onChange={(language) => update({ language })} /></Row>
      <Check label={t('quick.hud')} value={config.showHud} onChange={(showHud) => update({ showHud })} />
      <Shortcuts />
    </section>
  );
}

function Shortcuts() {
  const { state, t } = useApp();
  const [problem, setProblem] = useState<string | null>(null);
  const status = state.shortcuts.stop;
  const install = () => void window.app.setupShortcuts().then((r) => setProblem(r.ok ? null : t('shortcut.failed', { detail: r.detail ?? '' })));
  return (
    <>
      {(['toggle', 'stop'] as const).map((name) => (
        <Row key={name} label={t(`shortcut.${name}`)}><kbd className={state.shortcuts[name]}>{state.config.shortcuts[name]}</kbd></Row>
      ))}
      {status !== 'registered' && <p className="note">{problem ?? t(`shortcut.${status}`)}{status === 'needsSetup' && <button type="button" onClick={install}>{t('shortcut.setup')}</button>}</p>}
    </>
  );
}

function Notices() {
  const { state, t } = useApp();
  const [isMarked, setMarked] = useState(false);
  const mark = () => {
    void window.app.markProblem();
    setMarked(true);
    setTimeout(setMarked, 1500, false);
  };
  return (
    <aside>
      {state.notices.map((n) => (
        <p key={n.id} className="notice"><span>{t(`notice.${n.code}`, { detail: n.detail ?? '' })}</span><button type="button" onClick={() => void window.app.dismissNotice(n.id)}>{t('action.dismiss')}</button></p>
      ))}
      {state.recording && <p className="recording"><i /><span>{t('recording.on')}</span><button type="button" onClick={mark}>{t(isMarked ? 'action.marked' : 'action.mark')}</button></p>}
    </aside>
  );
}

export function App() {
  const { profile } = useApp();
  return (
    <>
      <div className="field">
        <Header />
        <div className="scene"><Stage /><Desk /></div>
      </div>
      <Notices />
      <div className="paper">
        <Mode />
        <Guide />
        <div className="settings">{profile.pointer.enabled && <Pointer />}<General /></div>
      </div>
    </>
  );
}
