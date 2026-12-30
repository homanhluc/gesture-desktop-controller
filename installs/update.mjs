// Lấy bản mới nhất từ git rồi cài và build lại: node installs/update.mjs. Nên thoát app trước khi chạy.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function run(command, args) {
  const { status, error } = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit' });
  if (error) console.error(`Không chạy được ${command}: ${error.message}`);
  if (status !== 0) process.exit(1);
}

// Chỉ tiến thẳng: bạn có sửa code riêng mà đụng bản mới thì git dừng lại và nói rõ, không ghi đè gì.
run('git', ['pull', '--ff-only']);
// Tiến trình riêng để dùng run.mjs vừa tải về, không phải bản cũ.
run(process.execPath, ['installs/run.mjs', '--install-only']);
