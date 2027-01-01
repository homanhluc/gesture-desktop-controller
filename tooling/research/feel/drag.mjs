// Kéo trên tay thật: tay kéo đi xa mà con trỏ đi được bao nhiêu, và mấy lần đầu cú kéo bị nuốt vì engine tưởng tay vừa đặt sang chỗ mới.
//   node tooling/research/feel/drag.mjs                 engine đang có
//   node tooling/research/feel/drag.mjs <app/src cũ>    một bản khác, để so
import { join, resolve } from 'node:path';
import { percentile } from '../../score/hand.mjs';
import { loadModule, mainOf, readRecordings } from '../../score/replay.mjs';

const ROOT = join(import.meta.dirname, '../../..');
/** Từ hôm đó con trỏ mới theo tay kiểu bây giờ. */
const SINCE = '2026-12-30T13-38';
/** Tay đi quá chừng này (lòng bàn tay) là cố ý kéo đi xa. Khi đó con trỏ đi dưới `stillPx` là coi như đứng yên. */
const FAR = { palms: 0.4, stillPx: 24 };

const src = process.argv[2] ? resolve(process.argv[2]) : join(ROOT, 'app/src');
const [{ initialSession, stepSession }, { initialCursor }, { unpackHand }] = await Promise.all(['engines/session.ts', 'engines/pointer/cursor.ts', 'shared/recording.ts'].map((path) => loadModule(src, path)));
const folder = join(ROOT, 'tooling/recordings');
const runs = (await Promise.all([false, true].map((isDrill) => readRecordings(folder, unpackHand, SINCE, isDrill)))).flat();

const middleOf = ({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 });
const contextOf = (f) => ({ config: { hand: f.side, speed: 1, displayId: mainOf(f.displays), range: f.range }, displays: f.displays, aspect: f.aspect, head: f.head, isPaused: f.mode === 'paused' });

/** Từng cú kéo: tay đi xa nhất, con trỏ đi xa nhất, và mấy khung hình bị coi là đang đặt tay. */
function dragsOf({ name, frames }) {
  const main = frames[0].displays.find((d) => d.id === mainOf(frames[0].displays));
  let [state, drag] = [{ ...initialSession(), cursor: initialCursor(middleOf(main.pixels)) }, null];
  return frames.flatMap((f) => {
    state = stepSession(state, f.hands, f.t, contextOf(f)).state;
    const { interaction: { contact }, cursor, gesture: { hand } } = state;
    if (contact?.stage !== 'dragging' || !hand) { const done = drag; drag = null; return done ? [done] : []; }
    drag ??= { name, s: f.s, origin: contact.origin, from: cursor.position, palms: 0, px: 0, landing: 0 };
    drag = {
      ...drag, landing: drag.landing + (cursor.landingSince === null ? 0 : 1),
      palms: Math.max(drag.palms, Math.hypot((hand.center.x - drag.origin.x) / hand.palm.x, (hand.center.y - drag.origin.y) / hand.palm.y)),
      px: Math.max(drag.px, Math.hypot(cursor.position.x - drag.from.x, cursor.position.y - drag.from.y)),
    };
    return [];
  });
}

const drags = runs.flatMap(dragsOf);
const far = drags.filter((d) => d.palms > FAR.palms);
const still = far.filter((d) => d.px < FAR.stillPx);
console.log(`${drags.length} lần kéo, ${drags.filter((d) => d.landing > 1).length} lần bị nuốt mất đoạn đầu.`);
console.log(`Tay kéo xa hơn ${FAR.palms} lòng bàn tay: ${far.length} lần. Con trỏ đi p10/p25/p50: ${[0.1, 0.25, 0.5].map((p) => percentile(far.map((d) => d.px), p).toFixed(0)).join('/')} px. Gần như đứng yên: ${still.length} lần.`);
for (const { name, s, palms, px } of still) console.log(`  ${name}  ${s.toFixed(1)}s  tay ${palms.toFixed(2)} lòng bàn tay, con trỏ ${px.toFixed(0)} px`);
