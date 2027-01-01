import { palmsBetween, type Point, type Vec3 } from '../../shared/geometry';
import type { Touch } from '../../shared/gestures';
import { rollBetween, type HandFeatures, type Pair } from './landmarks';

/** Những gì cần nhớ về bàn tay ở một khung hình. */
export interface HandTrace { t: number; center: Point; gaps: Pair; reaches: Pair; spread: number; bend: number; across: Vec3 }
/** Ngón chạm tới ngón cái: 0 là trỏ, 1 là giữa. */
export type Finger = 0 | 1;

/**
 * Đang chạm: khoảng cách tính bằng lòng bàn tay. Ngón phải còn duỗi, vì ngón cái hay tựa lên ngón giữa đang cuộn khi người ta trỏ
 * bằng ngón trỏ.
 */
const ON = { gap: 0.22, reach: 0.85 };
/**
 * Chạm thật thì ngón khép vào nhanh; quay cổ tay hay để tay hờ thì các ngón chỉ trôi lại gần nhau trên hình. Ngón giữa ở xa ngón cái hơn
 * nên phải đi xa hơn. Riêng ngón trỏ khép từ từ mà đã sát `firmGap` thì vẫn tính, vì người ta hay giữ nhẹ rồi mới kéo.
 */
const CLOSING = { near: 0.1, far: 0.25, withinMs: 200, firmGap: 0.12 };
/** Hai khung hình cách nhau quá `frameMs` là có quãng hụt. Ngón khép đúng lúc đó thì không ai thấy nó nhanh, nên quãng hụt không tính vào `withinMs`, tối đa `ms`. */
const HOLE = { frameMs: 70, ms: 150 };
/**
 * Chạm khẽ, trỏ rồi giữa: ngón khép vào rồi dừng ở `gap`, chưa sát tới `ON.gap`. Phải đợi ngón dừng (`still`) chứ không nới `ON.gap`: nới thì cú chạm sâu
 * bắt đầu sớm hơn, đúng lúc tay còn đang đi, và bị bỏ.
 */
const SOFT = [{ gap: 0.25, still: 0.02, closed: 0.15 }, { gap: 0.27, still: 0.03, closed: CLOSING.far }] as const;
/**
 * Chạm ngón giữa mà ngón trỏ nằm gần đó. Chụm cả ba thật thì ngón trỏ phải cong xuống tới ngón cái, trung bình từ 67° trong mọi cú đã soi; dưới `bend` là nó vẫn đang chĩa,
 * nên là chuột phải. Hai đầu ngón cách nhau quá `spread` là ngón giữa đang cuộn vào lòng chứ không phải đưa ra chạm.
 */
const AIMED = { bend: 60, spread: 0.9 };
/** Ngón trỏ thẳng hẳn thì từ vài góc camera ngón giữa bị khuất, và model tưởng nó co tới chừng này dù đang chạm thật. */
const HIDDEN_MIDDLE = { bend: 40, reach: 0.75 };
/** Chụm cả ba: ngón giữa vừa khép vào chạm thật, ngón trỏ cũng ở ngay đó, và hai đầu ngón sát nhau. */
const BOTH = { index: 0.3, spread: 0.3, reach: 0.8 };
/**
 * Bàn tay chĩa về camera thì model tưởng ngón giữa đang cuộn, nên không thấy nó khép vào. Giữ tới `ms` mà ngón giữa vẫn nằm sát đó thì là
 * chụm cả ba. Kéo bằng ngón trỏ thì ngón giữa cách ngón cái từ 0,3, hoặc cuộn lại và cách ngón trỏ từ 0,34.
 */
const HELD = { ms: 200, gap: 0.28, spread: 0.3 };
export const isMiddleNear = ({ gaps, spread }: Pick<HandTrace, 'gaps' | 'spread'>): boolean => gaps[1] <= HELD.gap && spread <= HELD.spread;
/** Ngón đã tách khỏi ngón cái khi xa chừng này. */
const APART_GAP = 0.28;
/** Trước lúc chạm ngón phải tách ra và duỗi: ngón đang cuộn mở ra cũng quẹt ngang ngón cái. */
const READY = { reach: 0.9, withinMs: 800 };
/**
 * Ngón mở ra là xa thêm `rise` so với lúc sát nhất trong `withinMs` gần đây. Model đoán hụt cũng làm khoảng cách nảy lên, nhưng khi đó
 * ngón lại co vào quá `curl`. Đã giữ quá `heldMs` thì phải thấy hai khung hình liền, để một khung hình hụt không làm rơi thứ đang kéo.
 * Đang giữ mà ngón chỉ trôi ra từ từ, không bật ra, thì phải xa tới `drifted` mới là thả: kéo lâu ngón hay lỏng dần.
 */
const OPENING = { rise: 0.12, curl: 0.04, wide: 0.36, drifted: 0.42, withinMs: 400, heldMs: 300 };

/** Ngón đã khép vào từ `palms` lòng bàn tay trở lên, tính từ lúc xa nhất trong khoảng `withinMs` trước `since`. */
function hasClosed(finger: Finger, palms: number, trail: readonly HandTrace[], since: number, withinMs: number = CLOSING.withinMs): boolean {
  let [farthest, hole] = [0, 0];
  for (let i = trail.length - 1; i >= 0; i--) {
    const { t, gaps } = trail[i]!;
    if (since - t - Math.min(hole, HOLE.ms) > withinMs) break;
    farthest = Math.max(farthest, gaps[finger]);
    if (t <= since) hole += Math.max(0, t - (trail[i - 1]?.t ?? t) - HOLE.frameMs);
  }
  return farthest - trail.at(-1)!.gaps[finger] >= palms;
}

/** Ba đầu ngón đang ở cạnh nhau trên hình, dù là chụm thật hay chỉ thẳng hàng. */
const isTogether = ({ gaps, reaches, spread }: Pick<HandTrace, 'gaps' | 'reaches' | 'spread'>) => gaps[1] <= ON.gap && gaps[0] <= BOTH.index && spread <= BOTH.spread && Math.min(...reaches) >= BOTH.reach;

/** Thế tay mà ngón cái tựa sẵn lên ngón trỏ, hoặc lên ngón giữa đang duỗi: đang chỉ mà đổi sang thế này thì ra cú bấm. */
export const isOnFinger = ({ gaps, reaches }: Pick<HandFeatures, 'gaps' | 'reaches'>): boolean => gaps[0] <= SOFT[0].gap || (gaps[1] <= SOFT[1].gap && reaches[1] >= ON.reach);

/**
 * Lúc vòng chọn đang mở thì ngón trỏ khép hờ hay khép chậm cũng là chạm: khi đó không có gì để kéo hay bấm nhầm, và người dùng vừa nhìn ô vừa chạm nên ngón khép nhẹ hơn.
 * Trong bản ghi thật, luật thường bỏ mất 6 cú như vậy trên 29 cú.
 */
const EASY = { gap: 0.3, closed: 0.2, withinMs: 400 };

/** Những ngón vừa chạm tới. Ngón chưa từng tách ra kể từ `since` thì không tính. */
export function touching(hand: HandFeatures, trail: readonly HandTrace[], since: number, isEasy = false): Finger[] {
  const { t } = trail.at(-1)!;
  const wasApart = (finger: Finger) => trail.some((p) => p.t >= since && t - p.t <= READY.withinMs && p.gaps[finger] >= APART_GAP && p.reaches[finger] >= READY.reach);
  const isMeant = (finger: Finger) => (finger === 1 || isTogether(hand) ? hasClosed(finger, CLOSING.far, trail, t) : hand.gaps[0] <= CLOSING.firmGap || hasClosed(0, CLOSING.near, trail, t));
  const hasStopped = (finger: Finger) => Math.abs(trail.at(-1)!.gaps[finger] - (trail.at(-2)?.gaps[finger] ?? Infinity)) <= SOFT[finger].still;
  const isSoft = (finger: Finger) => hand.gaps[finger] <= SOFT[finger].gap && hasStopped(finger) && hasClosed(finger, SOFT[finger].closed, trail, t)
    && (finger === 0 || (hand.bend < AIMED.bend && hand.spread <= AIMED.spread));
  const isExtended = (finger: Finger) => hand.reaches[finger] >= (finger === 1 && hand.bend < HIDDEN_MIDDLE.bend ? HIDDEN_MIDDLE.reach : ON.reach);
  const isLight = (finger: Finger) => isEasy && finger === 0 && hand.gaps[0] <= EASY.gap && hasClosed(0, EASY.closed, trail, t, EASY.withinMs);
  return ([0, 1] as const).filter((finger) => isExtended(finger) && wasApart(finger) && (isLight(finger) || ((hand.gaps[finger] <= ON.gap || isSoft(finger)) && isMeant(finger))));
}

const mean = (values: readonly number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
const isHeldTogether = (held: readonly HandTrace[]) => mean(held.map((p) => p.gaps[1])) <= HELD.gap && mean(held.map((p) => p.spread)) <= HELD.spread;
/** Suốt cú chạm, ngón trỏ vẫn chĩa và không chạm ngón cái. Lấy trung bình, vì lúc nhả thì ngón cái hay lướt qua ngón trỏ một khung hình. */
const isIndexAimed = (held: readonly HandTrace[]) => mean(held.map((p) => p.gaps[0])) > ON.gap && mean(held.map((p) => p.bend)) < AIMED.bend;

/**
 * Kể từ lúc ngón trỏ còn tách, có lúc nó và ngón giữa cùng khép vào tới khi ba đầu ngón ở cạnh nhau. Phải cùng khép: đang giữ ngón trỏ mà model đoán
 * ngón giữa nhảy lung tung thì không phải chụm cả ba.
 */
function hasGathered(trail: readonly HandTrace[], since: number): boolean {
  return trail.some((p, i) => {
    if (!isTogether(p)) return false;
    const [until, from] = [trail.slice(0, i + 1), Math.min(p.t, since)];
    return hasClosed(1, CLOSING.far, until, from) && hasClosed(0, CLOSING.near, until, from);
  });
}

/**
 * Cú chạm bắt đầu bằng `finger` từ lúc `since` là cú chạm gì. Chạm nhanh mà ngón giữa vốn đã ở gần đó thì vẫn là bấm bằng ngón trỏ.
 * Sắp thành giữ, hoặc vừa hụt khung hình, thì xét cả lúc trước đó: đã chụm cả ba mà ngón giữa hơi bật ra trên hình thì vẫn là chụm. Không nhớ điều đó
 * thì cú chụm biến thành đè và kéo chuột trái.
 */
export function touchOf(finger: Finger, hand: HandFeatures, trail: readonly HandTrace[], since: number): Touch {
  const held = trail.filter((p) => p.t >= since);
  if (finger === 1 && isIndexAimed(held)) return 'middle';
  const isHeld = trail.at(-1)!.t - since >= HELD.ms;
  const sinceApart = trail.slice(trail.findLastIndex((p) => p.gaps[0] > BOTH.index));
  const hasHole = sinceApart.some((p, i) => i > 0 && p.t - sinceApart[i - 1]!.t > HOLE.frameMs);
  const isBoth = (isTogether(hand) && hasClosed(1, CLOSING.far, trail, since))
    || ((isHeld || hasHole) && (finger === 0 || isTogether(hand)) && hasGathered(sinceApart, since))
    || (isHeld && isHeldTogether(held));
  return isBoth ? 'both' : finger === 0 ? 'index' : 'middle';
}

/**
 * Đang giữ mà nắm cả bàn tay lại để nghỉ: ngón trỏ co vào lòng chứ không mở ra, nhưng đã rời ngón cái. Kéo thật cũng có lúc ngón co như nắm tay,
 * khi đó ngón vẫn dính ngón cái (khe dưới `APART_GAP`).
 */
const FOLDED = { reach: 0.86, ms: 200 };
function isFolded(finger: Finger, since: number, trail: readonly HandTrace[]): boolean {
  const { t } = trail.at(-1)!;
  return t - since >= FOLDED.ms && trail.filter((p) => t - p.t <= FOLDED.ms).every((p) => p.gaps[finger] >= APART_GAP && Math.max(...p.reaches) < FOLDED.reach);
}

/**
 * Cả hai ngón còn co tới chừng này thì khe rộng ra là vì ngón đang cuộn vào lòng để nắm tay, chưa phải nhấc lên. Bấm trái thật mà model đoán ngón co thì một hai khung hình sau nó đã duỗi lại;
 * còn chuột phải thì ngón trỏ lúc nào cũng duỗi từ 0,9.
 */
const CURLING: Pair = [0.8, 0.86];
export const isCurling = (finger: Finger, { reaches }: Pick<HandTrace, 'reaches'>): boolean => Math.max(...reaches) < CURLING[finger];

/**
 * Đang chạm mà cả bàn tay thành nắm nghỉ từ lúc `fistSince`. Nắm ngay trong `soonMs` sau cú chạm là bấm xong rồi co tay về, hoặc ngón cái quẹt ngón trỏ lúc nắm lại: sau `ms` là buông.
 * Chụm vững rồi mới co thì là đang kéo bằng ngón cong, trong bản ghi thật lâu nhất 0,9 giây; quá `lateMs` thì không còn là kéo.
 */
const FIST_HELD = { soonMs: 700, ms: 150, lateMs: 1200 };
export const isFistHeld = (since: number, fistSince: number | null, t: number): boolean =>
  fistSince !== null && t - fistSince >= (fistSince - since <= FIST_HELD.soonMs ? FIST_HELD.ms : FIST_HELD.lateMs);

/** Ngón đang chạm từ lúc `since` đã mở ra chưa. */
export function isOpen(finger: Finger, since: number, trail: readonly HandTrace[]): boolean {
  if (isFolded(finger, since, trail)) return true;
  const { t } = trail.at(-1)!;
  const recent = trail.filter((p) => p.t >= since && t - p.t <= OPENING.withinMs);
  const tightest = recent.reduce((a, b) => (b.gaps[finger] < a.gaps[finger] ? b : a));
  const hasOpened = ({ gaps, reaches }: HandTrace) => {
    if (isCurling(finger, { reaches })) return false;
    const hasRisen = gaps[finger] - tightest.gaps[finger] >= OPENING.rise;
    if (gaps[finger] >= OPENING.wide) return hasRisen || t - since < OPENING.heldMs || gaps[finger] >= OPENING.drifted;
    return gaps[finger] >= APART_GAP && hasRisen && reaches[finger] >= tightest.reaches[finger] - OPENING.curl;
  };
  return recent.slice(t - since < OPENING.heldMs ? -1 : -2).every(hasOpened);
}

/** Thả cú chụm ba ngón: cả hai ngón mở, hoặc một ngón rời hẳn ra hai khung hình liền. Đang chụm thật thì một ngón vẫn hay nảy ra một khung hình. */
export function isReleased(since: number, trail: readonly HandTrace[]): boolean {
  return ([0, 1] as const).every((finger) => isOpen(finger, since, trail)) || ([0, 1] as const).some((finger) => trail.slice(-2).every((p) => p.gaps[finger] >= OPENING.wide));
}

/** Cả bàn tay đang lao đi: giơ lên, hạ xuống hay với sang chỗ khác. Lúc bấm thật thì tay gần như đứng yên. */
const RUSH = { palms: 0.25, withinMs: 140 };
export function isRushing({ center, palm }: HandFeatures, trail: readonly HandTrace[]): boolean {
  const { t } = trail.at(-1)!;
  const start = trail.find((p) => t - p.t <= RUSH.withinMs)!;
  return palmsBetween(start.center, center, palm) > RUSH.palms;
}

/**
 * Cổ tay đang lật làm các ngón chồng lên nhau trên hình như đang chụm: ngón trỏ sát ngón giữa, hoặc bàn tay quay cạnh về camera.
 * Chụm thật thì bàn tay lật chưa tới 15°; hai ngón còn tách xa nhau thì lật bao nhiêu cũng không nhầm được.
 */
const ROLL = { degrees: 25, withinMs: 300, spread: 0.3, flatness: 0.3 };
export function isRolling(hand: HandFeatures, trail: readonly HandTrace[]): boolean {
  const { t } = trail.at(-1)!;
  const isOverlapping = hand.spread <= ROLL.spread || hand.flatness <= ROLL.flatness;
  return isOverlapping && rollBetween(trail.find((p) => t - p.t <= ROLL.withinMs)!, hand) > ROLL.degrees;
}

/** Ba ngón ở gần nhau vì đang nắm tay nghỉ chứ không phải chụm: chụm thật thì ngón trỏ và ngón giữa vẫn duỗi, trung bình từ 0,89. */
const CURLED = 0.86;
export const isCurled = ({ reaches }: HandFeatures): boolean => (reaches[0] + reaches[1]) / 2 < CURLED;

/** Bàn tay đặt nằm hoặc chúc về phía camera: các ngón chồng lên nhau trên hình, chạm hay không cũng giống nhau. Cú chạm bắt đầu lúc tay còn thấy rõ thì số đo chập chờn qua ngưỡng một hai khung hình không làm mất nó. */
const LYING = { start: 1.05, stay: 1.2 };
export const isLyingFlat = ({ flatness }: HandFeatures, isTouching: boolean): boolean => flatness > LYING[isTouching ? 'stay' : 'start'];
