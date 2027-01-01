import './hud.css';
import { translate } from '../../shared/i18n';
import type { AppStatus, OverlayView } from '../../shared/ipc';
import { iconOf, MARKS, type Icon } from '../ui/icons';
import { drawIcon, element, isStill, setText, svg } from './draw';

type HudView = Extract<OverlayView, { type: 'hud' }>;

/** Dấu cạnh con trỏ: một giọt nhỏ lúc không có việc gì, nở thành con dấu lúc có việc. */
interface Look {
  /** live: chuột trái và dẫn con trỏ. ink: việc khác. alert: người dùng phải xử lý. Ba dạng nhỏ: vòng rỗng là chưa thấy tay, vạch là thấy tay mà con trỏ đứng yên, giọt son là đang dẫn con trỏ. */
  tone: 'empty' | 'still' | 'live' | 'ink' | 'alert';
  /** null là còn ở dạng nhỏ. */
  icon: Icon | null;
  text: string;
}

/** Cú bấm nhanh chỉ kéo dài vài khung hình. Con dấu nán lại chừng này để người ngồi xa kịp thấy. */
const LINGER_MS = 420;
const small = (tone: Look['tone']): Look => ({ tone, icon: null, text: '' });
const TROUBLES: Partial<Record<AppStatus, Icon>> = { cameraDisconnected: MARKS.noCamera, permissionRequired: MARKS.locked, error: MARKS.error };

function lookOf({ language, status, camera, phase, touch, act, scroll, action, name }: HudView): Look {
  if (camera === 'starting') return { tone: 'ink', icon: MARKS.camera, text: translate(language, 'title.starting') };
  const trouble = TROUBLES[status];
  if (trouble) return { tone: 'alert', icon: trouble, text: translate(language, `status.${status}`) };
  if (status !== 'active') return small('empty');
  if (action) return { tone: 'ink', icon: iconOf(action), text: name };
  if (phase === 'dragging') return { tone: 'live', icon: MARKS.drag, text: '' };
  if (phase === 'scrolling') return { tone: 'ink', icon: scroll > 0 ? MARKS.down : scroll < 0 ? MARKS.up : MARKS.scroll, text: '' };
  if (touch === 'index' || act === 'left' || act === 'double') return { tone: 'live', icon: MARKS.left, text: '' };
  return small(phase === 'move' ? 'live' : 'still');
}

const HOLD = { size: 74, inset: 4 };
function build(root: HTMLElement): HTMLElement {
  const side = HOLD.size - HOLD.inset * 2;
  const box = { x: HOLD.inset, y: HOLD.inset, width: side, height: side, rx: 9, pathLength: 1 };
  const hud = element('div', 'hud', element('i', 'drop'), element('div', 'seal', element('i', 'glyph'), svg('svg', { class: 'wait', viewBox: `0 0 ${HOLD.size} ${HOLD.size}`, 'aria-hidden': 'true' }, svg('rect', { ...box, class: 'track' }), svg('rect', { ...box, class: 'hold' }))), element('span', ''));
  root.replaceChildren(hud);
  return hud;
}

function draw(root: HTMLElement, { tone, icon, text }: Look, holdMs: number | null): HTMLElement {
  const hud = root.querySelector<HTMLElement>('.hud') ?? build(root);
  hud.className = `hud ${tone} ${icon ? 'open' : ''} ${holdMs === null ? '' : 'waiting'}`;
  if (icon) hud.querySelector('.glyph')!.replaceChildren(drawIcon(icon));
  if (holdMs !== null) hud.querySelector<SVGElement>('.hold')!.style.animationDuration = `${holdMs}ms`;
  setText(hud.querySelector('span')!, text);
  return hud;
}

/** Mỗi cú bấm một vòng loang ra, bấm đúp thì hai: nhìn từ xa vẫn đếm được. */
function ripple(hud: HTMLElement, count: number): void {
  if (isStill()) return;
  for (let n = 0; n < count; n++) {
    const ring = element('i', 'ripple');
    ring.style.animationDelay = `${n * 130}ms`;
    ring.onanimationend = () => ring.remove();
    hud.querySelector('.seal')!.append(ring);
  }
}

let openUntil = 0;
let closing: number | undefined;

export function renderHud(root: HTMLElement, view: HudView): void {
  window.clearTimeout(closing);
  root.classList.toggle('hidden', view.phase === 'choosing');
  root.classList.toggle('paused', view.status === 'paused');
  const look = lookOf(view);
  const now = performance.now();
  // Hết việc thì con dấu mới co lại thành giọt, nhưng không sớm hơn quãng nán lại.
  if (!look.icon && now < openUntil) {
    closing = window.setTimeout(draw, openUntil - now, root, look, null);
    return;
  }
  if (look.icon) openUntil = now + LINGER_MS;
  const hud = draw(root, look, view.holdMs);
  if (view.act && look.icon) ripple(hud, view.act === 'double' ? 2 : 1);
}
