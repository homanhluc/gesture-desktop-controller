import { useId } from 'react';
import { calibrationFor } from '../../shared/config';
import { POINTER_POINTS } from '../../shared/points';
import { Row, Segmented, Slider } from './fields';
import { Glyph, HANDS, placeOf } from './Glyph';
import { useApp } from './store';

/** Khung vẽ của hình tay rộng 52 đơn vị, bắt đầu từ -2. */
const share = (v: number) => `${((v + 2) / 52) * 100}%`;

/** Bấm vào một điểm trên bàn tay để con trỏ đi theo điểm đó. Điểm đã hiệu chỉnh có dấu tích. */
function PointPicker() {
  const { state, profile, t, updateProfile } = useApp();
  const name = useId();
  const { pointer } = profile;
  return (
    <div className="picker" role="radiogroup" aria-label={t('quick.follow')}>
      <Glyph gesture="Open_Palm" point={pointer.point} />
      {POINTER_POINTS.map((point) => {
        const { x, y } = placeOf(HANDS.Open_Palm, point);
        const isMeasured = calibrationFor(state.config, point) !== null;
        return (
          <label key={point} className={point} style={{ left: share(x), top: share(y) }}>
            <input type="radio" name={name} checked={point === pointer.point} aria-label={`${t(`point.${point}`)}${isMeasured ? `, ${t('calibration.marked')}` : ''}`} onChange={() => updateProfile({ pointer: { ...pointer, point } })} />
            <i />
            <span>{t(`point.short.${point}`)}{isMeasured && ' ✓'}</span>
          </label>
        );
      })}
    </div>
  );
}

/** Quãng tay thoải mái của người dùng cho điểm đang chọn. Chưa đo thì suy từ điểm đã đo, chưa đo gì thì dùng quãng chung. */
function Reach() {
  const { state, profile, t, update } = useApp();
  const { config } = state;
  const { point } = profile.pointer;
  const saved = calibrationFor(config, point);
  const used = saved ?? config.calibrations.at(-1);
  const source = saved ? t('calibration.valid', { date: new Date(saved.createdAt).toLocaleDateString(config.language) }) : used ? t('calibration.borrowed', { point: t(`point.${used.point}`) }) : t('calibration.none');
  const isMeasuring = state.mode === 'calibrating';
  // Bỏ đúng bản đang dùng, kể cả bản đo ở điểm khác, để từ điểm nào cũng về được quãng chung.
  const clear = () => update({ calibrations: config.calibrations.filter((c) => c !== used) });
  return (
    <div className="reach">
      <span>{t('quick.follow')}</span>
      <b>{t(`point.${point}`)}</b>
      <p>{source}</p>
      <button type="button" className="main" onClick={() => void window.app.control(isMeasuring ? 'cancelCalibration' : 'calibrate')}>{t(isMeasuring ? 'calibration.later' : saved ? 'calibration.again' : 'calibration.start')}</button>
      {used && !isMeasuring && <button type="button" onClick={clear}>{t('calibration.clear')}</button>}
      {!saved && <p>{t('calibration.why')}</p>}
    </div>
  );
}

const times = (v: number) => `${v.toFixed(1)}×`;

export function Pointer() {
  const { profile, t, updateProfile } = useApp();
  const { pointer, scroll } = profile;
  const setPointer = (change: Partial<typeof pointer>) => updateProfile({ pointer: { ...pointer, ...change } });
  return (
    <section className="pointer">
      <h2>{t('quick.title')}</h2>
      <div className="follow"><PointPicker /><Reach /></div>
      <Row label={t('quick.pointer')}><Segmented label={t('quick.pointer')} value={pointer.mode} options={[['absolute', t('quick.absolute')], ['relative', t('quick.relative')]]} onChange={(mode) => setPointer({ mode })} /></Row>
      <Slider label={t('quick.sensitivity')} value={pointer.sensitivity} min={0.2} max={3} step={0.2} format={times} onChange={(sensitivity) => setPointer({ sensitivity })} />
      <Slider label={t('quick.smoothing')} value={pointer.smoothing} min={0} max={1} step={0.1} format={(v) => `${Math.round(v * 100)}%`} onChange={(smoothing) => setPointer({ smoothing })} />
      <Slider label={t('quick.scroll')} value={scroll.speed} min={0.2} max={4} step={0.2} format={times} onChange={(speed) => updateProfile({ scroll: { ...scroll, speed } })} />
    </section>
  );
}
