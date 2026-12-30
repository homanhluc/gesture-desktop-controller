// RAM, CPU của từng tiến trình khi app nghỉ, khi đang nhận tay và khi mở cửa sổ. Dùng: tooling/rigs/x11.sh node tooling/research/rust/app-cost.mjs [busy|away]
// `busy` (mặc định) có tay suốt, `away` không có tay. Máy nóng quá tự hạ xung thì phần trăm CPU phồng lên, nên có in kèm MHz.
import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { buildApp, launchApp, sleep, until } from '../../e2e/desk.mjs';
import { videoFor } from '../../e2e/video.mjs';

if (!process.env.GDC_RIG) throw new Error('Phải chạy trong tooling/rigs/x11.sh để không điều khiển desktop thật.');
const SETTLE_MS = 9000;
const SAMPLE_MS = 10000;
const CLOCK_MS = 500;

const mhz = () => cpus().reduce((sum, { speed }) => sum + speed, 0) / cpus().length;
/** PSS chia đều phần bộ nhớ dùng chung, nên cộng các tiến trình lại không bị tính trùng như RSS. */
const pssMb = (pid) => Number(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8').match(/^Pss:\s+(\d+)/m)[1]) / 1024;
const cpuSeconds = (pid) => {
  const fields = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ');
  return (Number(fields[11]) + Number(fields[12])) / 100;
};

async function sample(desk, name) {
  await sleep(SETTLE_MS);
  const processes = await desk.app.evaluate(({ app, webContents }) => {
    const pages = Object.fromEntries(webContents.getAllWebContents().map((w) => [w.getOSProcessId(), w.getURL().split('/').at(-2)]));
    return app.getAppMetrics().map(({ pid, type, name: service }) => ({ pid, name: `${type} ${pages[pid] ?? service ?? ''}`.trim() }));
  });
  const before = processes.map(({ pid }) => cpuSeconds(pid));
  const clocks = [];
  for (let i = 0; i < SAMPLE_MS / CLOCK_MS; i++) { await sleep(CLOCK_MS); clocks.push(mhz()); }
  const rows = processes.map(({ pid, name: title }, i) => ({ 'tiến trình': title, 'PSS MB': Math.round(pssMb(pid)), 'CPU % một nhân': Math.round(((cpuSeconds(pid) - before[i]) * 100000) / SAMPLE_MS) }));
  const total = (key) => rows.reduce((sum, row) => sum + row[key], 0);
  console.log(`\n${name}: ${total('PSS MB')} MB, CPU ${total('CPU % một nhân')}% một nhân, xung trung bình ${Math.round(clocks.reduce((a, b) => a + b, 0) / clocks.length)} MHz, thấp nhất ${Math.round(Math.min(...clocks))}`);
  console.table(rows);
}

buildApp();
const scenario = process.argv[2] ?? 'busy';
const video = videoFor(scenario);
const launchedAt = performance.now();
const desk = await launchApp({ video });
try {
  console.log(`mở app tới lúc giao diện sẵn sàng: ${Math.round(performance.now() - launchedAt)} ms (gồm cả phần của Playwright)`);
  await sample(desk, 'Nghỉ, chưa bật camera');
  await desk.control('start');
  if (!(await until(async () => (await desk.state()).camera.status === 'running', 20000))) throw new Error('camera không chạy');
  await sample(desk, scenario === 'busy' ? 'Đang nhận tay' : 'Vắng tay');
  const { metrics } = (await desk.lives()).at(-1);
  await desk.inUi(() => sample(desk, 'Như trên, cửa sổ app mở to'));
  console.log(`fps ${metrics.fps.toFixed(1)}, trễ p50 ${metrics.latencyMs.toFixed(1)} p95 ${metrics.latencyP95.toFixed(1)} ms`, JSON.stringify(metrics.engines));
} finally {
  await desk.close();
}
