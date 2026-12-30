/** Đầu ngón nào đang chạm đầu ngón cái: trỏ là chuột trái, giữa là chuột phải. `both` là chụm cả ba: không làm gì, nhưng phải nhận ra để nó không thành bấm. */
export const TOUCHES = ['index', 'middle', 'both'] as const;
export type Touch = (typeof TOUCHES)[number];

/** Giơ chữ V và giữ yên chừng này thì đóng ứng dụng đang dùng. */
export const CLOSE_HOLD_MS = 2000;
/** Phần cuối của quãng đó mới hiện vạch chờ: tay chỉ dừng một thoáng thì không có gì nháy lên. */
export const CLOSE_SHOWN_MS = 1600;
