import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// Windows và macOS không phân biệt chữ hoa: `Wheel.tsx` cạnh `wheel.ts` chạy được trên Linux mà dựng hỏng ở cả hai máy kia, và v1.3.0 đã hỏng vì vậy.
it('không có hai file nào trong src chỉ khác nhau chữ hoa hay đuôi .ts, .tsx', () => {
  const paths = readdirSync(join(import.meta.dirname, '../src'), { recursive: true, encoding: 'utf8' }).filter((path) => /\.tsx?$/.test(path)).map((path) => path.replace(/\.tsx?$/, ''));
  const groups = [...Map.groupBy(paths, (path) => path.toLowerCase()).values()];
  expect(paths.length).toBeGreaterThan(50);
  expect(groups.filter((group) => group.length > 1)).toEqual([]);
});
