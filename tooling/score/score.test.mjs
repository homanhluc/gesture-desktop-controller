// Kiểm chính bộ chấm: nó còn hiểu engine không, và có chê đúng khi engine tệ đi không. Chạy: node --test tooling/score/score.test.mjs
import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { GESTURES, measureMotion, measureTouches, redoneOf, TOUCHES } from './measure.mjs';
import { loadEngine, readTouches, relaxedHand } from './replay.mjs';

const engine = await loadEngine(join(import.meta.dirname, '../../app/src'));
const touches = readTouches(engine.unpackHand).filter((t) => t.slower === 1 && t.rate === 30);
const hand = relaxedHand(engine.unpackHand);
const rightOf = (e) => measureTouches(e, touches).filter((t) => t.result === 'đúng');
const withPointer = (change) => ({ ...engine, profile: { ...engine.profile, pointer: { ...engine.profile.pointer, ...change } } });

test('mọi cử chỉ đang bật mặc định đều được đếm', () => {
  const used = engine.profile.mappings.filter((m) => m.enabled).flatMap((m) => m.trigger);
  assert.deepEqual(used.filter((g) => !GESTURES.includes(g)), [], 'thêm cách nhận ra cử chỉ này vào SIGNS trong measure.mjs');
});

test('nhận ra được cú chạm của cả bốn ngón', () => {
  const seen = new Set(rightOf(engine).map((t) => t.want));
  assert.deepEqual(TOUCHES.filter((g) => !seen.has(g)), []);
});

test('đòi chạm chặt hơn thì điểm tay ảo giảm', () => {
  const strict = { ...engine, profile: { ...engine.profile, mappings: engine.profile.mappings.map((m) => ({ ...m, confidence: 0.9 })) } };
  assert.ok(rightOf(strict).length < rightOf(engine).length);
});

test('giảm độ nhạy thì tay phải với xa hơn, làm mượt tối đa thì con trỏ tới nơi muộn hơn', () => {
  const now = measureMotion(engine, hand);
  assert.ok(measureMotion(withPointer({ sensitivity: 0.6 }), hand).width > now.width * 1.3);
  assert.ok(measureMotion(withPointer({ smoothing: 1 }), hand).settleMs > now.settleMs);
});

test('cú chạm bị hụt rồi chạm lại thì tính là phải làm lại, còn hai cú đều được nhận thì không', () => {
  const gaps = [0.6, 0.6, 0.4, 0.15, 0.4, 0.6, 0.6, 0.6, 0.6, 0.4, 0.1];
  const hands = gaps.map((gap, i) => ({ t: i * 100, gaps: [gap, 1, 1, 1] }));
  const [first, second] = [{ t: 300, gesture: 'Finger_Index' }, { t: 1000, gesture: 'Finger_Index' }];
  assert.deepEqual(redoneOf([second], hands), [true]);
  assert.deepEqual(redoneOf([first, second], hands), [false, false]);
});
