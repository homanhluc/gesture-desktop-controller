import '@fontsource/be-vietnam-pro/500.css';
import './overlay.css';
import type { OverlayBridge } from '../../preload/overlay';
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

function renderCalibration(view: Extract<OverlayView, { type: 'calibration' }>): void {
  const t = (key: string, params?: Record<string, string | number>) => translate(view.language, key, params);
  const stage = element('div', 'stage');
  const message = element('div', 'message');
  message.append(
    element('h1', '', view.isDone ? t('calibration.done') : t('calibration.title', { index: view.index + 1, total: view.total })),
    element('p', '', view.isDone ? t('calibration.saved') : view.problem ? t(view.problem) : t('calibration.instruction')),
    element('p', 'escape', t('calibration.escape')),
  );
  stage.append(message);
  if (view.target && !view.isDone) {
    const target = element('div', 'target');
    target.style.setProperty('--x', `${view.target.x * 100}%`);
    target.style.setProperty('--y', `${view.target.y * 100}%`);
    target.style.setProperty('--progress', String(view.progress));
    target.append(element('i', ''));
    stage.append(target);
  }
  root.replaceChildren(stage);
}

window.overlay.onView((view) => {
  if (view.type === 'hud') renderHud(view);
  else if (view.type === 'switch') renderSwitch(view);
  else renderCalibration(view);
});
window.addEventListener('keydown', (event) => { if (event.key === 'Escape') window.overlay.cancel(); });
