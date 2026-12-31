// Tạo lại dữ liệu landmark cho app/tests: node tooling/virtual-hand/fixtures.mjs [tên thế...]
// Nêu tên thì chỉ quay lại những thế đó. Thế không quay lại thì giữ nguyên trong file: nhiều thế đã có ở đó mà hand.mjs không còn.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runJob } from './launch.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '../../app/tests/fixtures/hands.json');
const byPose = (file) => Map.groupBy(JSON.parse(readFileSync(file, 'utf8')), ({ name, photo }) => `${name}${photo ? ' (ảnh)' : ''}`);

const raw = `${OUT}.tmp`;
runJob({ type: 'job-fixtures', out: raw, names: process.argv.slice(2) });
const samples = [...new Map([...byPose(OUT), ...byPose(raw)]).values()].flat();
writeFileSync(OUT, `[\n${samples.map((s) => JSON.stringify(s)).join(',\n')}\n]\n`);
rmSync(raw);
