// Chìa ngón cái ra bao lâu thì vuốt được, và rút ngắn thì cuộn nhầm thêm bao nhiêu.
//   node tooling/research/scroll/arm.mjs [armMs,settleMs,still ...]
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { percentile } from '../../score/hand.mjs';
import { loadEngine, loadModule, mainOf, readRecordings } from '../../score/replay.mjs';

const ROOT = join(import.meta.dirname, '../../..');
/** Trước lúc này app chưa cuộn bằng ngón cái, nên mọi lần cuộn đều là nhầm. */
const THUMB_SINCE = '2026-12-30T19-34';
const variants = process.argv.length > 2 ? process.argv.slice(2) : ['200,120,0.2', '150,120,0.2', '100,120,0.2', '150,100,0.2', '120,80,0.2', '120,80,0.3', '100,60,0.2', '0,60,0.2'];
console.log('arm,settle,still    n   chờ p50/p90 ms   vuốt được trong bản có vuốt | nhầm trên bản cũ: lần, nấc');
for (const v of variants) {
  const [arm, settle, still] = v.split(',');
  const src = mkdtempSync(join(tmpdir(), 'arm-'));
  cpSync(join(ROOT, 'app/src'), src, { recursive: true });
  const file = join(src, 'engines/action/interaction.ts');
  writeFileSync(file, readFileSync(file, 'utf8').replace(/armMs: \d+, settleMs: \d+, still: [\d.]+/, `armMs: ${arm}, settleMs: ${settle}, still: ${still}`));
  const { unpackHand } = await loadEngine(src);
  const { initialSession, stepSession } = await loadModule(src, 'engines/session.ts');
  const [waits, scrolls, wrong] = [[], [], []];
  for (const { name, frames } of await readRecordings(join(ROOT, 'tooling/recordings'), unpackHand)) {
    let [state, raised, notches] = [initialSession(), null, 0];
    const close = () => { if (raised !== null && Math.abs(notches) > 0) (name < THUMB_SINCE ? wrong : scrolls).push(Math.abs(notches)); [raised, notches] = [null, 0]; };
    for (const f of frames) {
      const r = stepSession(state, f.hands, f.t, { config: { hand: f.side, speed: 1, displayId: mainOf(f.displays), range: f.range }, displays: f.displays, aspect: f.aspect, isPaused: false });
      const [was, now] = [state.interaction.swipe, r.state.interaction.swipe];
      state = r.state;
      if (now && !was) { close(); raised = f.t; }
      if (now?.isArmed && !was?.isArmed && raised !== null && name >= THUMB_SINCE) waits.push(f.t - raised);
      if (!now) close();
      for (const c of r.commands) if (c.type === 'scroll') notches += c.notches;
    }
    close();
  }
  console.log(`${v.padEnd(16)} ${String(waits.length).padStart(4)}   ${percentile(waits, 0.5)?.toFixed(0)}/${percentile(waits, 0.9)?.toFixed(0)}`.padEnd(42), `${scrolls.length}`.padStart(6), `| ${wrong.length}, ${wrong.reduce((a, b) => a + b, 0).toFixed(0)}`);
  rmSync(src, { recursive: true, force: true });
}
