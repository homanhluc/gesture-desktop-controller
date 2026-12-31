/** Vắng tay lâu chừng này là người dùng đang làm việc khác, không phải vừa lỡ mất tay. */
const AWAY_MS = 5000;
/** Lúc đó dò tay thưa ra. Camera chậm hơn mức này thì vẫn dò mọi khung hình, nên phòng tối không bị thưa thêm. */
const LOOK_MS = 90;

export interface Pace { seenAt: number; lookedAt: number }
export const startPace = (t: number): Pace => ({ seenAt: t, lookedAt: -Infinity });
/** Có cần đưa khung hình này vào model không. */
export const shouldLook = ({ seenAt, lookedAt }: Pace, t: number): boolean => t - seenAt < AWAY_MS || t - lookedAt >= LOOK_MS;
export const looked = (pace: Pace, t: number, hasHand: boolean): Pace => ({ seenAt: hasHand ? t : pace.seenAt, lookedAt: t });

/** Đầu ít di chuyển nên dò thưa. Có tay thì dò dày hơn, vì lúc đó mới cần biết tay có chạm đầu không. */
const HEAD_MS = { withHand: 250, alone: 1000 };
export const shouldFindHead = (foundAt: number, t: number, hasHand: boolean): boolean => t - foundAt >= (hasHand ? HEAD_MS.withHand : HEAD_MS.alone);
