import './wheel.css';
import { CLOSE_GRIP_MS } from '../../shared/gestures';
import type { Point } from '../../shared/geometry';
import { translate } from '../../shared/i18n';
import type { OverlayView, ShownSlot } from '../../shared/ipc';
import { slotAngle, type RingId } from '../../shared/wheel';
import { iconOf } from '../ui/icons';
import { onCircle } from '../ui/ink';
import { arcPath, BOX, CENTER, createBrush, HUB, labelSpot, RING, sectorPath, slotIcon, slotName } from '../ui/wheel';
import { drawIcon, element, isStill, styled, svg } from './draw';

type WheelOverlay = Extract<OverlayView, { type: 'wheel' }>;
/** Vòng đang vẽ. Giữ lại các ô của nó, vì lúc đóng thì main không gửi kèm nữa. `took` là ô vừa lấy mà vòng còn mở, để giữ ngón làm lại đều đều. */
interface Ring { stage: HTMLElement; id: RingId; slots: WheelOverlay['slots']; took: ShownSlot | null; steer: (to: Point) => void }
let ring: Ring | null = null;

/** Bút quét hết một vòng trong chừng này. Chỉ là hình: ô đã chọn được ngay từ khung hình đầu. */
const SWEEP_MS = 220;
/** Sang vòng của một chế độ thì bút đợi vòng cũ bị hút vào dấu son rồi mới quét. */
const TURN_MS = 170;
const PULSE_MS = 190;
/** Ô đang sáng nhô ra khỏi vòng chừng này. */
const LIFT = 12;
/** Chấm chỉ hướng ngón chạy trong mép đĩa giấy. */
const FINGER_ORBIT = HUB - 19;
/** Chấm đuổi theo ngón trong chừng này. Camera chỉ cho 30 chỗ mỗi giây, còn màn hình vẽ nhanh gấp đôi trở lên. */
const GLIDE_MS = 55;
/** Ô đã sáng thì chấm bị hút về giữa ô, ngón chỉ kéo lệch được chừng này phần: nhìn là biết đang chọn ô nào, còn tay run thì không thấy. */
const PLAY = 0.3;
const ARRIVED = 0.004;

const outward = (slot: number, length: number) => { const { x, y } = onCircle(0, length, slotAngle(slot)); return { '--x': x.toFixed(2), '--y': y.toFixed(2) }; };
const face = (slot: number) => styled(svg('g', { class: 'face', 'data-slot': slot },
  svg('path', { d: sectorPath(slot) }), svg('path', { class: 'edge', d: arcPath(slot, RING.outer - 7, 2.6), pathLength: 1 })), outward(slot, LIFT));

function label(slot: number, shown: ShownSlot): HTMLElement {
  const icon = slotIcon(shown.job);
  const item = element('li', '', ...(icon ? [drawIcon(icon)] : []), element('span', '', slotName(shown.name)));
  const { x, y } = labelSpot(slot);
  item.dataset.slot = String(slot);
  return styled(item, { left: `${(x / BOX) * 100}%`, top: `${(y / BOX) * 100}%`, '--i': slot, ...outward(slot, 1) });
}

function sweep(canvas: HTMLCanvasElement, delayMs: number): void {
  const brush = createBrush(canvas);
  if (isStill()) return brush.paint(1);
  let from: number | null = null;
  // Cửa sổ còn ẩn thì trình duyệt chưa gọi vào đây, nên nét bút luôn bắt đầu đúng lúc người dùng nhìn thấy.
  const step = (now: number) => {
    from ??= now + delayMs;
    const share = Math.min(1, Math.max(0, now - from) / SWEEP_MS);
    brush.paint(share < 0.5 ? 2 * share * share : 1 - 2 * (1 - share) ** 2);
    if (share < 1 && canvas.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Chấm của ngón trỏ, trượt tới chỗ mới theo nhịp vẽ của màn hình. */
function glide(dot: SVGElement): Ring['steer'] {
  let [at, to, last]: [Point, Point, number | null] = [{ x: 0, y: 0 }, { x: 0, y: 0 }, null];
  const draw = () => { dot.style.transform = `rotate(${Math.atan2(at.y, at.x)}rad) translateX(${FINGER_ORBIT}px) scale(${Math.min(1, Math.hypot(at.x, at.y)).toFixed(3)})`; };
  const step = (now: number) => {
    const share = last === null ? 0 : 1 - Math.exp(Math.min(0, last - now) / GLIDE_MS);
    last = now;
    at = { x: at.x + (to.x - at.x) * share, y: at.y + (to.y - at.y) * share };
    const isThere = Math.hypot(to.x - at.x, to.y - at.y) < ARRIVED;
    draw();
    if (isThere || !dot.isConnected) last = null;
    else requestAnimationFrame(step);
  };
  draw();
  return (next) => {
    to = next;
    if (isStill()) { at = to; draw(); } else if (last === null) { last = performance.now(); requestAnimationFrame(step); }
  };
}

/** Chấm nên nằm đâu, dài 1 là ở mép đĩa. */
function dotFor(lit: number | null, { x, y }: Point): Point {
  const short = 1 / Math.max(1, Math.hypot(x, y));
  const pulled = { x: x * short, y: y * short };
  if (lit === null) return pulled;
  const spot = onCircle(0, 1, slotAngle(lit));
  return { x: spot.x + (pulled.x - spot.x) * PLAY, y: spot.y + (pulled.y - spot.y) * PLAY };
}

/** Dựng một vòng. Đang có vòng khác thì vòng đó lui đi ngay bên dưới, và vòng mới mang dấu của chế độ vừa chọn. */
function open(root: HTMLElement, { slots, title }: WheelOverlay, id: RingId): Ring {
  const filled = slots.flatMap((shown, slot) => (shown ? [{ shown, slot }] : []));
  const canvas = document.createElement('canvas');
  const disc = (name: string, r: number) => svg('circle', { class: name, cx: CENTER, cy: CENTER, r, pathLength: 1 });
  const finger = disc('finger', 11);
  const hold = disc('hold', HUB - 8);
  hold.style.animationDuration = `${CLOSE_GRIP_MS}ms`;
  const stage = element('div', title === null ? 'wheel' : 'wheel titled',
    canvas,
    svg('svg', { viewBox: `0 0 ${BOX} ${BOX}`, 'aria-hidden': 'true' }, ...filled.map(({ slot }) => face(slot)), disc('hub', HUB), hold, finger),
    element('ol', '', ...filled.map(({ shown, slot }) => label(slot, shown))),
    element('div', 'name'),
    ...(id === 'quick' || id === 'modes' ? [] : [element('div', 'badge', drawIcon(iconOf(id)))]));
  for (const gone of root.querySelectorAll('.wheel.left')) gone.remove();
  ring?.stage.classList.add('left', 'turned');
  root.append(styled(stage, { '--late': `${ring ? TURN_MS : 0}ms` }));
  sweep(canvas, ring ? TURN_MS : 0);
  return { stage, id, slots, took: null, steer: glide(finger) };
}

/** Tên ở giữa vòng. Thay cả phần tử để chữ mới hiện ra bằng một nhịp riêng. */
function say(stage: HTMLElement, title: string, hint: string): void {
  const name = stage.querySelector('.name')!;
  if (name.firstChild?.textContent === title) return;
  name.replaceChildren(element('strong', '', title), element('span', '', hint));
}

/** Giữ ngón thì việc của ô đang sáng được làm lại: mỗi lần làm là một nhịp nảy. */
function pulse(stage: HTMLElement): void {
  if (!isStill()) for (const lit of stage.querySelectorAll('.lit')) lit.animate([{ scale: 1.09 }, { scale: 1 }], { duration: PULSE_MS, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
}

function leave({ picked }: WheelOverlay): void {
  if (!ring) return;
  const { stage, slots, took } = ring;
  const shown = picked ? slots[picked.slot] : took;
  stage.classList.add('left', shown ? 'picked' : 'dropped');
  if (shown) stage.append(element('div', 'stamp', drawIcon(iconOf(shown.job))));
  ring = null;
}

/** Vòng chọn nhanh: mở quanh con trỏ, ô nào ngón chỉ tới thì sáng, lấy xong thì đóng dấu. Ô vừa lấy là một chế độ thì vòng của chế độ đó mở tiếp ngay tại chỗ. */
export function renderWheel(root: HTMLElement, view: WheelOverlay): void {
  const { wheel, picked, slots, title } = view;
  if (!wheel) return leave(view);
  if (ring?.id !== wheel.ring) ring = open(root, view, wheel.ring);
  const { stage } = ring;
  const { lit, pull, isPressed } = wheel;
  const shown = lit === null ? null : slots[lit];
  for (const node of stage.querySelectorAll<HTMLElement>('[data-slot]')) node.classList.toggle('lit', node.dataset.slot === String(lit));
  if (shown && picked?.ring === wheel.ring) {
    ring = { ...ring, took: shown };
    pulse(stage);
  }
  const { took } = ring;
  stage.classList.toggle('pressed', isPressed);
  stage.classList.toggle('held', shown?.isHeld ?? false);
  stage.classList.toggle('took', took !== null);
  const t = (key: string) => translate(view.language, key);
  if (shown) say(stage, slotName(shown.name), took ? '' : t(shown.isHeld ? 'wheel.hold' : 'wheel.take'));
  else say(stage, title ?? t('wheel.point'), t('wheel.cancel'));
  ring.steer(dotFor(lit, pull));
}
