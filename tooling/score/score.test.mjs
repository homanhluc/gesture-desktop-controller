// Kiểm chính bộ chấm: nó còn hiểu engine không, và có chê đúng khi engine tệ đi không. Chạy: node --test tooling/score/score.test.mjs
import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { ACTS, measureRecordings, measureScenes, SCENES } from './acts.mjs';
import { measurePointer } from './pointer.mjs';
import { loadEngine, loadModule, readActs } from './replay.mjs';

const SOURCE = join(import.meta.dirname, '../../app/src');
const engine = await loadEngine(SOURCE);
const scenes = readActs(engine.unpackHand).filter((s) => s.slower === 1 && s.rate === 30);
const rightOf = (e) => measureScenes(e, scenes).filter((s) => s.result === 'đúng');
const without = (act) => ({ play: (frames) => engine.play(frames).map((s) => ({ ...s, acts: s.acts.filter((a) => a !== act) })) });

test('mọi cảnh tay ảo đều có việc mong đợi, và cảnh nào cũng có lúc làm đúng', () => {
  assert.deepEqual([...new Set(scenes.map((s) => s.touch))].filter((touch) => !SCENES.includes(touch)), [], 'thêm cảnh này vào EXPECTED trong acts.mjs');
  assert.deepEqual(SCENES.filter((touch) => !rightOf(engine).some((s) => s.touch === touch)), []);
});

test('engine thôi làm một việc, hay làm thừa một việc, thì điểm giảm', () => {
  const now = rightOf(engine).length;
  for (const act of ['left', 'right', 'scroll', 'close']) assert.ok(rightOf(without(act)).length < now, act);
  const noisy = { play: (frames) => engine.play(frames).map((s, i) => (i === 5 ? { ...s, acts: [...s.acts, 'left'] } : s)) };
  assert.ok(measureScenes(noisy, scenes).every((s) => s.result !== 'đúng' || s.touch.endsWith('ndex')));
});

test('việc xảy ra ngay trước khi tay rời khung hình là việc lọt ra', () => {
  const hand = scenes[0].frames[0].hands[0];
  const frames = Array.from({ length: 60 }, (_, i) => ({ t: i * 100, s: i / 10, aspect: 16 / 9, hands: i < 20 ? [hand] : [] }));
  const actAt = (n) => ({ play: () => frames.map((f, i) => ({ t: f.t, acts: i === n ? ['left'] : [] })) });
  const leaks = (n, of = frames) => measureRecordings(actAt(n), [{ name: '', frames: of }]).leaks;
  assert.deepEqual([leaks(18), leaks(5)], [[1], [0]]);
  assert.deepEqual(leaks(18, frames.slice(0, 25)), [], 'bản ghi hết sớm quá thì chưa biết tay có rời đi không');
  assert.deepEqual(leaks(18, frames.map((f) => ({ ...f, mode: 'paused' }))), [], 'đang tạm dừng thì không có việc nào ra thật');
  assert.ok(ACTS.includes('left'));
});

// Trước đây cú đó ra NaN, mà một NaN là cả phép sắp xếp hỏng: trung vị của hơn nghìn cú khác thành số rác.
test('con trỏ đứng im suốt một cú đưa tay thì cú đó bị bỏ ra, không thành NaN làm hỏng số giữa', async () => {
  const { Glide } = await loadModule(SOURCE, 'engines/device/glide.ts');
  const [first] = scenes[0].frames;
  const gone = (t) => 0.2 * Math.min(1, Math.max(0, (t - 500) / 400));
  const frames = Array.from({ length: 45 }, (_, i) => ({ ...first, t: i * 33, s: i * 0.033, inferenceMs: 20, hands: first.hands.map((h) => ({ ...h, landmarks: h.landmarks.map((p) => ({ ...p, x: p.x - gone(i * 33) })) })) }));
  const follows = (px) => measurePointer({ ...engine, Glide, play: (list) => list.map(({ t }) => { const cursor = { x: 500 + px * gone(t), y: 500 }; return { t, phase: 'move', cursor, commands: [{ type: 'move', at: cursor }] }; }) }, { runs: [{ name: '', frames }] }).follows;
  assert.equal(follows(1000).length, 1);
  assert.ok(Number.isFinite(follows(1000)[0].offPx));
  assert.deepEqual(follows(0), []);
});
