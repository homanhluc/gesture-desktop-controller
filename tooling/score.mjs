// Chấm một thay đổi trong engine: có đúng hơn, thoải mái hơn, nhanh hơn không. Chạy trên recordings và tay ảo, không đụng desktop.
// Trước khi sửa:           node tooling/score.mjs --save      (lưu app/src hiện tại làm mốc)
// Sửa xong:                node tooling/score.mjs             (so với mốc)
// Xem từng ca khác nhau:   thêm --show Finger_Ring, rồi --show Finger_Ring:3 để soi từng khung hình của ca số 3
// Xem các lần búng ngón:   thêm --show flick
// Chấm điểm dẫn khác:      thêm --point palm
// Chỉ xem lần dùng gần đây:  thêm --since 2026-12-30T13-38 (đầu tên file trong recordings, giờ UTC)
// So với bản khác:         thêm --base <bản app/src đó>
import { cpSync, existsSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { casesOf, drawSheets, flickCasesOf, matches, printCase } from './score/cases.mjs';
import { percentile, readHand, TOUCHES } from './score/hand.mjs';
import { GESTURES, measureFlicks, measureMotion, measureRecordings, measureTouches } from './score/measure.mjs';
import { loadEngine, readRecordings, readTouches, relaxedHand, SLOWER } from './score/replay.mjs';

const HERE = import.meta.dirname;
const SOURCE = join(HERE, '../app/src');
const SAVED = join(HERE, '.cache/score-base');
const FINGERS = ['trỏ', 'giữa', 'áp út', 'út'];
/** Ít hơn chừng này cú trên tay thật thì con số trên recordings chưa nói lên gì. */
const TOO_FEW = 20;
/** Từ bản cấu hình này tay thả lỏng và chạm ngón vào ngón cái. Trước đó con trỏ theo ngón trỏ, thế tay khác hẳn. */
const RELAXED_VERSION = 3;

const sum = (values) => values.reduce((a, b) => a + b, 0);
const mid = (values) => percentile(values, 0.5);
const high = (values) => percentile(values, 0.95);

function measure(engine, { runs, touches, hand }) {
  const parts = measureRecordings(engine, runs);
  return {
    parts, touches: measureTouches(engine, touches), motion: measureMotion(engine, hand), flicks: measureFlicks(engine, runs),
    all: (key) => parts.flatMap((p) => p[key]),
    perMinute: (key) => (sum(parts.map((p) => p[key])) * 60000) / sum(parts.map((p) => p.pointingMs)),
    times: (engineName) => parts.flatMap((p) => p.steps.flatMap((s) => (s.times ? [s.times[engineName]] : []))),
  };
}

const touchRow = (want, finger) => ({
  engine: 'gesture', name: `tay ảo chạm ngón ${FINGERS[finger]}, đúng trên 20 cú (khép 130, 260, 520 ms)`, isHighBetter: true, step: 1,
  read: ({ touches }) => SLOWER.map((slower) => touches.filter((t) => t.want === want && t.slower === slower && t.result === 'đúng').length),
});
const flickRow = (name, isWanted, isCounted, isHighBetter) => {
  const wanted = ({ flicks }) => flicks.flatMap((f) => f.answers.filter(isWanted));
  return { engine: 'gesture', name, isHighBetter, step: 1, read: (side) => [(100 * wanted(side).filter(isCounted).length) / wanted(side).length], count: (side) => wanted(side).length };
};
const rightFlicks = (flicks) => flicks.flatMap((f) => f.answers.filter(({ kind, isWrong }) => kind !== null && !isWrong && kind !== 'open' && kind !== 'two'));
/** Bàn tay đứng yên mà ngón khép hay búng, nên con trỏ đi bao nhiêu cũng là ngoài ý muốn. */
const driftRows = (how, partsOf) => [['before', 'con trỏ trôi trước khi bấm'], ['miss', 'lệch khỏi chỗ ngắm lúc bấm'], ['after', 'trôi trong nửa giây sau đó']].map(([key, name]) => {
  const px = (side) => partsOf(side).flatMap((p) => p.drifts.map((d) => d[key])).filter((v) => v !== null);
  return { engine: 'pointer', name: `${how}: ${name}`, step: 1, digits: 1, read: (side) => [mid(px(side)), high(px(side))], count: (side) => px(side).length };
});
/** Mặc định nhỏ hơn là tốt hơn. `step`: đổi ít hơn mức này thì coi như không đổi. `count`: cỡ mẫu, để biết tin số đó tới đâu. */
const TABLE = {
  Đúng: [
    ...TOUCHES.map(touchRow),
    { engine: 'gesture', name: 'tay ảo chạm mà ra nhầm việc khác', step: 1, read: ({ touches }) => [touches.filter((t) => t.result === 'nhầm').length] },
    flickRow('chỉ một ngón duỗi ra mà đúng ngón đó được nhận, %', ({ kind }) => Number.isInteger(kind), ({ isWrong }) => !isWrong, true),
    flickRow('xoè tay hay giơ hai ngón mà ra việc của một ngón, %', ({ kind }) => kind === 'open' || kind === 'two', ({ isWrong }) => isWrong, false),
    { engine: 'gesture', name: 'kiểu búng mà ra việc lúc không ngón nào vừa duỗi, số cú', step: 1, read: ({ flicks }) => [flicks.some((f) => f.strays === null) ? null : sum(flicks.map((f) => f.strays))] },
  ],
  'Bấm lệch, px (p50, p95)': [
    ...driftRows('búng', ({ flicks }) => flicks),
    ...driftRows('chạm', ({ parts }) => parts),
    { engine: 'pointer', name: 'tay đứng yên mà con trỏ rung', step: 1, digits: 1, read: ({ all }) => [mid(all('shakes')), high(all('shakes'))], count: ({ all }) => all('shakes').length },
    { engine: 'pointer', name: 'đưa tay nhanh một lòng bàn tay thì con trỏ đi (p50)', isTaste: true, read: ({ all }) => [mid(all('gains'))], count: ({ all }) => all('gains').length },
  ],
  'Thoải mái': [
    { engine: 'pointer', name: 'tầm tay để con trỏ đi hết màn, lòng bàn tay (ngang, dọc)', step: 0.05, digits: 2, read: ({ motion }) => [motion.width, motion.height] },
    { engine: 'pointer', name: 'cổ tay phải đi cho mỗi bề ngang màn, lòng bàn tay', step: 0.03, digits: 2, read: ({ all }) => [sum(all('strokes').map((s) => s.wrist)) / sum(all('strokes').map((s) => s.cursor))] },
    { engine: 'gesture', name: 'cú chạm phải làm lại vì lần ngay trước bị hụt, %', step: 1, digits: 0, read: ({ all }) => [(100 * all('redone').filter(Boolean).length) / all('redone').length], count: ({ all }) => all('redone').length },
    { engine: 'gesture', name: 'ngón còn duỗi mà nút tự nhả, rơi thứ đang kéo, %', step: 1, digits: 0, read: ({ flicks }) => { const all = flicks.flatMap((f) => f.releases); return [(100 * all.filter((r) => r.isDropped).length) / all.length]; }, count: ({ flicks }) => flicks.flatMap((f) => f.releases).length },
    { engine: 'gesture', name: 'thao tác lọt ra lúc đang hạ tay nghỉ', step: 1, read: ({ all }) => [sum(all('leaks'))], count: ({ all }) => all('leaks').length },
    { engine: 'gesture', name: 'con trỏ tự khựng rồi đi tiếp, lần mỗi phút', step: 0.2, digits: 1, read: ({ perMinute }) => [perMinute('hiccups')] },
    { engine: 'pointer', name: 'con trỏ giật lùi, lần mỗi phút', step: 0.1, digits: 2, read: ({ perMinute }) => [perMinute('jerks')] },
    { engine: 'action', name: 'giơ hai ngón rồi chờ trang chạy, ms', step: 20, read: ({ all }) => [mid(all('scrolls').map((s) => s.waitMs))], count: ({ all }) => all('scrolls').length },
    { engine: 'action', name: 'tốc độ cuộn, nấc/giây (p50, p95; đổi giữa hai khung hình p95)', isTaste: true, digits: 1, read: ({ all }) => { const s = all('scrolls'); return [mid(s.flatMap((x) => x.speeds)), high(s.flatMap((x) => x.speeds)), high(s.flatMap((x) => x.changes))]; } },
  ],
  Nhanh: [
    { engine: 'gesture', name: 'ngón bắt đầu búng rồi bao lâu mới nhận, ms (p50, p95)', step: 5, read: ({ flicks }) => { const late = rightFlicks(flicks).map((a) => a.lateMs); return [mid(late), high(late)]; }, count: ({ flicks }) => rightFlicks(flicks).length },
    { engine: 'gesture', name: 'ngón co lại rồi bao lâu nút mới nhả, ms (p50, p95)', step: 5, read: ({ flicks }) => { const late = flicks.flatMap((f) => f.releases.filter((r) => !r.isDropped).map((r) => r.lateMs)); return [mid(late), high(late)]; }, count: ({ flicks }) => flicks.flatMap((f) => f.releases.filter((r) => !r.isDropped)).length },
    { engine: 'gesture', name: 'ngón chạm rồi bao lâu mới nhận, ms (p50, p95)', step: 5, read: ({ touches }) => { const late = touches.flatMap((t) => (t.lateMs === null ? [] : [t.lateMs])); return [mid(late), high(late)]; } },
    { engine: 'pointer', name: 'tay dừng rồi bao lâu con trỏ mới tới nơi, ms', step: 15, read: ({ motion }) => [motion.settleMs] },
    ...['gesture', 'pointer', 'action'].map((engine) => ({ engine, name: 'thời gian tính mỗi khung hình, ms (p50, p95)', step: 0.1, digits: 3, read: ({ times }) => [mid(times(engine)), high(times(engine))] })),
  ],
};

const show = (values, digits = 0) => values.map((v) => (v === null || Number.isNaN(v) ? '-' : v.toFixed(digits))).join('  ');
function verdict({ step, isHighBetter, isTaste }, base, now) {
  if (isTaste) return 'tuỳ ý thích';
  const better = now.map((v, i) => (v === null || base[i] === null ? 0 : (isHighBetter ? v - base[i] : base[i] - v)));
  const [up, down] = [better.some((d) => d >= step), better.some((d) => d <= -step)];
  return up && down ? 'chỗ hơn chỗ kém' : up ? 'tốt hơn' : down ? 'TỆ HƠN' : '';
}

const labelOf = (row, now) => `  [${row.engine}] ${row.name}${row.count ? `, n=${row.count(now)}` : ''}`;
function printTable({ now, base }) {
  const wide = Math.max(...Object.values(TABLE).flat().map((row) => labelOf(row, now).length)) + 3;
  console.log(`\n${''.padEnd(wide)}${base ? 'mốc'.padEnd(18) : ''}nay`);
  for (const [group, rows] of Object.entries(TABLE)) {
    console.log(group);
    for (const row of rows) {
      const [mine, theirs] = [row.read(now), base && row.read(base)];
      console.log(`${labelOf(row, now).padEnd(wide)}${base ? show(theirs, row.digits).padEnd(18) : ''}${show(mine, row.digits).padEnd(18)}${base ? verdict(row, theirs, mine) : ''}`);
    }
  }
}

function printEvents(runs, { now, base }) {
  console.log(`\nThao tác trên recordings${base ? '   mốc   nay   giữ   mất  thêm' : '   nay'}`);
  for (const gesture of GESTURES) {
    const [mine, theirs] = [now, base].map((side) => side?.parts.map((p) => p.events.filter((e) => e.gesture === gesture)) ?? []);
    const count = (list) => list.flat().length;
    const kept = base ? sum(theirs.map((events, i) => events.filter((e) => matches(e, mine[i])).length)) : 0;
    const added = base ? sum(mine.map((events, i) => events.filter((e) => !matches(e, theirs[i])).length)) : 0;
    const cells = base ? [count(theirs), count(mine), kept, count(theirs) - kept, added] : [count(mine)];
    if (cells.some((n) => n > 0)) console.log(`  ${gesture.padEnd(22)}${cells.map((n) => String(n).padStart(6)).join('')}`);
  }
}

/** Chỗ bảng trên không trả lời được, để không ai đọc một con số rồi tin quá mức. */
function printLimits(runs, { now }) {
  const real = TOUCHES.map((g) => now.parts.flatMap((p) => p.events.filter((e) => e.gesture === g)).length);
  const thin = FINGERS.filter((_, i) => real[i] < TOO_FEW);
  const seen = runs.flatMap((r) => r.frames.map((f) => f.inferenceMs));
  const names = (list) => new Set(list.map((r) => r.name)).size;
  const outdated = names(runs.filter((r) => r.version < RELAXED_VERSION));
  console.log('\nChưa trả lời được ở đây');
  if (seen.length > 0) console.log(`  vision: ${show([mid(seen), high(seen)])} ms mỗi khung hình (p50, p95) là số lúc ghi. Sửa camera hay MediaPipe thì phải đo trong app thật (tooling/e2e).`);
  if (outdated > 0) console.log(`  ${outdated}/${names(runs)} lần ghi là từ lúc con trỏ còn theo ngón trỏ, tư thế tay khác bây giờ: dùng để so hai bản với nhau, đừng đọc như chất lượng tuyệt đối.`);
  if (thin.length > 0) console.log(`  Tay thật mới chạm ngón ${thin.join(', ')} dưới ${TOO_FEW} cú: với các ngón này chỉ tay ảo là đáng tin.`);
  console.log('  Dùng lâu có mỏi không: không có số nào ở đây đo được, phải hỏi người dùng sau vài phút dùng thật.');
}

function printCases(option, runs, sides) {
  const [gesture, number] = option.split(':');
  if (gesture !== 'flick' && !GESTURES.includes(gesture)) throw new Error(`--show nhận một trong: flick, ${GESTURES.join(', ')}`);
  const [cases, drawn] = gesture === 'flick' ? [flickCasesOf(runs, sides), 'reaches'] : [casesOf(gesture, runs, sides), 'gaps'];
  if (number) {
    if (!cases[number - 1]) throw new Error(`${gesture} chỉ có ${cases.length} ca`);
    return printCase(cases[number - 1]);
  }
  console.log(`\n${gesture}: ${cases.length} ca`);
  if (cases.length === 0) return undefined;
  cases.forEach(({ title }, i) => console.log(`  ${String(i + 1).padStart(3)}. ${title}`));
  console.log(`Ảnh: ${drawSheets(cases, join(HERE, 'results'), `score-${gesture}`, drawn).join('\n     ')}`);
  return console.log(`Soi từng khung hình của một ca: --show ${gesture}:<số>`);
}

function save() {
  rmSync(SAVED, { recursive: true, force: true });
  cpSync(SOURCE, SAVED, { recursive: true });
  console.log('Đã lưu app/src làm mốc. Sửa xong thì chạy node tooling/score.mjs.');
}

async function main() {
  const { values } = parseArgs({ options: { save: { type: 'boolean' }, base: { type: 'string' }, show: { type: 'string' }, point: { type: 'string' }, since: { type: 'string', default: '' } } });
  if (values.save) return save();
  const base = values.base ? resolve(values.base) : existsSync(SAVED) ? SAVED : null;
  if (base && !existsSync(join(base, 'shared'))) throw new Error(`${base} không phải một bản app/src`);
  console.log(base ? `Mốc: ${base}, lưu lúc ${statSync(base).mtime.toLocaleString('vi')}` : 'Chưa có mốc để so. Lần sau chạy với --save trước khi sửa.');
  const [mine, theirs] = await Promise.all([SOURCE, base].map((src) => src && loadEngine(src, values.point)));
  const { unpackHand } = mine;
  const runs = (await readRecordings(join(HERE, 'recordings'), unpackHand)).filter((run) => run.name >= values.since).map((run) => ({ ...run, hands: run.frames.map(readHand) }));
  const data = { runs, touches: readTouches(unpackHand), hand: relaxedHand(unpackHand) };
  const sides = { now: measure(mine, data), base: theirs && measure(theirs, data) };
  if (values.show) return printCases(values.show, runs, sides);
  const seenMs = sum(runs.map(({ hands }) => sum(hands.map((h, i) => (h && hands[i - 1] ? h.t - hands[i - 1].t : 0)))));
  console.log(`Dữ liệu: ${new Set(runs.map((r) => r.name)).size} lần ghi tay thật, ${(seenMs / 60000).toFixed(0)} phút thấy tay; ${data.touches.length} cú chạm tay ảo.`);
  printTable(sides);
  printEvents(runs, sides);
  return printLimits(runs, sides);
}

await main().catch((error) => { console.error(error.message); process.exitCode = 1; });
