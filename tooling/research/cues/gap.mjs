// Ngưỡng của cú chạm khẽ và của chuột phải: mỗi mức thì bài mẫu đúng bao nhiêu đề, dùng thật thêm hay mất bao nhiêu cú, tay ảo còn sót bao nhiêu, so với lúc chưa có luật đó.
//   node tooling/research/cues/gap.mjs <index|middle|bend|reach> [mức ...]     khoảng nửa phút
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { EXPECTED, isFair } from '../../score/acts.mjs';
import { isTouchCue, scoreCues } from '../../score/cues.mjs';
import { loadEngine, readActs, readRecordings } from '../../score/replay.mjs';

const ROOT = join(import.meta.dirname, '../../..');
const RECORDINGS = join(ROOT, 'tooling/recordings');
const CLICKS = ['left', 'double', 'right'];
/** Mỗi luật: số nào trong touch.ts, mức nào coi như chưa có luật, và các mức thử sẵn. */
const RULES = {
  index: { find: /(const SOFT = \[\{ gap: )[\d.]+/, off: '0', levels: ['0.24', '0.25', '0.26', '0.28', '0.3'] },
  middle: { find: /(const SOFT = \[\{[^}]*\}, \{ gap: )[\d.]+/, off: '0', levels: ['0.24', '0.25', '0.27', '0.28', '0.3'] },
  bend: { find: /(const AIMED = \{ bend: )[\d.]+/, off: '0', levels: ['50', '56', '60', '63', '66'] },
  reach: { find: /(const HIDDEN_MIDDLE = \{ bend: [\d.]+, reach: )[\d.]+/, off: '0.85', levels: ['0.8', '0.78', '0.75', '0.7'] },
};

async function measure({ rule, level }) {
  const src = mkdtempSync(join(tmpdir(), 'gap-'));
  try {
    cpSync(join(ROOT, 'app/src'), src, { recursive: true });
    const file = join(src, 'engines/gesture/touch.ts');
    const code = readFileSync(file, 'utf8');
    if (!RULES[rule].find.test(code)) throw new Error(`không thấy ngưỡng "${rule}" trong touch.ts: sửa RULES cho khớp`);
    writeFileSync(file, code.replace(RULES[rule].find, `$1${level}`));
    const engine = await loadEngine(src);
    const cues = scoreCues(engine, await readRecordings(RECORDINGS, engine.unpackHand, '', true)).map(({ name, verdict }) => ({ name, verdict }));
    const real = (await readRecordings(RECORDINGS, engine.unpackHand, '2026-12-30T13-38')).flatMap(({ name, frames }) => engine.play(frames).flatMap(({ acts }, i) => acts.filter((a) => CLICKS.includes(a)).map((act) => ({ name, s: frames[i].s, act }))));
    const scenes = readActs(engine.unpackHand).filter((s) => isFair(s) && s.slower === 1);
    const got = scenes.map(({ touch, frames }) => ({ want: EXPECTED[touch], acts: engine.play(frames).flatMap(({ acts }) => acts).join(' ') }));
    return { level, cues, real, missed: got.filter((g) => g.want && !g.acts).length, wrong: got.filter((g) => g.acts && g.acts !== g.want).length };
  } finally {
    rmSync(src, { recursive: true, force: true });
  }
}

/** Cùng một cú nếu cùng việc và cách nhau dưới 0,3 giây: ngưỡng rộng hơn thì nhận sớm hơn. */
const missing = (a, b) => a.filter((x) => !b.some((y) => y.name === x.name && y.act === x.act && Math.abs(y.s - x.s) < 0.3));
const inWorker = (task) => new Promise((done, fail) => { const worker = new Worker(import.meta.filename, { workerData: task }); worker.once('message', done).once('error', fail); });

async function main([rule, ...levels]) {
  if (!RULES[rule]) throw new Error(`chọn một luật: ${Object.keys(RULES).join(', ')}`);
  const { off, levels: usual } = RULES[rule];
  const [base, ...tried] = await Promise.all([off, ...(levels.length ? levels : usual)].map((level) => inWorker({ rule, level })));
  console.log('mức     đề chạm đúng/sót/nhầm   đề nghỉ ra việc   tay ảo sót/nhầm   dùng thật: số cú   mất   thêm');
  for (const { level, cues, real, missed, wrong } of [base, ...tried]) {
    const count = (v) => cues.filter((c) => isTouchCue(c.name) && c.verdict === v).length;
    const [lost, more] = [missing(base.real, real), missing(real, base.real)];
    console.log(level.padEnd(8) + `${count('đúng')}/${count('sót')}/${count('nhầm')}`.padEnd(24) + String(cues.filter((c) => !isTouchCue(c.name) && c.verdict === 'nhầm').length).padEnd(18) + `${missed}/${wrong}`.padEnd(18) + String(real.length).padEnd(19) + String(lost.length).padEnd(6) + more.length);
    const list = (l) => l.map((m) => `${m.name.slice(5)}@${m.s.toFixed(1)} ${m.act}`).join(', ');
    if (level !== off) console.log(`   mất: ${list(lost)}\n   thêm: ${list(more)}`);
  }
}

if (isMainThread) await main(process.argv.slice(2));
else parentPort.postMessage(await measure(workerData));
process.exit(0);
