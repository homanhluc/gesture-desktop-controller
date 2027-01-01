import { jointsOf, type HandShape } from '../../engines/gesture';
import { ringOf } from '../../shared/actions';
import type { Point } from '../../shared/geometry';
import { isSwappable, type Touch } from '../../shared/gestures';
import type { Cue } from '../../shared/lesson';
import { iconOf } from './icons';
import { useApp } from './store';

/** Thế tay của từng việc: ngón trỏ thẳng để dẫn con trỏ, hai kiểu chạm, giơ ngón cái để cuộn, bung ba ngón, giơ chữ V, giơ bốn ngón, và nắm hờ để nghỉ. */
export type Pose = 'move' | Exclude<Touch, 'both'> | 'scroll' | 'burst' | 'victory' | 'four' | 'rest';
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
type Drawn = Exclude<Pose, 'scroll'> | 'open';
const POSES: Record<Drawn, { hand: Record<Finger, Joints>; meet?: string; free: readonly Finger[] }> = {
  move: { hand: { ...CURLED, index: ['20.6 29', '20.4 18', '20.8 11.5', '21.4 5'] }, free: ['index'] },
  index: { hand: { ...OPEN, thumb: ['21 39', '12.5 37', '7 31.5', '8 23.6'], index: ['21 29', '20 13.5', '10.5 9.5', '8.4 18'] }, meet: '8.1 20.8', free: ['middle'] },
  middle: { hand: { ...OPEN, thumb: ['21 39', '12.5 39.5', '6.5 35.5', '8.6 29.4'], index: ['20.5 29', '17 19', '14.6 11.5', '12.6 4.6'], middle: ['28.5 31', '29 17.5', '14.5 14.5', '10 23.6'] }, meet: '9.3 26.6', free: ['index'] },
  victory: { hand: { ...CURLED, index: ['20.6 29', '17.4 19', '14.8 12', '12.4 5.6'], middle: ['27.4 28', '30.4 17.6', '33 11', '35.6 4.8'] }, free: ['index', 'middle'] },
  burst: { hand: { ...CURLED, thumb: OPEN.thumb, index: OPEN.index, middle: OPEN.middle }, free: ['thumb', 'index', 'middle'] },
  four: {
    hand: { thumb: ['19 40', '12.6 35.4', '18.6 31', '29 34.2'], index: ['20.8 29', '19.4 18.6', '19 12', '18.8 5.8'], middle: ['27 28', '26.8 17', '26.9 10', '27 3.6'], ring: ['32.3 29', '33.8 18.5', '34.6 12', '35.2 6.4'], pinky: ['36 32', '39.8 24.2', '41.8 19', '43.4 14.4'] },
    free: ['index', 'middle', 'ring', 'pinky'],
  },
  open: { hand: OPEN, free: [] },
  rest: { hand: CURLED, free: [] },
};

/** Thế tay thôi thì chưa đủ nói: cuộn phải lắc cổ tay nên có hai mũi tên cong quanh đầu ngón cái, chữ V mở vòng chọn nhanh nên có vòng sáu chấm. `place` là chỗ của bàn tay, `at` là chỗ của hình kèm. */
const SIGNS: Partial<Record<Pose, { path: string; place?: string; at?: string }>> = {
  scroll: { path: 'M4.2 13.5C5.6 9 8.6 5.6 13 3.4M7.6 2.4L13 3.4L11.4 8.6M2.8 32.5C3.2 37 4.8 40.8 7.6 44M8.4 38.4L7.6 44L2.2 43.2' },
  victory: { path: iconOf({ preset: 'quickWheel' }).solid!, place: 'translate(10.5 4) scale(0.92)', at: 'translate(-0.5 12) scale(0.84)' },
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
    <circle className="tip" cx="6.8" cy="25" r="2.4" />
  </>
);

function Fingers({ pose }: { pose: Drawn }) {
  const { hand, meet, free } = POSES[pose];
  // Trừ lúc giơ cả bốn ngón, áp út và út không có việc gì.
  const side = pose === 'open' || pose === 'four' ? undefined : 'idle';
  const dot = (place: string, r: number) => <circle key={place} className="tip" cx={at(place).x} cy={at(place).y} r={r} />;
  return (
    <>
      <FingerShape joints={hand.pinky} className={side} />
      <FingerShape joints={hand.ring} className={side} />
      <FingerShape joints={hand.index} />
      <FingerShape joints={hand.middle} />
      <path className="palm" d={PALM} />
      <FingerShape joints={hand.thumb} />
      {free.map((finger) => dot(hand[finger][3], 2.4))}
      {meet && dot(meet, 4)}
    </>
  );
}

export function Hand({ pose }: { pose: Pose }) {
  const { state: { config } } = useApp();
  // Chữ V đã gán việc khác thì không mở vòng nữa.
  const sign = pose === 'victory' && ringOf(config.gestures.victory.action) !== 'quick' ? undefined : SIGNS[pose];
  return (
    <svg className={`hand ${config.hand}`} viewBox="0 0 50 48" aria-hidden="true">
      {sign && <path className={`sign for-${pose}`} transform={sign.at} d={sign.path} />}
      <g transform={sign?.place}>{pose === 'scroll' ? <ThumbOut /> : <Fingers pose={pose} />}</g>
    </svg>
  );
}

/** Chống cằm và gãi đầu: người bán thân mờ, cẳng tay đậm, và bàn tay lấy từ hình có sẵn thu nhỏ đặt vào chỗ chạm. */
const PERSON = 'M29 7C35.6 7 39.4 12 39 18.4C38.6 25 34.8 30.4 29.6 30.4C24.2 30.4 20.2 25 19.8 18.4C19.4 12 22.6 7 29 7ZM14 48C15 39.4 20.4 36 29.4 36C38.6 36 44 39.4 46 48Z';
const ON_HEAD = {
  chin: { arm: 'M11 48L18.6 38', pose: 'rest', place: 'translate(13.6 23.4) rotate(18 10 10) scale(0.38)' },
  head: { arm: 'M4 47L5.6 24.5', pose: 'open', place: 'translate(1 5.4) rotate(24 10 10) scale(0.42)' },
} as const;
const DRAG_ARROW = 'M20 44.5H46M40.5 39.5L46 44.5L40.5 49.5';

/** Hình của một đề: phần lớn là thế tay đã có trong hướng dẫn. */
export function CueHand({ cue }: { cue: Cue }) {
  const { state: { config } } = useApp();
  if (cue !== 'chin' && cue !== 'head' && cue !== 'drag') return <Hand pose={cue} />;
  return (
    <svg className={`hand ${config.hand}`} viewBox={cue === 'drag' ? '0 0 50 52' : '0 0 50 48'} aria-hidden="true">
      {cue === 'drag'
        ? <><Fingers pose="index" /><path className="halo" d={DRAG_ARROW} /><path className="sign" d={DRAG_ARROW} /></>
        : <><path className="person" d={PERSON} /><path className="halo" d={ON_HEAD[cue].arm} /><path className="arm" d={ON_HEAD[cue].arm} /><g className="at-rest" transform={ON_HEAD[cue].place}><Fingers pose={ON_HEAD[cue].pose} /></g></>}
    </svg>
  );
}

const CHAINS = [[17, 18, 19, 20], [13, 14, 15, 16], [9, 10, 11, 12], [5, 6, 7, 8], [1, 2, 3, 4]];
const PALM_RING = [0, 1, 5, 9, 13, 17];
/** Bàn tay chiếm chừng này của khung 50 × 48, chừa chỗ cho bề dày ngón. */
const ROOM = { width: 41, height: 39 };

/** Vẽ lại đúng thế tay người dùng đã giơ lúc ghi mẫu. Ngón xa camera vẽ trước. */
export function OwnHand({ take }: { take: HandShape }) {
  const { state: { config } } = useApp();
  const joints = jointsOf(take).map((p) => ({ ...p, x: -p.x }));
  const [xs, ys] = [joints.map((p) => p.x), joints.map((p) => p.y)];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const size = Math.min(ROOM.width / (right - left), ROOM.height / (bottom - top));
  const line = (chain: readonly number[]) => `M${chain.map((i) => `${(25 + (joints[i]!.x - (left + right) / 2) * size).toFixed(1)} ${(24 + (joints[i]!.y - (top + bottom) / 2) * size).toFixed(1)}`).join('L')}`;
  const depth = (chain: readonly number[]) => chain.reduce((sum, i) => sum + joints[i]!.z, 0);
  return (
    <svg className={`hand own ${config.hand}`} viewBox="0 0 50 48" aria-hidden="true">
      <path className="palm" d={`${line(PALM_RING)}Z`} />
      <path className="knuckles" d={`${line(PALM_RING)}Z`} />
      {CHAINS.toSorted((a, b) => depth(b) - depth(a)).map((chain) => <g key={chain[0]}><path className="halo" d={line(chain.slice(1))} /><path d={line(chain)} /></g>)}
    </svg>
  );
}

/** Thế tay đang dùng cho một việc: thế có sẵn, hoặc thế người dùng đã tự đặt để thay nó. */
export function CurrentHand({ pose }: { pose: Pose }) {
  const { state: { config: { gestures } } } = useApp();
  const take = isSwappable(pose) ? gestures[pose].takes?.[0] : undefined;
  return take ? <OwnHand take={take} /> : <Hand pose={pose} />;
}
