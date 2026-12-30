// Độ duỗi bốn ngón mà engine đo được trên các mẫu của app/tests/fixtures/hands.json, để canh ngưỡng.
// Dùng: node tooling/virtual-hand/reaches.mjs [chữ đầu của tên thế...]   ví dụ: reaches.mjs grip flick
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadModule } from '../score/replay.mjs';

const APP = join(import.meta.dirname, '../../app');
const { extractFeatures } = await loadModule(join(APP, 'src'), 'engines/gesture/landmarks.ts');
const wanted = process.argv.slice(2);
const points = (list) => list.map(([x, y, z]) => ({ x, y, z }));

console.log(`${'thế'.padEnd(18)}${'góc tay'.padEnd(44)}${['trỏ', 'giữa', 'áp út', 'út'].map((f) => f.padStart(6)).join('')}  nhãn MediaPipe`);
for (const { name, view, photo, aspect, hand, label, score, landmarks, world } of JSON.parse(readFileSync(join(APP, 'tests/fixtures/hands.json'), 'utf8'))) {
  if (wanted.length > 0 && !wanted.some((w) => name.startsWith(w))) continue;
  const { reaches } = extractFeatures({ side: hand, label, score, landmarks: points(landmarks), world: points(world) }, aspect);
  console.log(`${name.padEnd(18)}${(photo ? 'ảnh người thật' : JSON.stringify(view)).padEnd(44)}${reaches.map((r) => r.toFixed(2).padStart(6)).join('')}  ${label} ${score.toFixed(2)}`);
}
process.exit(0);
