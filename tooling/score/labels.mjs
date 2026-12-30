// Những cú chạm thật mà người ta đã xem từng khung hình và ghi lại đúng ra phải thành việc gì (labels.json, giây kể từ đầu bản ghi).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const LABELS = JSON.parse(readFileSync(join(import.meta.dirname, 'labels.json')));
/** Double click là hai lần nhấn: lần đầu như bấm thường, lần sau mới là đúp. */
const EXPECTED = { double: 'left double', left: 'left', right: 'right', both: 'both', null: '' };

/** Chụm ba ngón rồi thả nhanh thì không ra việc gì, nhưng phải được nhận là chụm ba và không bị bỏ vì tưởng vô tình. */
const isPinched = (steps) => steps.findLast((s) => s.touch === 'both')?.phase === 'pressed';

/** Engine làm gì trong từng khoảng đã ghi nhãn. `steps[i]` là phản ứng của `runs[i]`. */
export const judgeLabels = (runs, steps) => Object.entries(LABELS).flatMap(([name, labels]) => labels.flatMap((label) => {
  const at = runs.findIndex((run) => run.name === name && run.frames.some((f) => f.s >= label.from && f.s <= label.to));
  if (at < 0) return [];
  const during = steps[at].filter((_, i) => runs[at].frames[i].s >= label.from && runs[at].frames[i].s <= label.to);
  const got = during.flatMap((s) => s.acts).join(' ') || (label.act === 'both' && isPinched(during) ? 'both' : '');
  return [{ ...label, name, got, isRight: got === EXPECTED[label.act] }];
}));
