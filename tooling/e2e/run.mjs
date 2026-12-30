// Chạy app thật bằng camera giả trong desktop ảo và kiểm tra desktop nhận được gì.
// Dùng: npm --prefix tooling run e2e:x11   hoặc   npm --prefix tooling run e2e:wayland   (chỉ vài ca: thêm -- <tên...>, tên ở cases.mjs)
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp, launchApp, openTarget, prepareDesktop } from './desk.mjs';
import { CASES } from './cases.mjs';
import { STYLES } from './scenarios.mjs';
import { videoFor } from './video.mjs';

const RIG = process.env.GDC_RIG;
if (!RIG) throw new Error('Phải chạy trong tooling/rigs/x11.sh hoặc wayland.sh để không điều khiển desktop thật của bạn.');
const [DEFAULT_STYLE] = STYLES;
const wanted = process.argv.slice(2);
const cases = CASES.filter((c) => (!c.rig || c.rig === RIG) && (wanted.length === 0 || wanted.includes(c.name)));
const results = [];
buildApp();
await prepareDesktop();

// Kiểu tay nào cũng phải đúng ở những ca xét ngón tay; các ca còn lại chỉ cần chạy với kiểu mặc định.
const runs = cases.flatMap(({ styles = [DEFAULT_STYLE], ...c }) => styles.map((style) => ({ ...c, style, name: style === DEFAULT_STYLE ? c.name : `${c.name} (${style})` })));

for (const { name, title, video, style, run } of runs) {
  const checks = [];
  const check = (label, isOk, detail = '') => { checks.push({ label, ok: Boolean(isOk), detail: String(detail) }); };
  const target = await openTarget();
  let desk = null;
  try {
    desk = await launchApp({ video: video && videoFor(video, style), config: style === DEFAULT_STYLE ? null : { profile: { fingers: style } } });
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
