import { appendFileSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const MAX_BYTES = 1_000_000;
export type Level = 'info' | 'warn' | 'error';
export interface Log { write(level: Level, message: string): void; read(): string; clear(): void; folder: string }

/** Nhật ký chỉ nằm trên máy, tối đa hai file 1 MB. Không ghi hình ảnh, toạ độ tay hay nội dung phím. */
export function createLog(folder: string, isEnabled: () => boolean): Log {
  const [file, old] = [join(folder, 'app.log'), join(folder, 'app.old.log')];
  const readIfAny = (path: string) => {
    try { return readFileSync(path, 'utf8'); } catch { return ''; }
  };
  return {
    folder,
    write(level, message) {
      if (level !== 'info') console.error(`[${level}] ${message}`);
      if (!isEnabled()) return;
      try {
        mkdirSync(folder, { recursive: true });
        if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > MAX_BYTES) renameSync(file, old);
        appendFileSync(file, `${new Date().toISOString()} ${level.toUpperCase()} ${message.replaceAll('\n', ' ')}\n`);
      } catch (error) {
        console.error(`[log] không ghi được: ${String(error)}`);
      }
    },
    read: () => readIfAny(old) + readIfAny(file),
    clear() {
      for (const path of [file, old]) rmSync(path, { force: true });
    },
  };
}
