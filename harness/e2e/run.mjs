// Chạy kịch bản đầu-cuối trong desktop ảo: harness/rigs/x11.sh node harness/e2e/run.mjs [tên...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp, launchApp, openTarget } from './desk.mjs';
import { CASES } from './cases.mjs';
import { videoFor } from './video.mjs';

const RIG = process.env.GDC_RIG;
if (!RIG) throw new Error('Phải chạy trong harness/rigs/x11.sh hoặc wayland.sh để không điều khiển desktop thật của bạn.');
const wanted = process.argv.slice(2);
const cases = CASES.filter((c) => (!c.rig || c.rig === RIG) && (wanted.length === 0 || wanted.includes(c.name)));
const results = [];
buildApp();

for (const { name, title, video, config, run } of cases) {
  const checks = [];
  const check = (label, isOk, detail = '') => { checks.push({ label, ok: Boolean(isOk), detail: String(detail) }); };
  const target = await openTarget();
  let desk = null;
  try {
    desk = await launchApp({ video: video && videoFor(video), config });
    await run({ desk, target, check });
  } catch (error) {
    check('chạy hết kịch bản', false, `${error.stack}\n${desk?.output.join('').slice(-1500) ?? ''}`);
  } finally {
    await desk?.close();
    target.stop();
  }
  const isOk = checks.every((c) => c.ok);
  results.push({ name, title, ok: isOk, checks });
  console.log(`${isOk ? 'ĐẠT ' : 'HỎNG'} ${name}: ${title}`);
  for (const c of checks) console.log(`   ${c.ok ? '✓' : '✗'} ${c.label}${c.detail ? ` (${c.detail})` : ''}`);
}

const folder = join(dirname(fileURLToPath(import.meta.url)), '../results');
mkdirSync(folder, { recursive: true });
if (wanted.length === 0) writeFileSync(join(folder, `e2e-${RIG}.json`), `${JSON.stringify({ rig: RIG, at: new Date().toISOString(), results }, null, 2)}\n`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
