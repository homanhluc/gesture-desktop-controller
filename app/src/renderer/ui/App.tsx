import { useState } from 'react';
import type { Mapping } from '../../shared/config';
import { createProfiles } from '../../shared/defaults';
import { describeAction } from '../../shared/describe';
import { isPose } from '../../shared/gestures';
import { hasText } from '../../shared/i18n';
import type { ControlAction } from '../../shared/ipc';
import { Desk } from './Desk';
import { Row, Segmented, Slider } from './fields';
import { Glyph } from './Glyph';
import { Stage } from './Stage';
import { useApp, useLive } from './store';

const act = (action: ControlAction) => () => void window.app.control(action);

function Header() {
  const { state, t } = useApp();
  const phase = useLive((l) => l.phase, 'idle');
  const { mode, status, input } = state;
  const isBusy = mode === 'on' && status === 'active' && phase !== 'idle' && phase !== 'paused';
  const blocked = input.reason && status !== 'active' ? input.reason : null;
  const partial = input.missingDisplays.length > 0 ? t('portal.partial', { names: input.missingDisplays.join(', ') }) : null;
  const hint = blocked ? t(blocked) : partial ?? t(mode === 'test' ? 'hint.test' : `hint.${status}`);
  return (
    <header className={`status ${mode === 'test' ? 'test' : status}`}>
      <div aria-live="polite">
        <h1>{isBusy ? t(`phase.${phase}`) : t(`status.${status}`)}</h1>
        <p>{hint.startsWith('hint.') ? (state.camera.detail ?? '') : hint}</p>
      </div>
      <nav>
        {mode === 'off' && <button type="button" onClick={act('test')}>{t('action.test')}</button>}
        {mode === 'off' && <button type="button" className="main" onClick={act('start')}>{t('action.start')}</button>}
        {mode === 'on' && <button type="button" onClick={act('pause')}>{t('action.pause')}</button>}
        {mode === 'paused' && <button type="button" className="main" onClick={act('resume')}>{t('action.resume')}</button>}
        {mode !== 'off' && <button type="button" className="stop" onClick={act('emergencyStop')}>{t('action.stop')}</button>}
      </nav>
    </header>
  );
}

function Guide() {
  const { state, profile, t } = useApp();
  const active = useLive((l) => l.label, null);
  // Vuốt chuyển màn chỉ có tác dụng ở chế độ chuyển màn, nên chỉ hiện khi dùng được.
  const isUsable = (m: Mapping) => m.enabled && (m.action.type !== 'display' || m.action.to === 'next' || profile.displays.mode === 'switching');
  const extra = (m: Mapping): string => {
    const only = m.trigger.length === 1 ? m.trigger[0]! : null;
    if (only && isPose(only) && m.holdMs >= 600) return `, ${t('guide.hold', { seconds: (m.holdMs / 1000).toLocaleString(state.config.language) })}`;
    return only && hasText(`how.${only}`) ? `, ${t(`how.${only}`)}` : '';
  };
  return (
    <section className="guide">
      <h2>{t('guide.title')}</h2>
      <ul>
        {profile.pointer.enabled && <li className={active === 'Point' ? 'active' : ''}><Glyph gesture="Point" /><div><b>{t('gesture.Point')}</b><span>{t('do.point')}</span></div></li>}
        {profile.mappings.filter(isUsable).map((m) => (
          <li key={m.id} className={m.trigger.includes(active as never) ? 'active' : ''}>
            {m.trigger.map((g, i) => <Glyph key={i} gesture={g} />)}
            <div>
              <b>{m.trigger.map((g) => t(`gesture.${g}`)).join(' + ')}</b>
              <span>{t(...describeAction(m))}{extra(m)}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Quick() {
  const { state, profile, t, update, updateProfile } = useApp();
  const { config } = state;
  const { pointer } = profile;
  const setPointer = (change: Partial<typeof pointer>) => updateProfile({ pointer: { ...pointer, ...change } });
  const times = (v: number) => `${v.toFixed(1)}×`;
  const scope = profile.displays.mode === 'unified' ? 'desktop' : (state.targetId ?? profile.displays.target ?? state.displays.find((d) => d.isPrimary)?.id ?? 'desktop');
  const calibration = state.calibrations[scope] ?? 'none';
  const reset = () => {
    const original = createProfiles().find((p) => p.id === profile.id);
    if (original) updateProfile({ pointer: original.pointer, scroll: original.scroll });
  };
  return (
    <section className="quick">
      <Row label={t('quick.profile')}><Segmented label={t('quick.profile')} value={config.profileId} options={config.profiles.map((p) => [p.id, p.name])} onChange={(profileId) => update({ profileId })} /></Row>
      {pointer.enabled && (
        <>
          <Row label={t('quick.pointer')}><Segmented label={t('quick.pointer')} value={pointer.mode} options={[['absolute', t('quick.absolute')], ['relative', t('quick.relative')]]} onChange={(mode) => setPointer({ mode })} /></Row>
          <Slider label={t('quick.sensitivity')} value={pointer.sensitivity} min={0.2} max={3} step={0.1} format={times} onChange={(sensitivity) => setPointer({ sensitivity })} />
          <Slider label={t('quick.smoothing')} value={pointer.smoothing} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(smoothing) => setPointer({ smoothing })} />
          <Slider label={t('quick.scroll')} value={profile.scroll.speed} min={0.2} max={4} step={0.1} format={times} onChange={(speed) => updateProfile({ scroll: { ...profile.scroll, speed } })} />
          <Row label={t('calibration.start')}>
            <span className={`calibration ${calibration}`}>{t(`calibration.${calibration}`)}</span>
            <button type="button" onClick={() => void window.app.calibrate(scope)}>{t('calibration.start')}</button>
          </Row>
        </>
      )}
      <Row label={t('quick.hand')}><Segmented label={t('quick.hand')} value={config.hand} options={[['right', t('quick.right')], ['left', t('quick.left')], ['any', t('quick.any')]]} onChange={(hand) => update({ hand })} /></Row>
      {state.camera.devices.length > 1 && (
        <Row label={t('camera.choose')}>
          <select value={config.camera.id ?? ''} onChange={(e) => update({ camera: { ...config.camera, id: e.target.value || null } })}>
            <option value="">{t('camera.auto')}</option>
            {state.camera.devices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </Row>
      )}
      <Shortcuts />
      <Row label={t('quick.language')}><Segmented label={t('quick.language')} value={config.language} options={[['vi', 'Tiếng Việt'], ['en', 'English']]} onChange={(language) => update({ language })} /></Row>
      <Row label={t('quick.hud')}><input type="checkbox" aria-label={t('quick.hud')} checked={config.showHud} onChange={(e) => update({ showHud: e.target.checked })} /></Row>
      <button type="button" className="quiet" onClick={reset}>{t('quick.reset')}</button>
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

export const App = () => (
  <>
    <div className="field">
      <Header />
      <div className="scene"><Stage /><Desk /></div>
    </div>
    <Notices />
    <div className="paper"><Guide /><Quick /></div>
  </>
);
