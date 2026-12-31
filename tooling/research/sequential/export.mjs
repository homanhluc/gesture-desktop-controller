// Bản ghi tay thật ra số đo từng khung hình, kèm lúc engine báo chạm và báo nhả, để detect.py so các thuật toán. Toạ độ chỉ nằm trong tooling/.cache.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cuesOf, isTouchCue } from '../../score/cues.mjs';
import { loadModule, readRecordings } from '../../score/replay.mjs';

const TOOLING = join(import.meta.dirname, '../..');
const APP = join(TOOLING, '../app/src');
const OUT = join(TOOLING, '.cache/sequential');
const [{ initialGesture, stepGesture }, { unpackHand }] = await Promise.all([loadModule(APP, 'engines/gesture/gesture.ts'), loadModule(APP, 'shared/recording.ts')]);

/** Nơi để bản ghi, đổi được để thử trên bản ghi giả. */
const FOLDER = process.argv[2] ?? join(TOOLING, 'recordings');
const SINCE = '2026-12-30T13-38';
const measure = ({ name, frames }) => {
  let state = initialGesture();
  const rows = frames.flatMap(({ t, s, hands, aspect, side }) => {
    const frame = stepGesture(state, hands, t, aspect, side);
    state = frame.state;
    const h = state.hand;
    if (!h || state.lastSeen !== t) return [];
    const n = [t, s, ...h.gaps, ...h.reaches, h.spread, h.flatness, h.center.x, h.center.y, state.tracking === 'ready' ? 1 : 0, frame.isNew ? 1 : 0, frame.touch ? 1 : 0, frame.isAccidental || frame.isRushing ? 1 : 0, h.bend, h.palm.x, h.palm.y];
    return [n.map((v) => +v.toFixed(5))];
  });
  return { name, rows, cues: cuesOf(frames).map((c) => ({ from: frames[c.first].t, to: frames[c.last].t, isTouch: isTouchCue(c.name) })) };
};
const [data, drills] = await Promise.all([false, true].map(async (isDrill) => (await readRecordings(FOLDER, unpackHand, SINCE, isDrill)).map(measure)));
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'frames.json'), JSON.stringify(data.filter((d) => d.rows.length > 50)));
writeFileSync(join(OUT, 'cues.json'), JSON.stringify(drills));
console.log(drills.reduce((n, d) => n + d.cues.length, 0), 'đề có nhãn thật,', new Set(data.map((d) => d.name)).size, 'bản ghi,', data.reduce((n, d) => n + d.rows.length, 0), 'khung hình có tay');
