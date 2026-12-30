/** Một ngón ra hiệu, làm bằng cách nào thì theo `FINGER_STYLES`. Mọi bộ bốn số theo ngón trong engine cũng xếp theo thứ tự này. */
export const FINGERS = ['Finger_Index', 'Finger_Middle', 'Finger_Ring', 'Finger_Pinky'] as const;
/**
 * Hai cách ra hiệu bằng ngón tay, mỗi chế độ dùng một. `flick`: bàn tay nắm hờ, búng ngón ra. `touch`: bàn tay thả lỏng, chạm đầu
 * ngón vào ngón cái.
 */
export const FINGER_STYLES = ['flick', 'touch'] as const;
/** Thế tay lấy nhãn từ MediaPipe rồi đối chiếu lại bằng hình học landmark. */
export const POSES = ['Open_Palm', 'Closed_Fist', 'Victory', 'Thumb_Up', 'Thumb_Down', 'ILoveYou'] as const;
/** Cử chỉ chuyển động, tự phát hiện theo thời gian. Làm xong là hết, không có lúc nhả. */
export const SWIPES = ['Swipe_Left', 'Swipe_Right', 'Swipe_Up', 'Swipe_Down'] as const;
export const GESTURES = [...FINGERS, ...POSES, ...SWIPES] as const;

export type Finger = (typeof FINGERS)[number];
export type FingerStyle = (typeof FINGER_STYLES)[number];
export type Pose = (typeof POSES)[number];
export type Swipe = (typeof SWIPES)[number];
export type Gesture = (typeof GESTURES)[number];
/** Thêm lúc bàn tay đang dẫn con trỏ: không gán hành động khác được. */
export type Label = Gesture | 'Point';

export const isFinger = (g: Gesture): g is Finger => (FINGERS as readonly string[]).includes(g);
export const isPose = (g: Gesture): g is Pose => (POSES as readonly string[]).includes(g);
export const isSwipe = (g: Gesture): g is Swipe => (SWIPES as readonly string[]).includes(g);
