import type { Point } from '../../shared/geometry';
import type { Touch } from '../../shared/gestures';
import { useApp } from './store';

/** Thế tay của từng việc: ngón trỏ thẳng để dẫn con trỏ, ba kiểu chạm, chụm ba ngón rồi kéo để cuộn, bung cả bàn tay để chọn ứng dụng, và nắm hờ để nghỉ. */
export type Pose = 'move' | Touch | 'scroll' | 'burst' | 'rest';
type Finger = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
/** Gốc, hai khớp và đầu ngón, trên khung 50 × 48, nhìn như soi gương tay phải. */
type Joints = readonly [string, string, string, string];

const PALM = 'M17.6 26C22 23 34 22.5 38 28C40.5 32 38.4 38 36.4 41.4C33.8 45.8 25.6 46.4 20.6 42.9C16 39.6 15 36 15.6 32C16 29.5 16.4 27.6 17.6 26Z';
const OPEN: Record<Finger, Joints> = {
  thumb: ['21 39', '14 35.5', '9.5 28.5', '6.2 21.5'], index: ['21 29', '19.5 19', '18.3 12.5', '17.2 6.8'], middle: ['27 28', '27 17', '27.2 10', '27.4 4.4'],
  ring: ['32.3 29', '34 18.5', '35.4 12.5', '36.8 7.2'], pinky: ['36 32', '40.5 24.5', '42.8 20', '45 15.8'],
};
/** Các ngón co lại, ngón cái gác lên trên. */
const CURLED: Record<Finger, Joints> = {
  thumb: ['18 39.5', '10 35', '16 30.5', '33 31.5'], index: ['20.6 29', '20.4 25', '20.6 22.5', '20.8 21'], middle: ['27.4 28', '27.6 24', '27.8 21.5', '27.8 20'],
  ring: ['33 28.5', '33.6 25', '33.8 22.5', '33.8 21'], pinky: ['37.4 31', '38.8 28', '39.2 26', '39.2 24.4'],
};
/** `meet` là chỗ các đầu ngón chạm nhau, `free` là đầu ngón có nghĩa mà lúc này đang để không. */
const POSES: Record<Exclude<Pose, 'scroll'>, { hand: Record<Finger, Joints>; meet?: string; free: readonly Finger[] }> = {
  move: { hand: { ...CURLED, index: ['20.6 29', '20.4 18', '20.8 11.5', '21.4 5'] }, free: ['index'] },
  index: { hand: { ...OPEN, thumb: ['21 39', '12.5 37', '7 31.5', '8 23.6'], index: ['21 29', '20 13.5', '10.5 9.5', '8.4 18'] }, meet: '8.1 20.8', free: ['middle'] },
  middle: { hand: { ...OPEN, thumb: ['21 39', '12.5 39.5', '6.5 35.5', '8.6 29.4'], index: ['20.5 29', '17 19', '14.6 11.5', '12.6 4.6'], middle: ['28.5 31', '29 17.5', '14.5 14.5', '10 23.6'] }, meet: '9.3 26.6', free: ['index'] },
  both: { hand: { ...OPEN, thumb: ['21 39', '12.5 37.5', '7.2 33', '8.6 26'], index: ['21 29', '16 13', '6 11.5', '5.6 20'], middle: ['28 30', '28 12.5', '15.5 8.5', '12 19.5'] }, meet: '8.8 22.6', free: [] },
  burst: { hand: OPEN, free: ['thumb', 'index', 'middle', 'ring', 'pinky'] },
  rest: { hand: CURLED, free: [] },
};

/** Hai việc chung một thế chụm: kéo thì cuộn nên có mũi tên, giữ yên thì đóng ứng dụng nên có đồng hồ. */
const SIGNS: Partial<Record<Pose, string>> = {
  scroll: 'M6 20V7M2 11L6 7L10 11M6 28V41M2 37L6 41L10 37',
  both: 'M2 38a6 6 0 1 0 12 0a6 6 0 1 0 -12 0M8 34.6V38.4H10.6',
};

const at = (text: string): Point => { const [x, y] = text.split(' ').map(Number); return { x: x!, y: y! }; };
const between = (a: string, b: string, share = 0.5) => { const [p, q] = [at(a), at(b)]; return `${p.x + (q.x - p.x) * share} ${p.y + (q.y - p.y) * share}`; };
const curve = (start: string, [, q, r, tip]: Joints) => `M${start}Q${q} ${between(q, r)}Q${r} ${tip}`;

/** Quầng màu nền tách ngón này khỏi phần nằm sau nó. Nó bắt đầu từ giữa đốt đầu, để gốc ngón vẫn liền với bàn tay. */
function FingerShape({ joints, className }: { joints: Joints; className?: string }) {
  return (
    <>
      <path className="halo" d={curve(between(joints[0], joints[1], 0.65), joints)} />
      <path className={className} d={curve(joints[0], joints)} />
    </>
  );
}

export function Hand({ pose }: { pose: Pose }) {
  const { state: { config } } = useApp();
  const sign = SIGNS[pose];
  const { hand, meet, free } = POSES[pose === 'scroll' ? 'both' : pose];
  // Áp út và út chỉ có việc khi bung cả bàn tay.
  const side = pose === 'burst' ? undefined : 'idle';
  const dot = (place: string, r: number) => <circle key={place} cx={at(place).x} cy={at(place).y} r={r} />;
  return (
    <svg className={`hand ${config.hand}`} viewBox="0 0 50 48" aria-hidden="true">
      {sign && <path className={`sign for-${pose}`} d={sign} />}
      <g transform={sign ? 'translate(10 5) scale(0.82)' : undefined}>
        <FingerShape joints={hand.pinky} className={side} />
        <FingerShape joints={hand.ring} className={side} />
        <FingerShape joints={hand.index} />
        <FingerShape joints={hand.middle} />
        <path className="palm" d={PALM} />
        <FingerShape joints={hand.thumb} />
        {free.map((finger) => dot(hand[finger][3], 1.9))}
        {meet && <g className="meet">{dot(meet, 4)}</g>}
      </g>
    </svg>
  );
}
