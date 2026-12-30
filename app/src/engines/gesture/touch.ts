import { palmsBetween, type Point } from '../../shared/geometry';
import type { Touch } from '../../shared/gestures';
import type { HandFeatures, Pair } from './landmarks';

/** Những gì cần nhớ về bàn tay ở một khung hình. */
export interface HandTrace { t: number; center: Point; gaps: Pair; reaches: Pair }
/** Ngón đầu tiên chạm tới ngón cái: 0 là trỏ, 1 là giữa. */
export type Finger = 0 | 1;

/**
 * Đang chạm: khoảng cách tính bằng lòng bàn tay, trên hình và trong không gian. Ngón phải còn duỗi, vì ngón cái hay tựa lên ngón giữa
 * đang cuộn khi người ta trỏ bằng ngón trỏ.
 */
const ON = { gap: 0.22, depth: 0.42, reach: 0.85 };
/**
 * Chụm cả ba: ngón giữa chạm thật, ngón trỏ cũng ở ngay đó, hai đầu ngón sát nhau và cùng duỗi. Thiếu điều cuối thì bấm bằng
 * ngón trỏ với ngón giữa cuộn hờ bên dưới cũng giống hệt trên hình.
 */
const BOTH = { index: 0.3, spread: 0.3, reach: 0.92 };
/** Ngón đã tách khỏi ngón cái khi xa chừng này. */
const APART_GAP = 0.28;
/** Trước lúc chạm ngón phải tách ra và duỗi: ngón đang cuộn mở ra cũng quẹt ngang ngón cái. */
const READY = { reach: 0.9, withinMs: 800 };
/**
 * Ngón mở ra là xa thêm `rise` so với lúc sát nhất trong `withinMs` gần đây. Model đoán hụt cũng làm khoảng cách nảy lên, nhưng khi đó
 * ngón lại co vào quá `curl`. Đã giữ quá `heldMs` thì phải thấy hai khung hình liền, để một khung hình hụt không làm rơi thứ đang kéo.
 */
const OPENING = { rise: 0.12, curl: 0.04, wide: 0.36, withinMs: 400, heldMs: 300 };

const isOn = ({ gaps, depths, reaches }: HandFeatures, finger: Finger) => gaps[finger] <= ON.gap && depths[finger] <= ON.depth && reaches[finger] >= ON.reach;

/** Ngón đang chạm, null nếu không ngón nào chạm hay ngón đó chưa từng tách ra kể từ `since`. */
export function touching(hand: HandFeatures, trail: readonly HandTrace[], since: number): Finger | null {
  const { t } = trail.at(-1)!;
  const wasApart = (finger: Finger) => trail.some((p) => p.t >= since && t - p.t <= READY.withinMs && p.gaps[finger] >= APART_GAP && p.reaches[finger] >= READY.reach);
  const found = ([0, 1] as const).filter((finger) => isOn(hand, finger) && wasApart(finger));
  return found.length === 2 && hand.gaps[1] < hand.gaps[0] ? 1 : (found[0] ?? null);
}

export function touchOf(finger: Finger, hand: HandFeatures): Touch {
  const isBoth = isOn(hand, 1) && hand.gaps[0] <= BOTH.index && hand.depths[0] <= ON.depth && hand.spread <= BOTH.spread && Math.min(...hand.reaches) >= BOTH.reach;
  return isBoth ? 'both' : finger === 0 ? 'index' : 'middle';
}

/** Ngón đang chạm từ lúc `since` đã mở ra chưa. */
export function isOpen(finger: Finger, since: number, trail: readonly HandTrace[]): boolean {
  const { t } = trail.at(-1)!;
  const recent = trail.filter((p) => p.t >= since && t - p.t <= OPENING.withinMs);
  const tightest = recent.reduce((a, b) => (b.gaps[finger] < a.gaps[finger] ? b : a));
  const hasOpened = ({ gaps, reaches }: HandTrace) => gaps[finger] >= OPENING.wide || (
    gaps[finger] >= APART_GAP && gaps[finger] - tightest.gaps[finger] >= OPENING.rise && reaches[finger] >= tightest.reaches[finger] - OPENING.curl);
  return recent.slice(t - since < OPENING.heldMs ? -1 : -2).every(hasOpened);
}

/** Cả bàn tay đang lao đi: giơ lên, hạ xuống hay với sang chỗ khác. Lúc bấm thật thì tay gần như đứng yên. */
const RUSH = { palms: 0.25, withinMs: 140 };
export function isRushing({ center, palm }: HandFeatures, trail: readonly HandTrace[]): boolean {
  const { t } = trail.at(-1)!;
  const start = trail.find((p) => t - p.t <= RUSH.withinMs)!;
  return palmsBetween(start.center, center, palm) > RUSH.palms;
}
