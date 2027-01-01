// Nạp một bản engine và chạy nó trên những chuỗi khung hình có sẵn. Không cần camera, không gửi gì ra hệ điều hành.
import { createReadStream, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { constants, createGunzip, gunzipSync } from 'node:zlib';
import { runnerImport } from '../../app/node_modules/vite/dist/node/index.js';

const LIBRARIES = join(import.meta.dirname, '../../app/node_modules');
/** Đồng hồ khung hình chạy lại từ đầu, hoặc ngắt lâu hơn mức này, là sang đoạn khác: engine bắt đầu lại từ trạng thái trống. */
const BREAK_MS = 1000;
const ASPECT = 16 / 9;
const SCREEN = { x: 0, y: 0, width: 1920, height: 1080 };
const DISPLAYS = [{ id: '1', name: '1', isPrimary: true, mirrorOf: null, scale: 1, rotation: 0, pixels: SCREEN, bounds: SCREEN }];
/** Tay ảo quay một tốc độ rồi phát chậm lại 1, 2, 4 lần: từ khép vội tới khép thong thả như lúc nằm nghỉ. */
export const SLOWER = [1, 2, 4];
/** Webcam cho 30 khung hình mỗi giây khi đủ sáng, còn khoảng 17 khi thiếu sáng. */
const RATES = [30, 17];
/** Từ bản cấu hình này tầm tay tính theo lòng bàn tay. Trước đó tính theo từng màn hình, engine bây giờ không đọc được. */
const PALM_RANGE_VERSION = 3;

/** Nạp một file TypeScript của app. `src` là app/src của bản cần chạy; bản lưu ở chỗ khác vẫn dùng thư viện của app/. */
export const loadModule = async (src, path) => (await runnerImport(join(src, path), { configFile: false, logLevel: 'error', resolve: { alias: { zod: join(LIBRARIES, 'zod/index.js') } } })).module;

const now = () => performance.now();
/** Chỉ chấm trên màn chính, vì lúc ghi con trỏ không sang được màn khác: tay cứ đẩy thoải mái vào mép. */
export const mainOf = (displays) => (displays.find((d) => d.isPrimary) ?? displays[0])?.id ?? null;
/**
 * Mọi cảnh tay ảo, và gần hết bản ghi tay thật, làm lúc giữ chữ V còn là đóng ứng dụng. Bản engine mở vòng chọn nhanh cũng được chấm theo nghĩa đó,
 * không thì hai bản so với nhau bằng hai bài khác nhau. Vòng chọn nhanh có bài riêng ở tests/wheel.test.ts và research/cues/wheel.mjs.
 */
export async function closingJobs(src) {
  const { NATIVE_JOBS, USUAL_JOBS } = await loadModule(src, 'engines/session.ts');
  if (!NATIVE_JOBS?.quickWheel) return {};
  const { CLOSE_HOLD } = await loadModule(src, 'shared/gestures.ts');
  // `hold` là của bản chỉ có chữ V phải giữ. Bốn ngón thì lúc quay chưa có việc gì.
  return { jobs: { ...USUAL_JOBS, victory: NATIVE_JOBS.closeApp, hold: CLOSE_HOLD, four: [], holds: { victory: CLOSE_HOLD, four: null } } };
}

/** Bản có nhiều chế độ (trước cấu hình bản 6) chạy bằng chế độ mặc định, kiểu chạm ngón cái. */
async function contextOf(src) {
  if (!existsSync(join(src, 'shared/defaults.ts'))) {
    const jobs = await closingJobs(src);
    return ({ side, range, displays, aspect, head, mode }) => ({ config: { hand: side, speed: 1, displayId: mainOf(displays), range }, displays, aspect, head, isPaused: mode === 'paused', now, ...jobs });
  }
  const { createProfiles } = await loadModule(src, 'shared/defaults.ts');
  const profile = { ...createProfiles()[0], fingers: 'touch' };
  return ({ side, range, displays, aspect }) => ({ profile, displays, calibrations: range ? [{ point: 'palm', ...range }] : [], displaySensitivity: {}, hand: side, cameraId: '', aspect, isPaused: false, now });
}

const isScroll = (commands) => commands.some((c) => c.type === 'scroll');
/** Việc của chuột đọc thẳng từ lệnh gửi đi, nên hai bản engine khác hẳn nhau vẫn so được. `other` là mọi thứ ngoài chuột trái, chuột phải, cuộn và phím Win. */
export const actsOf = (commands) => commands.flatMap((c) => {
  if (c.type === 'apps' || c.type === 'close') return [c.type];
  if (c.type !== 'button') return c.type === 'move' || c.type === 'scroll' ? [] : ['other'];
  if (!c.isDown) return [];
  return c.button === 'left' ? [c.clicks > 1 ? 'double' : 'left'] : [c.button];
});

/** `play` chạy một đoạn khung hình từ trạng thái trống, hoặc chạy tiếp từ `after` của một khung hình trước đó, và trả về phản ứng ở từng khung hình. */
export async function loadEngine(src) {
  const [{ initialSession, stepSession }, { unpackHand }, toContext] = await Promise.all([loadModule(src, 'engines/session.ts'), loadModule(src, 'shared/recording.ts'), contextOf(src)]);
  const play = (frames, { from = [initialSession(), false], isKept = false } = {}) => {
    let [state, wasScrolling] = from;
    return frames.map((frame) => {
      const { state: next, commands, view, times } = stepSession(state, frame.hands, frame.t, toContext(frame));
      const isScrolling = view.phase === 'scrolling';
      // Một lần cuộn là nhiều lệnh nhỏ, có thể dừng giữa chừng: chỉ tính lúc bắt đầu.
      const acts = [...actsOf(commands), ...(isScroll(commands) && !wasScrolling ? ['scroll'] : [])];
      [state, wasScrolling] = [next, isScrolling && (wasScrolling || isScroll(commands))];
      return { t: frame.t, commands, acts, phase: view.phase, touch: view.touch, times, cursor: next.cursor.position, ...(isKept && { after: [state, wasScrolling] }) };
    });
  };
  return { play, unpackHand };
}

export async function readEntries(file) {
  const entries = [];
  // App bị tắt đột ngột thì file cụt đuôi: vẫn đọc được phần đã ghi.
  for await (const line of createInterface({ input: createReadStream(file).pipe(createGunzip({ finishFlush: constants.Z_SYNC_FLUSH })) })) {
    try { entries.push(JSON.parse(line)); } catch { break; }
  }
  return entries;
}

/** Lấy từ cấu hình lúc ghi những gì thuộc về bàn tay: tay nào, tầm tay đã đo cho tâm bàn tay. Còn lại dùng mặc định của bản đang chấm. */
export function habitsOf({ version, hand, range, calibrations = [] }) {
  const measured = range ?? (version >= PALM_RANGE_VERSION ? calibrations.find((c) => c.point === 'palm') : null);
  return { side: hand === 'left' ? 'left' : 'right', range: measured ? { right: measured.right, down: measured.down, rest: measured.rest } : null };
}

/** Lúc này tay làm theo app chứ không điều khiển gì. */
const GUIDED = new Set(['calibrating', 'sampling', 'drilling']);

/** Cắt một lần ghi thành những đoạn liền nhau; bỏ lúc làm theo hướng dẫn, trừ khi `drills` thì chỉ lấy lúc ra đề, và mỗi khung hình kèm đề đang ra. `s` là số giây từ đầu file. */
function runsOf(name, entries, unpackHand, drills) {
  const runs = [];
  let [mode, displays, habits, last, cue] = ['off', [], null, null, null];
  for (const e of entries) {
    if (e.type === 'start' || e.type === 'config') habits = habitsOf(e.config);
    if (e.type === 'start' || e.type === 'displays') displays = e.displays;
    if (e.type === 'mode') [mode, cue] = [e.mode, null];
    if (e.type === 'cue') cue = { name: e.cue, t: e.t, ms: e.ms };
    if (e.type !== 'frame' || (drills ? mode !== 'drilling' : GUIDED.has(mode))) continue;
    if (last === null || e.t <= last || e.t - last > BREAK_MS) runs.push({ name, frames: [] });
    last = e.t;
    runs.at(-1).frames.push({ mode, t: e.t, s: (e.at - entries[0].at) / 1000, hands: e.hands.map(unpackHand), aspect: e.aspect, head: e.head, displays, ...habits, ...(drills && { cue }), inferenceMs: e.inferenceMs });
  }
  return runs;
}

export async function readRecordings(folder, unpackHand, since = '', drills = false) {
  if (!existsSync(folder)) return [];
  const files = readdirSync(folder).filter((f) => f.endsWith('.jsonl.gz') && f >= since).sort();
  return (await Promise.all(files.map(async (f) => runsOf(f.slice(0, 19), await readEntries(join(folder, f)), unpackHand, drills)))).flat();
}

const mix = (a, b, k) => a.map((p, i) => ({ x: p.x + (b[i].x - p.x) * k, y: p.y + (b[i].y - p.y) * k, z: p.z + (b[i].z - p.z) * k }));
const between = (a, b, k) => ({ ...(k < 0.5 ? a : b), landmarks: mix(a.landmarks, b.landmarks, k), world: mix(a.world, b.world, k) });
const frameOf = (t, hand) => ({ t, s: t / 1000, hands: [hand], aspect: ASPECT, displays: DISPLAYS, side: hand.side.toLowerCase(), range: null });

/** Phát lại một cảnh chậm hơn `slower` lần ở nhịp `rate` khung hình mỗi giây, nội suy giữa hai khung hình đã quay. */
function retime(frames, slower, rate) {
  const length = Math.floor((frames.at(-1).t * slower * rate) / 1000);
  return Array.from({ length }, (_, n) => {
    const t = (n * 1000) / rate;
    const next = Math.max(1, frames.findIndex((f) => f.t > t / slower));
    const [a, b] = [frames[next - 1], frames[next]];
    return frameOf(t, between(a.hand, b.hand, (t / slower - a.t) / (b.t - a.t)));
  });
}

const scenes = () => JSON.parse(gunzipSync(readFileSync(join(import.meta.dirname, 'touches.json.gz'))));

/** Tay ảo làm từng cú chạm, quay qua MediaPipe thật ở nhiều góc tay (xem virtual-hand/touches.mjs). */
export const readActs = (unpackHand) => scenes().flatMap(({ touch, view, actsAt, frames }) => {
  const hands = frames.map((f) => ({ t: f.t, hand: unpackHand(f.hand) }));
  return SLOWER.flatMap((slower) => RATES.map((rate) => ({ touch, view, slower, rate, actsAt: actsAt * slower, frames: retime(hands, slower, rate) })));
});

/** Cùng cử động đó bằng tay kia: ảnh lật ngang, và cài đặt chọn đúng tay đó. */
export const mirrored = (frame) => ({
  ...frame, side: frame.side === 'left' ? 'right' : 'left',
  hands: frame.hands.map((h) => ({ ...h, side: h.side === 'Left' ? 'Right' : 'Left', landmarks: h.landmarks.map((p) => ({ ...p, x: 1 - p.x })), world: h.world.map((p) => ({ ...p, x: -p.x })) })),
});

/** Bàn tay ảo ở thế dẫn con trỏ (kiếm quyết), để dời đi theo ý muốn. */
export function restingHand(unpackHand) {
  const { frames } = scenes().find((s) => s.touch === 'sword');
  return unpackHand(frames.at(-1).hand);
}

/** Dời nguyên bàn tay theo `path(t)`, tính bằng lòng bàn tay; sang phải của người dùng và xuống dưới là dương. */
export const glide = (hand, palm, path, ms) => Array.from({ length: Math.ceil((ms * RATES[0]) / 1000) }, (_, n) => {
  const t = (n * 1000) / RATES[0];
  const { x, y } = path(t);
  return frameOf(t, { ...hand, landmarks: hand.landmarks.map((p) => ({ x: p.x - (x * palm) / ASPECT, y: p.y + y * palm, z: p.z })) });
});
