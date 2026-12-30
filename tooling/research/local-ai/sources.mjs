// Nguồn chung của các script ở đây: bản ghi tay thật và engine hiện tại của app. File trung gian nằm ở tooling/.cache, không theo git.
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadModule, readEntries } from '../../score/replay.mjs';

const TOOLING = join(import.meta.dirname, '../..');
const APP = join(TOOLING, '../app/src');
export const CACHE = join(TOOLING, '.cache/local-ai');
mkdirSync(join(CACHE, 'data'), { recursive: true });
/** Ngắn hơn chừng này khung hình thì chỉ là bật lên rồi tắt. */
const LEAST_FRAMES = 50;

export const [gesture, touch, session, { createProfiles }, { unpackHand }] = await Promise.all(
  ['engines/gesture/gesture.ts', 'engines/gesture/touch.ts', 'engines/session.ts', 'shared/defaults.ts', 'shared/recording.ts'].map((path) => loadModule(APP, path)),
);
export const [profile] = createProfiles();

const RECORDINGS = join(TOOLING, 'recordings');
async function read(file) {
  const frames = (await readEntries(join(RECORDINGS, file))).filter((e) => e.type === 'frame');
  return { name: file.slice(0, 19), aspect: frames[0]?.aspect ?? 16 / 9, frames: frames.map(({ t, hands }) => ({ t, hands: hands.map(unpackHand) })) };
}
export const sources = (await Promise.all(readdirSync(RECORDINGS).filter((f) => f.endsWith('.jsonl.gz')).sort().map(read))).filter((s) => s.frames.length >= LEAST_FRAMES);
