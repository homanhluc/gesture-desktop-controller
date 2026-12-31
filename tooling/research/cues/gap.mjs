// Ngưỡng khe của cú chạm khẽ (SOFT.gap): mỗi mức thì bài mẫu đúng bao nhiêu đề, và dùng thật thêm hay mất bao nhiêu cú so với mức đang dùng.
//   node tooling/research/cues/gap.mjs [đầu tên file] [mức ...]
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cuesOf, isTouchCue, verdictOf } from '../../score/cues.mjs';
import { actsOf, loadEngine, loadModule, mainOf, readRecordings } from '../../score/replay.mjs';

const ROOT = join(import.meta.dirname, '../../..');
const [from = '2026-12-30T20', ...levels] = process.argv.slice(2);
const CLICKS = ['left', 'double', 'right'];
const read = async (gap) => {
  const src = mkdtempSync(join(tmpdir(), 'gap-'));
  cpSync(join(ROOT, 'app/src'), src, { recursive: true });
  if (gap) {
    const file = join(src, 'engines/gesture/touch.ts');
    writeFileSync(file, readFileSync(file, 'utf8').replace(/const SOFT = \{ gap: [\d.]+/, `const SOFT = { gap: ${gap}`));
  }
  const { unpackHand } = await loadEngine(src);
  const { initialSession, stepSession } = await loadModule(src, 'engines/session.ts');
  const play = (frames) => {
    let state = initialSession();
    return frames.map((f) => {
      const r = stepSession(state, f.hands, f.t, { config: { hand: f.side, speed: 1, displayId: mainOf(f.displays), range: f.range }, displays: f.displays, aspect: f.aspect, head: f.head, isPaused: false });
      state = r.state;
      return actsOf(r.commands);
    });
  };
  const verdicts = (await readRecordings(join(ROOT, 'tooling/recordings'), unpackHand, '2026-12-31T02', true)).flatMap(({ frames }) => {
    const acts = play(frames);
    return cuesOf(frames).map(({ name, first, last }) => ({ name, verdict: verdictOf(name, acts.slice(first, last + 1).flat()) }));
  });
  const real = (await readRecordings(join(ROOT, 'tooling/recordings'), unpackHand, from)).flatMap(({ name, frames }) => play(frames).flatMap((acts, i) => acts.filter((a) => CLICKS.includes(a)).map((act) => ({ name, s: frames[i].s, act }))));
  rmSync(src, { recursive: true, force: true });
  return { verdicts, real };
};
/** Cùng một cú nếu cách nhau dưới 0,3 giây: ngưỡng rộng hơn thì nhận sớm hơn. */
const missing = (a, b) => a.filter((x) => !b.some((y) => y.name === x.name && Math.abs(y.s - x.s) < 0.3));
// 0 là không có chạm khẽ.
const base = await read('0');
console.log('khe     đề chạm đúng/sót/nhầm   đề nghỉ ra việc   dùng thật: số cú   mất   thêm');
for (const gap of ['0', ...(levels.length ? levels : ['0.24', '0.25', '0.26', '0.28', '0.3'])]) {
  const { verdicts, real } = gap === '0' ? base : await read(gap);
  const touch = verdicts.filter((v) => isTouchCue(v.name));
  const count = (v) => touch.filter((x) => x.verdict === v).length;
  const more = missing(real, base.real);
  console.log(gap.padEnd(8), `${count('đúng')}/${count('sót')}/${count('nhầm')}`.padEnd(24), String(verdicts.filter((v) => !isTouchCue(v.name) && v.verdict === 'nhầm').length).padEnd(17), String(real.length).padEnd(18), String(missing(base.real, real).length).padEnd(5), more.length);
  const list = (l) => l.map((m) => `${m.name.slice(8)}@${m.s.toFixed(1)} ${m.act}`).join(', ');
  if (gap !== '0') console.log(`   mất: ${list(missing(base.real, real))}\n   thêm: ${list(more)}`);
}
