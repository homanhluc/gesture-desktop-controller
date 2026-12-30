import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { HandSample } from '../src/engines/gesture/landmarks';
import type { Vec3 } from '../src/shared/geometry';
import type { Gesture } from '../src/shared/gestures';
import { unpackHand, type PackedHand } from '../src/shared/recording';

interface RawHand { side: 'Left' | 'Right'; label: string; score: number; landmarks: number[][]; world: number[][] }
interface Raw { aspect: number; frames: { t: number; hands: RawHand[] }[] }
const vec = ([x, y, z]: number[]): Vec3 => ({ x: x!, y: y!, z: z! });
const read = (name: string): unknown => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/${name}`, import.meta.url))).toString());

/**
 * Landmark của 44 giây tay thật trước webcam laptop: khuỷu tay tì bàn, tay nhiều lúc che mặt và nhoè do vung nhanh.
 * Chỉ có toạ độ, không có hình ảnh. Tạo từ video khác: node harness/virtual-hand/trace.mjs <video> <out.json.gz>
 */
export function loadRealHand(): { aspect: number; frames: { t: number; hands: HandSample[] }[] } {
  const raw = read('real-hand.json.gz') as Raw;
  return { aspect: raw.aspect, frames: raw.frames.map((f) => ({ t: f.t, hands: f.hands.map((h) => ({ ...h, landmarks: h.landmarks.map(vec), world: h.world.map(vec) })) })) };
}

/** Mốc thời gian (giây) xem bằng mắt trên video gốc. */
export const TRUTH = {
  /** Chỉ hoặc chữ L → chụm → mở ra. */
  clicks: [2.47, 3.17, 8.0, 8.95, 9.77],
  /** Chữ L khép lại rồi nắm: chấp nhận được là một lần bấm, vì hai ngón có chụm thật. */
  ambiguous: [[10.6, 11.5], [28.95, 30.4]] as const,
  swipesLeft: [31.05, 31.5, 32.05, 33.05, 33.6],
  /** Hất bàn tay từ trên xuống. */
  swipesDown: [36.0, 36.47, 36.95],
  handLeaves: 43.5,
};

/** Khoảng thời gian (giây) mà mỗi cử chỉ thật phải được nhận, xem bằng mắt trên khung xương tay. */
type Window = readonly [gesture: Gesture, from: number, to: number];
interface RawSegment { name: string; aspect: number; expected: Window[]; allowed: Window[]; frames: { t: number; hands: PackedHand[] }[] }
export interface RealSegment extends Omit<RawSegment, 'frames'> { frames: { t: number; hands: HandSample[] }[] }

/**
 * Các đoạn cắt từ những lần người dùng thật chạy app: cú vuốt và động tác dễ nhầm với vuốt, lúc di chuột liên tục,
 * lúc vẽ vòng chỉ bằng ngón trỏ, và cú bấm khi tay gần như đứng yên.
 */
export function loadRealMoves(): Record<'swipes' | 'pointing' | 'circles' | 'clicks', RealSegment[]> {
  const raw = read('real-moves.json.gz') as Record<'swipes' | 'pointing' | 'circles' | 'clicks', RawSegment[]>;
  const unpack = (segments: RawSegment[]) => segments.map((s) => ({ ...s, frames: s.frames.map((f) => ({ t: f.t, hands: f.hands.map(unpackHand) })) }));
  return { swipes: unpack(raw.swipes), pointing: unpack(raw.pointing), circles: unpack(raw.circles), clicks: unpack(raw.clicks) };
}
