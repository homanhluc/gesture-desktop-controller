// Video quay tay thật → landmark theo thời gian (không lưu hình ảnh): node harness/virtual-hand/trace.mjs <video> <out.json.gz>
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { runJob } from './launch.mjs';

const [video, out] = process.argv.slice(2);
if (!video || !out) throw new Error('cách dùng: node trace.mjs <video> <out.json.gz>');
runJob({ type: 'job-trace', video: resolve(video), out: resolve(out) });
writeFileSync(out, gzipSync(readFileSync(out), { level: 9 }));
