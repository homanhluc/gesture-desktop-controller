// Người dùng vừa làm "Ghi bài mẫu" trong app: engine hiện tại làm đúng bao nhiêu đề.
//   node tooling/cues.mjs            bảng tổng, rồi từng đề sai để mở lại bản ghi
//   node tooling/cues.mjs 2026-12-31 chỉ các bản ghi từ lúc đó
import { join } from 'node:path';
import { scoreCues } from './score/cues.mjs';
import { loadEngine, readRecordings } from './score/replay.mjs';

const NAMES = { index: 'ngón trỏ chạm', middle: 'ngón giữa chạm', drag: 'kéo', move: 'đưa con trỏ', rest: 'nắm tay nghỉ', chin: 'chống cằm', head: 'gãi đầu' };
const VERDICTS = ['đúng', 'sót', 'nhầm', 'thừa'];
const engine = await loadEngine(join(import.meta.dirname, '../app/src'));
const results = scoreCues(engine, await readRecordings(join(import.meta.dirname, 'recordings'), engine.unpackHand, process.argv[2], true));
if (results.length === 0) {
  console.log('Chưa có bài mẫu nào. Bật app bằng ./installs/run.sh, bấm "Ghi bài mẫu" ở cuối nửa trái rồi làm theo.');
  process.exit(0);
}
const count = (list, verdict) => String(list.filter((r) => r.verdict === verdict).length).padStart(6);
console.log(' '.repeat(18) + VERDICTS.map((v) => v.padStart(6)).join(''));
for (const [id, name] of Object.entries(NAMES)) {
  const mine = results.filter((r) => r.name === id);
  if (mine.length > 0) console.log(name.padEnd(18) + VERDICTS.map((v) => count(mine, v)).join('') + `   / ${mine.length}`);
}
for (const { file, s, name, acts, verdict } of results) if (verdict !== 'đúng') console.log(`${file}  ${s.toFixed(1)}s  ${NAMES[name]}: ${verdict}${acts.length ? ` (${acts.join(', ')})` : ''}`);
