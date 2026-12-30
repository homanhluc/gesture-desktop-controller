/** Thế tay lấy nhãn từ MediaPipe rồi đối chiếu lại bằng hình học landmark. */
export const POSES = ['Open_Palm', 'Closed_Fist', 'Victory', 'Thumb_Up', 'Thumb_Down', 'ILoveYou'] as const;
/** Cử chỉ chuyển động, tự phát hiện theo thời gian. */
export const SWIPES = ['Swipe_Left', 'Swipe_Right', 'Swipe_Up', 'Swipe_Down'] as const;
/** Chạm hai ngón: đang chỉ thì giơ thêm ngón giữa rồi gập lại ngay. */
export const TAP = 'Victory_Tap' as const;
export const GESTURES = ['Pinch', TAP, ...POSES, ...SWIPES] as const;

export type Pose = (typeof POSES)[number];
export type Swipe = (typeof SWIPES)[number];
export type Gesture = (typeof GESTURES)[number];
/** Thêm thế chỉ ngón trỏ: luôn điều khiển con trỏ nên không gán hành động khác được. */
export type Label = Gesture | 'Point';

export const isPose = (g: Gesture): g is Pose => (POSES as readonly string[]).includes(g);
export const isSwipe = (g: Gesture): g is Swipe => (SWIPES as readonly string[]).includes(g);
/** Làm xong là hết, không có lúc nhả, nên không dùng để giữ chuột, cuộn hay lặp phím được. */
export const isMomentary = (g: Gesture): g is Swipe | typeof TAP => isSwipe(g) || g === TAP;
