import { isSwipe, TAP, type Label } from '../../shared/gestures';
import glyphs from './glyphs.json';

/** Các đốt xương nối 21 điểm của MediaPipe. */
export const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]] as const;
export const FINGERTIP = 8;
/** Đầu ngón làm việc trong thế tay đó được tô cam. */
const ACTIVE_TIP: Partial<Record<Label, number>> = { Point: FINGERTIP, Pinch: FINGERTIP, [TAP]: 12 };
const ARROWS = { Swipe_Left: 'M42 8H8m0 0 6-6M8 8l6 6', Swipe_Right: 'M6 8h34m0 0-6-6m6 6-6 6', Swipe_Up: 'M42 44V10m0 0-6 6m6-6 6 6', Swipe_Down: 'M42 6v34m0 0-6-6m6 6 6-6' };

/** Hình thế tay vẽ từ chính landmark mà model nhìn thấy, cùng kiểu với khung xương trên hình camera. */
export function Glyph({ gesture }: { gesture: Label }) {
  const swipe = isSwipe(gesture as never) ? (gesture as keyof typeof ARROWS) : null;
  const points = glyphs[(swipe ? 'Open_Palm' : gesture === TAP ? 'Victory' : gesture) as keyof typeof glyphs] as [number, number][];
  const tip = points[ACTIVE_TIP[gesture] ?? -1];
  return (
    <svg className={`glyph ${swipe ? 'swipe' : ''}`} viewBox="-2 -2 52 52" aria-hidden="true">
      <g className="hand">
        {BONES.map((bone) => <polyline key={bone.join()} points={bone.map((i) => points[i]!.join()).join(' ')} />)}
        {tip && <circle cx={tip[0]} cy={tip[1]} r="4.5" />}
      </g>
      {swipe && <path d={ARROWS[swipe]} />}
    </svg>
  );
}
