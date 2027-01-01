/** Vòng chọn nhanh có đúng chừng này ô: nhiều hơn thì mỗi ô hẹp lại, chỉ tay từ xa dễ trúng ô bên cạnh. */
export const WHEEL_SLOTS = 6;
export const SLOT_DEGREES = 360 / WHEEL_SLOTS;
export const SLOTS: readonly number[] = Array.from({ length: WHEEL_SLOTS }, (_, i) => i);
/** Hướng của một ô tính từ tâm vòng, bằng độ: 0 là sang phải, 90 là xuống dưới. Ô đầu ở phía trên bên trái, rồi đi theo chiều kim đồng hồ. Không ô nào nằm thẳng bên dưới, vì đó là hướng hạ tay. */
export const slotAngle = (slot: number): number => 240 + slot * SLOT_DEGREES;

/** Các chế độ trong vòng chế độ, theo thứ tự ô. Đưa ngón ngang dễ nhất, nên hai chế độ hay dùng lúc ngồi xa nằm hai bên. */
export const MODES = ['window', 'slides', 'media', 'read', 'edit', 'web'] as const;
export type Mode = (typeof MODES)[number];
/** `quick` là vòng chọn nhanh, `modes` là vòng chế độ, còn lại là vòng việc của từng chế độ. */
export type RingId = 'quick' | 'modes' | Mode;
