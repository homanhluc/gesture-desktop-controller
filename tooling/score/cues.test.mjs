import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { cuesOf, isMixedUp, motionOf, scoreCues, verdictOf } from './cues.mjs';
import { loadEngine, loadModule, readActs, readRecordings } from './replay.mjs';

const APP = join(import.meta.dirname, '../../app/src');

test('chấm một đề: đúng, sót, nhầm', () => {
  assert.equal(verdictOf('index', ['left']), 'đúng');
  assert.equal(verdictOf('index', []), 'sót');
  assert.equal(verdictOf('index', ['right']), 'nhầm');
  assert.equal(verdictOf('index', ['left', 'double', 'left']), 'đúng');
  assert.equal(verdictOf('index', ['left', 'right']), 'nhầm');
  assert.equal(verdictOf('rest', []), 'đúng');
  assert.equal(verdictOf('chin', ['apps']), 'nhầm');
});

test('kéo phải có nhấn, có đi, có nhả; đưa con trỏ thì con trỏ phải đi', () => {
  const at = (x, ...isDown) => ({ cursor: { x, y: 0 }, commands: isDown.map((down) => ({ type: 'button', button: 'left', isDown: down })) });
  const judge = (steps, name = 'drag') => verdictOf(name, name === 'drag' ? ['left'] : [], motionOf(steps));
  assert.equal(judge([at(0, true), at(300), at(300, false)]), 'đúng', 'con trỏ chưa đi lần nào trước lúc nhấn vẫn đo được');
  assert.equal(judge([at(0), at(0, true, false), at(300)]), 'sót', 'nhấn nhả rồi mới đi thì không phải kéo');
  assert.equal(judge([at(0, true), at(300)]), 'sót', 'chưa nhả thì chưa xong');
  assert.equal(judge([at(0, true), at(10), at(10, false)]), 'sót', 'lệch vài pixel là bấm');
  assert.equal(verdictOf('drag', ['left', 'right'], motionOf([at(0, true), at(300), at(300, false)])), 'nhầm');
  assert.equal(judge([at(0), at(200)], 'move'), 'đúng');
  assert.equal(judge([at(0), at(5)], 'move'), 'sót');
});

test('lẫn với đề sát cạnh: phải có đúng việc, và việc thừa phải là của đề ngay trước hay ngay sau', () => {
  const run = [['middle', ['right']], ['index', ['right', 'left']], ['rest', []], ['index', ['right', 'left']], ['drag', ['right']]].map(([name, acts]) => ({ name, acts, verdict: verdictOf(name, acts) }));
  assert.deepEqual(run.map(isMixedUp), [false, true, false, false, false]);
});

test('đề chưa ghi đủ thì không chấm', () => {
  const frames = Array.from({ length: 60 }, (_, i) => ({ t: i * 50, cue: { name: 'index', t: 0, ms: 1700 } }));
  assert.equal(cuesOf(frames).length, 1);
  assert.equal(cuesOf(frames.slice(0, 40)).length, 0);
});

test('đọc bản ghi có đề rồi chấm bằng engine thật', async () => {
  const engine = await loadEngine(APP);
  const { packHand } = await loadModule(APP, 'shared/recording.ts');
  const scene = (touch) => readActs(engine.unpackHand).find((s) => s.touch === touch && s.rate === 30 && s.slower === 2);
  let t = 1000;
  const entries = [{ type: 'start', at: 0, config: { version: 6, hand: 'right', range: null }, displays: scene('index').frames[0].displays }, { type: 'mode', at: 0, mode: 'drilling' }];
  // Đề thứ ba đòi ngón giữa nhưng tay lại chạm ngón trỏ: phải bị tính là nhầm.
  for (const [cue, touch] of [['index', 'index'], ['middle', 'middle'], ['middle', 'index']]) {
    const { frames } = scene(touch);
    const from = t;
    entries.push({ type: 'cue', at: t, cue, t: from, ms: frames.at(-1).t + 300 });
    for (const f of frames) entries.push({ type: 'frame', at: (t = from + 900 + f.t), t, aspect: f.aspect, inferenceMs: 10, hands: f.hands.map(packHand) });
    for (let n = 0; n < 36; n++) entries.push({ type: 'frame', at: (t += 33), t, aspect: 16 / 9, inferenceMs: 10, hands: [] });
  }
  const folder = mkdtempSync(join(tmpdir(), 'cues-'));
  writeFileSync(join(folder, '2026-12-31T00-00-00.jsonl.gz'), gzipSync(entries.map((e) => JSON.stringify(e)).join('\n')));
  assert.deepEqual(await readRecordings(folder, engine.unpackHand), []);
  const results = scoreCues(engine, await readRecordings(folder, engine.unpackHand, '', true));
  assert.deepEqual(results.map((r) => r.verdict), ['đúng', 'đúng', 'nhầm']);
});
