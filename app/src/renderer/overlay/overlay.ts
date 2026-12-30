import '@fontsource/be-vietnam-pro/500.css';
import './overlay.css';
import { CALIBRATION_STEPS, type CalibrationStep } from '../../engines/pointer';
import type { OverlayBridge } from '../../preload/overlay';
import type { Point } from '../../shared/geometry';
import { hasText, translate } from '../../shared/i18n';
import type { OverlayView } from '../../shared/ipc';

declare global {
  interface Window { overlay: OverlayBridge }
}

const root = document.getElementById('root')!;
const element = (tag: string, className: string, text = ''): HTMLElement => Object.assign(document.createElement(tag), { className, textContent: text });

function renderHud(view: Extract<OverlayView, { type: 'hud' }>): void {
  const t = (key: string) => translate(view.language, key);
  const isActive = view.status === 'active' && view.mode !== 'paused';
  const phase = isActive && hasText(`phase.${view.phase}`) ? t(`phase.${view.phase}`) : t(`status.${view.status}`);
  const detail = view.label && view.label !== 'Point' && view.status !== 'noHand' ? t(`gesture.${view.label}`) : (view.display ?? '');
  const pill = element('div', `hud ${view.mode === 'test' ? 'test' : view.status} ${view.phase}`);
  const hold = element('span', 'hold');
  hold.style.setProperty('--hold', String(view.hold));
  pill.append(element('span', 'dot'), element('span', 'phase', view.mode === 'test' ? `${t('mode.test')}: ${phase}` : phase), element('span', 'detail', detail), hold);
  root.replaceChildren(pill);
}

const SWITCH_MS = 1300;
let fading: ReturnType<typeof setTimeout> | undefined;

function renderSwitch(view: Extract<OverlayView, { type: 'switch' }>): void {
  const map = element('div', 'map');
  map.style.setProperty('--aspect', String(view.aspect));
  map.append(...view.monitors.map((m) => {
    const monitor = element('i', m.isTarget ? 'target' : '');
    Object.assign(monitor.style, { left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.width * 100}%`, height: `${m.height * 100}%` });
    return monitor;
  }));
  const card = element('div', 'card');
  card.append(map, element('b', '', view.name));
  const banner = element('div', 'switch');
  banner.append(element('i', 'ring'), card);
  root.replaceChildren(banner);
  clearTimeout(fading);
  fading = setTimeout(() => root.replaceChildren(), SWITCH_MS);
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
  const t = (key: string, params?: Record<string, string>) => translate(view.language, key, params);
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
  setText(find('footer p'), view.stopWith.length > 0 ? t('calibration.stopWith', { name: view.stopWith.map((g) => t(`gesture.${g}`)).join(' + ') }) : '');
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
  else if (view.type === 'switch') renderSwitch(view);
  else renderCalibration(view);
});
window.addEventListener('keydown', (event) => { if (event.key === 'Escape') window.overlay.cancel(); });
