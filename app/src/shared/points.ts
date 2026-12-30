/** Các điểm trên bàn tay mà người dùng chọn được cho con trỏ đi theo. */
export const POINTER_POINTS = ['palm', 'thumb', 'index', 'middle', 'ring', 'pinky', 'knuckle'] as const;
export type PointerPoint = (typeof POINTER_POINTS)[number];

/** Điểm đó là trung bình của những landmark nào trong 21 điểm của MediaPipe. */
export const POINT_LANDMARKS: Readonly<Record<PointerPoint, readonly number[]>> = {
  thumb: [4], index: [8], middle: [12], ring: [16], pinky: [20],
  /** Gốc ngón trỏ. */
  knuckle: [5],
  palm: [0, 5, 9, 13, 17],
};
