import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QUALITIES } from '../src/shared/config';
import { cameraProblem, openCamera } from '../src/engines/vision/camera';
import { FREE_FRAME_RATE, holdFrameRate, restoreFrameRate, stepFrameRateHold, swapFrameRateMode } from '../src/engines/device/webcam';

describe('[E1] giữ nhịp khung hình của webcam', () => {
  it('thiết bị không phải camera, hoặc không có, thì bỏ qua chứ không lỗi', () => {
    for (const device of ['/dev/null', '/dev/không-có']) expect(swapFrameRateMode(device, 1, 0), device).toBe(false);
  });

  const file = join(mkdtempSync(join(tmpdir(), 'gdc-')), 'camera-held');

  it('tiến trình không mở camera nào thì không đổi gì và không ghi lại gì', () => {
    holdFrameRate([process.pid, -1], file);
    expect(existsSync(file)).toBe(false);
    expect(() => restoreFrameRate(file)).not.toThrow();
  });

  it('trả camera xong thì xoá ghi nhớ; file bị sửa bậy không làm app mở nhầm đường dẫn khác', () => {
    writeFileSync(file, '/dev/video99\n/etc/passwd\n../x');
    expect(() => restoreFrameRate(file)).not.toThrow();
    expect(existsSync(file)).toBe(false);
  });

  /** `seen` cho biết khung hình thứ mấy còn thấy tay; trả về các chặng đã đi qua. */
  const stages = (seen: (ms: number) => boolean, ms: number) => {
    let state = FREE_FRAME_RATE;
    const passed: string[] = [state.stage];
    for (let t = 0; t < ms; t += 33) {
      state = stepFrameRateHold(state, t, seen(t));
      if (state.stage !== passed.at(-1)) passed.push(state.stage);
    }
    return passed;
  };

  it('chưa thấy tay thì chưa đụng vào camera; thấy tay mới thử, giữ được thì giữ luôn', () => {
    expect(stages(() => false, 20_000)).toEqual(['free']);
    expect(stages((t) => t > 1000, 20_000)).toEqual(['free', 'trying', 'held']);
  });

  it('phòng tối tới mức giữ nhịp là mất tay: trả lại camera, thử thêm một lần rồi thôi hẳn', () => {
    // Đang thử thì không thấy tay; trả lại cho camera tự chỉnh thì thấy.
    let state = FREE_FRAME_RATE;
    let changes = 0;
    for (let t = 0; t < 30_000; t += 33) {
      const next = stepFrameRateHold(state, t, state.stage === 'free');
      if (next.stage !== state.stage) changes += 1;
      state = next;
    }
    expect([state.stage, changes]).toEqual(['free', 4]);
  });

  it('còn thấy tay chập chờn là chưa đủ sáng để giữ; hạ tay đi chỗ khác sau khi đã giữ thì không sao', () => {
    expect(stages((t) => Math.floor(t / 200) % 2 === 0, 2700)).toEqual(['free', 'trying', 'free', 'trying']);
    expect(stages((t) => t < 5000, 60_000)).toEqual(['free', 'trying', 'held']);
  });
});

describe('[E1] mở camera', () => {
  afterEach(() => vi.unstubAllGlobals());
  /** `refuse` là lỗi trả về khi đòi đúng camera đã chọn. */
  const devices = (refuse: string | null) => {
    const asked: (string | null)[] = [];
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: async ({ video }: { video: { deviceId?: { exact: string } } }) => {
          asked.push(video.deviceId?.exact ?? null);
          if (video.deviceId && refuse) throw new DOMException('hỏng', refuse);
          return { getVideoTracks: () => ['hình'] };
        },
      },
    });
    return asked;
  };

  it('mở camera đã chọn, chưa chọn thì camera mặc định', async () => {
    const asked = devices(null);
    await openCamera('cam', 'low');
    await openCamera(null, 'low');
    expect(asked).toEqual(['cam', null]);
  });

  it('mức cao hơn chỉ là mong muốn, để camera yếu vẫn mở được', async () => {
    const asked: MediaTrackConstraints[] = [];
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async ({ video }: { video: MediaTrackConstraints }) => { asked.push(video); return { getVideoTracks: () => ['hình'] }; } } });
    for (const quality of QUALITIES) await openCamera(null, quality);
    expect(asked.map(({ width, frameRate }) => [width, frameRate])).toEqual([[{ ideal: 1280 }, { ideal: 30 }], [{ ideal: 1280 }, { ideal: 60 }], [{ ideal: 1920 }, { ideal: 30 }], [{ ideal: 1920 }, { ideal: 60 }]]);
  });

  it('camera đã chọn bị rút thì dùng tạm camera mặc định; bận thì báo bận chứ không đổi camera', async () => {
    const gone = devices('OverconstrainedError');
    await openCamera('cam', 'low');
    expect(gone).toEqual(['cam', null]);
    const busy = devices('NotReadableError');
    await expect(openCamera('cam', 'low')).rejects.toSatisfy((error) => cameraProblem(error) === 'busy');
    expect(busy).toEqual(['cam']);
  });
});
