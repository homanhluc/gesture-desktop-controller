// Tự động focus giúp trúng thêm bao nhiêu và làm nhầm thêm bao nhiêu, trên ảnh chụp trang thật mà `collect.mjs` đã lưu kèm đáp án chỗ nào bấm được.
// Chọn ngưỡng trên nhóm trang `dev`, chấm lần cuối trên nhóm `held`:   node tooling/research/magnet/aim.mjs dev|held|local [app/src cần chấm ...]
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadModule } from '../../score/replay.mjs';
import { LOCAL, SITES } from './sites.mjs';

const FOLDER = join(import.meta.dirname, '../../.cache/focus/pages');
const SIZE = { width: 1920, height: 1080 };
/** Tay lệch so với chỗ định bấm bao nhiêu px (độ lệch chuẩn). */
const SPREADS = [0, 8, 14, 20];
const [TRIES, BLANKS, MOST_TARGETS] = [6, 400, 90];

function dice(seed) {
  let s = seed;
  const next = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
  return { next, normal: () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()) };
}

const grayOf = (file) => new Uint8Array(spawnSync('python3', ['-c', 'import sys; from PIL import Image; sys.stdout.buffer.write(Image.open(sys.argv[1]).convert("L").tobytes())', file], { maxBuffer: 1e8 }).stdout);
function pagesOf(kind) {
  const isHeld = new Map(SITES.map((site) => [site.name, site.isHeld ?? false]));
  const names = kind === 'local' ? LOCAL.map(({ name }) => name) : [...isHeld].filter(([, held]) => held === (kind === 'held')).map(([name]) => name);
  const saved = existsSync(FOLDER) ? new Set(readdirSync(FOLDER)) : new Set();
  return names.filter((name) => saved.has(`${name}.json`)).map((name) => {
    const meta = JSON.parse(readFileSync(join(FOLDER, `${name}.json`), 'utf8'));
    const labels = new Uint16Array(new Uint8Array(readFileSync(join(FOLDER, `${name}.labels`))).buffer);
    /** Thứ bấm được nằm ở điểm này, 0 là không có gì. */
    const at = (p) => { const [x, y] = [Math.floor(p.x / meta.step), Math.floor(p.y / meta.step)]; return x < 0 || y < 0 || x >= meta.width || y >= meta.height ? 0 : labels[y * meta.width + x]; };
    return { name, at, picture: { data: grayOf(join(FOLDER, `${name}.png`)), ...SIZE, stride: SIZE.width, step: 1 }, targets: targetsOf(labels, meta) };
  });
}

/** Mỗi thứ bấm được: khung bao, và chỗ người ta ngắm là điểm của nó gần giữa nhất. Link xuống dòng thì giữa khung có thể là chỗ trống. */
function targetsOf(labels, { width, height, step }) {
  const boxes = new Map();
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const id = labels[y * width + x];
    if (!id) continue;
    const b = boxes.get(id) ?? { id, left: x, right: x, top: y, bottom: y };
    boxes.set(id, { id, left: Math.min(b.left, x), right: Math.max(b.right, x), top: b.top, bottom: y });
  }
  return [...boxes.values()].flatMap(({ id, left, right, top, bottom }) => {
    const rect = { x: left * step, y: top * step, width: (right - left + 1) * step, height: (bottom - top + 1) * step };
    if (rect.width < 8 || rect.height < 8 || rect.x <= 0 || rect.y + rect.height >= height * step) return [];
    let best = null;
    for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
      if ([[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].some(([dx, dy]) => labels[(y + dy) * width + x + dx] !== id)) continue;
      const away = Math.hypot(x - (left + right) / 2, y - (top + bottom) / 2);
      if (!best || away < best.away) best = { away, x: (x + 0.5) * step, y: (y + 0.5) * step };
    }
    return best ? [{ id, rect, aim: { x: best.x, y: best.y } }] : [];
  });
}

/** Bản cũ nhận thẳng hình màn hình; từ khi tách `objects.ts` thì tìm vật trước rồi mới chọn. */
async function finderOf(src) {
  const { findTarget, landOn } = await loadModule(src, 'engines/pointer/magnet.ts');
  if (!existsSync(join(src, 'engines/pointer/objects.ts'))) return { find: findTarget, landOn };
  const { objectsAround } = await loadModule(src, 'engines/pointer/objects.ts');
  return { find: (picture, p) => findTarget(objectsAround(picture, p), p, picture), landOn };
}

const onScreen = (x, y) => ({ x: Math.min(SIZE.width - 1, Math.max(0, Math.round(x))), y: Math.min(SIZE.height - 1, Math.max(0, Math.round(y))) });
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
function scorePage({ picture, at, targets }, { find, landOn }) {
  const { next, normal } = dice(5);
  const wanted = targets.filter((_, i) => i % Math.ceil(targets.length / MOST_TARGETS) === 0);
  let [ms, looks] = [0, 0];
  const look = (p) => { const start = performance.now(); const found = find(picture, p); ms += performance.now() - start; looks += 1; return found; };
  const aims = SPREADS.map((spread) => {
    const sum = { n: 0, before: 0, after: 0, wrongBefore: 0, wrongAfter: 0, spoiled: 0, seen: 0, right: 0 };
    for (const t of wanted) for (let i = 0; i < (spread ? TRIES : 1); i++) {
      const p = onScreen(t.aim.x + normal() * spread, t.aim.y + normal() * spread);
      const found = look(p);
      const [was, now] = [at(p), at(found ? landOn(found, p) : p)];
      sum.n += 1;
      sum.before += was === t.id; sum.after += now === t.id;
      sum.wrongBefore += was !== 0 && was !== t.id; sum.wrongAfter += now !== 0 && now !== t.id;
      sum.spoiled += was === t.id && now !== t.id;
      sum.seen += found !== null; sum.right += found !== null && overlap(found, t.rect) >= 0.8 * found.width * found.height;
    }
    return sum;
  });
  const blank = { n: 0, seen: 0 };
  for (let i = 0; i < BLANKS; i++) { const p = onScreen(next() * SIZE.width, next() * SIZE.height); if (at(p)) continue; blank.n += 1; blank.seen += look(p) !== null; }
  return { aims, blank, ms: ms / looks };
}

const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
const percent = (v) => `${(100 * v).toFixed(1)}%`.padStart(6);
if (process.argv[1] === import.meta.filename) {
  const [kind = 'dev', ...given] = process.argv.slice(2);
  const pages = pagesOf(kind);
  if (pages.length === 0) throw new Error('Chưa có trang nào: chạy node tooling/research/magnet/collect.mjs trước.');
  for (const src of (given.length > 0 ? given : [join(import.meta.dirname, '../../../app/src')]).map((p) => resolve(p))) {
    const finder = await finderOf(src);
    const scores = pages.map((page) => scorePage(page, finder));
    console.log(`\n${src}\n${pages.length} trang ${kind}, mỗi trang tính như nhau. ${mean(scores.map((s) => s.ms)).toFixed(2)} ms một lần nhìn.`);
    console.log('lệch     trúng: không focus → có    nhầm nút khác: không → có   đang đúng bị kéo ra   có viền   viền nằm gọn trong đúng nút');
    for (const [i, spread] of SPREADS.entries()) {
      const share = (key) => percent(mean(scores.map((s) => s.aims[i][key] / s.aims[i].n)));
      console.log(`${String(spread).padStart(2)} px          ${share('before')} → ${share('after')}            ${share('wrongBefore')} → ${share('wrongAfter')}                ${share('spoiled')}    ${share('seen')}   ${share('right')}`);
    }
    console.log(`Chỗ không bấm được mà vẫn có viền: ${percent(mean(scores.map((s) => s.blank.seen / s.blank.n)))}`);
  }
}
