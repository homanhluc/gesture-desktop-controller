// Vòng chọn nhanh trên bản ghi thật. Hai bảng:
//   1. chữ V giữ lâu thì tay trôi bao xa: `WHEEL_HOLD` trong shared/gestures.ts
//   2. mỗi lần vòng mở: thế tay đủ hình bao lâu mới mở, mở bao lâu, ô đang sáng đổi mấy lần, nháy mấy lần (đổi lại trong 200 ms), lấy ô nào, gửi gì, và một giây sau khi đóng thì con trỏ đã trôi bao xa (`HOMING` trong stick.ts): `LIT` trong engines/action/wheel.ts và `FILTER`, `FOLD` trong engines/pointer/stick.ts
//   [GDC_SRC=<bản sao app/src>] node tooling/research/cues/wheel.mjs [lấy từ bản ghi nào trở đi, theo đầu tên file]
import { join } from 'node:path';
import { loadModule, mainOf, readRecordings } from '../../score/replay.mjs';

const src = process.env.GDC_SRC ?? join(import.meta.dirname, '../../../app/src');
const [{ initialSession, stepSession }, { unpackHand }, { bind }, { defaultConfig }, { palmsBetween }, { WHEEL_HOLD }] = await Promise.all(
  ['engines/session.ts', 'shared/recording.ts', 'main/signs.ts', 'shared/config.ts', 'shared/geometry.ts', 'shared/gestures.ts'].map((path) => loadModule(src, path)));
const bound = bind(defaultConfig(), 'linux');

const HOLD_MS = WHEEL_HOLD.raised;
/** Engine chờ thế tay đủ hình chừng này mới coi là đang giơ (`POSED_MS`). */
const POSED_MS = 100;
const RADII = [0.12, 0.18, 0.25, 0.35, 0.5, 9];
/** Ô sáng chưa được chừng này đã đổi sang ô khác là nháy. */
const FLICKER_MS = 200;
const AFTER_MS = 1000;

const [signs, uses] = [[], []];
/** Giữ yên trong bán kính `radius` thì bao lâu sau khi giơ mới đủ HOLD_MS. */
function readyAfter(path, radius) {
  let from = path[0];
  for (const p of path) {
    if (palmsBetween(from.center, p.center, p.palm) > radius) from = p;
    if (p.t - from.t >= HOLD_MS) return Math.round(p.t - path[0].t);
  }
  return '-';
}

for (const { name, frames } of await readRecordings(join(import.meta.dirname, '../../recordings'), unpackHand, process.argv[2])) {
  let [state, sign, use, closed, posedAt] = [initialSession(), null, null, null, null];
  for (const f of frames) {
    const { state: next, commands, view } = stepSession(state, f.hands, f.t, { config: { hand: f.side, speed: 1, displayId: mainOf(f.displays), range: f.range }, displays: f.displays, aspect: f.aspect, head: f.head, isPaused: f.mode === 'paused', ...bound });
    state = next;
    const { hand, lastSeen, victory, four } = state.gesture;
    posedAt = victory.isOn || four.isOn ? (posedAt ?? f.t - POSED_MS) : null;
    const at = `${name.slice(5)} ${f.s.toFixed(1)}s`;
    if (view.wheel && !use) uses.push(use = { at, from: f.t, waited: f.t - (posedAt ?? f.t), lasted: 0, lit: null, litAt: -Infinity, turns: 0, flickers: 0, picked: [] });
    if (use && view.wheel && view.wheel.lit !== use.lit) Object.assign(use, { lit: view.wheel.lit, litAt: f.t, turns: use.turns + 1, flickers: use.flickers + (f.t - use.litAt < FLICKER_MS ? 1 : 0) });
    if (use && view.picked) use.picked.push(`${view.picked.ring} ô ${view.picked.slot} (${commands.filter((c) => c.type !== 'move').map((c) => c.keys?.join('+') ?? c.type).join(' ') || 'mở vòng tiếp'})`);
    if (use) use.lasted = f.t - use.from;
    if (use && !view.wheel) { closed = { ...state.cursor.position, t: f.t, use }; use = null; }
    if (closed && (view.touch || view.wheel)) closed = null;
    if (closed && f.t - closed.t >= AFTER_MS) { closed.use.drift = Math.round(Math.hypot(state.cursor.position.x - closed.x, state.cursor.position.y - closed.y)); closed = null; }
    if (!hand || lastSeen !== f.t) { sign = null; continue; }
    const now = { t: f.t, center: hand.center, palm: hand.palm };
    if (!victory.isOn) sign = null;
    else if (sign) sign.path.push(now);
    else signs.push(sign = { at, path: [now] });
  }
}

console.log(`1. Chữ V giơ từ ${HOLD_MS} ms, và sau bao nhiêu ms thì vòng mở nếu tay được xê trong bán kính (lòng bàn tay)\n${'lúc'.padEnd(24)}${'dài'.padStart(7)}${RADII.map((r) => String(r).padStart(7)).join('')}`);
for (const { at, path } of signs.filter(({ path: p }) => p.at(-1).t - p[0].t >= HOLD_MS)) console.log(`${at.padEnd(24)}${(path.at(-1).t - path[0].t).toFixed(0).padStart(7)}${RADII.map((r) => String(readyAfter(path, r)).padStart(7)).join('')}`);
console.log('\n2. Mỗi lần vòng mở');
for (const u of uses) console.log(`${u.at.padEnd(24)}mở sau ${String(Math.round(u.waited)).padStart(4)} ms,${(u.lasted / 1000).toFixed(1).padStart(5)} giây, đổi ô ${String(u.turns).padStart(2)} lần, nháy ${u.flickers}; ${u.picked.join('; ') || 'thôi'}${u.drift === undefined ? '' : `; trôi ${u.drift} px`}`);
const sum = (key) => uses.reduce((total, u) => total + u[key], 0);
console.log(`${uses.length} lần mở: đổi ô ${sum('turns')} lần, nháy ${sum('flickers')}`);
process.exit(0);
