// Kính lúp và phần nhìn màn hình trên hệ điều hành thật: node tooling/native/run.mjs
// Dành cho máy của GitHub (ci.yml) và tooling/rigs/x11.sh. Nó phóng to màn hình thật vài giây, nên đừng chạy trên máy đang có người dùng.
import { fork, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { build } from '../../app/node_modules/vite/dist/node/index.js';

const APP = join(import.meta.dirname, '../../app');
/** Nằm trong node_modules của app để tìm được electron và koffi, và không đụng bản build mà người dùng đang mở. */
const OUT = join(APP, 'node_modules/.cache/native');
const ZOOM = 2.5;
const require = createRequire(join(APP, 'package.json'));
let isOk = true;
const check = (name, passed, detail = '') => {
  isOk &&= Boolean(passed);
  console.log(`${passed ? '✓' : '✗'} ${name}${detail === '' ? '' : ` (${detail})`}`);
};
async function until(read, ms = 5000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) if (await read()) return true;
  return false;
}

/** Mức phóng mà một tiến trình khác thấy. */
function windowsLevel() {
  const koffi = require('koffi');
  const lib = koffi.load('Magnification.dll');
  const read = lib.func('__stdcall', 'MagGetFullscreenTransform', 'int', [koffi.out('float *'), koffi.out('int *'), koffi.out('int *')]);
  lib.func('__stdcall', 'MagInitialize', 'int', [])();
  return () => { const level = [0]; read(level, [0], [0]); return level[0]; };
}

/** Cha rồi tới tiến trình giữ kính: giết cha như app bị giết. */
const PARENT = `const host = require('child_process').fork(process.argv[1], [], { detached: true, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] }); host.on('message', (m) => process.send(m)); host.on('exit', (code) => process.send({ exit: code })); process.on('message', (m) => host.send(m)); process.send({ pid: host.pid });`;
async function lens() {
  const level = process.platform === 'win32' ? windowsLevel() : null;
  const replies = [];
  const parent = fork(join(OUT, 'lens.js'), [], { execArgv: ['-e', PARENT, '--'] });
  parent.on('message', (m) => replies.push(m));
  await until(() => replies.length > 0);
  parent.send(true);
  if (!level) {
    // Máy Mac của GitHub chưa ai bật phím tắt thu phóng: đúng là phải nghe lời từ chối.
    check('macOS chưa bật phím tắt thì báo lại chứ không bấm', await until(() => replies.includes('shortcutOff')), JSON.stringify(replies));
    return parent.kill('SIGKILL');
  }
  check('kính mở', await until(() => level() === ZOOM), `mức ${level()}, ${JSON.stringify(replies)}`);
  parent.send(false);
  check('kính đóng', await until(() => level() === 1), `mức ${level()}`);
  parent.send(true);
  check('mở lại được', await until(() => level() === ZOOM), `mức ${level()}`);
  parent.kill('SIGKILL');
  check('app bị giết thì màn hình tự thu lại', await until(() => level() === 1), `mức ${level()}`);
}

function sight() {
  const { stdout, stderr } = spawnSync(require('electron'), [...(process.platform === 'linux' ? ['--no-sandbox'] : []), join(OUT, 'sight.js')], { encoding: 'utf8', timeout: 90_000 });
  const line = stdout?.split('\n').find((text) => text.startsWith('KẾT QUẢ '));
  const { wanted, found, ms, notes, displays } = JSON.parse(line?.slice('KẾT QUẢ '.length) ?? '{}');
  const isRight = found && Object.keys(wanted).every((key) => Math.abs(wanted[key] - found[key]) <= 2);
  const detail = line ? JSON.stringify({ wanted, found, ms, notes, displays }) : stderr?.slice(-800);
  // macOS không cho chụp khi chưa ai cấp quyền, và trên máy của GitHub thì không ai bấm đồng ý được.
  if (process.platform === 'darwin' && !isRight && notes?.length) return console.log(`– macOS chưa cho nhìn màn hình nên không thử được (${detail})`);
  check('chụp màn hình và tìm ra đúng nút', isRight, detail);
}

await build({
  configFile: false, root: APP, logLevel: 'error', ssr: { noExternal: true, external: ['electron', 'koffi'] },
  build: { ssr: true, outDir: OUT, emptyOutDir: true, rollupOptions: { input: { lens: join(APP, 'src/engines/device/lensHost.ts'), sight: join(import.meta.dirname, 'sight.ts') }, external: ['electron', 'koffi'] } },
});
if (process.platform !== 'linux') await lens();
sight();
process.exit(isOk ? 0 : 1);
