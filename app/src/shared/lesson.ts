/** Các việc app ra đề để ghi dữ liệu có nhãn. `chin` và `head` là hai lúc tay không định điều khiển. */
export const CUES = ['index', 'middle', 'drag', 'move', 'rest', 'chin', 'head'] as const;
export type Cue = (typeof CUES)[number];

/** Việc đang làm cùng người dùng mà không điều khiển chuột: ghi mẫu một cử chỉ, hoặc ra đề. */
export type Lesson =
  | { type: 'sample'; take: number; of: number; problem: 'everyday' | 'builtin' | 'taken' | 'different' | null; isHolding: boolean }
  /** `n` là 0 trong lúc chờ bắt đầu, khi đó `cue` là việc đầu tiên. */
  | { type: 'drill'; cue: Cue; n: number; of: number; ms: number };
