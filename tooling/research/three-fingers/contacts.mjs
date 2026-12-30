// Cú chạm thật kéo dài bao lâu, hai cú liền nhau cách nhau bao lâu, và lúc ngón trỏ chạm thì ngón giữa ở đâu.
// Trả lời ba câu: bấm lúc chạm hay lúc nhả, double click cần rộng bao nhiêu, phân biệt "một ngón" với "hai ngón cùng chạm" bằng gì.
// Dùng: node tooling/research/three-fingers/contacts.mjs [từ bản ghi nào, mặc định 2026-12-30T13-38]
import { join } from 'node:path';
import { flat, percentile, readHand } from '../../score/hand.mjs';
import { closingsOf } from '../../score/presses.mjs';
import { loadModule, readRecordings } from '../../score/replay.mjs';

const ROOT = join(import.meta.dirname, '../..');
const SINCE = process.argv[2] ?? '2026-12-30T13-38';
const { unpackHand } = await loadModule(join(ROOT, '../app/src'), 'shared/recording.ts');
const runs = (await readRecordings(join(ROOT, 'recordings'), unpackHand)).filter((r) => r.name >= SINCE).map((r) => ({ ...r, hands: r.frames.map(readHand) }));

const show = (values, digits = 0) => [0.05, 0.25, 0.5, 0.75, 0.95].map((p) => percentile(values, p)?.toFixed(digits) ?? '-').join('  ');
const gapBetweenTips = (hand) => flat(hand.points[8], hand.points[12]) / hand.palm;

/** Từ lúc ngón khép qua nửa đường tới lúc mở lại qua nửa đường. */
function spanOf({ from, to, kind }, hands) {
  const level = (hands[from].gaps[kind] + hands[to].gaps[kind]) / 2;
  const down = hands.slice(from, to + 1).findIndex((h) => h && h.gaps[kind] <= level) + from;
  let up = to;
  while (hands[up] && hands[up].gaps[kind] <= level) up += 1;
  return hands[up] ? { down: hands[down].t, up: hands[up].t } : null;
}

const all = runs.flatMap((run) => closingsOf(run.hands).filter((c) => c.kind < 2 && c.depth <= 0.25).flatMap((c) => {
  const span = spanOf(c, run.hands);
  return span ? [{ ...c, ...span, run: run.name, style: run.fingers, at: run.hands[c.to], before: run.hands[c.from] }] : [];
}));
console.log(`${runs.length} đoạn, từ ${SINCE}. Mỗi hàng: p5  p25  p50  p75  p95`);
for (const [kind, name] of [[0, 'trỏ'], [1, 'giữa']]) {
  const mine = all.filter((c) => c.kind === kind);
  const other = 1 - kind;
  console.log(`\nNgón ${name}: ${mine.length} cú chạm`);
  console.log(`  chạm rồi giữ bao lâu, ms          ${show(mine.map((c) => c.up - c.down))}`);
  console.log(`  cách ngón cái lúc sát nhất        ${show(mine.map((c) => c.depth), 2)}`);
  console.log(`  cách ngón cái ngay trước lúc khép ${show(mine.map((c) => c.before.gaps[kind]), 2)}`);
  console.log(`  ngón kia cách ngón cái lúc đó     ${show(mine.map((c) => c.at.gaps[other]), 2)}`);
  console.log(`  ngón kia khép theo bao nhiêu      ${show(mine.map((c) => c.before.gaps[other] - c.at.gaps[other]), 2)}`);
  console.log(`  đầu trỏ cách đầu giữa lúc đó      ${show(mine.map((c) => gapBetweenTips(c.at)), 2)}`);
}
const pairs = all.filter((c) => c.kind === 0).flatMap((c, i, list) => (list[i + 1]?.run === c.run && list[i + 1].down - c.down < 900 && list[i + 1].down > c.up ? [[c, list[i + 1]]] : []));
console.log(`\nHai cú trỏ liền nhau trong 900 ms: ${pairs.length} cặp`);
console.log(`  chạm tới chạm, ms                 ${show(pairs.map(([a, b]) => b.down - a.down))}`);
console.log(`  nhả tới chạm lại, ms              ${show(pairs.map(([a, b]) => b.down - a.up))}`);
for (const limit of [400, 500]) console.log(`  trong ${limit} ms: tính chạm tới chạm ${pairs.filter(([a, b]) => b.down - a.down <= limit).length}, tính nhả tới chạm lại ${pairs.filter(([a, b]) => b.down - a.up <= limit).length}`);
process.exit(0);
