// Đọc dữ liệu ghi khi chạy ./run.sh, tìm chỗ đáng ngờ và chạy lại bằng engine hiện tại để so.
// Dùng: node tooling/analyze.mjs [file.jsonl.gz ...]   (không nêu file thì lấy lần ghi mới nhất)
import { createReadStream, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { constants, createGunzip } from 'node:zlib';
import { runnerImport } from '../app/node_modules/vite/dist/node/index.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const load = async (path) => (await runnerImport(join(HERE, '../app/src', path), { configFile: false, logLevel: 'error' })).module;
const [{ initialSession, stepSession }, { chooseFinger, readClosing }, { closeness, extractFeatures, mean }, { unpackHand }, { activeProfile }, { createProfiles }, { TOUCHES }, { translate }] = await Promise.all(
  ['engines/session.ts', 'engines/gesture/touch.ts', 'engines/gesture/landmarks.ts', 'shared/recording.ts', 'shared/config.ts', 'shared/defaults.ts', 'shared/gestures.ts', 'shared/i18n.ts'].map(load),
);

const FINGERS = ['trỏ', 'giữa', 'áp út', 'út'];
/** Từ bản cấu hình này tay thả lỏng và chạm ngón vào ngón cái, nên phát lại được bằng đúng cấu hình lúc ghi. */
const RELAXED_VERSION = 3;
/** Ngón đã khép tới mức này, sát dưới ngưỡng mặc định, mà app không nhận là chạm thì coi là hụt. */
const NEAR_TOUCH = 0.45;
/** Khép lại ít hơn mức này là tay nhúc nhích, không phải định chạm. */
const MIN_DROP = 0.15;
const NEAR_MS = 400;
/** Khép vào rồi thành nắm tay hoặc giơ hai ngón ngay sau đó thì không phải định chạm. */
const NEXT_SHAPE_MS = 300;
const PATH_MS = 1000;
const SPEED_WINDOW_MS = 100;
const DROPOUT_MS = 1000;
const JUMP_PX = 500;
const SLOW_MS = 150;
/** Mỗi khung hình mất hơn mức này thì người dùng thấy app đứng hẳn, không còn là chậm. */
const FREEZE_MS = 1000;
const MARK_LOOKBACK_MS = 6000;
/** Số khung hình sau khi con trỏ ngừng dùng để đoán nguyên nhân: cú chạm và mất tay lộ ra trễ vài khung. */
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
const SWITCHER = { open: 'mở bảng chọn ứng dụng', next: 'sang ứng dụng kế', previous: 'về ứng dụng trước', close: 'chọn ứng dụng' };
function nameOf(c) {
  switch (c.type) {
    case 'button': return `${c.button}${c.clicks === 2 ? ' đúp' : ''} ${c.isDown ? 'xuống' : 'lên'}`;
    case 'keys': return `phím ${c.keys}`;
    case 'media': return `media ${c.key}`;
    case 'switchApp': return SWITCHER[c.step];
    default: return c.type;
  }
}
const isControlling = (f) => f.mode === 'on' || f.mode === 'test';
const isSteering = (f) => f.phase === 'move' || f.phase === 'dragging';
const isFrozen = (f) => f?.latencyMs > FREEZE_MS;
const isAct = (c) => c.type !== 'move' && c.type !== 'scroll';
const countText = (texts) => [...Map.groupBy(texts, (t) => t)].sort((a, b) => b[1].length - a[1].length).map(([text, all]) => `${text} ×${all.length}`).join(', ');

/** Bản cũ dùng cử chỉ khác và con trỏ theo đầu ngón trỏ, nên lấy cử chỉ và điểm tracking mặc định bây giờ, bỏ hiệu chỉnh. */
function modernize(config) {
  if (config.version >= RELAXED_VERSION) return config;
  const now = createProfiles();
  return { ...config, calibrations: [], profiles: config.profiles.map((p) => ({ ...p, pointer: { ...p.pointer, point: now[0].pointer.point }, mappings: now.find((n) => n.id === p.id)?.mappings ?? [] })) };
}

/** Gắn cấu hình, bố cục màn hình và chế độ đang có hiệu lực vào từng khung hình. */
function* frames(entries) {
  let [config, displays, mode, camera] = [null, [], 'off', null];
  for (const e of entries) {
    if (e.type === 'start') [config, displays] = [modernize(e.config), e.displays];
    else if (e.type === 'config') config = modernize(e.config);
    else if (e.type === 'displays') displays = e.displays;
    else if (e.type === 'mode') mode = e.mode;
    else if (e.type === 'camera') camera = e;
    else if (e.type === 'frame') yield { ...e, config, displays, mode, camera, hands: e.hands.map(unpackHand) };
  }
}

/** Cùng những khung hình đó, nhưng phản ứng là của engine hiện tại. */
function replay(list) {
  let state = initialSession();
  let last = -Infinity;
  return list.map((f) => {
    if (f.t < last) state = initialSession();
    last = f.t;
    const result = stepSession(state, f.hands, f.t, {
      profile: activeProfile(f.config), displays: f.displays, calibrations: f.config.calibrations, displaySensitivity: f.config.displaySensitivity,
      hand: f.config.hand, aspect: f.aspect, isPaused: !isControlling(f),
    });
    state = result.state;
    return { ...f, phase: result.view.phase, label: result.view.label, cursor: state.cursor.position, commands: result.commands };
  });
}

/** Thế tay có nghĩa riêng nên không dẫn con trỏ. Để dư so với ngưỡng của engine, vì chỉ dùng khi đã biết con trỏ ngừng. */
function shapeOf({ poses, reaches }) {
  if (poses.Victory > 0.35) return 'giơ hai ngón';
  if (Math.max(...reaches) < 1) return 'nắm tay';
  return mean(reaches) > 1.2 || poses.Open_Palm > 0.6 ? 'xoè thẳng bàn tay' : null;
}

/** Tốc độ của một điểm trên tay ở cuối đoạn, theo lòng bàn tay mỗi giây. */
function speedAt(path, pointOf) {
  const to = path.at(-1);
  const from = path.findLast((p) => to.t - p.t >= SPEED_WINDOW_MS) ?? path[0];
  const [a, b, palm] = [pointOf(from.hand), pointOf(to.hand), to.hand.palm];
  return Math.hypot((b.x - a.x) / palm.x, (b.y - a.y) / palm.y) / (Math.max(to.t - from.t, 1) / 1000);
}

/** Đoạn đường vừa qua của các ngón, đúng dạng engine nhớ. `change` để thử thay độ duỗi của từng ngón. */
const traceOf = (path, change = (reach) => reach) => path.map(({ t, hand }) => ({ t, gaps: hand.gaps, reaches: hand.reaches.map(change) }));

/**
 * Vì sao ngón đó đã tới sát ngón cái mà app không nhận là chạm. `path` là một giây cuối, kết thúc ở lúc gần nhất.
 * Bỏ từng điều kiện một rồi hỏi lại chính engine: bỏ điều kiện nào mà thành chạm thì lý do là điều kiện đó.
 */
function whyMissed(path, finger, usable, confidence) {
  const { hand } = path.at(-1);
  const isClosing = (trace, motion) => readClosing(trace, finger, motion, null) !== null;
  const motion = { speed: speedAt(path, (h) => h.tips), palmSpeed: speedAt(path, (h) => h.points.palm) };
  if (chooseFinger(traceOf(path), usable) === null) return chooseFinger(traceOf(path, () => 1), usable) === null ? 'ngón khác cũng đang sát ngón cái' : 'các ngón khác cũng đang co';
  if (!isClosing(traceOf(path), motion)) {
    if (isClosing(traceOf(path), { speed: 0, palmSpeed: 0 })) return 'tay đang di nhanh';
    if (isClosing(traceOf(path, (r, i) => (i === finger ? r : 1)), motion)) return 'ngón khác cùng co duỗi theo';
    return isClosing(traceOf(path, (r, i) => (i === finger ? 1.2 : r)), motion) ? 'ngón đã co sẵn trước khi khép' : 'khép quá chậm hoặc chưa tách hẳn ra trước đó';
  }
  if (closeness(hand.gaps[finger]) < confidence) return 'chưa đủ sát';
  return hand.touches[finger] < confidence ? 'đầu ngón cuộn quá sâu' : 'chạm quá nhanh hoặc sát ngay cú trước';
}

/** Những lần một ngón tách ra rồi khép tới sát ngón cái mà không có thao tác nào. */
function* nearTouches(live) {
  const list = live.map((f) => ({ t: f.t, at: f.at, frame: f, hand: f.hands[0] && extractFeatures(f.hands[0], f.aspect) }));
  const lastSecond = (i) => list.slice(0, i + 1).filter((p) => p.hand && list[i].at - p.at <= PATH_MS);
  const nearest = list.map(({ hand, frame }, i) => {
    if (!hand) return null;
    const mapped = TOUCHES.map((g) => activeProfile(frame.config).mappings.find((m) => m.enabled && m.trigger.includes(g)));
    const usable = [0, 1, 2, 3].filter((n) => mapped[n]);
    if (!usable.some((n) => closeness(hand.gaps[n]) > NEAR_TOUCH)) return null;
    const finger = chooseFinger(traceOf(lastSecond(i)), usable) ?? usable.toSorted((a, b) => hand.gaps[a] - hand.gaps[b])[0];
    return closeness(hand.gaps[finger]) > NEAR_TOUCH ? { finger, usable, gap: hand.gaps[finger], confidence: mapped[finger].confidence } : null;
  });
  for (let i = 0; i < list.length; i++) {
    if (!nearest[i]) continue;
    let [best, end] = [i, i];
    while (nearest[end + 1]) if (nearest[++end].gap < nearest[best].gap) best = end;
    const [first, { finger, usable, gap, confidence }] = [i, nearest[best]];
    i = end;
    const path = lastSecond(best);
    const near = list.filter((p) => p.at >= list[first].at - NEAR_MS && p.at <= list[end].at + NEAR_MS);
    if (near.some(({ frame }) => frame.phase === 'scrolling' || frame.commands.some(isAct))) continue;
    const becomesShape = near.some((p) => p.hand && p.t >= list[best].t && p.t - list[best].t <= NEXT_SHAPE_MS && shapeOf(p.hand));
    if (becomesShape || !path.some(({ hand }) => hand.gaps[finger] > gap + MIN_DROP)) continue;
    yield { frame: list[best].frame, gap, text: `ngón ${FINGERS[finger]} tới sát ngón cái (cách ${gap.toFixed(2)}) mà không nhận: ${whyMissed(path, finger, usable, confidence)}` };
  }
}

/** Trên đường tới ngón xa hơn, ngón cái lướt sát các ngón gần: cùng một cú hụt nên chỉ giữ lần sát nhất. */
function missedTouches(live) {
  const near = [...nearTouches(live)];
  return near.filter((n) => !near.some((o) => o.gap < n.gap && Math.abs(o.frame.at - n.frame.at) <= NEAR_MS));
}

function findMoments(list, start) {
  const moments = [];
  const add = (f, text) => moments.push({ at: f.at - start, text });
  const live = list.filter(isControlling);
  let gone = null;
  live.forEach((f, i) => {
    const previous = live[i - 1];
    if (isFrozen(f) && !isFrozen(previous)) {
      const next = live.findIndex((x, n) => n > i && !isFrozen(x));
      add(f, `đứng hình ${((live.at(next < 0 ? -1 : next - 1).at - (previous ?? f).at) / 1000).toFixed(1)} giây`);
    } else if (!isFrozen(f) && f.latencyMs > SLOW_MS) add(f, `xử lý chậm ${f.latencyMs} ms`);
    if (previous?.cursor && f.cursor && f.phase === 'move' && previous.phase === 'move') {
      const jump = Math.hypot(f.cursor.x - previous.cursor.x, f.cursor.y - previous.cursor.y);
      if (jump > JUMP_PX) add(f, `con trỏ nhảy ${jump.toFixed(0)} px trong một khung hình`);
    }
    if (f.hands.length === 0) gone ??= previous ?? f;
    else if (gone) {
      if (f.at - gone.at < DROPOUT_MS && f.at - gone.at > 120) add(f, `mất dấu tay ${f.at - gone.at} ms rồi thấy lại`);
      gone = null;
    }
  });
  for (const { frame, text } of missedTouches(live)) add(frame, text);
  return moments;
}

/** Con trỏ nằm sát mép màn nó đang ở. */
const isAtEdge = ({ cursor: p, displays }) => p !== null && displays.some(({ pixels: d }) => {
  const [x, y] = [p.x - d.x, p.y - d.y];
  return x >= 0 && y >= 0 && x < d.width && y < d.height && (x <= 1 || y <= 1 || x >= d.width - 2 || y >= d.height - 2);
});

const isButtonUp = (c) => c.type === 'button' && !c.isDown;

/** Vì sao con trỏ ngừng đi theo tay ở khung hình thứ i. null là vừa thả nút sau khi kéo: chỉ nghỉ một khung hình rồi đi tiếp. */
function whyStopped(list, i) {
  const next = list.slice(i, i + STOP_WINDOW);
  const finger = next.map((f) => TOUCHES.indexOf(f.label)).find((n) => n >= 0);
  if (finger !== undefined) return `chạm ngón ${FINGERS[finger]}`;
  if (next.some((f) => f.hands.length === 0)) return 'mất dấu tay';
  const hand = extractFeatures(list[i].hands[0], list[i].aspect);
  const { x, y } = hand.points.palm;
  if (!hand.canPoint) return Math.min(x, y) < 0 || Math.max(x, y) > 1 ? 'bàn tay ra ngoài khung hình' : 'bàn tay buông thõng';
  return shapeOf(hand) ?? (list[i].commands.some(isButtonUp) ? null : 'lý do khác');
}

function describePointer(list) {
  const live = list.filter(isControlling);
  const steering = live.filter(isSteering);
  if (steering.length === 0) return 'Con trỏ chưa di chuyển lần nào.';
  const share = (part, all) => `${((part.length * 100) / Math.max(1, all.length)).toFixed(0)}%`;
  const reasons = live.flatMap((f, i) => (i > 0 && isSteering(live[i - 1]) && !isSteering(f) ? [whyStopped(live, i)] : [])).filter(Boolean);
  const points = new Set(steering.map((f) => translate('vi', `point.${activeProfile(f.config).pointer.point}`)));
  return `Con trỏ theo ${[...points].join(', ')}: di chuyển ${share(steering, live.filter((f) => f.hands.length > 0))} thời gian thấy tay, nằm sát mép ${share(steering.filter(isAtEdge), steering)}, ngừng ${reasons.length} lần${reasons.length ? ` (${countText(reasons)})` : ''}`;
}

/** Lúc bấm "Vừa bị sai" mà điều khiển đã tắt thì lỗi nằm trước lúc tắt, không phải ngay trước lúc bấm. */
function lastControlled(list, at) {
  const f = list.findLast((x) => x.at <= at && isControlling(x));
  return f && at - f.at > DROPOUT_MS ? f.at : at;
}

const actsOf = (f) => f.commands.filter(isAct).map(nameOf).join();

function compare(recorded, now, start) {
  const changed = recorded.flatMap((f, i) => (actsOf(f) === actsOf(now[i]) ? [] : [i]));
  if (changed.length === 0) return 'Engine hiện tại cho đúng kết quả như lúc ghi.';
  const first = changed[0];
  return `Engine hiện tại khác lúc ghi ở ${changed.length} khung hình, đầu tiên lúc ${clock(recorded[first].at - start)}: lúc ghi [${actsOf(recorded[first])}], bây giờ [${actsOf(now[first])}]`;
}

async function report(file) {
  const entries = await read(file);
  const start = entries[0]?.at ?? 0;
  const recorded = [...frames(entries)];
  console.log(`\n── ${file}`);
  if (recorded.length === 0) return console.log('Chưa có khung hình nào: camera chưa được bật trong lần chạy này.');
  const isOld = entries.some((e) => e.config && e.config.version < RELAXED_VERSION);
  const now = replay(recorded);
  const list = isOld ? now : recorded;
  const withHand = list.filter((f) => f.hands.length > 0);
  const gaps = list.slice(1).map((f, i) => f.t - list[i].t).filter((d) => d > 0 && d < 1000);
  const acts = list.flatMap((f) => f.commands.filter(isAct).filter((c) => c.type !== 'button' || c.isDown).map((c) => ({ at: f.at - start, text: nameOf(c) })));
  const camera = list.at(-1).camera;
  console.log(`Camera ${camera?.width}×${camera?.height}, ${list.length} khung hình trong ${clock(list.at(-1).at - list[0].at)}, thấy tay ${((withHand.length * 100) / list.length).toFixed(0)}%`);
  console.log(`Nhịp ${gaps.length > 0 ? (1000 / percentile(gaps, 0.5)).toFixed(0) : '?'} fps, nhận diện ${percentile(list.map((f) => f.inferenceMs), 0.5)} ms (p95 ${percentile(list.map((f) => f.inferenceMs), 0.95)}), trễ xử lý ${percentile(list.map((f) => f.latencyMs), 0.5)} ms (p95 ${percentile(list.map((f) => f.latencyMs), 0.95)})`);
  if (isOld) console.log('Ghi bằng bản cũ, lúc con trỏ còn theo ngón trỏ. Phần dưới là phản ứng của engine hiện tại với đúng những khung hình đó.');
  console.log(describePointer(list));
  console.log(`Thao tác ${isOld ? 'sẽ gửi' : 'đã gửi'}: ${countText(acts.map((a) => a.text)) || 'không có'}`);

  const moments = findMoments(list, start);
  const kinds = Map.groupBy(moments, (m) => m.text.replace(/[\d.]+/g, 'N'));
  if (moments.length > 0) console.log(`Chỗ đáng ngờ: ${moments.length}`);
  for (const [, all] of [...kinds].sort((a, b) => b[1].length - a[1].length)) console.log(`   ×${all.length}  ${all[0].text}  (${all.slice(0, 5).map((m) => clock(m.at)).join(', ')}${all.length > 5 ? '…' : ''})`);

  for (const mark of entries.filter((e) => e.type === 'mark')) {
    const at = lastControlled(list, mark.at) - start;
    console.log(at === mark.at - start ? `Bạn đánh dấu sai lúc ${clock(at)}. Trước đó:` : `Bạn đánh dấu sai lúc ${clock(mark.at - start)}, khi điều khiển đã tắt. Trước lúc tắt (${clock(at)}):`);
    const before = [...acts, ...moments].filter((m) => m.at <= at && at - m.at <= MARK_LOOKBACK_MS).sort((a, b) => a.at - b.at).slice(-MAX_LISTED);
    for (const m of before) console.log(`   ${clock(m.at)}  ${m.text}`);
    if (before.length === 0) console.log(`   ${isOld ? 'engine hiện tại không làm gì ở đoạn này' : 'không có thao tác nào, có thể app đã bỏ lỡ cử chỉ của bạn'}`);
  }
  if (!isOld) console.log(compare(recorded, now, start));
}

const folder = join(HERE, 'recordings');
const files = process.argv.length > 2 ? process.argv.slice(2) : readdirSync(folder).filter((f) => f.endsWith('.jsonl.gz')).sort().slice(-1).map((f) => join(folder, f));
for (const file of files) await report(file);
process.exit(0);
