/** Đầu ngón nào đang chạm đầu ngón cái: trỏ là chuột trái, giữa là chuột phải, `both` là chụm cả ba để cuộn hoặc đóng ứng dụng. */
export const TOUCHES = ['index', 'middle', 'both'] as const;
export type Touch = (typeof TOUCHES)[number];

/** Chụm ba ngón và giữ yên chừng này thì đóng ứng dụng đang dùng. */
export const CLOSE_HOLD_MS = 2000;
