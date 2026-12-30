import { useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import type { Action } from '../../shared/config';
import { createProfiles } from '../../shared/defaults';
import { describeAction } from '../../shared/describe';
import { FINGER_STYLES, FINGERS, isPose, isSwipe, POSES, SWIPES, type Gesture } from '../../shared/gestures';
import { hasText } from '../../shared/i18n';
import { assign, blockerOf, canAssign, choices, comboOf, mappingOf, PAUSE } from './assign';
import { Row, Segmented } from './fields';
import { Glyph } from './Glyph';
import { useApp, useLive } from './store';

/** Giữ lâu hơn mức này thì phải nói cho người dùng biết. */
const LONG_HOLD_MS = 600;
const MODIFIER_KEYS = ['Control', 'Shift', 'Alt', 'AltGraph', 'Meta'];

type Trigger = readonly Gesture[];
type Translate = ReturnType<typeof useApp>['t'];
const nameOf = (trigger: Trigger, t: Translate) => trigger.map((g) => t(`gesture.${g}`)).join(' + ');

/** Chờ bấm một tổ hợp phím. Esc, hoặc bấm ra chỗ khác, là thôi. */
function Recorder({ onDone, onClose }: { onDone: (keys: string | null) => void; onClose: () => void }) {
  const { t } = useApp();
  const [isUnknown, setUnknown] = useState(false);
  const press = (event: KeyboardEvent) => {
    event.preventDefault();
    const combo = comboOf(event.nativeEvent);
    if (event.key === 'Escape') onDone(null);
    else if (combo) onDone(combo);
    else setUnknown(!MODIFIER_KEYS.includes(event.key));
  };
  return <input className="recorder" readOnly autoFocus aria-label={t('keys.press')} value={t(isUnknown ? 'keys.unsupported' : 'keys.press')} onKeyDown={press} onBlur={onClose} />;
}

interface ActionSelectProps { ref: RefObject<HTMLSelectElement | null>; name: string; trigger: Trigger; action: Action | null; onPick: (action: Action | null) => void; onRecord: () => void }

/** Phủ kín thẻ, nên bấm đâu trong thẻ cũng mở được: con trỏ điều khiển bằng tay khó nhắm vào ô nhỏ. */
function ActionSelect({ ref, name, trigger, action, onPick, onRecord }: ActionSelectProps) {
  const { state, profile, t } = useApp();
  const { os } = state.platform;
  const idOf = (a: Action) => JSON.stringify(describeAction({ action: a, trigger: [...trigger] }, os));
  const isFree = (a: Action) => canAssign(profile.mappings, trigger, a);
  const groups = choices(os).map(([group, all]) => [group, all.filter(isFree)] as const).filter(([, all]) => all.length > 0);
  const listed = groups.flatMap(([, all]) => all.map(idOf));
  // Phím tự ghi và việc mặc định của cử chỉ này không nằm trong danh sách chung, nhưng vẫn phải chọn lại được.
  const original = mappingOf(createProfiles(os).find((p) => p.id === profile.id)?.mappings ?? [], trigger)?.action;
  const own = [action, original, PAUSE].filter((a, i, all): a is Action => !!a && isFree(a) && !listed.includes(idOf(a)) && all.findIndex((b) => b && idOf(b) === idOf(a)) === i);
  const options = (all: readonly Action[]) => all.map((a) => <option key={idOf(a)} value={idOf(a)}>{t(...describeAction({ action: a, trigger: [...trigger] }, os))}</option>);
  const pick = (id: string) => (id === 'record' ? onRecord() : onPick([...own, ...groups.flatMap(([, all]) => all)].find((a) => idOf(a) === id) ?? null));
  return (
    <select ref={ref} aria-label={name} value={action ? idOf(action) : 'none'} onChange={(e) => pick(e.target.value)}>
      <optgroup label={name}>
        <option value="none">{t('do.none')}</option>
        {options(own)}
        {isFree({ type: 'keys', keys: 'A' }) && <option value="record">{t('do.record')}</option>}
      </optgroup>
      {groups.map(([group, all]) => <optgroup key={group} label={t(`choice.${group}`)}>{options(all)}</optgroup>)}
    </select>
  );
}

/** Điều cần biết thêm khi dùng cử chỉ này: cách làm, phải giữ bao lâu, hay vì sao chưa gán được. */
function useNotes(trigger: Trigger): string[] {
  const { state, profile, t } = useApp();
  const mapping = mappingOf(profile.mappings, trigger);
  const [first] = trigger;
  if (!mapping?.enabled) {
    const blocker = blockerOf(profile.mappings, trigger);
    return blocker ? [t('guide.blocked', { name: nameOf(blocker.trigger, t) })] : [];
  }
  const { action, holdMs } = mapping;
  const { mode } = profile.displays;
  const isUseless = action.type === 'display' && (mode === 'unified' || (mode === 'single' && action.to !== 'next'));
  return [
    hasText(`how.${action.type}`) && !isSwipe(first!) && t(`how.${action.type}`),
    trigger.length === 1 && hasText(`how.${first}`) && t(`how.${first}`),
    trigger.length === 1 && isPose(first!) && holdMs >= LONG_HOLD_MS && t('guide.hold', { seconds: (holdMs / 1000).toLocaleString(state.config.language) }),
    isUseless && t('guide.noEffect', { mode: t(`desk.${mode}`) }),
  ].filter((note) => note !== false);
}

function GestureCard({ trigger }: { trigger: Trigger }) {
  const { state, profile, t, updateProfile } = useApp();
  const [isRecording, setRecording] = useState(false);
  const select = useRef<HTMLSelectElement>(null);
  const isActive = useLive((l) => trigger.includes(l.label as Gesture), false);
  const notes = useNotes(trigger);
  const mapping = mappingOf(profile.mappings, trigger);
  const action = mapping?.enabled ? mapping.action : null;
  const name = nameOf(trigger, t);
  const set = (next: Action | null) => updateProfile({ mappings: assign(profile.mappings, trigger, next) });
  const finish = (keys: string | null) => {
    if (keys) set({ type: 'keys', keys });
    // Tiêu điểm rời đi thì ô ghi phím tự đóng.
    select.current?.focus();
  };
  return (
    <li className={`card ${isActive ? 'active' : ''} ${action ? '' : 'unused'}`}>
      {trigger.map((g) => <Glyph key={g} gesture={g} fingers={profile.fingers} />)}
      <div>
        <b>{name}</b>
        <span>{action ? t(...describeAction({ action, trigger: [...trigger] }, state.platform.os)) : t('do.none')}</span>
        {notes.map((note) => <small key={note}>{note}</small>)}
      </div>
      {/* Danh sách đóng lại thì đưa tiêu điểm về ô chọn, nên ô ghi phím phải mở sau lúc đó. */}
      <ActionSelect ref={select} name={name} trigger={trigger} action={action} onPick={set} onRecord={() => setTimeout(setRecording, 0, true)} />
      {isRecording && <Recorder onDone={finish} onClose={() => setRecording(false)} />}
    </li>
  );
}

/** Thế tay để dẫn con trỏ: không gán việc được, đổi điểm dẫn ở phần Con trỏ. */
function PointCard() {
  const { profile, t } = useApp();
  const isActive = useLive((l) => l.label === 'Point', false);
  return (
    <li className={`card fixed ${isActive ? 'active' : ''}`}>
      <Glyph gesture="Point" fingers={profile.fingers} point={profile.pointer.point} />
      <div><b>{t(`rest.${profile.fingers}`)}</b><span>{t('do.point', { point: t(`point.${profile.pointer.point}`) })}</span><small>{t(`rest.${profile.fingers}Note`)}</small></div>
    </li>
  );
}

const alone = (gestures: readonly Gesture[]): Trigger[] => gestures.map((g) => [g]);

/** Xếp từ cử chỉ nhẹ nhất tới cử chỉ tốn sức hơn. */
export function Guide() {
  const { profile, t, updateProfile } = useApp();
  // Kiểu búng thì nắm tay là lúc đang dẫn con trỏ, nên không gán việc được.
  const poses = profile.fingers === 'flick' ? POSES.filter((pose) => pose !== 'Closed_Fist') : POSES;
  const groups: [string, Trigger[]][] = [
    [profile.fingers, alone(FINGERS)], ['pose', alone(poses)], ['swipe', alone(SWIPES)], ['sequence', profile.mappings.filter((m) => m.trigger.length > 1).map((m) => m.trigger)],
  ];
  return (
    <section className="guide">
      <h2>{t('guide.title')}</h2>
      <p>{t('guide.intro')}</p>
      <Row label={t('guide.style')}><Segmented label={t('guide.style')} value={profile.fingers} options={FINGER_STYLES.map((style) => [style, t(`style.${style}`)])} onChange={(fingers) => updateProfile({ fingers })} /></Row>
      {profile.pointer.enabled && <ul><PointCard /></ul>}
      {groups.filter(([, triggers]) => triggers.length > 0).map(([group, triggers]) => (
        <section key={group}>
          <h3>{t(`guide.${group}`)} <small>{t(`guide.${group}Note`)}</small></h3>
          <ul>{triggers.map((trigger) => <GestureCard key={`${profile.id} ${trigger.join()}`} trigger={trigger} />)}</ul>
        </section>
      ))}
    </section>
  );
}
