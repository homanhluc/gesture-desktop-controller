import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { scoreCues, verdictOf } from './cues.mjs';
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
