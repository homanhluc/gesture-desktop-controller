// Cổng chung để chạy các job-*.mjs: runJob({ type: 'job-...', ...tham số }). Xem fixtures.mjs và trace.mjs.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const electronPath = createRequire(join(HERE, '../../app/package.json'))('electron');
/**
 * Xorg ảo không có GLX/DRI3: đi qua Vulkan để WebGL vẫn chạy trên GPU thật. Rig GNOME thì vẽ được đúng đường của ./installs/run.sh,
 * và phải để nguyên như vậy: ép Vulkan ở đó từng che mất lỗi app đứng hình khi bị cửa sổ khác phủ lên.
 */
export const GPU_ARGS = process.env.GDC_RIG === 'x11' ? ['--use-angle=vulkan'] : [];

/** Chạy một công việc render trong cửa sổ ẩn; ném lỗi nếu thất bại. */
export function runJob(job) {
  const profile = mkdtempSync(join(tmpdir(), 'hand-'));
  try {
    const r = spawnSync(electronPath, [join(HERE, 'main.cjs'), `--user-data-dir=${profile}`, ...GPU_ARGS], { env: { ...process.env, HAND_JOB: JSON.stringify(job) }, stdio: ['ignore', 'inherit', 'pipe'], encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`render thất bại (${r.status}): ${r.stderr.slice(-1500)}`);
  } finally {
    rmSync(profile, { recursive: true, force: true });
  }
}
