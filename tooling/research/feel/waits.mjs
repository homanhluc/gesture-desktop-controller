// Ngón đã đi mà con trỏ còn chờ: lúc vừa nghỉ hay vừa bấm xong, lúc ngón hơi chúc nên chưa được coi là đang chỉ, và lúc đang trỏ thì con trỏ còn nợ tay bao nhiêu px.
// Số "khựng" của finger.mjs bị lừa bởi bản nào nhích vài px mỗi khung hình; số nợ thì không.
//   node tooling/research/feel/waits.mjs [app/src cần chấm ...] [--since 2026-12-30T18-55] [--through 2027-01-01T02-59] [--every 2]
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { percentile } from '../../score/hand.mjs';
import { replaySessions } from './sessions.mjs';

const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const isPointing = (f) => f.hand && f.cursor && f.isAiming && !f.isBusy && f.phase === 'move';

/** Xem chừng này sau khi bắt đầu chỉ. `bend` (độ) và `straight`: góc khớp còn đổi ít hơn mức này trong bốn khung hình tới là duỗi xong. Quãng đi theo lòng bàn tay. */
const START = { watchMs: 900, leastMs: 800, gapMs: 90, frames: 4, bend: 4, straight: 0.02, edgePx: 5, movedPx: 5, still: 0.1, leaves: 0.06, goes: 0.2, afterActMs: 400, lateMs: 100 };

const bendOf = ({ hand }) => hand.bend;
const straightOf = ({ hand }) => hand.index.reach / hand.index.bones;
/** Chỉ nhìn góc khớp trong không gian: đưa hay xoay cả bàn tay không làm chúng đổi, nên đây đúng là lúc ngón thôi duỗi. */
const extendedAt = (span) => span.findIndex((f, i) => {
  const next = span.slice(i, i + START.frames);
  return next.length === START.frames && bendOf(f) - Math.min(...next.map(bendOf)) < START.bend && Math.max(...next.map(straightOf)) - straightOf(f) < START.straight;
});
const isInside = ({ cursor: c, displays }) => {
  const { x, y, width, height } = displays.find((d) => d.isPrimary).pixels;
  return c.x >= x + START.edgePx && c.y >= y + START.edgePx && c.x < x + width - START.edgePx && c.y < y + height - START.edgePx;
};

/** Mỗi lần ngón bắt đầu chỉ lại. `wait`: ngón duỗi xong rồi đi, con trỏ đi sau bao lâu. `leak`: ngón duỗi ra rồi để yên mà con trỏ vẫn chạy bao nhiêu px. */
function startsOf(frames) {
  return frames.flatMap((first, i) => {
    if (i === 0 || !isPointing(first) || isPointing(frames[i - 1]) || !isInside(first)) return [];
    const stop = frames.findIndex((f, k) => k > i && (!f.hand || !f.cursor || f.isBusy || f.t - frames[k - 1].t >= START.gapMs || f.t - first.t > START.watchMs));
    const span = frames.slice(i, stop < 0 ? frames.length : stop);
    const done = extendedAt(span);
    if (span.at(-1).t - first.t < START.leastMs || done < 0) return [];
    const { palm } = first.hand;
    const at = ({ x, y }) => ({ x: x / palm.x, y: y / palm.y });
    const [end, after] = [span[done], span.slice(done)];
    const walked = after.map((f) => far(at(f.hand.tip), at(end.hand.tip)));
    const isStay = Math.max(...walked) < START.still && Math.max(...span.map((f) => far(at(f.hand.center), at(first.hand.center)))) < START.still;
    const [goes, moved] = [walked.findIndex((w) => w > START.leaves), after.findIndex((f) => far(f.cursor, end.cursor) > START.movedPx)];
    const isGo = goes >= 0 && walked.at(-1) > START.goes;
    return [{
      isAfterAct: frames.slice(Math.max(0, i - 30), i).some((f) => f.isBusy && first.t - f.t <= START.afterActMs),
      wait: isGo ? (moved < 0 ? START.watchMs : Math.max(0, after[moved].t - after[goes].t)) : null,
      leak: isStay ? Math.max(...span.map((f) => far(f.cursor, first.cursor))) : null,
    }];
  });
}

/** Ngón thẳng, không chúc quá `bend` độ, xa ngón cái, góc đứng yên mà đầu ngón vẫn đi từ `palms`: người dùng đang trỏ. Engine chưa coi là đang chỉ thì con trỏ đứng im. */
const IGNORED = { bend: 55, straight: 0.88, gap: 0.33, backFrames: 3, turn: 6, leastMs: 100, palms: 0.1 };
function ignoredOf(frames) {
  const isIgnored = (f, before) => f.hand?.isRaised && !f.isAiming && !f.isBusy && f.phase === 'tracking' && f.hand.bend <= IGNORED.bend && straightOf(f) >= IGNORED.straight
    && f.hand.gaps[0] > IGNORED.gap && before?.hand && Math.abs(f.hand.bend - before.hand.bend) <= IGNORED.turn;
  const spans = frames.reduce((all, f, i) => {
    if (!isIgnored(f, frames[i - IGNORED.backFrames])) return all;
    if (all.length > 0 && all.at(-1).at(-1) === frames[i - 1]) all.at(-1).push(f); else all.push([f]);
    return all;
  }, []);
  return spans.flatMap((span) => {
    const [{ hand: { tip, palm }, t }, last] = [span[0], span.at(-1)];
    const walked = Math.hypot((last.hand.tip.x - tip.x) / palm.x, (last.hand.tip.y - tip.y) / palm.y);
    return last.t - t >= IGNORED.leastMs && walked >= IGNORED.palms ? [last.t - t] : [];
  });
}

/** Nợ trong lúc trỏ thật: không chạm gì trong `quietMs` tới, và con trỏ không còn bị giữ sau khi bấm hay nghỉ. */
const DEBT = { quietMs: 400, gapMs: 90, bigPx: 50 };
function debtsOf(frames) {
  const nextBusy = frames.reduceRight((all, f, i) => { all[i] = f.isBusy ? f.t : all[i + 1] ?? Infinity; return all; }, []);
  return frames.flatMap((f, i) => {
    const ms = i > 0 ? f.t - frames[i - 1].t : Infinity;
    return f.hand && f.cursor && f.phase === 'move' && !f.isBusy && !f.isHeld && ms < DEBT.gapMs && nextBusy[i] - f.t > DEBT.quietMs ? [{ px: f.owed, ms }] : [];
  });
}

const spread = (values, ps) => (values.length === 0 ? '-' : ps.map((p) => percentile(values, p).toFixed(0)).join(' / '));
function print(name, runs) {
  const [starts, debts] = [runs.flatMap(({ frames }) => startsOf(frames)), runs.flatMap(({ frames }) => debtsOf(frames))];
  const ignored = runs.flatMap(({ frames }) => ignoredOf(frames));
  const total = debts.reduce((sum, d) => sum + d.ms, 0);
  console.log(`\n${name}`);
  for (const [when, isAfterAct] of [['nghỉ', false], ['bấm', true]]) {
    const [waits, leaks] = ['wait', 'leak'].map((key) => starts.filter((s) => s.isAfterAct === isAfterAct && s[key] !== null).map((s) => s[key]));
    console.log(`  vừa ${when} xong, ngón đã đi mà con trỏ chờ: p50/75/90 ${spread(waits, [0.5, 0.75, 0.9])} ms; từ ${START.lateMs} ms: ${waits.filter((w) => w >= START.lateMs).length}/${waits.length} lượt`);
    console.log(`    cái giá, ngón duỗi ra rồi để yên mà con trỏ vẫn chạy: p50/90 ${spread(leaks, [0.5, 0.9])} px, n=${leaks.length}`);
  }
  console.log(`  ngón hơi chúc, tay đưa đi mà chưa được coi là đang chỉ: ${ignored.length} lượt, tổng ${(ignored.reduce((a, b) => a + b, 0) / 1000).toFixed(0)} giây`);
  console.log(`  đang trỏ, con trỏ nợ tay: trung bình ${mean(debts.map((d) => d.px)).toFixed(1)} px, p95 ${spread(debts.map((d) => d.px), [0.95])} px; nợ quá ${DEBT.bigPx} px ${((100 * debts.filter((d) => d.px > DEBT.bigPx).reduce((sum, d) => sum + d.ms, 0)) / total).toFixed(1)}% của ${(total / 60000).toFixed(1)} phút`);
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: { since: { type: 'string' }, through: { type: 'string' }, every: { type: 'string', default: '1' } } });
for (const src of positionals.length > 0 ? positionals : [join(import.meta.dirname, '../../../app/src')]) print(resolve(src), await replaySessions(src, { since: values.since, through: values.through, every: Number(values.every) }));
