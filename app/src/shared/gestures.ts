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
/** Hai thế phải giơ yên một lúc mới ra việc. Nhờ có quãng giữ đó mà chúng nhận được cả việc đóng ứng dụng. */
export const POSED = ['victory', 'four'] as const satisfies readonly Swappable[];
export type Posed = (typeof POSED)[number];
export const isPosed = (id: string | null): id is Posed => POSED.some((p) => p === id);

/**
 * Phải giơ yên bao lâu thì ra việc: `flicked` là vừa bật ngón ra từ nắm tay, `raised` là giơ lên từ thế khác.
 * Tay xê quá `still` lòng bàn tay thì đếm lại từ đầu; giữ yên 2 giây thì tay vẫn trôi tới 0,12.
 */
export interface Hold { flicked: number; raised: number; still: number }
/** Đóng ứng dụng mà nhầm là mất thứ đang làm, nên giơ kiểu nào, bằng thế tay nào cũng phải giữ chừng này. */
export const CLOSE_HOLD_MS = 2000;
export const CLOSE_HOLD: Hold = { flicked: CLOSE_HOLD_MS, raised: CLOSE_HOLD_MS, still: 0.12 };
/** Việc khác thì bật ra là làm ngay: trong 579 phút ghi thật, chữ V bật ra từ nắm tay chưa lần nào là tình cờ. Từ thế khác thì có, và có lần yên tới gần 1 giây. */
export const VICTORY_HOLD: Hold = { flicked: 0, raised: 1000, still: 0.12 };
/**
 * Giơ chữ V để mở một vòng. Vòng tự nó không làm gì, còn phải chỉ rồi bấm mới ra việc, nên chỉ chờ vừa đủ để không bật lên lúc đang dẫn con trỏ, và tay được xê rộng hơn:
 * trong 585 phút ghi thật từ khi con trỏ đi theo một ngón, không chữ V tình cờ nào giữ được tới 1,2 giây trong khoảng 0,25 lòng bàn tay.
 */
export const WHEEL_HOLD: Hold = { flicked: 1200, raised: 1200, still: 0.25 };
/** Giơ bốn ngón thì vòng mở ngay. Trong 3 giờ ghi thật, thế này tình cờ hiện ra 11 lần; bắt giữ thêm 0,25 giây thì vẫn còn 8, nên chờ chỉ làm chậm mà không lọc được gì. */
export const AT_ONCE: Hold = { flicked: 0, raised: 0, still: Infinity };
/** Trong vòng, ô đóng ứng dụng phải chạm rồi giữ chừng này mới ra việc; ô khác thì bấm là được. Lấy nhầm ô bên cạnh thì không mất cửa sổ đang dùng. */
export const CLOSE_GRIP_MS = 1000;
/** Vạch chờ chỉ hiện sau chừng này: tay dừng một thoáng thì không có gì nháy lên. */
export const HOLD_HIDDEN_MS = 400;
