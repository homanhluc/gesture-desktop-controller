import { useId, type ReactNode } from 'react';
import { QUALITIES, SPEED, type Quality } from '../../shared/config';
import { clamp } from '../../shared/geometry';
import { control, useApp } from './store';

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void }) {
  const name = useId();
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([id, text]) => (
        <label key={id}>
          <input type="radio" name={name} checked={id === value} onChange={() => onChange(id)} />
          <span>{text}</span>
        </label>
      ))}
    </div>
  );
}

/** Lựa chọn rỗng là "mặc định", ghi xuống cấu hình thành null. */
function Choice({ label, note, value, options, onChange }: { label: string; note?: string | false; value: string | null; options: readonly (readonly [string, string])[]; onChange: (value: string | null) => void }) {
  const isKnown = options.some(([id]) => id === value);
  return (
    <Row label={label} note={note}>
      <select aria-label={label} value={isKnown ? value! : ''} onChange={(e) => onChange(e.target.value || null)}>
        {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
      </select>
    </Row>
  );
}

const Row = ({ label, note, children }: { label: string; note?: string | false; children: ReactNode }) => <div className="row"><h2>{label}{note && <small>{note}</small>}</h2>{children}</div>;

/** Nút trừ và cộng để chỉnh bằng vài cú bấm, không phải kéo cho chính xác. */
function Speed() {
  const { state: { config: { speed, language } }, t, update } = useApp();
  const { min, max, step } = SPEED;
  const nudge = (by: number) => () => update({ speed: clamp(Number((speed + by).toFixed(1)), min, max) });
  return (
    <div className="row speed">
      <h2>{t('settings.speed')}</h2>
      <output>{speed.toLocaleString(language, { style: 'percent' })}</output>
      <div className="slider">
        <button type="button" aria-label={t('settings.slower')} disabled={speed <= min} onClick={nudge(-step)}>−</button>
        <input type="range" aria-label={t('settings.speed')} min={min} max={max} step={step} value={speed} style={{ '--fill': (speed - min) / (max - min) } as object} onChange={(e) => update({ speed: Number(e.target.value) })} />
        <button type="button" aria-label={t('settings.faster')} disabled={speed >= max} onClick={nudge(step)}>+</button>
      </div>
    </div>
  );
}

export function Settings() {
  const { state: { config, displays, camera }, t, update } = useApp();
  const screens = displays.filter((d) => d.mirrorOf === null).toSorted((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  return (
    <div className="settings">
      <Speed />
      <div className="row reach">
        <h2>{t('settings.reach')}</h2>
        <button type="button" onClick={control('calibrate')}>{t('calibration.start')}</button>
        <p>{t(config.range ? 'calibration.measured' : 'calibration.common')}</p>
      </div>
      <Row label={t('settings.hand')}><Segmented label={t('settings.hand')} value={config.hand} options={[['left', t('settings.left')], ['right', t('settings.right')]]} onChange={(hand) => update({ hand })} /></Row>
      <Choice label={t('settings.quality')} note={camera.status === 'running' && t('settings.actual', { width: camera.width, height: camera.height, fps: camera.fps })} value={config.quality} options={QUALITIES.map((q) => [q, t(`quality.${q}`)] as const)} onChange={(quality) => update({ quality: quality as Quality })} />
      <Row label={t('settings.language')}><Segmented label={t('settings.language')} value={config.language} options={[['vi', 'Tiếng Việt'], ['en', 'English']]} onChange={(language) => update({ language })} /></Row>
      <Row label={t('settings.hud')}><Segmented label={t('settings.hud')} value={config.showHud ? 'on' : 'off'} options={[['on', t('settings.shown')], ['off', t('settings.hidden')]]} onChange={(shown) => update({ showHud: shown === 'on' })} /></Row>
      {screens.length > 1 && (
        <Choice label={t('settings.display')} value={config.displayId} options={[['', t('settings.allDisplays')], ...screens.map((d) => [d.id, d.isPrimary ? t('settings.primary', { name: d.name }) : d.name] as const)]} onChange={(displayId) => update({ displayId })} />
      )}
      {camera.devices.length > 1 && (
        <Choice label={t('settings.camera')} value={config.cameraId} options={[['', t('settings.anyCamera')], ...camera.devices.map((d) => [d.id, d.label] as const)]} onChange={(cameraId) => update({ cameraId })} />
      )}
    </div>
  );
}
