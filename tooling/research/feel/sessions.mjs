// Phát lại các phiên thật đúng tầm tay, tốc độ và việc gán cho cử chỉ lúc ghi, kèm trạng thái bên trong engine ở từng khung hình. Chỉ đọc file trên máy.
import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadModule, readEntries } from '../../score/replay.mjs';

const FOLDER = join(import.meta.dirname, '../../recordings');
const BREAK_MS = 1000;
/** Từ bản ghi này con trỏ đi theo đầu ngón trỏ, tức là thế tay đang dùng. */
const SINCE = '2026-12-30T18-55';

/** `every`: 2 là bỏ xen kẽ từng khung hình, như webcam lúc phòng tối. Mỗi đoạn là một chuỗi khung hình liền nhau lúc đang bật điều khiển. */
export async function replaySessions(src, { since = SINCE, through = '9', every = 1 } = {}) {
  const [{ unpackHand }, { bind }, { initialSession, stepSession }, { defaultConfig }] = await Promise.all(
    ['shared/recording.ts', 'main/signs.ts', 'engines/session.ts', 'shared/config.ts'].map((file) => loadModule(resolve(src), file)),
  );
  const usual = defaultConfig();
  const names = readdirSync(FOLDER).filter((f) => f.endsWith('.jsonl.gz')).map((f) => f.slice(0, -'.jsonl.gz'.length)).filter((n) => n >= since && n <= through).sort();
  if (names.length === 0) throw new Error('Không có phiên nào trong khoảng này.');
  const runs = [];
  for (const name of names) {
    let [config, bound, displays, mode, state, frames, last, count] = [null, null, null, 'off', null, null, 0, 0];
    const entries = await readEntries(join(FOLDER, `${name}.jsonl.gz`));
    for (const e of entries) {
      if (e.displays) displays = e.displays;
      // Bản ghi cũ thiếu vài mục cấu hình mới có sau này.
      if (e.config) { config = { ...usual, ...e.config, gestures: { ...usual.gestures, ...e.config.gestures } }; bound = bind(config, entries[0].platform.os); }
      if (e.type === 'mode') { mode = e.mode; state = null; }
      if (e.type !== 'frame' || mode !== 'on' || (count += 1) % every !== 0) continue;
      const { t, head, aspect } = e;
      if (!state || t <= last || t - last > BREAK_MS) { state = initialSession(); state.cursor.position = e.cursor; frames = []; runs.push({ name, frames }); }
      const out = stepSession(state, e.hands.map(unpackHand), t, { ...bound, displays, config, head, aspect, hasLens: config.lens ?? true, isPaused: false });
      ({ state } = out);
      const { gesture, cursor, wheel } = state;
      frames.push({
        t, displays, phase: out.view.phase, hand: gesture.lastSeen === t ? gesture.hand : null, isAiming: gesture.aiming.isOn,
        isBusy: Boolean(out.view.touch || wheel), cursor: wheel?.from ?? cursor.position, owed: Math.hypot(cursor.owed.x, cursor.owed.y), isHeld: cursor.held !== null,
      });
      last = t;
    }
  }
  return runs;
}
