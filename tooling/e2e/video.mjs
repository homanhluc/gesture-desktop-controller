// Quay trước video cho các kịch bản (run.mjs tự gọi khi thiếu): node tooling/e2e/video.mjs <flick hoặc touch> <tên...>
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runJob } from '../virtual-hand/launch.mjs';
import { SCENARIOS } from './scenarios.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, '../.cache/videos');
const HAND = readFileSync(join(HERE, '../virtual-hand/hand.mjs'), 'utf8');

/** Video của một kịch bản; chỉ quay lại khi kịch bản hoặc bàn tay ảo đổi. */
export function videoFor(name, style) {
  const steps = SCENARIOS[style][name];
  const file = join(CACHE, `${name}-${style}-${createHash('sha256').update(HAND + JSON.stringify(steps)).digest('hex').slice(0, 10)}.mjpeg`);
  if (existsSync(file)) return file;
  mkdirSync(CACHE, { recursive: true });
  runJob({ type: 'job-video', out: `${file}.tmp`, steps });
  renameSync(`${file}.tmp`, file);
  return file;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [style, ...names] = process.argv.slice(2);
  for (const name of names) console.log(videoFor(name, style));
}
