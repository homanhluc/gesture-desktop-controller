// Chấm một thay đổi trong engine: có đúng hơn, nhanh hơn, con trỏ có đi đúng hơn không. Chạy trên recordings và tay ảo, không đụng desktop.
// Trước khi sửa:           node tooling/score.mjs --save      (lưu app/src hiện tại làm mốc)
// Sửa xong:                node tooling/score.mjs             (so với mốc)
// Xem từng ca khác nhau:   thêm --show right, rồi --show right:3 để soi từng khung hình của ca số 3
// Xem tay ảo làm sai:      thêm --show swordMiddle (tên cảnh)
// Xem cú đã ghi nhãn sai:  thêm --show labels
// Chọn lần dùng:           thêm --since 2026-12-30T17 (đầu tên file trong recordings, giờ UTC)
// So với bản khác:         thêm --base <bản app/src đó>
import { cpSync, existsSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { ACTS, measureRecordings, measureScenes, SCENES } from './score/acts.mjs';
import { actCases, drawSheets, matches, printCase, sceneCases } from './score/cases.mjs';
import { percentile } from './score/hand.mjs';
import { measurePointer, POINTER_ROWS } from './score/pointer.mjs';
import { loadEngine, loadModule, readActs, readRecordings } from './score/replay.mjs';

const HERE = import.meta.dirname;
const SOURCE = join(HERE, '../app/src');
const SAVED = join(HERE, '.cache/score-base');
/** Bản ghi từ đây về sau dẫn con trỏ bằng tâm bàn tay và chạm ngón vào ngón cái; trước đó thế tay khác hẳn. */
const SINCE = '2026-12-30T13-38';

const sum = (values) => values.reduce((a, b) => a + b, 0);
const spread = (values) => [percentile(values, 0.5), percentile(values, 0.95)];

async function measure(src, { runs, scenes }) {
  const engine = { ...(await loadEngine(src)), Glide: (await loadModule(src, 'engines/device/glide.ts')).Glide };
  return { real: measureRecordings(engine, runs), scenes: measureScenes(engine, scenes), pointer: measurePointer(engine, { runs }) };
}

/** Nhãn người ta xem từng khung hình rồi ghi. Tách theo loại, vì gộp lại thì chụm ba và lúc không làm gì chiếm hai phần ba và che mất chỗ yếu. Chưa có nhãn cho kéo, cuộn và đóng ứng dụng. */
const LABELS = { left: 'chuột trái', double: 'bấm đúp', right: 'chuột phải', both: 'chụm ba', null: 'không làm gì' };
const labelRow = ([act, name]) => ({
  name: `tay thật, đã soi từng khung hình: ${name}, đúng`, isHighBetter: true, step: 1,
  read: ({ real }) => [real.labels.filter((l) => String(l.act) === act && l.isRight).length], count: ({ real }) => real.labels.filter((l) => String(l.act) === act).length,
});
const lateOf = (scenes, key) => spread(scenes.filter((s) => s[key] !== null && s.slower === 1 && !['close', 'scroll'].includes(s.got)).map((s) => s[key]));
const sceneRow = (touch) => ({ name: `tay ảo ${touch}, đúng %`, isHighBetter: true, step: 1, read: ({ scenes }) => { const all = scenes.filter((s) => s.touch === touch); return [(100 * all.filter((s) => s.result === 'đúng').length) / all.length]; }, count: ({ scenes }) => scenes.filter((s) => s.touch === touch).length });
const timesOf = ({ real }, name) => real.steps.flatMap((steps) => steps.map((s) => s.times[name]));
/** Mặc định nhỏ hơn là tốt hơn. `step`: đổi ít hơn mức này thì coi như không đổi. `count`: cỡ mẫu, để biết tin số đó tới đâu. */
const TABLE = {
  Đúng: [
    ...Object.entries(LABELS).map(labelRow),
    { name: 'tay thật: việc xảy ra sát lúc tay rời đi, có thể là lọt ra', step: 1, read: ({ real }) => [sum(real.leaks)], count: ({ real }) => real.leaks.length },
    { name: 'tay ảo ra nhầm việc khác, số cú', step: 1, read: ({ scenes }) => [scenes.filter((s) => s.result === 'nhầm').length], count: ({ scenes }) => scenes.length },
    ...SCENES.map(sceneRow),
  ],
  'Con trỏ': POINTER_ROWS.map((row) => ({ ...row, read: ({ pointer }) => row.read(pointer), count: row.count && (({ pointer }) => row.count(pointer)) })),
  Nhanh: [
    { name: 'từ lúc ngón bắt đầu khép tới lúc bấm (ms)', step: 5, read: ({ scenes }) => lateOf(scenes, 'wholeMs') },
    { name: 'từ lúc ngón khép xong tới lúc bấm (ms)', step: 5, read: ({ scenes }) => lateOf(scenes, 'lateMs') },
    ...['gesture', 'pointer', 'action'].map((name) => ({ name: `engine ${name} tính mỗi khung hình (ms)`, step: 0.1, digits: 3, read: (side) => spread(timesOf(side, name)) })),
  ],
};

const show = (values, digits = 0) => values.map((v) => (v === null || Number.isNaN(v) ? '-' : v.toFixed(digits))).join('  ');
function verdict({ step, isHighBetter }, base, now) {
  const better = now.map((v, i) => (v === null || base[i] === null ? 0 : (isHighBetter ? v - base[i] : base[i] - v)));
  const [up, down] = [better.some((d) => d >= step), better.some((d) => d <= -step)];
  return up && down ? 'chỗ hơn chỗ kém' : up ? 'tốt hơn' : down ? 'TỆ HƠN' : '';
}

const labelOf = (row, now) => `  ${row.name}${row.count ? `, n=${row.count(now)}` : ''}`;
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

function printEvents({ now, base }) {
  console.log(`\nViệc trên bản ghi${base ? '     mốc   nay   giữ   mất  thêm' : '     nay'}`);
  for (const act of ACTS) {
    const [mine, theirs] = [now, base].map((side) => side?.real.events.map((events) => events.filter((e) => e.act === act)) ?? []);
    const count = (list) => list.flat().length;
    const kept = sum(theirs.map((events, i) => events.filter((e) => matches(e, mine[i])).length));
    const added = base ? sum(mine.map((events, i) => events.filter((e) => !matches(e, theirs[i])).length)) : 0;
    const cells = base ? [count(theirs), count(mine), kept, count(theirs) - kept, added] : [count(mine)];
    console.log(`  ${act.padEnd(15)}${cells.map((n) => String(n).padStart(6)).join('')}`);
  }
}

function printCases(option, runs, sides) {
  const [name, number] = option.split(':');
  if (name === 'labels') return sides.now.real.labels.filter((l) => !l.isRight).forEach((l) => console.log(`  ${l.name} giây ${l.from}–${l.to}: phải là ${l.act ?? 'không gì'}, ra ${l.got || 'không gì'}`));
  if (![...ACTS, ...SCENES].includes(name)) throw new Error(`--show nhận một trong: labels, ${[...ACTS, ...SCENES].join(', ')}`);
  const cases = ACTS.includes(name) ? actCases(name, runs, sides) : sceneCases(name, sides);
  if (number) {
    if (!cases[number - 1]) throw new Error(`${name} chỉ có ${cases.length} ca`);
    return printCase(cases[number - 1]);
  }
  console.log(`\n${name}: ${cases.length} ca`);
  if (cases.length === 0) return undefined;
  cases.forEach(({ title }, i) => console.log(`  ${String(i + 1).padStart(3)}. ${title}`));
  return console.log(`Ảnh: ${drawSheets(cases, join(HERE, 'results'), `score-${name}`).join('\n     ')}\nSoi từng khung hình của một ca: --show ${name}:<số>`);
}

function save() {
  rmSync(SAVED, { recursive: true, force: true });
  cpSync(SOURCE, SAVED, { recursive: true });
  console.log('Đã lưu app/src làm mốc. Sửa xong thì chạy node tooling/score.mjs.');
}

async function main() {
  const { values } = parseArgs({ options: { save: { type: 'boolean' }, base: { type: 'string' }, show: { type: 'string' }, since: { type: 'string', default: SINCE } } });
  if (values.save) return save();
  const base = values.base ? resolve(values.base) : existsSync(SAVED) ? SAVED : null;
  if (base && !existsSync(join(base, 'shared'))) throw new Error(`${base} không phải một bản app/src`);
  console.log(base ? `Mốc: ${base}, lưu lúc ${statSync(base).mtime.toLocaleString('vi')}` : 'Chưa có mốc để so. Lần sau chạy với --save trước khi sửa.');
  const { unpackHand } = await loadModule(SOURCE, 'shared/recording.ts');
  const runs = await readRecordings(join(HERE, 'recordings'), unpackHand, values.since);
  const data = { runs, scenes: readActs(unpackHand) };
  // Lần lượt từng bản: chạy cùng lúc thì số mili giây của cả hai đều hỏng.
  const now = await measure(SOURCE, data);
  const sides = { now, base: base && (await measure(base, data)) };
  if (values.show) return printCases(values.show, runs, sides);
  console.log(`Dữ liệu: ${new Set(runs.map((r) => r.name)).size} lần ghi tay thật, ${sum(runs.map((r) => r.frames.length))} khung hình; ${now.scenes.length} cảnh tay ảo.`);
  printTable(sides);
  printEvents(sides);
  return console.log('\nDùng lâu có mỏi không thì không số nào ở đây đo được: phải hỏi người dùng sau vài phút dùng thật.');
}

await main().catch((error) => { console.error(error.message); process.exitCode = 1; });
