// Xem tận mắt từng ca hai bản phản ứng khác nhau: ảnh gom nhiều ca để lướt, bảng số từng khung hình để soi một ca.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { readHand } from './hand.mjs';

/** Hai bản nhận cùng một cử chỉ lệch nhau dưới mức này thì là cùng một cú. */
const SAME_MS = 200;
const AROUND = { before: 700, after: 500 };
/** Nhiều hơn thì chia sang ảnh khác, để từng ô còn đọc được. */
const PER_SHEET = 40;
/** Đường vẽ trong ảnh: khoảng cách tới ngón cái để soi cú chạm, độ duỗi để soi cú búng. */
const AXES = {
  gaps: { from: 0, to: 1.2, mark: 0.22, name: 'cách ngón', note: '0,22 là đã chạm hẳn' },
  reaches: { from: 0.6, to: 1.6, mark: 1.1, name: 'duỗi ngón', note: '1,1 là đã duỗi' },
};

export const matches = (event, events) => events.some((e) => e.gesture === event.gesture && Math.abs(e.t - event.t) <= SAME_MS);
const clock = (ms) => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(1).padStart(4, '0')}`;

const describe = ({ result, events }) => (result === 'nhầm' ? `nhầm ${events.map((e) => e.gesture).join(' + ')}` : result);

/** Tay ảo làm sai cử chỉ này, rồi tới những cú trên recordings mà hai bản khác nhau. Chưa có gì khác thì là mọi cú, để xem trước khi sửa. */
export function casesOf(gesture, runs, { now, base }) {
  const wrong = now.touches.flatMap((touch, i) => (touch.want !== gesture || touch.result === 'đúng' ? [] : [{
    title: `tay ảo góc ${touch.view}, chậm ×${touch.slower}, ${touch.rate} fps: ${describe(touch)}${base ? ` (mốc: ${describe(base.touches[i])})` : ''}`,
    at: touch.contactAt, frames: touch.frames, now: touch.steps, base: base?.touches[i].steps,
  }]));
  const real = runs.map((run, i) => {
    const [mine, theirs] = [now, base].map((side) => side?.parts[i].events.filter((e) => e.gesture === gesture) ?? []);
    const of = (events, title) => events.map((e) => ({ title: `${run.name} ${clock(e.t)} ${title}`, at: e.t, frames: run.frames, now: now.parts[i].steps, base: base?.parts[i].steps }));
    const changed = base ? [...of(theirs.filter((e) => !matches(e, mine)), 'mất'), ...of(mine.filter((e) => !matches(e, theirs)), 'thêm')] : [];
    return { every: of(mine, base ? 'như mốc' : ''), changed: changed.sort((x, y) => x.at - y.at) };
  });
  const changed = real.flatMap((run) => run.changed);
  return [...wrong, ...(changed.length > 0 ? changed : real.flatMap((run) => run.every))];
}

const RISES = { open: 'xoè tay', two: 'giơ hai ngón' };
const riseName = (kind) => RISES[kind] ?? `chỉ ngón ${['trỏ', 'giữa', 'áp út', 'út'][kind]} duỗi`;
/** Những lần duỗi ngón mà bản nay đáp lại sai. Có mốc thì chỉ lấy những lần hai bản khác nhau; không khác gì thì là mọi lần sai. */
export function flickCasesOf(runs, { now, base }) {
  const all = runs.flatMap((run, i) => now.flicks[i].answers.filter((a) => a.kind !== null).map((mine) => {
    const theirs = base?.flicks[i].answers.find((a) => a.t === mine.t);
    const said = (a) => a.event?.gesture ?? 'không gì cả';
    return {
      isWrong: mine.isWrong, isChanged: theirs !== undefined && theirs.isWrong !== mine.isWrong,
      title: `${run.name} ${clock(mine.t)} ${riseName(mine.kind)}: ra ${said(mine)}${theirs ? ` (mốc: ${said(theirs)})` : ''}`,
      at: mine.t, frames: run.frames, now: now.flicks[i].steps, base: theirs && base.flicks[i].steps,
    };
  }));
  const changed = all.filter((c) => c.isChanged);
  return changed.length > 0 ? changed : all.filter((c) => c.isWrong);
}

const isNear = (t, at) => t >= at - AROUND.before && t <= at + AROUND.after;
const nameOf = (c) => (c.type === 'button' ? `${c.button}${c.isDown ? '↓' : '↑'}` : c.type === 'switchApp' ? c.step : (c.keys ?? c.key ?? c.type));
const numbers = (values) => values.map((v) => v.toFixed(2).padStart(5)).join('');

/** Từng khung hình quanh một ca: ngón cách ngón cái bao xa, duỗi bao nhiêu, và mỗi bản đang làm gì. */
export function printCase({ title, at, frames, now, base }) {
  console.log(`${title}\n        cách ngón cái          độ duỗi\n    ms   trỏ giữa áp út  út    trỏ giữa áp út  út      ${base ? 'mốc         ' : ''}nay         lệnh`);
  frames.forEach((frame, i) => {
    if (!isNear(frame.t, at)) return;
    const hand = readHand(frame);
    const sent = now[i].commands.filter((c) => c.type !== 'move').map(nameOf).join(' ');
    console.log(`${String(Math.round(frame.t - at)).padStart(6)}  ${hand ? `${numbers(hand.gaps)}   ${numbers(hand.reaches)}` : '(không thấy tay)'.padEnd(43)}     ${base ? base[i].view.phase.padEnd(12) : ''}${now[i].view.phase.padEnd(12)}${sent}`);
  });
}

/** Các đoạn liền nhau cùng một phase. */
const spansOf = (steps, at) => steps.filter((s) => isNear(s.t, at)).reduce((spans, { t, view: { phase } }) => {
  const last = spans.at(-1);
  return last?.phase === phase ? [...spans.slice(0, -1), { ...last, to: t - at }] : [...spans, { phase, from: t - at, to: t - at }];
}, []);

/** Vẽ các ca ra một hay nhiều ảnh `<folder>/<name>-1.png`, trả về đường dẫn các ảnh. `drawn` là 'gaps' hoặc 'reaches'. */
export function drawSheets(cases, folder, name, drawn) {
  mkdirSync(folder, { recursive: true });
  const cells = cases.map(({ title, at, frames, now, base }, i) => ({
    title: `${i + 1}. ${title}`, now: spansOf(now, at), base: base ? spansOf(base, at) : [],
    path: frames.filter((f) => isNear(f.t, at) && f.hands.length > 0).map((f) => ({ t: f.t - at, values: readHand(f)[drawn] })),
  }));
  return Array.from({ length: Math.ceil(cells.length / PER_SHEET) }, (_, n) => {
    const file = join(folder, `${name}-${n + 1}.png`);
    const input = JSON.stringify({ ...AROUND, axis: AXES[drawn], cells: cells.slice(n * PER_SHEET, (n + 1) * PER_SHEET) });
    const done = spawnSync('python3', [join(import.meta.dirname, 'sheet.py'), file], { input, encoding: 'utf8' });
    if (done.status !== 0) throw new Error(`không vẽ được ảnh (cần python3 và Pillow): ${done.stderr || done.error?.message}`);
    return file;
  });
}
