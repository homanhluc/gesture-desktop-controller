// Con trỏ có đi như tay nghĩ không: đúng hướng, đều tay, đi rồi về thì về đúng chỗ, nhích là đi ngay. `score/pointer.mjs` không đo mấy thứ này.
//   node tooling/research/feel/feel.mjs [app/src cần chấm ...]
import { join, resolve } from 'node:path';
import { flat, percentile, readHand, rigid } from '../../score/hand.mjs';
import { glide, loadEngine, readRecordings, restingHand } from '../../score/replay.mjs';

const HERE = import.meta.dirname;
const SINCE = '2026-12-30T18-55';
const RANGE = { right: { x: 2.1246, y: -0.1991 }, down: { x: 0.17, y: 0.75 }, rest: { x: 0.54, y: 0.77 } };
const SCREEN = { x: 0, y: 0, width: 1920, height: 1200 };
const DISPLAYS = [{ id: '1', name: '1', isPrimary: true, mirrorOf: null, scale: 1, rotation: 0, pixels: SCREEN, bounds: SCREEN }];
const TIP = 8;
const WINDOW = { ms: 130, palms: 0.08 };
const minus = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const len = (v) => Math.hypot(v.x, v.y);
const angle = (a, b) => (Math.acos(Math.max(-1, Math.min(1, (a.x * b.x + a.y * b.y) / (len(a) * len(b))))) * 180) / Math.PI;
const mid = (l, p = 0.5) => percentile(l, p);

/** Trên bản ghi: từng quãng 130 ms tay đi thật, so hướng và quãng con trỏ với hướng và quãng đầu ngón trỏ. */
function onRecordings(engine, runs) {
  const out = [];
  for (const { frames } of runs) {
    const [hands, steps] = [frames.map(readHand), engine.play(frames)];
    for (let i = 0, j = 0; i < frames.length; i = j) {
      j = i + 1;
      while (j < frames.length && frames[j].t - frames[i].t < WINDOW.ms) j += 1;
      if (j >= frames.length || frames[j].t - frames[i].t > 2 * WINDOW.ms) continue;
      const all = [...Array(j - i + 1).keys()].map((k) => i + k);
      if (!all.every((k) => hands[k] && steps[k].phase === 'move' && steps[k].cursor)) continue;
      const [a, b] = [steps[i].cursor, steps[j].cursor];
      if ([a, b].some((p) => p.x < 5 || p.y < 5 || p.x > 1914 || p.y > 1194)) continue;
      const byTip = minus(hands[j].points[TIP], hands[i].points[TIP]);
      const palm = hands[i].palm;
      if (len(byTip) < WINDOW.palms * palm || flat(a, b) < 3) continue;
      const byPalm = minus(rigid(hands[j]), rigid(hands[i]));
      out.push({ speed: len(byTip) / palm / ((frames[j].t - frames[i].t) / 1000), off: angle(byTip, minus(b, a)), offPalm: len(byPalm) > 0.04 * palm ? angle(byPalm, minus(b, a)) : null, gain: flat(a, b) / (len(byTip) / palm) });
    }
  }
  return out;
}

/** Bàn tay ảo không nhiễu đi theo đường cho trước, để tách riêng phần do công thức gây ra. */
function onPaths(engine) {
  const hand = restingHand(engine.unpackHand);
  const palm = readHand({ t: 0, hands: [hand], aspect: 16 / 9 }).palm;
  const eased = (k) => k ** 3 * (10 - 15 * k + 6 * k ** 2);
  const play = (path, ms) => engine.play(glide(hand, palm, (t) => (t < 700 ? { x: 0, y: 0 } : path(t - 700)), ms + 1500).map((f) => ({ ...f, displays: DISPLAYS, side: 'right', range: RANGE })));
  const at = (steps, t) => steps.findLast((s) => s.t <= 700 + t).cursor;
  const line = (deg, palms, ms) => { const r = (deg * Math.PI) / 180; return (t) => { const k = eased(Math.min(1, t / ms)) * palms; return { x: Math.cos(r) * k, y: Math.sin(r) * k }; }; };
  const bends = [];
  for (const deg of [30, 45, 60, 120, 135, 150, 210, 225, 240, 300, 315, 330]) for (const [palms, ms] of [[0.12, 500], [0.3, 400]]) {
    const steps = play(line(deg, palms, ms), ms);
    const r = (deg * Math.PI) / 180;
    bends.push(angle({ x: Math.cos(r), y: Math.sin(r) }, minus(at(steps, ms + 400), at(steps, 0))));
  }
  // Đi nhanh, về chậm: tay về đúng chỗ cũ.
  const back = [[0.25, 300, 900], [0.25, 900, 300], [0.1, 250, 700]].map(([palms, go, home]) => {
    const steps = play((t) => { const k = t < go ? eased(t / go) : t < go + 300 ? 1 : 1 - eased(Math.min(1, (t - go - 300) / home)); return { x: palms * k, y: 0 }; }, go + home + 700);
    return (100 * flat(at(steps, 0), at(steps, go + home + 700))) / flat(at(steps, 0), at(steps, go + 150));
  });
  // Khởi động: tay đã đi 20% quãng thì con trỏ đi được mấy phần quãng của nó.
  const start = [[0.12, 500], [0.3, 400]].map(([palms, ms]) => {
    const path = line(0, palms, ms); const steps = play(path, ms);
    const whole = flat(at(steps, 0), at(steps, ms + 400));
    const when = (share) => { for (let t = 0; t < ms + 400; t += 5) if (flat(at(steps, 0), at(steps, t)) >= share * whole) return t; return ms; };
    const handAt = (share) => { for (let t = 0; t < ms; t += 5) if (path(t).x >= share * palms) return t; return ms; };
    return when(0.1) - handAt(0.1);
  });
  const reach = (deg) => { const s = play(line(deg, 0.25, 350), 350); return flat(at(s, 0), at(s, 750)) / 0.25; };
  return { bends, back, start, ratio: (reach(90) + reach(270)) / (reach(0) + reach(180)) };
}

const sources = process.argv.length > 2 ? process.argv.slice(2).map((p) => resolve(p)) : [join(HERE, '../../../app/src')];
for (const src of sources) {
  const engine = await loadEngine(src);
  const seen = onRecordings(engine, await readRecordings(join(HERE, '../../recordings'), engine.unpackHand, SINCE));
  const { bends, back, start, ratio } = onPaths(engine);
  console.log(`\n${src}`);
  for (const [name, from, to] of [['chậm', 0, 1], ['vừa', 1, 2], ['nhanh', 2, 99]]) {
    const l = seen.filter((d) => d.speed >= from && d.speed < to); if (l.length === 0) continue;
    const g = l.map((d) => d.gain);
    console.log(`  tay thật, ${name.padEnd(5)} n=${String(l.length).padEnd(5)} lệch hướng p50 ${mid(l.map((d) => d.off)).toFixed(0)}° p90 ${mid(l.map((d) => d.off), 0.9).toFixed(0)}°, so với lòng bàn tay ${mid(l.flatMap((d) => d.offPalm ?? [])).toFixed(0)}°  px mỗi lòng p10/50/90 ${[0.1, 0.5, 0.9].map((p) => mid(g, p).toFixed(0)).join('/')}`);
  }
  console.log(`  đường ảo: chéo bị bẻ p50 ${mid(bends).toFixed(0)}° nhiều nhất ${Math.max(...bends).toFixed(0)}°, dọc/ngang ${ratio.toFixed(2)}, đi rồi về lệch ${back.map((b) => b.toFixed(0) + '%').join(' ')}, khởi động trễ ${start.join(' và ')} ms`);
}
