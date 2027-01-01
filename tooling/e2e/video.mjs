// Quay trước video cho các kịch bản (run.mjs tự gọi khi thiếu): node tooling/e2e/video.mjs <tên...>
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runJob } from '../virtual-hand/launch.mjs';
import { LEFT_HANDED, SCENARIOS } from './scenarios.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, '../.cache/videos');
const HAND = readFileSync(join(HERE, '../virtual-hand/hand.mjs'), 'utf8');

/** Video của một kịch bản; chỉ quay lại khi kịch bản hoặc bàn tay ảo đổi. */
export function videoFor(name) {
  const steps = SCENARIOS[name];
  const isLeft = LEFT_HANDED.includes(name);
  const file = join(CACHE, `${name}-${createHash('sha256').update(HAND + JSON.stringify(steps) + (isLeft ? 'trái' : '')).digest('hex').slice(0, 10)}.mjpeg`);
  if (existsSync(file)) return file;
  mkdirSync(CACHE, { recursive: true });
  runJob({ type: 'job-video', out: `${file}.tmp`, steps, isLeft });
  renameSync(`${file}.tmp`, file);
  return file;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const name of process.argv.slice(2)) console.log(videoFor(name));
}
