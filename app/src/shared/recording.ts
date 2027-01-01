import type { Phase } from '../engines/action';
import type { HandSample } from '../engines/gesture';
import type { Command, Picked } from '../engines/session';
import type { Display } from '../engines/pointer';
import type { Config } from './config';
import type { Point, Rect, Vec3 } from './geometry';
import type { Touch } from './gestures';
import type { Cue } from './lesson';
import type { CameraStatus, ControlMode, NoticeCode, PlatformInfo } from './ipc';
import type { RingId } from './wheel';

/** Bàn tay nén gọn: toạ độ nhân 10 000 rồi làm tròn, đủ chính xác tới 0,1 px ở 1280×720. */
export interface PackedHand { side: 'Left' | 'Right'; label: string; score: number; points: number[]; world: number[] }

/** Từng dòng của file ghi. Đủ để chạy lại toàn bộ phiên điều khiển bằng engine mới và so với lúc ghi. */
export type RecordEntry =
  | { type: 'start'; version: string; platform: PlatformInfo; config: Config; displays: readonly Display[] }
  | { type: 'config'; config: Config }
  | { type: 'displays'; displays: readonly Display[] }
  | { type: 'mode'; mode: ControlMode }
  | { type: 'camera'; status: CameraStatus; label: string | null; width: number; height: number; fps: number }
  | { type: 'notice'; code: NoticeCode }
  /** Người dùng bấm "Vừa bị sai": lỗi nằm trong vài giây ngay trước dòng này. */
  | { type: 'mark' }
  /** App vừa bảo người dùng làm việc này, trong `ms` tới. `t` cùng đồng hồ với khung hình. */
  | { type: 'cue'; cue: Cue; t: number; ms: number }
  | {
    type: 'frame'; t: number; aspect: number; inferenceMs: number; latencyMs: number; brightness: number | null; hands: PackedHand[]; head?: Rect | null;
    phase: Phase; touch: Touch | null; cursor: Point | null; commands: readonly Command[];
    /** Vòng đang mở và ô đang sáng. */
    ring?: RingId; lit?: number | null;
    /** Ô vừa lấy. Trước khi có vòng chế độ thì chỉ là số ô của vòng chọn nhanh. */
    picked?: Picked | number;
  };

const SCALE = 1e4;
const round = (value: number, scale: number) => Math.round(value * scale) / scale;
const pack = (points: readonly Vec3[]) => points.flatMap((p) => [p.x, p.y, p.z].map((v) => Math.round(v * SCALE)));
const unpack = (values: readonly number[]): Vec3[] => Array.from({ length: values.length / 3 }, (_, i) => ({ x: values[i * 3]! / SCALE, y: values[i * 3 + 1]! / SCALE, z: values[i * 3 + 2]! / SCALE }));

export const packHand = (h: HandSample): PackedHand => ({ side: h.side, label: h.label, score: round(h.score, 1e3), points: pack(h.landmarks), world: pack(h.world) });
export const unpackHand = (h: PackedHand): HandSample => ({ side: h.side, label: h.label, score: h.score, landmarks: unpack(h.points), world: unpack(h.world) });
