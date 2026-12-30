// RAM, CPU của từng tiến trình khi app nghỉ và khi đang nhận tay. Dùng: tooling/rigs/x11.sh node tooling/research/rust/app-cost.mjs
import { readFileSync } from 'node:fs';
import { buildApp, launchApp, sleep, until } from '../../e2e/desk.mjs';
import { videoFor } from '../../e2e/video.mjs';
import { STYLES } from '../../e2e/scenarios.mjs';

if (!process.env.GDC_RIG) throw new Error('Phải chạy trong tooling/rigs/x11.sh để không điều khiển desktop thật.');
const SETTLE_MS = 4000;
const SAMPLE_MS = 10000;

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
  await sleep(SAMPLE_MS);
  const rows = processes.map(({ pid, name: title }, i) => ({ 'tiến trình': title, 'PSS MB': Math.round(pssMb(pid)), 'CPU % một nhân': Math.round(((cpuSeconds(pid) - before[i]) * 100000) / SAMPLE_MS) }));
  const total = (key) => rows.reduce((sum, row) => sum + row[key], 0);
  console.log(`\n${name}: ${total('PSS MB')} MB, CPU ${total('CPU % một nhân')}% một nhân`);
  console.table(rows);
}

buildApp();
const video = videoFor('basics', STYLES[0]);
const launchedAt = performance.now();
const desk = await launchApp({ video });
try {
  console.log(`mở app tới lúc giao diện sẵn sàng: ${Math.round(performance.now() - launchedAt)} ms (gồm cả phần của Playwright)`);
  await sample(desk, 'Nghỉ, chưa bật camera');
  await desk.control('start');
  if (!(await until(async () => (await desk.state()).camera.status === 'running', 20000))) throw new Error('camera không chạy');
  await sample(desk, 'Đang nhận tay');
  const { metrics } = (await desk.lives()).at(-1);
  console.log(`fps ${metrics.fps.toFixed(1)}, trễ p50 ${metrics.latencyMs.toFixed(1)} p95 ${metrics.latencyP95.toFixed(1)} ms`, JSON.stringify(metrics.engines));
} finally {
  await desk.close();
}
