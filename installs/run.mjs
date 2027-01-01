// Cài những gì còn thiếu, build rồi mở app. Cùng một lệnh cho Ubuntu, macOS và Windows: node installs/run.mjs
//   --install-only  chỉ cài và build, không mở app
//   --record        ghi toạ độ tay và phản ứng của app (không có hình ảnh) vào tooling/recordings, đóng app thì in báo cáo
// Tham số khác được chuyển cho app. Dừng khẩn cấp: nút Dừng trong app, menu ở khay hệ thống, hoặc Ctrl+C ở terminal này.
import { execSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { liveDisplay } from './display.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = join(ROOT, 'app');
const RECORDINGS = join(ROOT, 'tooling/recordings');
const IS_LINUX = process.platform === 'linux';

function fail(message) {
  console.error(`\n${message}`);
  process.exit(1);
}

function checkNode() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 12)) fail(`Node ${process.version} quá cũ, cần bản 22.12 trở lên: https://nodejs.org`);
}

/** Chỉ cài lại khi chưa có thư viện hoặc package-lock.json đã đổi. */
function needsInstall() {
  const installed = join(APP, 'node_modules/.package-lock.json');
  return !existsSync(installed) || statSync(join(APP, 'package-lock.json')).mtimeMs > statSync(installed).mtimeMs;
}

/** Trả về đường dẫn file chạy của Electron. */
function install() {
  const sh = (command) => execSync(command, { cwd: APP, stdio: 'inherit' });
  try {
    if (needsInstall()) sh('npm ci');
    sh('node scripts/fetch-assets.mjs');
    sh('npx electron-vite build --logLevel warn');
    // Gói electron tự tải file chạy ở lần gọi đầu nếu npm chưa tải.
    return createRequire(join(APP, 'package.json'))('electron');
  } catch (error) {
    return fail(`Cài chưa xong: ${error.message}\nKiểm tra mạng, thoát hẳn app nếu đang mở (cả ở khay hệ thống), rồi chạy lại.`);
  }
}

/** Ubuntu 23.10 trở lên chặn sandbox của Chromium với app không cài từ gói, app chết ngay khi mở. Cấp quyền cho file trợ giúp chứ không tắt sandbox. */
function allowSandbox(electron) {
  const flag = '/proc/sys/kernel/apparmor_restrict_unprivileged_userns';
  if (!IS_LINUX || !existsSync(flag) || readFileSync(flag, 'utf8').trim() !== '1') return;
  const helper = join(dirname(electron), 'chrome-sandbox');
  const { uid, mode } = statSync(helper);
  if (uid === 0 && mode & 0o4000) return;
  console.log('Ubuntu cần mật khẩu sudo một lần để app chạy được trong sandbox. Cài lại thư viện thì phải cấp lại.');
  const isAllowed = [['chown', 'root:root'], ['chmod', '4755']].every(([command, value]) => spawnSync('sudo', [command, value, helper], { stdio: 'inherit' }).status === 0);
  if (!isAllowed) fail(`Chưa cấp được quyền. Tự chạy rồi mở lại app:\n  sudo chown root:root "${helper}" && sudo chmod 4755 "${helper}"`);
}

function open(electron, isRecording, args) {
  // Dữ liệu đã ghi từ lúc thư mục tooling còn tên là harness.
  const old = join(ROOT, 'harness/recordings');
  if (existsSync(old) && !existsSync(RECORDINGS)) renameSync(old, RECORDINGS);
  // Ctrl+C chỉ đóng app; script vẫn chạy tiếp để in báo cáo.
  process.on('SIGINT', () => {});
  // Trên Wayland, cửa sổ app chạy qua XWayland để thanh trạng thái luôn nằm trên cùng; điều khiển chuột vẫn đi qua portal của Wayland.
  const flags = [...(isRecording ? [`--record=${RECORDINGS}`] : []), ...(IS_LINUX ? ['--ozone-platform=x11'] : [])];
  const { status, error } = spawnSync(electron, ['.', ...flags, ...args], { cwd: APP, stdio: 'inherit', env: IS_LINUX ? liveDisplay() : process.env });
  if (error) fail(`Không mở được app: ${error.message}`);
  if (isRecording && spawnSync(process.execPath, [join(ROOT, 'tooling/analyze.mjs')], { stdio: 'inherit' }).status !== 0) {
    console.error('Không phân tích được dữ liệu, file ghi vẫn nằm trong tooling/recordings.');
  }
  process.exitCode = status ?? 0;
}

const OWN = ['--install-only', '--record'];
const args = process.argv.slice(2);
checkNode();
const electron = install();
allowSandbox(electron);
if (args.includes('--install-only')) console.log('\nĐã cài xong. Mở app: node installs/run.mjs');
else open(electron, args.includes('--record'), args.filter((arg) => !OWN.includes(arg)));
