/** Chạm đầu ngón trỏ, giữa, áp út, út vào đầu ngón cái. Mọi bộ bốn số theo ngón trong engine cũng xếp theo thứ tự này. */
export const TOUCHES = ['Pinch', 'Pinch_Middle', 'Pinch_Ring', 'Pinch_Pinky'] as const;
/** Thế tay lấy nhãn từ MediaPipe rồi đối chiếu lại bằng hình học landmark. */
export const POSES = ['Open_Palm', 'Closed_Fist', 'Victory', 'Thumb_Up', 'Thumb_Down', 'ILoveYou'] as const;
/** Cử chỉ chuyển động, tự phát hiện theo thời gian. Làm xong là hết, không có lúc nhả. */
export const SWIPES = ['Swipe_Left', 'Swipe_Right', 'Swipe_Up', 'Swipe_Down'] as const;
export const GESTURES = [...TOUCHES, ...POSES, ...SWIPES] as const;

export type Touch = (typeof TOUCHES)[number];
export type Pose = (typeof POSES)[number];
export type Swipe = (typeof SWIPES)[number];
export type Gesture = (typeof GESTURES)[number];
/** Thêm lúc ngón cái đang dẫn con trỏ: không gán hành động khác được. */
export type Label = Gesture | 'Point';

export const isTouch = (g: Gesture): g is Touch => (TOUCHES as readonly string[]).includes(g);
export const isPose = (g: Gesture): g is Pose => (POSES as readonly string[]).includes(g);
export const isSwipe = (g: Gesture): g is Swipe => (SWIPES as readonly string[]).includes(g);
