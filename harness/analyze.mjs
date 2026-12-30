// Đọc dữ liệu ghi khi chạy ./run.sh, tìm chỗ đáng ngờ và chạy lại bằng engine hiện tại để so.
// Dùng: node harness/analyze.mjs [file.jsonl.gz ...]   (không nêu file thì lấy lần ghi mới nhất)
import { createReadStream, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { constants, createGunzip } from 'node:zlib';
import { runnerImport } from '../app/node_modules/vite/dist/node/index.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const load = async (path) => (await runnerImport(join(HERE, '../app/src', path), { configFile: false, logLevel: 'error' })).module;
const [{ initialSession, stepSession }, { EXTENDED, extractFeatures }, { unpackHand }, { activeProfile }] = await Promise.all([load('core/session.ts'), load('core/landmarks.ts'), load('shared/recording.ts'), load('shared/config.ts')]);

/** Ngón gần chạm hẳn mà app không bấm thì coi là hụt. */
const NEAR_PINCH = 0.75;
const NEAR_MS = 400;
const DROPOUT_MS = 1000;
const JUMP_PX = 500;
const SLOW_MS = 150;
const MARK_LOOKBACK_MS = 6000;
/** Số khung hình sau khi con trỏ ngừng dùng để đoán nguyên nhân: cú bấm và mất tay lộ ra trễ vài khung. */
const STOP_WINDOW = 6;
const MAX_LISTED = 14;

async function read(file) {
  const entries = [];
  // App bị tắt đột ngột thì file cụt đuôi: vẫn đọc được phần đã ghi.
  const lines = createInterface({ input: createReadStream(file).pipe(createGunzip({ finishFlush: constants.Z_SYNC_FLUSH })) });
  for await (const line of lines) {
    try { entries.push(JSON.parse(line)); } catch { break; }
  }
  return entries;
}

const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))] ?? 0;
const clock = (ms) => `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${((ms % 60000) / 1000).toFixed(1).padStart(4, '0')}`;
const nameOf = (c) => (c.type === 'button' ? `${c.button}${c.clicks === 2 ? ' đúp' : ''} ${c.isDown ? 'xuống' : 'lên'}` : c.type === 'keys' ? `phím ${c.keys}` : c.type === 'media' ? `media ${c.key}` : c.type);
const isControlling = (f) => f.mode === 'on' || f.mode === 'test';
const isSteering = (f) => f.phase === 'move' || f.phase === 'dragging';
const isAct = (c) => c.type !== 'move' && c.type !== 'scroll';

/** Gắn cấu hình, bố cục màn hình và chế độ đang có hiệu lực vào từng khung hình. */
function* frames(entries) {
  let [config, displays, mode, camera] = [null, [], 'off', null];
  for (const e of entries) {
    if (e.type === 'start') [config, displays] = [e.config, e.displays];
    else if (e.type === 'config') config = e.config;
    else if (e.type === 'displays') displays = e.displays;
    else if (e.type === 'mode') mode = e.mode;
    else if (e.type === 'camera') camera = e;
    else if (e.type === 'frame') yield { ...e, config, displays, mode, camera, hands: e.hands.map(unpackHand) };
  }
}

function replay(list) {
  let state = initialSession();
  let last = -Infinity;
  return list.map((f) => {
    if (f.t < last) state = initialSession();
    last = f.t;
    const result = stepSession(state, f.hands, f.t, {
      profile: activeProfile(f.config), displays: f.displays, calibrations: f.config.calibrations, displaySensitivity: f.config.displaySensitivity,
      hand: f.config.hand, cameraId: '', aspect: f.aspect, isPaused: f.mode !== 'on' && f.mode !== 'test',
    });
    state = result.state;
    return result.commands.filter(isAct).map(nameOf);
  });
}

function findMoments(list, start) {
  const moments = [];
  const add = (f, text) => moments.push({ at: f.at - start, text });
  const live = list.filter(isControlling);
  let [near, gone] = [null, null];
  live.forEach((f, i) => {
    const previous = live[i - 1];
    if (f.latencyMs > SLOW_MS) add(f, `xử lý chậm ${f.latencyMs} ms`);
    if (previous?.cursor && f.cursor && f.phase === 'move' && previous.phase === 'move') {
      const jump = Math.hypot(f.cursor.x - previous.cursor.x, f.cursor.y - previous.cursor.y);
      if (jump > JUMP_PX) add(f, `con trỏ nhảy ${jump.toFixed(0)} px trong một khung hình`);
    }
    if (f.hands.length === 0) gone ??= previous ?? f;
    else if (gone) {
      if (f.at - gone.at < DROPOUT_MS && f.at - gone.at > 120) add(f, `mất dấu tay ${f.at - gone.at} ms rồi thấy lại`);
      gone = null;
    }
    const hand = f.hands[0] && extractFeatures(f.hands[0], f.aspect);
    const isPressed = live.slice(Math.max(0, i - 12), i + 13).some((g) => g.commands.some((c) => c.type === 'button'));
    if (hand && hand.closeness > NEAR_PINCH && !isPressed && f.phase !== 'scrolling' && f.hands[0].label !== 'Closed_Fist' && (!near || f.at - near > NEAR_MS)) add(f, `hai ngón gần chạm (${(hand.closeness * 100).toFixed(0)}%) nhưng không bấm`);
    if (hand && hand.closeness > NEAR_PINCH) near = f.at;
  });
  return moments;
}

/** Con trỏ nằm sát mép màn nó đang ở. */
const isAtEdge = ({ cursor: p, displays }) => p !== null && displays.some(({ pixels: d }) => {
  const [x, y] = [p.x - d.x, p.y - d.y];
  return x >= 0 && y >= 0 && x < d.width && y < d.height && (x <= 1 || y <= 1 || x >= d.width - 2 || y >= d.height - 2);
});

/** Vì sao con trỏ ngừng đi theo tay ở khung hình thứ i. */
function whyStopped(list, i) {
  const next = list.slice(i, i + STOP_WINDOW);
  if (next.some((f) => f.commands.some((c) => c.type === 'button' && c.isDown))) return 'bấm';
  if (next.some((f) => f.hands.length === 0)) return 'mất dấu tay';
  const { canPoint, others } = extractFeatures(list[i].hands[0], list[i].aspect);
  if (!canPoint) return 'tay buông hoặc ngón ra ngoài khung';
  if (others[0] > EXTENDED) return others[1] > EXTENDED ? 'xoè tay' : 'giơ ngón giữa';
  return 'co ngón trỏ';
}

function describePointer(list) {
  const live = list.filter(isControlling);
  const steering = live.filter(isSteering);
  if (steering.length === 0) return 'Con trỏ chưa di chuyển lần nào.';
  const share = (part, all) => `${((part.length * 100) / Math.max(1, all.length)).toFixed(0)}%`;
  const reasons = live.flatMap((f, i) => (i > 0 && isSteering(live[i - 1]) && !isSteering(f) ? [whyStopped(live, i)] : []));
  const counts = [...Map.groupBy(reasons, (r) => r)].sort((a, b) => b[1].length - a[1].length).map(([reason, all]) => `${reason} ×${all.length}`);
  return `Con trỏ: di chuyển ${share(steering, live.filter((f) => f.hands.length > 0))} thời gian thấy tay, nằm sát mép ${share(steering.filter(isAtEdge), steering)}, ngừng ${reasons.length} lần${counts.length ? ` (${counts.join(', ')})` : ''}`;
}

/** Lúc bấm "Vừa bị sai" mà điều khiển đã tắt thì lỗi nằm trước lúc tắt, không phải ngay trước lúc bấm. */
function lastControlled(list, at) {
  const f = list.findLast((x) => x.at <= at && isControlling(x));
  return f && at - f.at > DROPOUT_MS ? f.at : at;
}

async function report(file) {
  const entries = await read(file);
  const start = entries[0]?.at ?? 0;
  const list = [...frames(entries)];
  console.log(`\n── ${file}`);
  if (list.length === 0) return console.log('Chưa có khung hình nào: camera chưa được bật trong lần chạy này.');
  const withHand = list.filter((f) => f.hands.length > 0);
  const gaps = list.slice(1).map((f, i) => f.t - list[i].t).filter((d) => d > 0 && d < 1000);
  const acts = list.flatMap((f) => f.commands.filter(isAct).filter((c) => c.type !== 'button' || c.isDown).map((c) => ({ at: f.at - start, text: nameOf(c) })));
  const camera = list.at(-1).camera;
  console.log(`Camera ${camera?.width}×${camera?.height}, ${list.length} khung hình trong ${clock(list.at(-1).at - list[0].at)}, thấy tay ${((withHand.length * 100) / list.length).toFixed(0)}%`);
  console.log(`Nhịp ${(1000 / percentile(gaps, 0.5)).toFixed(0)} fps, nhận diện ${percentile(list.map((f) => f.inferenceMs), 0.5)} ms (p95 ${percentile(list.map((f) => f.inferenceMs), 0.95)}), trễ xử lý ${percentile(list.map((f) => f.latencyMs), 0.5)} ms (p95 ${percentile(list.map((f) => f.latencyMs), 0.95)})`);
  const counts = Map.groupBy(acts, (a) => a.text);
  console.log(describePointer(list));
  console.log(`Thao tác đã gửi: ${[...counts].map(([text, all]) => `${text} ×${all.length}`).join(', ') || 'không có'}`);

  const moments = findMoments(list, start);
  const kinds = Map.groupBy(moments, (m) => m.text.replace(/[\d.]+/g, 'N'));
  if (moments.length > 0) console.log(`Chỗ đáng ngờ: ${moments.length}`);
  for (const [, all] of [...kinds].sort((a, b) => b[1].length - a[1].length)) console.log(`   ×${all.length}  ${all[0].text}  (${all.slice(0, 5).map((m) => clock(m.at)).join(', ')}${all.length > 5 ? '…' : ''})`);

  for (const mark of entries.filter((e) => e.type === 'mark')) {
    const at = lastControlled(list, mark.at) - start;
    console.log(at === mark.at - start ? `Bạn đánh dấu sai lúc ${clock(at)}. Trước đó:` : `Bạn đánh dấu sai lúc ${clock(mark.at - start)}, khi điều khiển đã tắt. Trước lúc tắt (${clock(at)}):`);
    const before = [...acts, ...moments].filter((m) => m.at <= at && at - m.at <= MARK_LOOKBACK_MS).sort((a, b) => a.at - b.at).slice(-MAX_LISTED);
    for (const m of before) console.log(`   ${clock(m.at)}  ${m.text}`);
    if (before.length === 0) console.log('   không có thao tác nào, có thể app đã bỏ lỡ cử chỉ của bạn');
  }

  const now = replay(list);
  const recorded = list.map((f) => f.commands.filter(isAct).map(nameOf));
  const changed = now.flatMap((acts, i) => (acts.join() === recorded[i].join() ? [] : [i]));
  console.log(changed.length === 0 ? 'Engine hiện tại cho đúng kết quả như lúc ghi.' : `Engine hiện tại khác lúc ghi ở ${changed.length} khung hình, đầu tiên lúc ${clock(list[changed[0]].at - start)}: lúc ghi [${recorded[changed[0]]}], bây giờ [${now[changed[0]]}]`);
}

const folder = join(HERE, 'recordings');
const files = process.argv.length > 2 ? process.argv.slice(2) : readdirSync(folder).filter((f) => f.endsWith('.jsonl.gz')).sort().slice(-1).map((f) => join(folder, f));
for (const file of files) await report(file);
process.exit(0);
