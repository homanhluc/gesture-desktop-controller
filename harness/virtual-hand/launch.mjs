import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const electronPath = createRequire(join(HERE, '../../app/package.json'))('electron');

/** Chạy một công việc render trong cửa sổ ẩn; ném lỗi nếu thất bại. */
export function runJob(job) {
  const profile = mkdtempSync(join(tmpdir(), 'hand-'));
  try {
    const r = spawnSync(electronPath, [join(HERE, 'main.cjs'), `--user-data-dir=${profile}`], { env: { ...process.env, HAND_JOB: JSON.stringify(job) }, stdio: ['ignore', 'inherit', 'pipe'], encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`render thất bại (${r.status}): ${r.stderr.slice(-1500)}`);
  } finally {
    rmSync(profile, { recursive: true, force: true });
  }
}
