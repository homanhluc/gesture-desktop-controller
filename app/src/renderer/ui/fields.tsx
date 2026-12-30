import { useId, type ReactNode } from 'react';
import { clamp } from '../../shared/geometry';
import { useApp } from './store';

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

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="row"><span className="name">{label}</span>{children}</div>;
}

export function Check({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return <label className="check"><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />{label}</label>;
}

/** Thanh kéo kèm nút trừ và cộng, để chỉnh được bằng vài cú bấm mà không phải kéo cho chính xác. */
export function Slider({ label, value, min, max, step, format, onChange }: { label: string; value: number; min: number; max: number; step: number; format: (value: number) => string; onChange: (value: number) => void }) {
  const { t } = useApp();
  const nudge = (by: number) => () => onChange(clamp(Number((value + by).toFixed(2)), min, max));
  return (
    <Row label={label}>
      <div className="slider">
        <button type="button" aria-label={t('action.less', { name: label })} onClick={nudge(-step)}>−</button>
        <input type="range" aria-label={label} min={min} max={max} step={step} value={value} style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as object} onChange={(e) => onChange(Number(e.target.value))} />
        <button type="button" aria-label={t('action.more', { name: label })} onClick={nudge(step)}>+</button>
        <output>{format(value)}</output>
      </div>
    </Row>
  );
}
