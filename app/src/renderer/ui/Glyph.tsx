import type { Point } from '../../shared/geometry';
import { isSwipe, type FingerStyle, type Label } from '../../shared/gestures';
import { POINT_LANDMARKS, type PointerPoint } from '../../shared/points';
import glyphs from './glyphs.json';

/** Các đốt xương nối 21 điểm của MediaPipe. */
export const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]] as const;
export const HANDS = Object.fromEntries(Object.entries(glyphs).map(([name, points]) => [name, points.map(([x, y]) => ({ x: x!, y: y! }))])) as Record<keyof typeof glyphs, Point[]>;
/** Kiểu búng vẽ khác kiểu chạm ở những nhãn này; các nhãn khác thì hình trùng tên nhãn. */
const FLICKED: Partial<Record<Label, keyof typeof glyphs>> = { Point: 'Grip', Finger_Index: 'Flick_Index', Finger_Middle: 'Flick_Middle', Finger_Ring: 'Flick_Ring', Finger_Pinky: 'Flick_Pinky' };
const FINGER_POINTS: Partial<Record<Label, PointerPoint>> = { Finger_Index: 'index', Finger_Middle: 'middle', Finger_Ring: 'ring', Finger_Pinky: 'pinky' };
const ARROWS = { Swipe_Left: 'M42 8H8m0 0 6-6M8 8l6 6', Swipe_Right: 'M6 8h34m0 0-6-6m6 6-6 6', Swipe_Up: 'M42 44V10m0 0-6 6m6-6 6 6', Swipe_Down: 'M42 6v34m0 0-6-6m6 6 6-6' };

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;
/** Chỗ của điểm đó trên một bàn tay 21 điểm. */
export function placeOf(hand: readonly Point[], point: PointerPoint): Point {
  const parts = POINT_LANDMARKS[point].map((i) => hand[i]!);
  return { x: mean(parts.map((p) => p.x)), y: mean(parts.map((p) => p.y)) };
}

/** Đầu ngón thì cả ngón được tô cam; gốc ngón và lòng bàn tay chỉ là một chấm. */
function fingerTo(hand: readonly Point[], point: PointerPoint): readonly Point[] {
  const tip = POINT_LANDMARKS[point][0]!;
  return POINT_LANDMARKS[point].length === 1 && tip % 4 === 0 ? hand.slice(tip - 3, tip + 1) : [];
}

/** Hình thế tay vẽ từ chính landmark mà model nhìn thấy, cùng kiểu với khung xương trên hình camera. */
export function Glyph({ gesture, fingers, point = FINGER_POINTS[gesture] }: { gesture: Label; fingers?: FingerStyle; point?: PointerPoint }) {
  const swipe = isSwipe(gesture as never) ? (gesture as keyof typeof ARROWS) : null;
  const hand = HANDS[(swipe ? 'Open_Palm' : (fingers === 'flick' && FLICKED[gesture]) || gesture) as keyof typeof glyphs];
  const at = point && placeOf(hand, point);
  const line = (from: readonly Point[]) => from.map((p) => `${p.x},${p.y}`).join(' ');
  return (
    <svg className={`glyph ${swipe ? 'swipe' : ''}`} viewBox="-2 -2 52 52" aria-hidden="true">
      <g className="hand">
        {BONES.map((bone) => <polyline key={bone.join()} points={line(bone.map((i) => hand[i]!))} />)}
        {point && <polyline className="finger" points={line(fingerTo(hand, point))} />}
        {at && <circle cx={at.x} cy={at.y} r="4.5" />}
      </g>
      {swipe && <path d={ARROWS[swipe]} />}
    </svg>
  );
}
