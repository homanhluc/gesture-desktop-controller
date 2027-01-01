// Tự động focus giúp trúng thêm bao nhiêu và làm nhầm thêm bao nhiêu: dựng vài kiểu giao diện bằng Chrome không cửa sổ, lấy toạ độ thật của từng nút,
// rồi cho tay ngắm lệch ngẫu nhiên quanh giữa nút.   node tooling/research/magnet/measure.mjs [thư mục để lưu ảnh]
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { loadModule } from '../../score/replay.mjs';
import { PAGES } from './pages.mjs';

const ROOT = join(import.meta.dirname, '../../..');
const SIZE = { width: 1920, height: 1080 };
/** Độ lệch chuẩn của chỗ bấm so với giữa nút, theo px. */
const SPREADS = [8, 14, 20];
const TRIES = 40;
const { findTarget, landOn, NO_AIM, reachOn, stepAim } = await loadModule(join(ROOT, 'app/src'), 'engines/pointer/magnet.ts');

/** Số ngẫu nhiên lặp lại được, để hai lần chấm so được với nhau. */
let seed = 7;
const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const centerOf = ({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 });
const normal = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
const has = (r, p) => p.x >= r.x && p.y >= r.y && p.x < r.x + r.width && p.y < r.y + r.height;

const toGray = (png) => {
  const { stdout } = spawnSync('python3', ['-c', 'import sys,io; from PIL import Image; sys.stdout.buffer.write(Image.open(io.BytesIO(sys.stdin.buffer.read())).convert("L").tobytes())'], { input: png, maxBuffer: 1e8 });
  return { data: new Uint8Array(stdout), ...SIZE, stride: SIZE.width, step: 1 };
};

/** Ngón để yên vẫn run quanh một chỗ: viền đổi bao nhiêu lần, khi theo thẳng từng khung hình và khi bám vật cũ. */
const TREMOR = { px: 3, hands: 3, frames: 90, frameMs: 33 };
const flips = { raw: 0, steady: 0, seconds: 0 };
function tremble(picture, buttons) {
  const keyOf = (r) => r && [r.x, r.y, r.width, r.height].join();
  for (const wanted of buttons) for (let hand = 0; hand < TREMOR.hands; hand++) {
    const c = centerOf(wanted);
    const rest = { x: c.x + normal() * 14, y: c.y + normal() * 14 };
    let [drift, raw, aim] = [{ x: 0, y: 0 }, undefined, NO_AIM];
    for (let i = 0; i < TREMOR.frames; i++) {
      drift = { x: drift.x * 0.8 + normal() * TREMOR.px * 0.6, y: drift.y * 0.8 + normal() * TREMOR.px * 0.6 };
      const at = { x: Math.min(SIZE.width - 1, Math.max(0, rest.x + drift.x)), y: Math.min(SIZE.height - 1, Math.max(0, rest.y + drift.y)) };
      const seen = findTarget(picture, at);
      const next = stepAim(aim, seen, at, i * TREMOR.frameMs, reachOn(SIZE));
      if (raw !== undefined && keyOf(raw) !== keyOf(seen)) flips.raw++;
      if (i > 0 && keyOf(aim.shown) !== keyOf(next.shown)) flips.steady++;
      [raw, aim] = [seen, next];
    }
    flips.seconds += (TREMOR.frames * TREMOR.frameMs) / 1000;
  }
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-gpu'] });
const tab = await browser.newPage({ viewport: SIZE });
const total = new Map(SPREADS.map((s) => [s, { n: 0, before: 0, after: 0, wrongBefore: 0, wrongAfter: 0, spoiled: 0, ms: 0 }]));
for (const [name, html] of Object.entries(PAGES)) {
  await tab.setContent(html);
  const png = await tab.screenshot();
  if (process.argv[2]) writeFileSync(join(process.argv[2], `${name.replace(/\W+/g, '-')}.png`), png);
  const picture = toGray(png);
  const buttons = (await tab.evaluate(() => [...document.querySelectorAll('button, a, input')].map((e) => { const { x, y, width, height } = e.getBoundingClientRect(); return { x, y, width, height }; }))).filter((r) => r.y + r.height < SIZE.height);
  tremble(picture, buttons);
  const line = [];
  for (const spread of SPREADS) {
    const sum = { n: 0, before: 0, after: 0, wrongBefore: 0, wrongAfter: 0, spoiled: 0, ms: 0 };
    for (const wanted of buttons) for (let i = 0; i < TRIES; i++) {
      const c = centerOf(wanted);
      const at = { x: Math.round(Math.min(SIZE.width - 1, Math.max(0, c.x + normal() * spread))), y: Math.round(Math.min(SIZE.height - 1, Math.max(0, c.y + normal() * spread))) };
      const started = performance.now();
      const found = findTarget(picture, at);
      sum.ms += performance.now() - started;
      const landed = found ? landOn(found, at) : at;
      const [hitBefore, hitAfter] = [has(wanted, at), has(wanted, landed)];
      const wrong = (p) => !has(wanted, p) && buttons.some((b) => has(b, p));
      sum.n++; sum.before += hitBefore; sum.after += hitAfter; sum.wrongBefore += wrong(at); sum.wrongAfter += wrong(landed); sum.spoiled += hitBefore && !hitAfter;
    }
    for (const key of Object.keys(sum)) total.get(spread)[key] += sum[key];
    line.push(sum);
  }
  console.log(`\n${name} (${buttons.length} nút)`);
  print(line);
}
console.log('\nTất cả');
print([...total.values()]);
console.log(`\nNgón để yên, run ${TREMOR.px} px: viền đổi ${(flips.raw / flips.seconds).toFixed(2)} lần mỗi giây nếu theo từng khung hình, ${(flips.steady / flips.seconds).toFixed(2)} khi bám vật cũ`);
await browser.close();

function print(rows) {
  const share = (k, n) => `${((100 * k) / n).toFixed(1)}%`.padStart(7);
  console.log('  lệch px   trúng trước   trúng sau   nhầm nút trước   nhầm nút sau   đang trúng bị kéo ra   ms mỗi lần');
  rows.forEach((s, i) => console.log(`  ${String(SPREADS[i]).padStart(7)}   ${share(s.before, s.n).padStart(11)}   ${share(s.after, s.n).padStart(9)}   ${share(s.wrongBefore, s.n).padStart(14)}   ${share(s.wrongAfter, s.n).padStart(12)}   ${share(s.spoiled, s.n).padStart(20)}   ${(s.ms / s.n).toFixed(2).padStart(10)}`));
}
