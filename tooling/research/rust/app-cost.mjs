// RAM, CPU, nhịp hình và độ trễ của app thật ở từng trạng thái: nghỉ, đang nhận tay, mở cửa sổ, thu nhỏ, tạm dừng, vắng tay.
// Khoảng hai phút, phải chạy một mình: tooling/rigs/wayland.sh node tooling/research/rust/app-cost.mjs [all]
// `all` in thêm từng tiến trình. Máy nóng quá tự hạ xung thì phần trăm CPU phồng lên, nên có in kèm MHz.
// Rig X11 không có trình quản lý cửa sổ nên không thu nhỏ được: trạng thái đó chỉ đo ở rig Wayland.
import { readFileSync, readdirSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { buildApp, consent, launchApp, prepareDesktop, RECORDINGS, sleep, until } from '../../e2e/desk.mjs';
import { videoFor } from '../../e2e/video.mjs';
import { readEntries } from '../../score/replay.mjs';

if (!process.env.GDC_RIG) throw new Error('Phải chạy trong tooling/rigs để không điều khiển desktop thật.');
const SETTLE_MS = 4000;
const SAMPLE_MS = 9000;
const CLOCK_MS = 500;
const isDetailed = process.argv[2] === 'all';

const mhz = () => cpus().reduce((sum, { speed }) => sum + speed, 0) / cpus().length;
/** PSS chia đều phần bộ nhớ dùng chung, nên cộng các tiến trình lại không bị tính trùng như RSS. */
const pssMb = (pid) => Number(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8').match(/^Pss:\s+(\d+)/m)[1]) / 1024;
const cpuSeconds = (pid) => {
  const fields = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ');
  return (Number(fields[11]) + Number(fields[12])) / 100;
};
const quantile = (values, p) => values.toSorted((a, b) => a - b)[Math.floor((values.length - 1) * p)];
const pair = (values, digits) => (values.length ? `${quantile(values, 0.5).toFixed(digits)} / ${quantile(values, 0.95).toFixed(digits)}` : '-');

async function sample(desk, state) {
  await sleep(SETTLE_MS);
  const processes = await desk.app.evaluate(({ app, webContents }) => {
    const pages = Object.groupBy(webContents.getAllWebContents(), (w) => w.getOSProcessId());
    return app.getAppMetrics().map(({ pid, type, name: service }) => ({ pid, name: `${type} ${pages[pid]?.map((w) => w.getURL().split('/').at(-2)).join('+') ?? service ?? ''}`.trim() }));
  });
  const before = processes.map(({ pid }) => cpuSeconds(pid));
  const from = Date.now();
  const clocks = [];
  while (Date.now() - from < SAMPLE_MS) { await sleep(CLOCK_MS); clocks.push(mhz()); }
  const to = Date.now();
  const rows = processes.map(({ pid, name }, i) => ({ 'tiến trình': name, 'RAM, MB': Math.round(pssMb(pid)), 'CPU, % một nhân': Math.round(((cpuSeconds(pid) - before[i]) * 100000) / (to - from)) }));
  const total = (key) => rows.reduce((sum, row) => sum + row[key], 0);
  if (isDetailed) { console.log(`\n${state}`); console.table(rows); }
  return { state, from, to, 'RAM, MB': total('RAM, MB'), 'CPU, % một nhân': total('CPU, % một nhân'), MHz: Math.round(clocks.reduce((a, b) => a + b, 0) / clocks.length) };
}

/** Nhịp hình và độ trễ lấy từ bản ghi của app, vì cửa sổ thu nhỏ thì không còn nhận số liệu. */
async function withFrames(samples) {
  const file = readdirSync(RECORDINGS).filter((f) => f.endsWith('.gz')).sort().at(-1);
  const frames = (await readEntries(join(RECORDINGS, file))).filter((e) => e.type === 'frame');
  return samples.map(({ from, to, state, ...cost }) => {
    const seen = frames.filter(({ at }) => at >= from && at <= to);
    const gaps = seen.slice(1).map((f, i) => f.t - seen[i].t);
    return { 'trạng thái': state, ...cost, 'hình/giây': Number(((seen.length * 1000) / (to - from)).toFixed(1)), 'cách nhau, ms, p50/p95': pair(gaps, 0), 'trễ, ms, p50/p95': pair(seen.map((f) => f.latencyMs), 1) };
  });
}

async function measure(scenario, visit) {
  const desk = await launchApp({ video: videoFor(scenario) });
  try {
    const idle = await sample(desk, 'nghỉ, chưa bật camera');
    // Trên Wayland app chỉ bật xong khi đã được cho quyền, nên phải bấm đồng ý trong lúc nó còn đang bật.
    const isStarted = desk.control('start');
    isStarted.catch(() => undefined);
    await consent();
    await isStarted;
    if (!(await until(async () => (await desk.state()).camera.status === 'running', 20000))) throw new Error('camera không chạy');
    return [idle, ...(await visit(desk))];
  } finally {
    await desk.close();
  }
}

async function visitBusy(desk) {
  const window = await desk.app.browserWindow(desk.ui);
  const samples = [await sample(desk, 'đang nhận tay')];
  await desk.inUi(async () => { samples.push(await sample(desk, 'đang nhận tay, cửa sổ app mở to')); });
  await window.evaluate((w) => w.minimize());
  if (await until(() => window.evaluate((w) => w.isMinimized()), 3000)) {
    samples.push(await sample(desk, 'đang nhận tay, cửa sổ thu nhỏ'));
    await window.evaluate((w) => w.restore());
  }
  await desk.control('pause');
  samples.push(await sample(desk, 'tạm dừng'));
  return samples;
}

buildApp();
await prepareDesktop();
const busy = await withFrames(await measure('busy', visitBusy));
const [, away] = await withFrames(await measure('away', async (desk) => [await sample(desk, 'đang bật mà vắng tay')]));
console.table([...busy, away]);
