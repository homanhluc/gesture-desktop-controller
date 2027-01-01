import { createDarwinMagnifier, createWin32Magnifier, type Opened } from './magnifier';

/** Tiến trình giữ kính lúp của Windows và macOS. Nhận true là mở, false là đóng; đường nối đứt là app đã mất: thu màn hình lại rồi thoát. */
export type LensReply = Exclude<Opened, 'open' | 'taken'> | { error: string };

const magnifier = process.platform === 'win32' ? createWin32Magnifier() : createDarwinMagnifier();
const fail = (error: unknown) => { if (process.connected) process.send?.({ error: String(error) } satisfies LensReply); };
/** Xong lệnh trước mới tới lệnh sau, vì macOS phải chờ màn hình phóng xong mới đóng được. */
let queue = Promise.resolve();

process.on('message', (isOn: boolean) => {
  queue = queue.then(async () => {
    if (!isOn) return magnifier.close();
    if (magnifier.open() === 'shortcutOff') process.send?.('shortcutOff' satisfies LensReply);
  }).catch(fail);
});
process.on('disconnect', () => { void queue.then(() => magnifier.close()).finally(() => process.exit(0)); });
