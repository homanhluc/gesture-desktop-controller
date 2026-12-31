// Chọn ngưỡng khoá lúc tay chạm mặt: mỗi mức thì bài mẫu đúng bao nhiêu đề, chống cằm và gãi đầu khoá được bao nhiêu, dùng thật mất gì.
//   node tooling/research/cues/lock.mjs [ngưỡng ở má,ngưỡng ở trán,CHEEK ...]
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cuesOf, isTouchCue, verdictOf } from '../../score/cues.mjs';
import { actsOf, loadEngine, loadModule, mainOf, readRecordings } from '../../score/replay.mjs';

const ROOT = join(import.meta.dirname, '../../..');
const variants = process.argv.length > 2 ? process.argv.slice(2) : ['0.45,0.45,0.35', '0.35,0.35,0.35', '0.45,0.35,0.25', '0.45,0.35,0.3', '0.45,0.35,0.35', '0.45,0.35,0.4', '0.45,0.35,0.5', '0.45,0.3,0.35', '0.45,0.38,0.35', '0.42,0.35,0.35', '0.5,0.35,0.35', '0,0,0'];
const pct = (l) => `${Math.round((100 * l.filter(Boolean).length) / Math.max(1, l.length))}%`.padStart(5);
console.log('má,trán,CHEEK   đề chạm đúng/sót/nhầm theo từng lượt   đề nghỉ ra việc | khoá: chạm  cằm  đầu | dùng thật: khoá, số việc');
for (const v of variants) {
  const [cheek, above, from] = v.split(',');
  const src = mkdtempSync(join(tmpdir(), 'lock-'));
  cpSync(join(ROOT, 'app/src'), src, { recursive: true });
  const file = join(src, 'engines/gesture/presence.ts');
  writeFileSync(file, readFileSync(file, 'utf8').replace(/const NEAR_CAMERA = .*;/, `const NEAR_CAMERA = { cheek: ${cheek}, above: ${above} };`).replace(/const CHEEK = .*;/, `const CHEEK = ${from};`));
  const { unpackHand } = await loadEngine(src);
  const { initialSession, stepSession } = await loadModule(src, 'engines/session.ts');
  const play = (frames) => {
    let state = initialSession();
    return frames.map((f) => {
      const r = stepSession(state, f.hands, f.t, { config: { hand: f.side, speed: 1, displayId: mainOf(f.displays), range: f.range }, displays: f.displays, aspect: f.aspect, head: f.head, isPaused: false });
      state = r.state;
      return { acts: [...actsOf(r.commands), ...(r.commands.some((c) => c.type === 'scroll') ? ['scroll'] : [])], isAway: r.view.isAway, hasHand: f.hands.length > 0 };
    });
  };
  const [rounds, locked, idle] = [[], { touch: [], chin: [], head: [] }, []];
  for (const { frames } of await readRecordings(join(ROOT, 'tooling/recordings'), unpackHand, '2026-12-31T02', true)) {
    const played = play(frames);
    const tally = { đúng: 0, sót: 0, nhầm: 0 };
    for (const { name, first, last } of cuesOf(frames)) {
      const span = played.slice(first, last + 1);
      const verdict = verdictOf(name, span.flatMap((p) => p.acts));
      if (isTouchCue(name)) tally[verdict] += 1; else idle.push(verdict === 'nhầm');
      locked[isTouchCue(name) ? 'touch' : name]?.push(...span.filter((p) => p.hasHand).map((p) => p.isAway));
    }
    if (Object.values(tally).some(Boolean)) rounds.push(Object.values(tally).join('/'));
  }
  const real = (await readRecordings(join(ROOT, 'tooling/recordings'), unpackHand, '2026-12-31T02')).filter((r) => r.frames.some((f) => f.head)).flatMap(({ frames }) => play(frames));
  console.log(v.padEnd(16), rounds.join('   ').padEnd(36), `${idle.filter(Boolean).length}/${idle.length}`.padStart(8), '        |', pct(locked.touch), pct(locked.chin), pct(locked.head), ' |', pct(real.filter((p) => p.hasHand).map((p) => p.isAway)), real.flatMap((p) => p.acts.filter((a) => a !== 'scroll')).length);
  rmSync(src, { recursive: true, force: true });
}
