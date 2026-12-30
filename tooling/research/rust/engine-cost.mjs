// Ba engine viết bằng TypeScript thuần tốn bao nhiêu mỗi khung hình, so với model. Chạy trên recordings, không đụng desktop.
// Dùng: node tooling/research/rust/engine-cost.mjs
import { join } from 'node:path';
import { percentile } from '../../score/hand.mjs';
import { loadEngine, play, readRecordings } from '../../score/replay.mjs';

const ROOT = join(import.meta.dirname, '../../..');
const engine = await loadEngine(join(ROOT, 'app/src'));
const runs = await readRecordings(join(ROOT, 'tooling/recordings'), engine.unpackHand);
const frames = runs.flatMap((r) => r.frames);
if (frames.length === 0) throw new Error('Chưa có bản ghi nào trong tooling/recordings.');

const steps = runs.flatMap((r) => play(engine, r.frames, r.fingers));
const engineMs = steps.map(({ times }) => times.gesture + times.pointer + times.action);
const modelMs = frames.map((f) => f.inferenceMs).filter(Number.isFinite);
const row = (name, ms) => console.log(`${name}: p50 ${percentile(ms, 0.5).toFixed(4)}, p95 ${percentile(ms, 0.95).toFixed(4)}, p99 ${percentile(ms, 0.99).toFixed(4)} ms, tổng ${(ms.reduce((a, b) => a + b, 0) / 1000).toFixed(1)} giây (${ms.length} khung hình)`);
row('model nhận diện, lúc ghi', modelMs);
row('gesture + pointer + action, chạy lại', engineMs);
