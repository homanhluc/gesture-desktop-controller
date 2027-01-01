// Kiểm chính bộ chấm: nó còn hiểu engine không, và có chê đúng khi engine tệ đi không. Chạy: node --test tooling/score/score.test.mjs
import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { ACTS, measureRecordings, measureScenes, SCENES } from './acts.mjs';
import { loadEngine, readActs } from './replay.mjs';

const engine = await loadEngine(join(import.meta.dirname, '../../app/src'));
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
