import type { Point } from '../../shared/geometry';
import type { Touch } from '../../shared/gestures';
import { useApp } from './store';

/** Thế tay của từng việc: ngón trỏ thẳng để dẫn con trỏ, hai kiểu chạm, giơ ngón cái để cuộn, bung cả bàn tay để chọn ứng dụng, giơ chữ V để đóng ứng dụng, và nắm hờ để nghỉ. */
export type Pose = 'move' | Exclude<Touch, 'both'> | 'scroll' | 'burst' | 'victory' | 'rest';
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
  victory: { hand: { ...CURLED, index: ['20.6 29', '17.4 19', '14.8 12', '12.4 5.6'], middle: ['27.4 28', '30.4 17.6', '33 11', '35.6 4.8'] }, free: ['index', 'middle'] },
  burst: { hand: OPEN, free: ['thumb', 'index', 'middle', 'ring', 'pinky'] },
  rest: { hand: CURLED, free: [] },
};

/** Thế tay thôi thì chưa đủ nói: cuộn phải lắc cổ tay nên có hai mũi tên cong quanh đầu ngón cái, đóng ứng dụng phải giữ nên có đồng hồ. */
const SIGNS: Partial<Record<Pose, { path: string; place: string }>> = {
  scroll: { path: 'M4.2 13.5C5.6 9 8.6 5.6 13 3.4M7.6 2.4L13 3.4L11.4 8.6M2.8 32.5C3.2 37 4.8 40.8 7.6 44M8.4 38.4L7.6 44L2.2 43.2', place: '' },
  victory: { path: 'M2 38a6 6 0 1 0 12 0a6 6 0 1 0 -12 0M8 34.6V38.4H10.6', place: 'translate(10 5) scale(0.82)' },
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

/**
 * Nắm tay chìa ngón cái, vẽ theo ảnh tay thật: bốn ngón gập xuống lòng tay, ngón cái dày ở gốc và thuôn dần.
 * Ngón cái ở đây không vẽ được bằng một nét đều như các thế khác: nó thành cái que cắm vào nắm tay.
 */
const FOLDED = ['M42.4 21V27.6', 'M37 17.8V28.8', 'M30.8 16.4V29.4', 'M24.4 17.6V27.6'];
const ThumbOut = () => (
  <>
    <path className="palm" d="M22 28C28 26 38 26 45 27C46 34 44.6 39 40 42.8C34.4 46.4 26.4 45.6 21.4 41.8C18.6 38.8 19 32 22 28Z" />
    {FOLDED.map((d, i) => <g key={d}><path className="halo" d={d} /><path className={i < 2 ? 'idle' : undefined} d={d} /></g>)}
    <path className="crease" d="M10.6 23.2C14.6 26.6 18.6 28.6 23 30.6C26.8 32.4 28.8 34.6 29.8 37.8" />
    <path className="palm" d="M3.6 27.6C1.4 23.8 6.4 19.6 9.8 22.4C13.6 26 17.8 28.4 22.4 30.4C26.4 32.2 28.2 34.6 29.2 37.8L21.6 42.2C13.8 39.4 7.6 34 3.6 27.6Z" />
    <circle cx="6.8" cy="25" r="2" />
  </>
);

function Fingers({ pose }: { pose: Exclude<Pose, 'scroll'> }) {
  const { hand, meet, free } = POSES[pose];
  // Áp út và út chỉ có việc khi bung cả bàn tay.
  const side = pose === 'burst' ? undefined : 'idle';
  const dot = (place: string, r: number) => <circle key={place} cx={at(place).x} cy={at(place).y} r={r} />;
  return (
    <>
      <FingerShape joints={hand.pinky} className={side} />
      <FingerShape joints={hand.ring} className={side} />
      <FingerShape joints={hand.index} />
      <FingerShape joints={hand.middle} />
      <path className="palm" d={PALM} />
      <FingerShape joints={hand.thumb} />
      {free.map((finger) => dot(hand[finger][3], 1.9))}
      {meet && <g className="meet">{dot(meet, 4)}</g>}
    </>
  );
}

export function Hand({ pose }: { pose: Pose }) {
  const { state: { config } } = useApp();
  const sign = SIGNS[pose];
  return (
    <svg className={`hand ${config.hand}`} viewBox="0 0 50 48" aria-hidden="true">
      {sign && <path className={`sign for-${pose}`} d={sign.path} />}
      <g transform={sign?.place || undefined}>{pose === 'scroll' ? <ThumbOut /> : <Fingers pose={pose} />}</g>
    </svg>
  );
}
