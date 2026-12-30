// Chuẩn bị resources/: model MediaPipe (tải từ Google, đối chiếu SHA-256 đã ghim) và runtime WASM (chép từ node_modules).
// Phiên bản model được ghim (/1/) thay vì /latest/ để bản build luôn dùng đúng model đã kiểm thử.
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import models from '../src/shared/models.json' with { type: 'json' };

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WASM = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

async function fetchModel(model) {
  const target = join(ROOT, 'resources/models', model.file);
  const existing = await readFile(target).catch(() => null);
  if (existing && sha256(existing) === model.sha256) return console.log(`[model] ${model.file} đã có và đúng checksum`);
  console.log(`[model] tải ${model.url}`);
  const response = await fetch(model.url);
  if (!response.ok) throw new Error(`[model] tải thất bại: HTTP ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (sha256(data) !== model.sha256) throw new Error(`[model] checksum không khớp (nhận ${sha256(data)}), không ghi file`);
  await writeFile(target, data);
  console.log(`[model] đã lưu ${target} (${data.length} bytes)`);
}

await mkdir(join(ROOT, 'resources/models'), { recursive: true });
await mkdir(join(ROOT, 'resources/wasm'), { recursive: true });
for (const model of Object.values(models)) await fetchModel(model);
for (const file of WASM) await copyFile(join(ROOT, 'node_modules/@mediapipe/tasks-vision/wasm', file), join(ROOT, 'resources/wasm', file));
