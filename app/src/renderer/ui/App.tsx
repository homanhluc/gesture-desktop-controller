import { useState, type ReactNode } from 'react';
import { SHORTCUTS, type ShortcutName } from '../../shared/config';
import { Guide } from './Guide';
import type { Pose } from './Hand';
import { Settings } from './Settings';
import { Signs } from './Signs';
import { situationOf, type Situation } from './situation';
import { Stage } from './Stage';
import { control, useApp } from './store';

const MARKED_MS = 1500;

/** Nút điều khiển, kèm phím tắt làm đúng việc đó nếu phím đang dùng được. */
function Command({ className = '', shortcut, onClick, children }: { className?: string; shortcut?: ShortcutName; onClick: () => void; children: ReactNode }) {
  const { state: { shortcuts } } = useApp();
  const keys = shortcut && shortcuts[shortcut] === 'registered' ? SHORTCUTS[shortcut] : undefined;
  return (
    <button type="button" className={`command ${className}`} aria-keyshortcuts={keys?.replace('Ctrl', 'Control')} onClick={onClick}>
      {children}
      {keys && <kbd aria-hidden="true">{keys}</kbd>}
    </button>
  );
}

const restart = () => void window.app.control('stop').then(() => window.app.control('start'));

function Commands({ kind }: { kind: Situation['kind'] }) {
  const { state: { mode, input, camera, platform }, t } = useApp();
  const allowCamera = camera.status === 'denied' && platform.os !== 'linux' && <Command className={mode === 'off' ? 'quiet' : 'main'} onClick={() => void window.app.openCameraSettings()}>{t('camera.openSettings')}</Command>;
  if (mode === 'off' && input.reason === 'portal.waiting') return <nav><Command onClick={control('stop')}>{t('action.cancel')}</Command></nav>;
  // Chỉ thoát được khi đã tắt: lúc đó tay không bấm được gì, nên không có cú chạm nhầm nào làm mất cả app.
  if (mode === 'off') return <nav><Command className="main" shortcut="toggle" onClick={control('start')}>{t('action.start')}</Command>{allowCamera}<Command className="quiet" onClick={control('quit')}>{t('action.quit')}</Command></nav>;
  return (
    <nav>
      <Command shortcut="stop" onClick={control('stop')}>{t('action.stop')}</Command>
      {allowCamera}
      {mode === 'on' && kind === 'restart' && <Command className="main" onClick={restart}>{t('action.restart')}</Command>}
      {mode === 'on' && kind === 'calm' && <Command className="quiet" shortcut="toggle" onClick={control('pause')}>{t('action.pause')}</Command>}
      {mode === 'paused' && <Command className="main" shortcut="toggle" onClick={control('resume')}>{t('action.resume')}</Command>}
      {(mode === 'sampling' || mode === 'drilling') && <Command className="quiet" onClick={control('cancelLesson')}>{t('action.cancel')}</Command>}
      {mode === 'calibrating' && <Command className="quiet" onClick={control('cancelCalibration')}>{t('calibration.later')}</Command>}
    </nav>
  );
}

/** Chỉ hiện khi phím tắt chưa dùng được; dùng được rồi thì phím nằm ngay trên nút. */
function ShortcutHelp() {
  const { state: { shortcuts }, t } = useApp();
  /** Lý do lần thêm vừa rồi không được. */
  const [failure, setFailure] = useState<string | null>(null);
  const names = (Object.keys(SHORTCUTS) as ShortcutName[]).filter((name) => shortcuts[name] !== 'registered');
  const [first] = names;
  if (!first) return null;
  const status = shortcuts[first];
  const install = () => void window.app.setupShortcuts().then(({ ok, detail }) => setFailure(ok ? null : (detail ?? '')));
  return (
    <div className="strip">
      <p role="status">{status === 'needsSetup' && failure !== null ? t('shortcut.failed', { detail: failure }) : t(`shortcut.${status}`, { keys: names.map((name) => SHORTCUTS[name]).join(', ') })}</p>
      {status === 'needsSetup' && <button type="button" onClick={install}>{t('shortcut.setup')}</button>}
    </div>
  );
}

function Recording() {
  const { state: { recording, mode, lesson }, t } = useApp();
  const [isMarked, setMarked] = useState(false);
  if (!recording) return null;
  if (lesson?.type === 'drill') return <div className="strip"><p>{t('drill.progress', { n: lesson.n, of: lesson.of })}</p></div>;
  const mark = () => {
    void window.app.markProblem();
    setMarked(true);
    window.setTimeout(setMarked, MARKED_MS, false);
  };
  return (
    <div className="strip">
      <p>{t('recording.on')}</p>
      {mode !== 'sampling' && <button type="button" onClick={control('drill')}>{t('drill.start')}</button>}
      <button type="button" onClick={mark}>{t(isMarked ? 'action.marked' : 'action.mark')}</button>
    </div>
  );
}

function Panel({ onPoint }: { onPoint: (pose: Pose | null) => void }) {
  const { t } = useApp();
  const [tab, setTab] = useState<'guide' | 'signs' | 'settings'>('guide');
  return (
    <section className="panel">
      <div className="tabs">
        {(['guide', 'signs', 'settings'] as const).map((name) => <button key={name} type="button" aria-pressed={name === tab} onClick={() => setTab(name)}>{t(`tab.${name}`)}</button>)}
      </div>
      {tab === 'guide' ? <Guide onPoint={onPoint} /> : tab === 'signs' ? <Signs /> : <Settings />}
    </section>
  );
}

export function App() {
  const { state, t } = useApp();
  const [pose, setPose] = useState<Pose | null>(null);
  const { title, hint, kind } = situationOf(state);
  return (
    <main lang={state.config.language}>
      <section className={`desk ${kind === 'calm' && state.mode === 'on' ? state.status : kind}`}>
        <Stage pose={pose ?? 'move'} />
        <div className="now" aria-live="polite">
          <h1>{t(...title)}</h1>
          <p>{t(...hint)}</p>
        </div>
        <Commands kind={kind} />
        <ShortcutHelp />
        <Recording />
      </section>
      <Panel onPoint={setPose} />
    </main>
  );
}
