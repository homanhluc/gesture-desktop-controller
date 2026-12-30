// Tạo lại dữ liệu landmark cho app/tests: node harness/virtual-hand/fixtures.mjs
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runJob } from './launch.mjs';

runJob({ type: 'job-fixtures', out: join(dirname(fileURLToPath(import.meta.url)), '../../app/tests/fixtures/hands.json') });
