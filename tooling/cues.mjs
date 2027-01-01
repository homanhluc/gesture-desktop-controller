// Người dùng vừa làm "Ghi bài mẫu" trong app: engine hiện tại làm đúng bao nhiêu đề.
//   node tooling/cues.mjs            bảng tổng, theo từng lần làm, rồi từng đề sai để mở lại bản ghi
//   node tooling/cues.mjs 2026-12-31 chỉ các bản ghi từ lúc đó
import { join } from 'node:path';
import { isMixedUp, REACTION_MS, scoreCues } from './score/cues.mjs';
import { loadEngine, readRecordings } from './score/replay.mjs';

const NAMES = { index: 'ngón trỏ chạm', middle: 'ngón giữa chạm', drag: 'kéo', move: 'đưa con trỏ', rest: 'nắm tay nghỉ', chin: 'chống cằm', head: 'gãi đầu' };
const VERDICTS = ['đúng', 'sót', 'nhầm'];
/** Người ta phản ứng nhanh chậm khác nhau. Điểm đổi nhiều theo giả định này thì đừng coi nó là độ chính xác tuyệt đối. */
const REACTIONS = [500, 700, 900, 1100, 1300];
const engine = await loadEngine(join(import.meta.dirname, '../app/src'));
const runs = await readRecordings(join(import.meta.dirname, 'recordings'), engine.unpackHand, process.argv[2], true);
const results = scoreCues(engine, runs);
if (results.length === 0) {
  console.log('Chưa có bài mẫu nào. Bật app bằng ./installs/run.sh, bấm "Ghi bài mẫu" ở cuối nửa trái rồi làm theo.');
  process.exit(0);
}
const count = (list, verdict) => String(list.filter((r) => r.verdict === verdict).length).padStart(6);
const table = (title, keys, of) => {
  console.log(title.padEnd(22) + VERDICTS.map((v) => v.padStart(6)).join(''));
  for (const [key, name] of keys) {
    const mine = results.filter((r) => of(r) === key);
    if (mine.length > 0) console.log(name.padEnd(22) + VERDICTS.map((v) => count(mine, v)).join('') + `   / ${mine.length}`);
  }
};
table('Theo đề', Object.entries(NAMES), (r) => r.name);
table('\nTheo lần làm', [...new Set(results.map((r) => r.file))].map((file) => [file, file]), (r) => r.file);
const mixed = Object.values(Object.groupBy(results, (r) => r.file)).flatMap((list) => list.filter(isMixedUp));
console.log(`\nTrong ${results.filter((r) => r.verdict === 'nhầm').length} đề nhầm, ${mixed.length} đề đã ra đúng việc, chỉ lẫn thêm việc của đề ngay trước hay ngay sau`);
console.log(`\nĐúng bao nhiêu nếu tay phản ứng sau (ms), bảng trên tính ${REACTION_MS}`);
console.log(' '.repeat(22) + REACTIONS.map((ms) => String(ms).padStart(9)).join(''));
const byReaction = REACTIONS.map((ms) => scoreCues(engine, runs, ms));
for (const [id, name] of Object.entries(NAMES)) console.log(name.padEnd(22) + byReaction.map((list) => { const mine = list.filter((r) => r.name === id); return `${mine.filter((r) => r.verdict === 'đúng').length}/${mine.length}`.padStart(9); }).join(''));
console.log();
for (const { file, s, name, acts, verdict, dragged } of results) if (verdict !== 'đúng') console.log(`${file}  ${s.toFixed(1)}s  ${NAMES[name]}: ${verdict}${acts.length ? ` (${acts.join(', ')}${name === 'drag' ? `, kéo ${dragged.toFixed(0)} px` : ''})` : ''}${mixed.some((r) => r.file === file && r.s === s) ? ', lẫn với đề sát cạnh' : ''}`);
