import { createWriteStream, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { constants, createGzip } from 'node:zlib';
import type { RecordEntry } from '../shared/recording';

const FLUSH_MS = 1000;
export const RECORD_FLAG = '--record=';
export interface Recorder { folder: string; write(entry: RecordEntry): void; close(): Promise<void> }

/**
 * Ghi toạ độ tay và phản ứng của app để tìm lỗi và huấn luyện. Không bao giờ ghi hình ảnh hay âm thanh.
 * Chỉ hoạt động khi app được mở với --record=<thư mục>; bản cài đặt thông thường không ghi gì.
 */
export function openRecorder(folder: string, onError: (message: string) => void): Recorder {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const file = join(folder, `${new Date().toISOString().replaceAll(':', '-').slice(0, 19)}.jsonl.gz`);
  const gzip = createGzip();
  const output = createWriteStream(file, { mode: 0o600 });
  for (const stream of [gzip, output]) stream.on('error', (error: Error) => onError(`không ghi được dữ liệu: ${error.message}`));
  gzip.pipe(output);
  // Đẩy dữ liệu xuống đĩa đều đặn, để app có bị giết giữa chừng thì chỉ mất tối đa một giây cuối.
  const timer = setInterval(() => gzip.flush(constants.Z_SYNC_FLUSH), FLUSH_MS);
  return {
    folder,
    write: (entry) => { if (!gzip.writableEnded) gzip.write(`${JSON.stringify({ at: Date.now(), ...entry })}\n`); },
    close: () => new Promise((resolve) => {
      clearInterval(timer);
      output.on('close', () => resolve());
      gzip.end();
    }),
  };
}
