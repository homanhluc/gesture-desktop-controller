import { palmsBetween, type Point, type Vec3 } from '../../shared/geometry';
import type { Touch } from '../../shared/gestures';
import { rollBetween, type HandFeatures, type Pair } from './landmarks';

/** Những gì cần nhớ về bàn tay ở một khung hình. */
export interface HandTrace { t: number; center: Point; gaps: Pair; reaches: Pair; spread: number; across: Vec3 }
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
/**
 * Chạm khẽ bằng ngón trỏ: ngón khép vào rồi dừng ở `gap`, chưa sát tới `ON.gap`. Phải đợi ngón dừng (`still`) chứ không nới `ON.gap`: nới thì cú chạm sâu
 * bắt đầu sớm hơn, đúng lúc tay còn đang đi, và bị bỏ.
 */
const SOFT = { gap: 0.25, still: 0.02, closed: 0.15 };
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
function hasClosed(finger: Finger, palms: number, trail: readonly HandTrace[], since: number): boolean {
  const before = trail.filter((p) => since - p.t <= CLOSING.withinMs).map((p) => p.gaps[finger]);
  return Math.max(...before) - trail.at(-1)!.gaps[finger] >= palms;
}

/** Ba đầu ngón đang ở cạnh nhau trên hình, dù là chụm thật hay chỉ thẳng hàng. */
const isTogether = ({ gaps, reaches, spread }: HandFeatures) => gaps[1] <= ON.gap && gaps[0] <= BOTH.index && spread <= BOTH.spread && Math.min(...reaches) >= BOTH.reach;

/** Thế tay mà ngón cái tựa sẵn lên ngón trỏ, hoặc lên ngón giữa đang duỗi: đang chỉ mà đổi sang thế này thì ra cú bấm. */
export const isOnFinger = ({ gaps, reaches }: Pick<HandFeatures, 'gaps' | 'reaches'>): boolean => gaps[0] <= ON.gap || (gaps[1] <= ON.gap && reaches[1] >= ON.reach);

/** Những ngón vừa chạm tới. Ngón chưa từng tách ra kể từ `since` thì không tính. */
export function touching(hand: HandFeatures, trail: readonly HandTrace[], since: number): Finger[] {
  const { t } = trail.at(-1)!;
  const wasApart = (finger: Finger) => trail.some((p) => p.t >= since && t - p.t <= READY.withinMs && p.gaps[finger] >= APART_GAP && p.reaches[finger] >= READY.reach);
  const isMeant = (finger: Finger) => (finger === 1 || isTogether(hand) ? hasClosed(finger, CLOSING.far, trail, t) : hand.gaps[0] <= CLOSING.firmGap || hasClosed(0, CLOSING.near, trail, t));
  const isSoft = hand.gaps[0] <= SOFT.gap && Math.abs(trail.at(-1)!.gaps[0] - (trail.at(-2)?.gaps[0] ?? Infinity)) <= SOFT.still && hasClosed(0, SOFT.closed, trail, t);
  const isNear = (finger: Finger) => hand.gaps[finger] <= ON.gap || (finger === 0 && isSoft);
  return ([0, 1] as const).filter((finger) => isNear(finger) && hand.reaches[finger] >= ON.reach && wasApart(finger) && isMeant(finger));
}

const mean = (values: readonly number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
function isHeldTogether(trail: readonly HandTrace[], since: number): boolean {
  const held = trail.filter((p) => p.t >= since);
  return trail.at(-1)!.t - since >= HELD.ms && mean(held.map((p) => p.gaps[1])) <= HELD.gap && mean(held.map((p) => p.spread)) <= HELD.spread;
}

/** Cú chạm bắt đầu bằng `finger` từ lúc `since` là cú chạm gì. Chạm nhanh mà ngón giữa vốn đã ở gần đó thì vẫn là bấm bằng ngón trỏ. */
export function touchOf(finger: Finger, hand: HandFeatures, trail: readonly HandTrace[], since: number): Touch {
  const isBoth = (isTogether(hand) && hasClosed(1, CLOSING.far, trail, since)) || isHeldTogether(trail, since);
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

/** Ngón đang chạm từ lúc `since` đã mở ra chưa. */
export function isOpen(finger: Finger, since: number, trail: readonly HandTrace[]): boolean {
  if (isFolded(finger, since, trail)) return true;
  const { t } = trail.at(-1)!;
  const recent = trail.filter((p) => p.t >= since && t - p.t <= OPENING.withinMs);
  const tightest = recent.reduce((a, b) => (b.gaps[finger] < a.gaps[finger] ? b : a));
  const hasOpened = ({ gaps, reaches }: HandTrace) => {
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

/** Bàn tay đặt nằm hoặc chúc về phía camera: các ngón chồng lên nhau trên hình, chạm hay không cũng giống nhau. */
const LYING_FLATNESS = 1.05;
export const isLyingFlat = ({ flatness }: HandFeatures): boolean => flatness > LYING_FLATNESS;
