import '@fontsource/alegreya-sans/400.css';
import '@fontsource/alegreya-sans/700.css';
import '@fontsource/alegreya-sans/800.css';
import '../ui/tokens.css';
import './overlay.css';
import { CALIBRATION_STEPS, type CalibrationStep } from '../../engines/pointer';
import type { OverlayBridge } from '../../preload/overlay';
import type { Point } from '../../shared/geometry';
import { translate } from '../../shared/i18n';
import type { OverlayView } from '../../shared/ipc';

declare global {
  interface Window { overlay: OverlayBridge }
}

const root = document.getElementById('root')!;
/** Ba chấm là đầu ngón cái, trỏ và giữa, đặt đúng chỗ như trên bàn tay giơ lên. */
const HUD = `<div class="hud"><svg viewBox="0 0 32 28" aria-hidden="true"><circle class="hold" cx="15.5" cy="13.5" r="17" pathLength="1"/><circle class="thumb" cx="6" cy="20" r="5"/><circle class="index" cx="14" cy="7" r="5"/><circle class="middle" cx="27" cy="6" r="5"/></svg><svg class="arrows" viewBox="0 0 14 28" aria-hidden="true"><path class="up" d="M2 10L7 5L12 10"/><path class="down" d="M2 18L7 23L12 18"/></svg><span></span></div>`;

/** Giữ nguyên phần tử cũ để ba chấm trôi êm tới chỗ mới. */
function renderHud({ language, status, camera, phase, touch, scroll, job, holdMs }: Extract<OverlayView, { type: 'hud' }>): void {
  if (!root.querySelector('.hud')) root.innerHTML = HUD;
  // Thế tay tự đặt có khi vẫn duỗi ngón trỏ như lúc dẫn con trỏ. Dáng một chấm của lúc đó không có nền, chữ đặt lên sẽ khó đọc.
  const look = job && phase !== 'closing' ? '' : phase;
  root.querySelector('.hud')!.className = `hud ${status} ${touch ?? ''} ${look} ${holdMs === null ? '' : 'holding'} ${scroll > 0 ? 'to-down' : scroll < 0 ? 'to-up' : ''}`;
  if (holdMs !== null) root.querySelector<SVGElement>('.hold')!.style.animationDuration = `${holdMs}ms`;
  // Ba chấm tự nói đã thấy tay chưa và ngón nào đang làm việc. Chữ chỉ hiện khi đang giơ một thế tay chờ ra việc, hoặc có chuyện người dùng phải xử lý.
  const isQuiet = status === 'noHand' || status === 'paused';
  const key = camera === 'starting' ? 'title.starting' : isQuiet ? null : `status.${status}`;
  setText(root.querySelector('span')!, status === 'active' ? (job ?? '') : key ? translate(language, key) : '');
}

/** Một lòng bàn tay vẽ dài chừng này, theo cạnh ngắn của màn hình. Tay đi xa hơn khung vẽ thì hình tự thu nhỏ lại. */
const PALM_SHARE = 0.12;
const EDGE = 80;
/** Mũi tên cộng khoảng thở quanh nó, tính từ giữa. Màn thấp thì thu lại, để nhìn từ xa nó không dính vào chữ. */
const ARROW_REACH = 320;
/** Tay đã dừng được chừng này thì việc duy nhất còn lại là giữ yên, nên mũi tên mờ đi. */
const SETTLED = 0.25;
const ZERO: Point = { x: 0, y: 0 };
const STAGE = `<div class="stage">
  <svg aria-hidden="true"><path class="zone"/><g class="arrow"><path d="M120-26l26 26-26 26"/><path d="M176-26l26 26-26 26"/><path d="M232-26l26 26-26 26"/></g></svg>
  <div class="message" aria-live="polite"><h1></h1><p></p></div>
  <div class="area"><div class="hand"><i></i></div></div>
  <footer><ol></ol><button type="button"></button><p></p></footer>
</div>`;

/** Dựng một lần rồi chỉ sửa từng phần: vẽ lại cả trang mỗi khung hình thì các chuyển động êm sẽ đứng khựng. */
function calibrationStage(): HTMLElement {
  if (!root.querySelector('.stage')) {
    root.innerHTML = STAGE;
    root.querySelector('ol')!.append(...CALIBRATION_STEPS.map(() => document.createElement('li')));
    root.querySelector('button')!.onclick = () => window.overlay.cancel();
  }
  return root.querySelector<HTMLElement>('.stage')!;
}

type Calibrating = Extract<OverlayView, { type: 'calibration' }>;

/** Bốn góc vùng tay từ các chỗ đã ghi. Xong thì vùng đó nở ra kín màn hình, vì từ giờ nó chính là cả màn hình. */
function zoneOf({ step, reached }: Calibrating, area: DOMRect, palm: number): Point[] {
  if (step === null) {
    const [left, top] = [-(area.left + area.width / 2), -(area.top + area.height / 2)];
    return [{ x: left, y: top }, { x: left + innerWidth, y: top }, { x: left + innerWidth, y: top + innerHeight }, { x: left, y: top + innerHeight }];
  }
  const corner = (side: CalibrationStep, end: CalibrationStep) => ({ x: ((reached[side] ?? ZERO).x + (reached[end] ?? ZERO).x) * palm, y: ((reached[side] ?? ZERO).y + (reached[end] ?? ZERO).y) * palm });
  return [corner('left', 'up'), corner('right', 'up'), corner('right', 'down'), corner('left', 'down')];
}

function renderCalibration(view: Calibrating): void {
  const t = (key: string) => translate(view.language, key);
  const { step, hand } = view;
  const stage = calibrationStage();
  const find = <T extends Element = HTMLElement>(selector: string) => stage.querySelector<T>(selector)!;
  const area = find('.area').getBoundingClientRect();
  const far = (axis: 'x' | 'y') => Math.max(...[hand, ...Object.values(view.reached)].map((p) => Math.abs(p?.[axis] ?? 0)));
  const palm = Math.min(PALM_SHARE * Math.min(innerWidth, innerHeight), (area.width / 2 - EDGE) / far('x'), (area.height / 2 - EDGE) / far('y'));

  stage.className = `stage ${step ?? 'done'} ${view.problem || !hand ? 'nudge' : ''} ${view.progress > SETTLED ? 'settled' : ''}`;
  setText(find('h1'), t(`calibration.${step ?? 'done'}`));
  setText(find('.message p'), t(step === null ? 'calibration.saved' : !hand ? 'calibration.noHand' : `calibration.${view.problem ?? 'easy'}`));
  setText(find('button'), t('calibration.later'));
  setText(find('footer p'), t('calibration.stopWith'));
  find<SVGPathElement>('.zone').style.setProperty('d', `path("M${zoneOf(view, area, palm).map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}Z")`);
  find('svg').style.translate = `${area.left + area.width / 2}px ${area.top + area.height / 2}px`;
  find('.arrow').style.scale = String(Math.min(1, (step === 'up' || step === 'down' ? area.height : area.width) / 2 / ARROW_REACH));
  const dot = find('.hand');
  dot.classList.toggle('lost', !hand);
  if (hand) dot.style.translate = `${hand.x * palm}px ${hand.y * palm}px`;
  dot.style.setProperty('--progress', String(view.progress));
  const at = step ? CALIBRATION_STEPS.indexOf(step) : CALIBRATION_STEPS.length;
  stage.querySelectorAll('li').forEach((item, i) => { item.className = i < at ? 'past' : i === at ? 'now' : ''; });
}

/** Chỉ ghi khi chữ đổi, để trình đọc màn hình không đọc lại cùng một câu ở mỗi khung hình. */
const setText = (node: HTMLElement, text: string) => { if (node.textContent !== text) node.textContent = text; };

window.overlay.onView((view) => {
  if (view.type === 'hud') renderHud(view);
  else if (view.type === 'side') root.classList.toggle('left', view.isLeft);
  else renderCalibration(view);
});
window.addEventListener('keydown', (event) => { if (event.key === 'Escape') window.overlay.cancel(); });
