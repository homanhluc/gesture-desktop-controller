import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { actionName, type Action } from '../../shared/actions';
import { slotsOf } from '../../shared/config';
import { MODES, SLOTS, type Mode } from '../../shared/wheel';
import { iconOf, type Icon } from './icons';
import { IconMark } from './IconMark';
import { Picker } from './Signs';
import { useApp } from './store';
import { BOX, cellPolygon, createBrush, labelSpot, slotIcon, slotName } from './wheel';

const PLUS = { line: 'M12 5v14M5 12h14' };
const percent = (length: number) => `${(length / BOX) * 100}%`;
const labelAt = (slot: number): CSSProperties => { const { x, y } = labelSpot(slot); return { left: percent(x), top: percent(y) }; };

interface Cell { icon: Icon | null; name: string; isEmpty: boolean }

/** Sáu ô nằm đúng chỗ như lúc vòng mở ra thật, trên nền mực cùng nét bút. */
function Ring({ cells, title, hint, onPick }: { cells: readonly Cell[]; title: string | null; hint: string; onPick: (slot: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (canvas.current) createBrush(canvas.current).paint(1); }, []);
  return (
    <div className="ring">
      <canvas ref={canvas} aria-hidden="true" />
      {cells.map(({ icon, name, isEmpty }, slot) => (
        <button key={slot} type="button" className={isEmpty ? 'empty' : ''} style={{ clipPath: cellPolygon(slot) }} onClick={() => onPick(slot)}>
          <span style={labelAt(slot)}>{icon && <IconMark icon={icon} />}<b>{name}</b></span>
        </button>
      ))}
      <p>{title && <strong>{title}</strong>}{hint}</p>
    </div>
  );
}

interface WheelEditorProps {
  /** Vòng chọn nhanh, hay vòng chế độ: vòng sau thì bấm chế độ nào là vào vòng việc của chế độ đó, y như lúc dùng tay. */
  ring: 'quick' | 'modes';
  onClose: () => void;
  /** Mở trang đổi việc hay thế tay của chính thao tác mở vòng. */
  onMore: () => void;
}

/** Bấm ô nào thì chọn việc khác cho ô đó; chọn xong là có hiệu lực ngay. */
export function WheelEditor({ ring, onClose, onMore }: WheelEditorProps) {
  const { state: { config, platform }, t, update } = useApp();
  const [mode, setMode] = useState<Mode | null>(null);
  const [picking, setPicking] = useState<number | null>(null);
  const isEmptyMode = (id: Mode) => config.modes[id].every((action) => action === null);
  if (ring === 'modes' && !mode) {
    return (
      <div className="signs">
        <Ring cells={MODES.map((id) => ({ icon: iconOf(id), name: t(`mode.${id}`), isEmpty: isEmptyMode(id) }))} title={null} hint={t('modes.edit')} onPick={(slot) => setMode(MODES[slot]!)} />
        <div className="foot"><button type="button" onClick={onClose}>{t('action.back')}</button><button type="button" onClick={onMore}>{t('wheel.more')}</button></div>
      </div>
    );
  }
  const slots = slotsOf(config, mode ?? 'quick');
  const save = (action: Action | null) => {
    const next = slots.map((was, slot) => (slot === picking ? action : was));
    update(mode ? { modes: { ...config.modes, [mode]: next } } : { wheel: next });
    setPicking(null);
  };
  if (picking !== null) return <Picker title={t('wheel.pick')} onPick={save} onBack={() => setPicking(null)} onClear={slots[picking] ? () => save(null) : undefined} />;
  const cellOf = (action: Action | null): Cell => (action ? { icon: slotIcon(action), name: slotName(actionName(action, config.language, platform.os)), isEmpty: false } : { icon: PLUS, name: t('wheel.empty'), isEmpty: true });
  return (
    <div className="signs">
      <Ring key={mode} cells={SLOTS.map((slot) => cellOf(slots[slot] ?? null))} title={mode && t(`mode.${mode}`)} hint={t('wheel.edit')} onPick={setPicking} />
      <div className="foot">
        <button type="button" onClick={mode ? () => setMode(null) : onClose}>{t('action.back')}</button>
        {!mode && <button type="button" onClick={onMore}>{t('wheel.more')}</button>}
      </div>
    </div>
  );
}
