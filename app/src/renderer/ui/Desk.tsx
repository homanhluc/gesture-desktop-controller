import { useEffect, useRef } from 'react';
import type { Display } from '../../core/topology';
import type { Profile } from '../../shared/config';
import { boundingBox } from '../../shared/geometry';
import { Segmented } from './fields';
import { useApp } from './store';

const MODES = ['switching', 'single', 'unified'] as const;
const GAP = 10;

function Monitor({ display, box, isTarget, onPick }: { display: Display; box: { x: number; y: number; width: number; height: number }; isTarget: boolean; onPick: (() => void) | null }) {
  const { state, t } = useApp();
  const { x, y, width, height } = display.pixels;
  const status = state.calibrations[display.id] ?? 'none';
  const inner = (
    <>
      <b>{display.name}</b>
      <span>{width}×{height}{display.scale !== 1 && ` ${Math.round(display.scale * 100)}%`}</span>
      {display.isPrimary && <span>{t('desk.primary')}</span>}
      {status !== 'none' && <span className={`calibration ${status}`}>{t(`calibration.${status}`)}</span>}
    </>
  );
  const style = { left: x - box.x, top: y - box.y, width, height };
  const className = `monitor ${isTarget ? 'target' : ''} ${state.input.missingDisplays.includes(display.id) ? 'missing' : ''}`;
  return onPick
    ? <button type="button" className={className} style={percent(style, box)} aria-pressed={isTarget} onClick={onPick}>{inner}</button>
    : <div className={className} style={percent(style, box)}>{inner}</div>;
}

const percent = (r: { left: number; top: number; width: number; height: number }, box: { width: number; height: number }) => ({
  left: `${(r.left / box.width) * 100}%`, top: `${(r.top / box.height) * 100}%`, width: `calc(${(r.width / box.width) * 100}% - ${GAP / 2}px)`, height: `calc(${(r.height / box.height) * 100}% - ${GAP / 2}px)`,
});

/** Sơ đồ đúng bố cục thật; chấm cam là con trỏ đang được tay điều khiển. */
export function Desk() {
  const { state, profile, t, updateProfile } = useApp();
  const dot = useRef<HTMLElement>(null);
  const displays = state.displays.filter((d) => d.mirrorOf === null);
  const box = displays.length > 0 ? boundingBox(displays.map((d) => d.pixels)) : { x: 0, y: 0, width: 16, height: 9 };
  useEffect(() => window.app.onLive(({ cursor, control }) => {
    if (!dot.current || !cursor) return;
    dot.current.style.left = `${((cursor.x - box.x) / box.width) * 100}%`;
    dot.current.style.top = `${((cursor.y - box.y) / box.height) * 100}%`;
    dot.current.classList.toggle('idle', control === null);
  }), [state.layout]);

  const { mode } = profile.displays;
  const setDisplays = (change: Partial<Profile['displays']>) => updateProfile({ displays: { ...profile.displays, ...change } });
  // Đổi từng màn thì lúc bật app mới biết con trỏ đang ở màn nào, nên khi tắt không có màn nào để chọn.
  const isWaiting = mode === 'switching' && state.mode === 'off';
  const canPick = mode !== 'unified' && !isWaiting;
  const pick = (id: string) => (mode === 'switching' ? void window.app.selectDisplay(id) : setDisplays({ target: id }));
  const target = mode === 'switching' ? state.targetId : (state.targetId ?? profile.displays.target ?? displays.find((d) => d.isPrimary)?.id);
  return (
    <section className="desk" aria-label={t('desk.title')}>
      <div className="map">
        <div className="monitors" style={{ aspectRatio: box.width / box.height }}>
          {displays.map((d) => <Monitor key={d.id} display={d} box={box} isTarget={mode === 'unified' || (!isWaiting && target === d.id)} onPick={canPick ? () => pick(d.id) : null} />)}
          {state.mode !== 'off' && <i ref={dot} className="cursor idle" />}
        </div>
      </div>
      <footer>
        <Segmented label={t('desk.title')} value={mode} options={MODES.map((m) => [m, t(`desk.${m}`)])} onChange={(m) => setDisplays({ mode: m })} />
        <p>{t(isWaiting ? 'desk.waitingHint' : `desk.${mode}Hint`)}</p>
      </footer>
    </section>
  );
}
