/** Đầu ngón nào đang chạm đầu ngón cái: trỏ là chuột trái, giữa là chuột phải. `both` là chụm cả ba: không làm gì, nhưng phải nhận ra để nó không thành bấm. */
export const TOUCHES = ['index', 'middle', 'both'] as const;
export type Touch = (typeof TOUCHES)[number];

/**
 * Thao tác có sẵn mà người dùng đổi được việc hoặc đổi được thế tay: chạm ngón giữa, bung ba ngón, giơ chữ V, giơ bốn ngón.
 * Chuột trái không nằm trong này: mất nó là tay không bấm được gì nữa, kể cả nút để đổi lại.
 */
export const SWAPPABLE = ['middle', 'burst', 'victory', 'four'] as const;
export type Swappable = (typeof SWAPPABLE)[number];
export const isSwappable = (id: string | null): id is Swappable => SWAPPABLE.some((s) => s === id);
/** Hai thế giơ lên. Chúng bắt giữ yên được, nên nhận được cả việc đóng ứng dụng. */
export const POSED = ['victory', 'four'] as const satisfies readonly Swappable[];
export type Posed = (typeof POSED)[number];
export const isPosed = (id: string | null): id is Posed => POSED.some((p) => p === id);

/**
 * Phải giơ yên bao lâu thì ra việc: `flicked` là vừa bật ngón ra từ nắm tay, `sprung` là ngón giữa vừa bật lên từ thế khác, `raised` là các ngón đã giơ sẵn từ trước.
 * Tay xê quá `still` lòng bàn tay thì đếm lại từ đầu; giữ yên 2 giây thì tay vẫn trôi tới 0,12.
 */
export interface Hold { flicked: number; sprung: number; raised: number; still: number }
/** Đóng ứng dụng mà nhầm là mất thứ đang làm, nên giơ kiểu nào, bằng thế tay nào cũng phải giữ chừng này. */
export const CLOSE_HOLD_MS = 2000;
export const CLOSE_HOLD: Hold = { flicked: CLOSE_HOLD_MS, sprung: CLOSE_HOLD_MS, raised: CLOSE_HOLD_MS, still: 0.12 };
/** Việc khác thì bật ra là làm ngay: trong 579 phút ghi thật, chữ V bật ra từ nắm tay chưa lần nào là tình cờ. Từ thế khác thì có, và có lần yên tới gần 1 giây. */
export const VICTORY_HOLD: Hold = { flicked: 0, sprung: 1000, raised: 1000, still: 0.12 };
/**
 * Giơ chữ V để mở một vòng. Bật chữ V lên thì mở ngay: 52 lần như vậy trong 466 phút ghi thật đều là cố ý. Hai ngón đã giơ sẵn mà ngón cái mới khép vào thì có lúc chỉ là tình cờ,
 * lâu nhất 0,54 giây trong khoảng `still`, nên phải giữ thêm.
 */
export const WHEEL_HOLD: Hold = { flicked: 0, sprung: 0, raised: 700, still: 0.25 };
/** Giơ bốn ngón thì vòng mở ngay. Trong 3 giờ ghi thật, thế này tình cờ hiện ra 11 lần; bắt giữ thêm 0,25 giây thì vẫn còn 8, nên chờ chỉ làm chậm mà không lọc được gì. */
export const AT_ONCE: Hold = { flicked: 0, sprung: 0, raised: 0, still: Infinity };
/** Trong vòng, ô đóng ứng dụng phải chạm rồi giữ chừng này mới ra việc; ô khác thì bấm là được. Lấy nhầm ô bên cạnh thì không mất cửa sổ đang dùng. */
export const CLOSE_GRIP_MS = 1000;
/** Vạch chờ chỉ hiện sau chừng này: tay dừng một thoáng thì không có gì nháy lên. */
export const HOLD_HIDDEN_MS = 400;
