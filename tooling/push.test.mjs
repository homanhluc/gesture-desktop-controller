// Chạy: node --test tooling/push.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { titleOf } from './push.mjs';

test('tiêu đề nói đúng việc và đúng phần đã đổi', () => {
  assert.equal(titleOf([['M', 'app/src/renderer/ui/Settings.tsx']]), 'chore: update Settings.tsx');
  assert.equal(titleOf([['D', 'README.md']]), 'docs: remove README.md');
  assert.equal(titleOf([['A', 'app/tests/a.test.ts'], ['A', 'app/tests/b.test.ts']]), 'test: add tests (2 files)');
  assert.equal(titleOf([['M', 'app/src/main/index.ts'], ['M', 'app/src/engines/gesture/touch.ts'], ['A', 'app/src/engines/gesture/x.ts']]), 'chore: update gesture, main (3 files)');
  assert.equal(titleOf([['M', '.github/workflows/ci.yml'], ['M', 'knowledge/ui.md'], ['M', 'tooling/score.mjs'], ['M', 'app/package.json']]), 'chore: update ci, docs, tooling, ... (4 files)');
});
