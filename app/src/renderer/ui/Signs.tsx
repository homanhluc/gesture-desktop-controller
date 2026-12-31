import { useEffect, useState } from 'react';
import { SAMPLE_HOLD_MS } from '../../engines/gesture';
import { actionName, GROUPS, keysOf, presetsIn, type Action } from '../../shared/actions';
import { MAX_SIGNS } from '../../shared/config';
import { chordOf, printChord, type Key } from '../../shared/keys';
import type { Lesson } from '../../shared/lesson';
import { OwnHand } from './Hand';
import { Segmented } from './Settings';
import { useApp, useLive } from './store';

/** Bấm Xoá xong phải bấm lại trong chừng này, vì một cú chạm nhầm không nên làm mất mẫu đã ghi. */
const SURE_MS = 3000;

/** Nghe một tổ hợp trên bàn phím thật. Chỉ cần cho việc không có sẵn trong danh sách. */
function KeyPicker({ onPick }: { onPick: (action: Action) => void }) {
  const { state: { platform }, t } = useApp();
  const [isListening, setListening] = useState(false);
  const [keys, setKeys] = useState<Key[] | null>(null);
  useEffect(() => {
    if (!isListening) return;
    const listen = (event: KeyboardEvent) => {
      event.preventDefault();
      const chord = chordOf(event);
      if (!chord) return;
      setKeys(chord);
      setListening(false);
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, [isListening]);
  return (
    <>
      <button type="button" className="keys" aria-pressed={isListening} onClick={() => setListening(!isListening)}>{t(isListening ? 'signs.listening' : 'signs.keys')}</button>
      {keys && !isListening && <button type="button" className="keys sure" onClick={() => onPick({ keys })}>{t('signs.use', { keys: printChord(keys, platform.os) })}</button>}
    </>
  );
}

function Picker({ onPick, onBack }: { onPick: (action: Action) => void; onBack: () => void }) {
  const { state: { platform }, t } = useApp();
  const groups = GROUPS.filter((group) => presetsIn(group, platform.os).length > 0);
  const [group, setGroup] = useState(groups[0]!);
  return (
    <div className="signs">
      <h2>{t('signs.pick')}</h2>
      <Segmented label={t('signs.pick')} value={group} options={groups.map((g) => [g, t(`group.${g}`)] as const)} onChange={setGroup} />
      <div className="choices">
        {presetsIn(group, platform.os).map((preset) => <button key={preset} type="button" onClick={() => onPick({ preset })}>{t(`do.${preset}`)}</button>)}
        {group === 'press' && <KeyPicker onPick={onPick} />}
      </div>
      <div className="foot"><button type="button" onClick={onBack}>{t('action.back')}</button></div>
    </div>
  );
}

function Sampling({ take, of, problem, isHolding }: Extract<Lesson, { type: 'sample' }>) {
  const { t } = useApp();
  return (
    <div className="signs">
      <ol className="takes">
        {Array.from({ length: of }, (_, i) => (
          <li key={i} className={i + 1 < take ? 'past' : i + 1 === take ? 'now' : ''}>
            {i + 1 === take && isHolding && <i className="hold" style={{ animationDuration: `${SAMPLE_HOLD_MS}ms` }} />}
            <span>{i + 1}</span>
          </li>
        ))}
      </ol>
      <p role="status" className={problem ? 'problem' : ''}>{t(problem ? `sample.${problem}` : take === 1 ? 'sample.show' : 'sample.again')}</p>
    </div>
  );
}

function List({ onAdd }: { onAdd: () => void }) {
  const { state: { config: { signs, language }, platform }, t, update } = useApp();
  const shown = useLive((live) => live.sign, null);
  const [doomed, setDoomed] = useState<string | null>(null);
  useEffect(() => {
    if (!doomed) return;
    const timer = window.setTimeout(setDoomed, SURE_MS, null);
    return () => window.clearTimeout(timer);
  }, [doomed]);
  const remove = (id: string) => () => (doomed === id ? update({ signs: signs.filter((s) => s.id !== id) }) : setDoomed(id));
  return (
    <div className="signs">
      {signs.length === 0 && <p>{t('signs.empty')}</p>}
      {signs.length > 0 && (
        <ul>
          {signs.map(({ id, action, takes }) => (
            <li key={id} className={id === shown ? 'lit' : ''}>
              <OwnHand take={takes[0]!} />
              <div>
                <h2>{actionName(action, language, platform.os)}</h2>
                {!keysOf(action, platform.os) && <p>{t('signs.unavailable')}</p>}
              </div>
              <button type="button" onClick={() => void window.app.recordSign(action, id)}>{t('signs.again')}</button>
              <button type="button" className={doomed === id ? 'sure' : ''} onClick={remove(id)}>{t(doomed === id ? 'signs.sure' : 'signs.delete')}</button>
            </li>
          ))}
        </ul>
      )}
      {signs.length < MAX_SIGNS ? <button type="button" className="add" onClick={onAdd}>{t('signs.add')}</button> : <p>{t('signs.full', { max: MAX_SIGNS })}</p>}
    </div>
  );
}

/** Cử chỉ người dùng tự đặt: chọn việc trước, rồi giơ mẫu ba lần. */
export function Signs() {
  const { state: { lesson } } = useApp();
  const [isPicking, setPicking] = useState(false);
  if (lesson?.type === 'sample') return <Sampling {...lesson} />;
  const pick = (action: Action) => {
    setPicking(false);
    void window.app.recordSign(action, null);
  };
  return isPicking ? <Picker onPick={pick} onBack={() => setPicking(false)} /> : <List onAdd={() => setPicking(true)} />;
}
