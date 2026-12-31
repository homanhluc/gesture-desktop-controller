/** Đầu ngón nào đang chạm đầu ngón cái: trỏ là chuột trái, giữa là chuột phải. `both` là chụm cả ba: không làm gì, nhưng phải nhận ra để nó không thành bấm. */
export const TOUCHES = ['index', 'middle', 'both'] as const;
export type Touch = (typeof TOUCHES)[number];

/**
 * Thao tác có sẵn mà người dùng đổi được việc hoặc đổi được thế tay: chạm ngón giữa, bung ba ngón, giơ chữ V.
 * Chuột trái không nằm trong này: mất nó là tay không bấm được gì nữa, kể cả nút để đổi lại.
 */
export const SWAPPABLE = ['middle', 'burst', 'victory'] as const;
export type Swappable = (typeof SWAPPABLE)[number];
export const isSwappable = (id: string | null): id is Swappable => SWAPPABLE.some((s) => s === id);

/** Phải giơ yên chữ V bao lâu thì ra việc: `flicked` là vừa bật hai ngón ra từ nắm tay, `raised` là giơ lên từ thế khác. */
export interface Hold { flicked: number; raised: number }
/** Đóng ứng dụng mà nhầm là mất thứ đang làm, nên giơ kiểu nào, bằng thế tay nào cũng phải giữ chừng này. */
export const CLOSE_HOLD_MS = 2000;
export const CLOSE_HOLD: Hold = { flicked: CLOSE_HOLD_MS, raised: CLOSE_HOLD_MS };
/** Việc khác thì bật ra là làm ngay: trong 579 phút ghi thật, chữ V bật ra từ nắm tay chưa lần nào là tình cờ. Từ thế khác thì có, và có lần yên tới gần 1 giây. */
export const VICTORY_HOLD: Hold = { flicked: 0, raised: 1000 };
/** Vạch chờ chỉ hiện sau chừng này: tay dừng một thoáng thì không có gì nháy lên. */
export const HOLD_HIDDEN_MS = 400;
