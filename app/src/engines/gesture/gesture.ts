import type { Config } from '../../shared/config';
import { distance, palmsBetween } from '../../shared/geometry';
import type { Touch } from '../../shared/gestures';
import { extractFeatures, type HandFeatures, type HandSample } from './landmarks';
import { isCurled, isCurling, isFistHeld, isLyingFlat, isMiddleNear, isOpen, isReleased, isRolling, isRushing, touching, touchOf, type Finger, type HandTrace } from './touch';

/** Một thế tay. `since` là lần cuối tay còn đúng như `isOn`: lệch đủ lâu mới tính là đã đổi. */
interface Stance { isOn: boolean; since: number }

/** `fistSince` là từ lúc nào cả bàn tay đã thành nắm nghỉ mà ngón vẫn chưa tách ra. */
interface Contact { finger: Finger; touch: Touch; since: number; fistSince: number | null }

export interface GestureState {
  tracking: 'none' | 'recovering' | 'ready';
  t: number;
  since: number;
  /** Khung hình gần nhất còn thấy tay. */
  lastSeen: number;
  hand: HandFeatures | null;
  trail: readonly HandTrace[];
  /** Cú chạm đang diễn ra. */
  contact: Contact | null;
  /** Ngón phải tách ra kể từ lúc này rồi mới được chạm: lần nhả trước, hoặc lúc vừa giơ tay lên xong, vì khi giơ các ngón còn khép mở lung tung. */
  openSince: number;
  /** Những ngón vừa chạm tới, còn chờ thêm một khung hình cho chắc. */
  candidates: readonly Finger[];
  /** Bàn tay đang ở thế dẫn con trỏ: ngón trỏ duỗi thẳng theo hướng bàn tay. */
  aiming: Stance;
  /** Tổng ba đốt ngón trỏ, học lúc ngón đang thẳng rồi giữ cố định. null khi chưa thấy ngón thẳng lần nào. */
  indexLength: number | null;
  /** Cả bàn tay đang xoè hết cỡ. */
  splayed: Stance;
  /** Nắm tay, chỉ giơ ngón cái: thế để cuộn trang. */
  thumbing: Stance;
  /** Giơ chữ V: trỏ và giữa thẳng, tách nhau, hai ngón kia gập. */
  victory: Stance;
  /** Giơ thẳng bốn ngón, ngón cái gập vào lòng bàn tay. */
  four: Stance;
  /** Lần cuối các ngón còn co, kể từ cú bung trước. */
  closedAt: number;
  /** Nắm lại, kể cả nắm lỏng chưa tới mức nghỉ, mà không chạm gì. Chỉ để nhận cú bung. */
  gripped: Stance;
  /** Lần cuối còn nắm như thế, kể từ cú bung trước. */
  grippedAt: number;
  /** Bàn tay đang nắm lại hoặc buông thõng để nghỉ. */
  resting: Stance;
}

export interface GestureFrame {
  state: GestureState;
  /** Mất tay đủ lâu để coi là mất dấu: phải nhả mọi thứ đang giữ. */
  isLost: boolean;
  /** Ngón đang chạm ngón cái. Cùng một cú chạm có thể đổi từ một ngón thành cả hai. */
  touch: Touch | null;
  /** Đúng khung hình nhận ra một cú chạm mới, kể cả khi cú trước vừa mở ra đã chạm lại ngay. */
  isNew: boolean;
  /** Đúng khung hình nhận ra bàn tay vừa bung: từ co lại mà xoè hết các ngón ra. */
  isBurst: boolean;
  /** Mới đây tay còn nắm nghỉ: thế vừa hiện ra là do bật ngón từ nắm tay, không phải tình cờ gặp lúc đang làm việc khác. */
  isFromRest: boolean;
  /** Ngón giữa vừa bật lên, chứ không phải đã giơ sẵn từ trước. */
  isSprung: boolean;
  /** Ngón trỏ đã chạm nhưng ngón giữa cũng ở sát đó: còn chờ mới biết là một ngón hay cả hai. */
  isUnsure: boolean;
  /** Cả hai ngón đang cuộn vào lòng: ngón cái quẹt qua ngón trỏ lúc nắm lại trông y như chạm giữ, phải chờ xem tay có nắm hẳn không. */
  isFolding: boolean;
  /** Các ngón ở cạnh nhau vì tay đang nắm lại, buông xuống, đặt nằm hay lật cổ tay, không phải vì muốn làm gì. */
  isAccidental: boolean;
  /** Cả bàn tay đang lao đi. Lúc bấm thật thì bàn tay gần như đứng yên. */
  isRushing: boolean;
  /** Ngón sắp chạm: 0 là không, 1 là chắc chắn. Con trỏ được ghìm lại theo mức này. */
  starting: number;
}

/** Thiếu tay ngắn hơn mức này chỉ là model bỏ sót khung hình, chưa phải mất dấu. */
export const LOST_MS = 150;
export const RECOVERY_MS = 250;
const TRAIL_MS = 1000;
/** Thế tay phải đổi hẳn chừng này mới tính, để một khung hình đoán hụt không làm con trỏ khựng hay làm mất cú bấm. */
const AIMING_MS = { start: 50, stop: 80 };
const RESTING_MS = { start: 80, stop: 50 };
/**
 * Đang chỉ là khi ngón trỏ lệch khỏi hướng bàn tay không quá `bend` độ, và từ gốc tới đầu ngón dài ít nhất `straight` lần tổng ba đốt.
 * Đang dẫn con trỏ thì được lỏng hơn lúc mới vào thế, để không đứt quãng. Chúc hẳn ngón xuống để đưa con trỏ xuống (`lowered`) khác tay thả lỏng ở chỗ ngón vẫn thẳng.
 * Ngón hơi chúc mà góc đứng yên (`steady`, `STEADY`) thì vào thế được luôn: góc đo trong không gian nên đưa hay xoay cả bàn tay không làm nó đổi, chỉ ngón duỗi ra hay gập lại mới đổi.
 */
const POINTING = { start: { bend: 45, straight: 0.88 }, steady: { bend: 55, straight: 0.88 }, stay: { bend: 55, straight: 0.78 }, lowered: { bend: 75, straight: 0.9 } };
/** Góc xê dịch không quá `degrees` suốt `ms`, và có một khung hình cũ ít nhất `leastMs` để so. Đang chạm thì không tính, nhả rồi cũng chờ hết `afterTouchMs`: ngón còn đang duỗi về, cho đi sớm là con trỏ trôi khỏi chỗ vừa bấm. */
const STEADY = { ms: 100, leastMs: 60, degrees: 6, afterTouchMs: 500 };
const LENGTH_SMOOTHING_S = 2;
/**
 * Bung ba ngón: đang nắm tay, kể cả nắm lỏng, thì trong `withinMs` ngón trỏ và giữa bật thẳng ra xa ngón cái, hai ngón kia vẫn gập. Khác chữ V ở ngón cái:
 * bung thì nó thẳng (0,99) và xa ngón út (0,84 tới 0,97 lòng bàn tay), giơ chữ V thì nó gập (0,82 tới 0,91) và nằm gần (0,2 tới 0,5).
 */
const SPLAY = { fingers: 0.9, others: 1.05, thumb: 0.95, thumbToPinky: 0.75, gaps: [0.8, 1.1] } as const;
const BURST_MS = 500;
/** Ngón giữa duỗi dưới mức này là đang gập, như hai ngón kia của chữ V. */
const FOLDED_REACH = 0.95;
const SPLAY_MS = { start: 60, stop: 60 };
/**
 * Chỉ giơ ngón cái: thẳng, đứng, tách khỏi nắm tay (`apart`: giơ thật từ 0,55 lòng bàn tay, nắm nghỉ tới 0,27) và bốn ngón kia gập (`others`).
 * Tay tựa thì ngón cái nghiêng 50 tới 82 độ chứ ít khi đứng hẳn. Đang vuốt thì cổ tay lắc làm ngón nghiêng thêm, nên được lỏng hơn lúc mới giơ.
 */
const THUMB = { start: { straight: 0.95, lean: 90, apart: 0.45, others: 0.95 }, stay: { straight: 0.88, lean: 115, apart: 0.28, others: 1.05 } };
const THUMB_MS = { start: 80, stop: 120 };
/**
 * Chữ V. `spread` là hai đầu ngón cách nhau bao xa theo lòng bàn tay: giơ thật từ 0,53, còn dẫn con trỏ bằng cả hai ngón mà đứng yên thì tới 0,5.
 * Nhầm ở đây là đóng mất ứng dụng, nên thà bắt người dùng xoè rõ hai ngón.
 * `thumb`: người ta giơ chữ V thì gập ngón cái lên ngón áp út (cách 0,03 tới 0,19). Sắp bấm chuột phải thì trỏ và giữa cũng thẳng và tách như thế,
 * nhưng ngón cái chờ ở ngoài (0,35 tới 0,44); thiếu điều kiện này thì ngắm lâu một chút là mất cửa sổ đang dùng.
 */
const VICTORY = { start: { straight: 0.9, others: 0.95, spread: 0.55, thumb: 0.24 }, stay: { straight: 0.85, others: 1.05, spread: 0.47, thumb: 0.3 } };
/**
 * Bốn ngón. Tay xoè ra nghỉ thì ngón cái ở ngoài (`tuck` thường −0,5, hiếm khi quá 0,5), còn tay buông hờ thì bốn ngón gập ở gốc (`reach`). Trong 2,8 giờ ghi thật, tay tình cờ
 * đủ cả ba điều kiện này thì lâu nhất 0,7 giây. Tay ảo gập ngón cái, nhìn từ 12 góc, thì `tuck` từ 0,28 và `reach` từ 1,26.
 */
const FOUR = { start: { straight: 0.85, reach: 1.2, tuck: 0.25 }, stay: { straight: 0.8, reach: 1.15, tuck: 0.12 } };
/** Hai thế phải giữ. */
const POSED_MS = { start: 100, stop: 120 };
/** Ngón trỏ và ngón giữa cùng cuộn sâu hơn mức này là đang nắm tay lại để nghỉ. */
const FIST = { on: 0.78, off: 0.86 };
/**
 * Tay không thể đi xa chừng này giữa hai khung hình: model vừa bắt nhầm sang tay hoặc vật khác. Hạ tay điều khiển xuống thì model
 * bắt ngay sang tay kia đang để yên gần đó, nên tay mang nhãn khác chỉ được ở sát chỗ cũ.
 */
const JUMP_PALMS = { same: 2.5, other: 0.6 };
/** Lật cổ tay hay nắm tay lại chỉ làm ngón khép nhầm ngay lúc đó. Đã chụm vững rồi thì kéo tay lên xuống cũng nghiêng cổ tay và co ngón. */
const FORMING_MS = 150;
const BOUNCE_MS = 200;

export const initialGesture = (): GestureState => ({
  tracking: 'none', t: 0, since: 0, lastSeen: -Infinity, hand: null, trail: [], contact: null, openSince: 0, candidates: [],
  indexLength: null, aiming: { isOn: false, since: 0 }, splayed: { isOn: false, since: 0 }, thumbing: { isOn: false, since: 0 }, victory: { isOn: false, since: 0 }, four: { isOn: false, since: 0 }, closedAt: -Infinity, gripped: { isOn: false, since: 0 }, grippedAt: -Infinity, resting: { isOn: true, since: 0 },
});

function stance(was: Stance, wants: boolean, t: number, ms: { start: number; stop: number }): Stance {
  const isChanging = wants !== was.isOn;
  return isChanging && t - was.since < (wants ? ms.start : ms.stop) ? was : { isOn: wants, since: t };
}

function isSteady(bend: number, trail: readonly HandTrace[], { contact, openSince }: GestureState, t: number): boolean {
  const recent = trail.filter((p) => t - p.t <= STEADY.ms);
  return contact === null && t - openSince >= STEADY.afterTouchMs && recent.some((p) => t - p.t >= STEADY.leastMs) && recent.every((p) => Math.abs(p.bend - bend) <= STEADY.degrees);
}

/** Ngón trỏ duỗi thẳng theo hướng bàn tay. Ngón co lại mà đầu ngón vẫn nằm đúng hướng thì lộ ra vì ngắn hơn chiều dài thật. */
function isPointing({ bend, index }: HandFeatures, indexLength: number | null, isAiming: boolean, isStill: boolean): boolean {
  const limits = isAiming ? [POINTING.stay, POINTING.lowered] : [isStill ? POINTING.steady : POINTING.start];
  return limits.some((limit) => bend <= limit.bend && index.reach / (indexLength ?? index.bones) >= limit.straight);
}

/** Model đoán ba đốt lệch tới 10% giữa các khung hình, nên lấy trung bình dài của những lúc ngón chắc chắn đang thẳng. */
function learnLength(known: number | null, { bend, index }: HandFeatures, seconds: number): number | null {
  if (bend > POINTING.start.bend || index.reach / index.bones < POINTING.start.straight) return known;
  return known === null ? index.bones : known + (index.bones - known) * (1 - Math.exp(-seconds / LENGTH_SMOOTHING_S));
}

const isSplayed = ({ victory, thumb, splay, gaps }: HandFeatures) => victory.straight >= SPLAY.fingers && victory.others <= SPLAY.others
  && thumb.straight >= SPLAY.thumb && splay.thumb >= SPLAY.thumbToPinky && gaps[0] >= SPLAY.gaps[0] && gaps[1] >= SPLAY.gaps[1];

function isThumbUp({ thumb }: HandFeatures, isOn: boolean): boolean {
  const limit = THUMB[isOn ? 'stay' : 'start'];
  return thumb.straight >= limit.straight && thumb.lean <= limit.lean && thumb.apart >= limit.apart && thumb.others <= limit.others;
}

function isVictory({ victory, spread }: HandFeatures, isOn: boolean): boolean {
  const limit = VICTORY[isOn ? 'stay' : 'start'];
  return victory.straight >= limit.straight && victory.others <= limit.others && spread >= limit.spread && victory.thumb <= limit.thumb;
}

function isFour({ splay, four }: HandFeatures, isOn: boolean): boolean {
  const limit = FOUR[isOn ? 'stay' : 'start'];
  return splay.straight >= limit.straight && four.reach >= limit.reach && four.tuck >= limit.tuck;
}

/** Đang bám tay nào thì giữ tay đó, kể cả khi nhãn trái/phải chập chờn; chỉ dùng nhãn lúc bắt đầu. */
function chooseHand(hands: readonly HandFeatures[], previous: HandFeatures | null, side: Config['hand']): HandFeatures | null {
  const isRight = (h: HandFeatures) => h.side.toLowerCase() === side;
  if (previous) {
    const near = hands.filter((h) => palmsBetween(previous.center, h.center, previous.palm) <= JUMP_PALMS[isRight(h) ? 'same' : 'other']);
    return near.sort((a, b) => distance(a.center, previous.center) - distance(b.center, previous.center))[0] ?? null;
  }
  return hands.filter(isRight).sort((a, b) => b.palm.y - a.palm.y)[0] ?? null;
}

type Step = Pick<GestureState, 'contact' | 'openSince' | 'candidates'> & { isNew: boolean };

/** Cú chạm sau thêm một khung hình: chạm mới, giữ tiếp, thành cả hai ngón, hay đã nhả. */
function stepContact({ contact, openSince, candidates }: GestureState, hand: HandFeatures, trail: readonly HandTrace[], isResting: boolean, t: number, isEasy: boolean): Step {
  const fistSince = contact && isResting ? (contact.fistSince ?? t) : null;
  if (contact && !isFistHeld(contact.since, fistSince, t) && !(contact.touch === 'both' ? isReleased(contact.since, trail) : isOpen(contact.finger, contact.since, trail))) {
    const touch = contact.touch === 'both' ? 'both' : touchOf(contact.finger, hand, trail, contact.since);
    return { contact: { ...contact, touch, fistSince }, openSince, candidates: [], isNew: false };
  }
  // Nhả rồi thì ngón nào cũng phải tách ra lại mới được chạm tiếp. Thả cú chụm ba thì các ngón còn nảy vào nhau thêm một lúc.
  const from = contact ? t + (contact.touch === 'both' ? BOUNCE_MS : 0) : openSince;
  const fingersOn = touching(hand, trail, from, isEasy);
  const [finger] = fingersOn.filter((f) => candidates.includes(f)).sort((a, b) => hand.gaps[a] - hand.gaps[b]);
  if (finger === undefined) return { contact: null, openSince: from, candidates: fingersOn, isNew: false };
  return { contact: { finger, touch: touchOf(finger, hand, trail, t), since: t, fistSince: null }, openSince: from, candidates: [], isNew: true };
}

/** Bước của máy trạng thái cử chỉ cho một khung hình. Hàm thuần: cùng đầu vào cho cùng đầu ra. `isEasy` là chạm hờ cũng tính, vì đang chọn trong vòng. */
export function stepGesture(state: GestureState, hands: readonly HandSample[], t: number, aspect: number, side: Config['hand'], isEasy = false): GestureFrame {
  const hand = chooseHand(hands.map((h) => extractFeatures(h, aspect)), state.tracking === 'none' ? null : state.hand, side);
  const quiet = { isLost: false, touch: state.contact?.touch ?? null, isNew: false, isBurst: false, isFromRest: false, isSprung: false, isUnsure: false, isFolding: false, isAccidental: false, isRushing: false, starting: 0 };
  if (!hand) {
    const isLost = state.tracking !== 'none' && t - state.lastSeen >= LOST_MS;
    return isLost ? { ...quiet, state: { ...initialGesture(), indexLength: state.indexLength, t }, isLost, touch: null } : { ...quiet, state: { ...state, t } };
  }
  if (state.tracking === 'none') return { ...quiet, state: { ...initialGesture(), indexLength: state.indexLength, tracking: 'recovering', t, since: t, lastSeen: t, hand } };

  const isReady = state.tracking === 'ready' || t - state.since >= RECOVERY_MS;
  const trail = [...state.trail.filter((p) => t - p.t <= TRAIL_MS), { t, center: hand.center, gaps: hand.gaps, reaches: hand.reaches, spread: hand.spread, bend: hand.bend, across: hand.across }];
  const isFist = Math.max(...hand.reaches) < (state.resting.isOn ? FIST.off : FIST.on);
  const resting = stance(state.resting, isFist || !hand.isRaised, t, RESTING_MS);
  const indexLength = learnLength(state.indexLength, hand, Math.min(t - state.lastSeen, LOST_MS) / 1000);
  const aiming = stance(state.aiming, hand.isRaised && isPointing(hand, indexLength, state.aiming.isOn, isSteady(hand.bend, trail, state, t)), t, AIMING_MS);
  const { isNew, ...step } = isReady ? stepContact(state, hand, trail, resting.isOn, t, isEasy) : { contact: null, openSince: t, candidates: [], isNew: false };
  const { contact } = step;
  const isForming = contact !== null && t - contact.since <= FORMING_MS;
  const splayed = stance(state.splayed, isSplayed(hand), t, SPLAY_MS);
  const thumbing = stance(state.thumbing, isReady && hand.isRaised && contact === null && isThumbUp(hand, state.thumbing.isOn), t, THUMB_MS);
  const isPosing = isReady && hand.isRaised && contact === null;
  const victory = stance(state.victory, isPosing && !isSplayed(hand) && isVictory(hand, state.victory.isOn), t, POSED_MS);
  const four = stance(state.four, isPosing && isFour(hand, state.four.isOn), t, POSED_MS);
  const isFromRest = t - state.closedAt <= BURST_MS;
  const gripped = stance(state.gripped, contact === null && Math.max(...hand.reaches) < FIST.off, t, RESTING_MS);
  const isBurst = isReady && splayed.isOn && !state.splayed.isOn && hand.isRaised && contact === null && t - state.grippedAt <= BURST_MS;
  const closedAt = isBurst ? -Infinity : isReady && resting.isOn ? t : state.closedAt;
  const grippedAt = isBurst ? -Infinity : isReady && (resting.isOn || gripped.isOn) ? t : state.grippedAt;
  return {
    state: {
      tracking: isReady ? 'ready' : 'recovering', t, since: state.since, lastSeen: t, hand, trail, ...step, indexLength, aiming, splayed, thumbing, victory, four, closedAt, gripped, grippedAt, resting,
    },
    isLost: false, touch: contact?.touch ?? null, isNew, isBurst, isFromRest,
    isSprung: trail.some((p) => t - p.t <= BURST_MS && p.reaches[1] < FOLDED_REACH),
    isUnsure: contact?.touch === 'index' && isMiddleNear(hand),
    isFolding: isCurling((contact ?? state.contact)?.finger ?? 0, hand),
    isAccidental: resting.isOn || isLyingFlat(hand, state.contact !== null) || (isForming && (isRolling(hand, trail) || (contact.touch === 'both' && isCurled(hand)))),
    isRushing: isRushing(hand, trail),
    starting: step.candidates.length > 0 ? 1 : 0,
  };
}
