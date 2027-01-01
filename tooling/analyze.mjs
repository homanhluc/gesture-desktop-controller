// Đọc dữ liệu ghi khi chạy ./installs/run.sh, tìm chỗ đáng ngờ và chạy lại bằng engine hiện tại để so.
// Dùng: node tooling/analyze.mjs [file.jsonl.gz ...]   (không nêu file thì lấy lần ghi mới nhất)
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { percentile, readHand } from './score/hand.mjs';
import { closingsOf } from './score/presses.mjs';
import { actsOf, habitsOf, loadModule, readEntries } from './score/replay.mjs';

const HERE = import.meta.dirname;
const [{ initialSession, stepSession }, { unpackHand }, touch, { configSchema, defaultConfig }, { bind }, { actionName }, { MODES }, { translate }] = await Promise.all(['engines/session.ts', 'shared/recording.ts', 'engines/gesture/touch.ts', 'shared/config.ts', 'main/signs.ts', 'shared/actions.ts', 'shared/wheel.ts', 'shared/i18n.ts'].map((path) => loadModule(join(HERE, '../app/src'), path)));

const DROPOUT_MS = 1000;
const JUMP_PX = 500;
const SLOW_MS = 150;
/** Mỗi khung hình mất hơn mức này thì người dùng thấy app đứng hẳn, không còn là chậm. */
const FREEZE_MS = 1000;
/** Khung hình cách nhau hơn mức này là engine đã khởi động lại hoặc máy đứng. */
const BREAK_MS = 1000;
/** Ngón tới sát thế này là đã chạm, dù engine có nhận hay không. */
const TOUCHING = 0.22;
const MARK_LOOKBACK_MS = 6000;
const MAX_LISTED = 20;

const NAMES = { left: 'bấm trái', double: 'bấm đúp', right: 'bấm phải', scroll: 'cuộn', apps: 'mở chọn ứng dụng', close: 'đóng ứng dụng', other: 'phím tắt, hoặc việc của bản cũ' };
const TOUCH_NAMES = { index: 'chạm ngón trỏ', middle: 'chạm ngón giữa', both: 'chụm ba ngón' };
const clock = (ms) => `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${((ms % 60000) / 1000).toFixed(1).padStart(4, '0')}`;
const share = (part, all) => `${((part.length * 100) / Math.max(1, all.length)).toFixed(0)}%`;
const isControlling = (f) => f.mode === 'on' || f.mode === 'test';
const isFrozen = (f) => f?.latencyMs > FREEZE_MS;

/** Việc và thế tay người dùng tự đặt lúc ghi. Cấu hình của bản cũ không đọc được thì chạy lại bằng việc ban đầu. */
function boundOf(config, os) {
  const { success, data } = configSchema.safeParse(config);
  return bind(success ? data : defaultConfig(), os);
}

/** Tên từng ô của từng vòng lúc ghi. Bản chưa có vòng chế độ thì chỉ có vòng chọn nhanh. */
function ringNames({ wheel = [], modes = {} }, os) {
  const named = (slots) => slots.map((action) => action && actionName(action, 'vi', os));
  return { quick: named(wheel), modes: MODES.map((mode) => `chế độ ${translate('vi', `mode.${mode}`)}`), ...Object.fromEntries(MODES.map((mode) => [mode, named(modes[mode] ?? [])])) };
}

/** Gắn cấu hình, bố cục màn hình và chế độ đang có hiệu lực vào từng khung hình. `s` là mili giây từ đầu file. */
function framesOf(entries) {
  let [habits, displays, mode, camera, os] = [null, [], 'off', null, 'linux'];
  return entries.flatMap((e) => {
    if (e.type === 'start') os = e.platform?.os ?? os;
    if (e.type === 'start' || e.type === 'config') habits = { ...habitsOf(e.config), displayId: e.config.displayId ?? null, bound: boundOf(e.config, os), rings: ringNames(e.config, os) };
    if (e.type === 'start' || e.type === 'displays') displays = e.displays;
    if (e.type === 'mode') mode = e.mode;
    if (e.type === 'camera') camera = e;
    return e.type === 'frame' ? [{ ...e, s: e.at - entries[0].at, habits, displays, mode, camera, hands: e.hands.map(unpackHand) }] : [];
  });
}

/** Việc ở từng khung hình. Một lần cuộn là nhiều lệnh nhỏ liền nhau: chỉ tính lúc bắt đầu. */
const withActs = (list) => list.map((f, i) => {
  const isScroll = (x) => x?.commands.some((c) => c.type === 'scroll');
  return { ...f, acts: [...actsOf(f.commands), ...(isScroll(f) && !isScroll(list[i - 1]) ? ['scroll'] : [])] };
});

/** Cùng những khung hình đó, nhưng phản ứng là của engine hiện tại. */
function replay(list) {
  let [state, last] = [initialSession(), -Infinity];
  return withActs(list.map((f) => {
    if (f.t < last || f.t - last > BREAK_MS) state = initialSession();
    last = f.t;
    const { side, range, displayId, bound } = f.habits;
    const result = stepSession(state, f.hands, f.t, { config: { hand: side, speed: 1, displayId, range }, displays: f.displays, aspect: f.aspect, head: f.head, isPaused: !isControlling(f), ...bound });
    state = result.state;
    return { ...f, phase: result.view.phase, touch: result.view.touch, cursor: state.cursor.position, commands: result.commands, gesture: state.gesture, contact: state.interaction.contact };
  }));
}

/** Vì sao engine cho rằng cú chạm này không cố ý. */
function whyDropped({ gesture: { hand, trail, resting } }, name) {
  if (!hand) return 'mất dấu tay';
  if (resting.isOn) return hand.isRaised ? 'tay đang nắm lại' : 'bàn tay buông thõng';
  if (touch.isLyingFlat(hand)) return 'bàn tay nằm ngang về phía camera';
  if (touch.isRolling(hand, trail)) return 'cổ tay đang lật';
  if (touch.isRushing(hand, trail)) return 'cả bàn tay đang đi nhanh';
  return name === 'middle' ? 'giữ quá lâu hoặc tay dời đi' : 'không rõ';
}

/** Những cú engine nhận là chạm rồi bỏ, không ra việc gì. Chụm ba ngón thì vốn không có việc. */
function droppedTouches(now) {
  const found = [];
  let current = null;
  for (const [i, f] of now.entries()) {
    const isSame = f.contact && current?.since === f.contact.since;
    if (current && !isSame && current.why && !current.hasActed && !f.acts.length) found.push({ s: current.s, text: `${TOUCH_NAMES[current.touch]} nhưng bị bỏ: ${current.why}` });
    if (!f.contact) current = null;
    else if (!isSame) current = { since: f.contact.since, s: f.s, touch: f.contact.touch, why: null, hasActed: false };
    if (!current) continue;
    if (f.contact.touch !== 'both' && f.contact.stage === 'done' && now[i - 1]?.contact?.stage !== 'done' && !f.acts.length) current.why ??= whyDropped(f, f.touch);
    current.hasActed ||= f.acts.length > 0;
    current.touch = f.contact.touch;
  }
  return found;
}

/** Những lần ngón đã tới sát ngón cái mà engine không nhận là chạm. */
function missedTouches(now) {
  const hands = now.map(readHand);
  return closingsOf(hands)
    .filter(({ to, depth }) => depth <= TOUCHING && isControlling(now[to]) && now.slice(Math.max(0, to - 5), to + 6).every((f) => f.touch === null))
    .map(({ to, kind, depth }) => ({ s: now[to].s, text: `ngón ${['trỏ', 'giữa'][kind]} tới sát ngón cái (cách ${depth.toFixed(2)}, duỗi ${hands[to].reaches[kind].toFixed(2)}) mà không nhận` }));
}

function troubles(list) {
  const found = [];
  const add = (f, text) => found.push({ s: f.s, text });
  let gone = null;
  list.forEach((f, i) => {
    const previous = list[i - 1];
    if (!isControlling(f)) { gone = null; return; }
    if (isFrozen(f) && !isFrozen(previous)) {
      const next = list.findIndex((x, n) => n > i && !isFrozen(x));
      add(f, `đứng hình ${((list.at(next < 0 ? -1 : next - 1).s - (previous ?? f).s) / 1000).toFixed(1)} giây`);
    } else if (!isFrozen(f) && f.latencyMs > SLOW_MS) add(f, `xử lý chậm ${f.latencyMs} ms`);
    if (previous?.cursor && f.cursor && f.phase === 'move' && previous.phase === 'move') {
      const jump = Math.hypot(f.cursor.x - previous.cursor.x, f.cursor.y - previous.cursor.y);
      if (jump > JUMP_PX) add(f, `con trỏ nhảy ${jump.toFixed(0)} px trong một khung hình`);
    }
    if (f.hands.length === 0) gone ??= previous ?? f;
    else if (gone) {
      if (f.s - gone.s < DROPOUT_MS && f.s - gone.s > 120) add(f, `mất dấu tay ${f.s - gone.s} ms rồi thấy lại`);
      gone = null;
    }
  });
  return found;
}

/** Mỗi lần có vòng mở ra lúc ghi thì đã lấy những gì. Vòng chế độ thì lấy chế độ xong là sang ngay vòng việc của nó. */
function wheelUses(list) {
  return list.flatMap((f, i) => {
    if (f.lit === undefined || list[i - 1]?.lit !== undefined) return [];
    const title = f.ring === 'modes' ? 'vòng chế độ' : 'vòng chọn nhanh';
    const end = list.findIndex((x, n) => n > i && x.lit === undefined);
    if (end < 0) return [{ s: f.s, text: `${title} mở tới hết bản ghi` }];
    const nameOf = ({ ring, slot }) => f.habits.rings[ring][slot] ?? `ô ${slot}`;
    // Trước khi có vòng chế độ thì bản ghi chỉ giữ số ô.
    const picks = list.slice(i, end + 1).flatMap(({ picked }) => (picked === undefined ? [] : [typeof picked === 'number' ? { ring: 'quick', slot: picked } : picked]));
    const { ring = 'quick', lit } = list[end - 1];
    const left = picks.at(-1)?.ring === ring ? [] : [lit === null ? 'thôi, chưa ô nào sáng' : `thôi, ${nameOf({ ring, slot: lit })} đang sáng`];
    const how = [...new Set(picks.map(nameOf)).values().map((name) => `lấy ${name}`), ...left].join(', rồi ');
    return [{ s: f.s, until: list[end].s, text: `${title} mở ${((list[end].s - f.s) / 1000).toFixed(1)} giây: ${how}` }];
  });
}

const actEvents = (list) => list.flatMap((f) => f.acts.map((act) => ({ s: f.s, text: NAMES[act] ?? act })));
const countText = (texts) => [...Map.groupBy(texts, (t) => t)].sort((a, b) => b[1].length - a[1].length).map(([text, all]) => `${text} ×${all.length}`).join(', ') || 'không có';

/** Lúc bấm "Vừa bị sai" mà điều khiển đã tắt thì lỗi nằm trước lúc tắt, không phải ngay trước lúc bấm. */
function lastControlled(list, s) {
  const f = list.findLast((x) => x.s <= s && isControlling(x));
  return f && s - f.s > DROPOUT_MS ? f.s : s;
}

function compare(recorded, now) {
  const text = (f) => f.acts.map((a) => NAMES[a] ?? a).join(' + ');
  const changed = recorded.flatMap((f, i) => (text(f) === text(now[i]) ? [] : [i]));
  if (changed.length === 0) return 'Engine hiện tại cho đúng kết quả như lúc ghi.';
  const [i] = changed;
  return `Engine hiện tại khác lúc ghi ở ${changed.length} khung hình, đầu tiên lúc ${clock(recorded[i].s)}: lúc ghi [${text(recorded[i])}], bây giờ [${text(now[i])}].`;
}

function printMoments(moments) {
  const kinds = Map.groupBy(moments, (m) => m.text.replace(/[\d.]+/g, 'N'));
  if (moments.length > 0) console.log(`Chỗ đáng ngờ: ${moments.length}`);
  for (const [, all] of [...kinds].sort((a, b) => b[1].length - a[1].length)) console.log(`   ×${all.length}  ${all[0].text}  (${all.slice(0, 5).map((m) => clock(m.s)).join(', ')}${all.length > 5 ? '…' : ''})`);
}

function printMark(s, list, events) {
  const at = lastControlled(list, s);
  console.log(`Bạn đánh dấu sai lúc ${clock(s)}${at === s ? '' : `, khi điều khiển đã tắt; tắt lúc ${clock(at)}`}. Trước đó:`);
  // Vòng mở lâu thì tính theo lúc nó đóng: chỗ sai thường là lúc lấy ô.
  const endOf = (m) => m.until ?? m.s;
  const before = events.filter((m) => endOf(m) <= at && at - endOf(m) <= MARK_LOOKBACK_MS).sort((a, b) => endOf(a) - endOf(b)).slice(-MAX_LISTED);
  for (const m of before) console.log(`   ${clock(m.s)}  ${m.text}`);
  if (before.length === 0) console.log('   không có thao tác nào, có thể app đã bỏ lỡ cử chỉ của bạn');
}

async function report(file) {
  const entries = await readEntries(file);
  const list = withActs(framesOf(entries));
  console.log(`\n── ${file}`);
  if (list.length === 0) return console.log('Chưa có khung hình nào: camera chưa được bật trong lần chạy này.');
  const now = replay(list);
  const live = list.filter((f) => isControlling(f) && f.hands.length > 0);
  // Vắng tay thì app cố ý dò thưa, nên nhịp chỉ tính lúc đang thấy tay.
  const gaps = list.slice(1).flatMap((f, i) => (f.hands.length > 0 && list[i].hands.length > 0 ? [f.t - list[i].t] : [])).filter((d) => d > 0 && d < BREAK_MS);
  const { camera } = list.at(-1);
  console.log(`Camera ${camera?.width}×${camera?.height}, ${list.length} khung hình trong ${clock(list.at(-1).s - list[0].s)}, thấy tay ${share(list.filter((f) => f.hands.length > 0), list)}`);
  console.log(`Nhịp ${gaps.length > 0 ? (1000 / percentile(gaps, 0.5)).toFixed(0) : '?'} fps, nhận diện ${percentile(list.map((f) => f.inferenceMs), 0.5)} ms (p95 ${percentile(list.map((f) => f.inferenceMs), 0.95)}), từ camera tới lệnh ${percentile(list.map((f) => f.latencyMs), 0.5)} ms (p95 ${percentile(list.map((f) => f.latencyMs), 0.95)})`);
  console.log(`Con trỏ đi theo tay ${share(live.filter((f) => f.phase === 'move' || f.phase === 'dragging'), live)} thời gian thấy tay`);
  console.log(`Việc đã làm: ${countText(actEvents(list).map((a) => a.text))}`);
  const wheels = wheelUses(list);
  for (const { s, text } of wheels) console.log(`   ${clock(s)}  ${text}`);
  const moments = [...troubles(list), ...droppedTouches(now), ...missedTouches(now)];
  printMoments(moments);
  for (const mark of entries.filter((e) => e.type === 'mark')) printMark(mark.at - entries[0].at, list, [...actEvents(list), ...wheels, ...moments]);
  return console.log(compare(list, now));
}

const folder = join(HERE, 'recordings');
const files = process.argv.length > 2 ? process.argv.slice(2) : readdirSync(folder).filter((f) => f.endsWith('.jsonl.gz')).sort().slice(-1).map((f) => join(folder, f));
for (const file of files) await report(file);
process.exit(0);
