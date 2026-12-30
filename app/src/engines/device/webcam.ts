import { closeSync, constants, existsSync, openSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import koffi from 'koffi';

/** linux/v4l2-controls.h: cho phép camera tự hạ nhịp khung hình để phơi sáng lâu hơn. 1 là cho, 0 là giữ nhịp. */
const DYNAMIC_FRAMERATE = 0x009a0903;
/** linux/videodev2.h: VIDIOC_G_CTRL và VIDIOC_S_CTRL. */
const REQUEST = { get: 0xc008561b, set: 0xc008561c };

function load() {
  const Control = koffi.struct({ id: 'uint32', value: 'int32' });
  return koffi.load('libc.so.6').func('ioctl', 'int', ['int', 'ulong', koffi.inout(koffi.pointer(Control))]);
}
let ioctl: ReturnType<typeof load> | null = null;
function openedBy(pid: number): string[] {
  try {
    return readdirSync(`/proc/${pid}/fd`).map((fd) => readlinkSync(`/proc/${pid}/fd/${fd}`)).filter((path) => path.startsWith('/dev/video'));
  } catch {
    // Tiến trình trong sandbox không cho đọc, hoặc vừa đóng file giữa chừng.
    return [];
  }
}

/** Đổi từ `from` sang `to`; false nếu camera không có thông số này hoặc đang ở giá trị khác. */
export function swapFrameRateMode(device: string, from: number, to: number): boolean {
  let fd: number | null = null;
  try {
    fd = openSync(device, constants.O_RDWR | constants.O_NONBLOCK);
    ioctl ??= load();
    const control = { id: DYNAMIC_FRAMERATE, value: -1 };
    return ioctl(fd, REQUEST.get, control) === 0 && control.value === from && ioctl(fd, REQUEST.set, { ...control, value: to }) === 0;
  } catch {
    return false;
  } finally {
    if (fd !== null) closeSync(fd);
  }
}

/** Việc giữ nhịp: `free` là để camera tự chỉnh, `trying` là đang thử xem còn thấy tay không, `held` là giữ được. */
export interface FrameRateHold { stage: 'free' | 'trying' | 'held'; since: number; handAt: number; frames: number; seen: number; tries: number }
export const FREE_FRAME_RATE: FrameRateHold = { stage: 'free', since: 0, handAt: 0, frames: 0, seen: 0, tries: 0 };

/** Đổi thông số xong camera mất khoảng một giây mới chỉnh lại xong ánh sáng, nên thử lâu hơn chừng đó. */
const TRIAL = { lastsMs: 2500, lostMs: 1200, leastSeen: 0.8, times: 2 };

/**
 * Giữ nhịp thì mỗi khung hình nhận ít sáng đi, phòng quá tối là không còn thấy tay. Nên chỉ thử khi đang thấy tay, và mất tay
 * thì trả lại ngay: chậm mà thấy tay vẫn hơn nhanh mà không thấy gì.
 */
export function stepFrameRateHold(state: FrameRateHold, t: number, hasHand: boolean): FrameRateHold {
  if (state.stage === 'held') return state;
  if (state.stage === 'free') return hasHand && state.tries < TRIAL.times ? { stage: 'trying', since: t, handAt: t, frames: 0, seen: 0, tries: state.tries + 1 } : state;
  const next = { ...state, handAt: hasHand ? t : state.handAt, frames: state.frames + 1, seen: state.seen + (hasHand ? 1 : 0) };
  if (t - next.handAt > TRIAL.lostMs) return { ...next, stage: 'free' };
  if (t - next.since < TRIAL.lastsMs) return next;
  return { ...next, stage: next.seen >= next.frames * TRIAL.leastSeen ? 'held' : 'free' };
}

/**
 * Phòng tối là webcam tự tụt từ 30 xuống 17, có khi 10 hình/giây để phơi sáng lâu hơn: tay nhoè và con trỏ giật.
 * Giữ nguyên nhịp cho camera mà các tiến trình của app đang mở. Chỉ có tác dụng trên Linux.
 *
 * Thông số nằm trong chính camera, nên app khác cũng chịu ảnh hưởng và nó còn nguyên sau khi app này bị giết. Vì vậy camera
 * đã đổi được ghi vào `file`, để `restoreFrameRate` trả lại được kể cả ở lần mở sau.
 */
export function holdFrameRate(pids: readonly number[], file: string): void {
  if (process.platform !== 'linux') return;
  const devices = [...new Set(pids.flatMap(openedBy))].filter((device) => swapFrameRateMode(device, 1, 0));
  if (devices.length > 0) writeFileSync(file, devices.join('\n'), { mode: 0o600 });
}

export function restoreFrameRate(file: string): void {
  if (!existsSync(file)) return;
  for (const device of readFileSync(file, 'utf8').split('\n').filter((path) => /^\/dev\/video\d+$/.test(path))) swapFrameRateMode(device, 0, 1);
  rmSync(file, { force: true });
}
