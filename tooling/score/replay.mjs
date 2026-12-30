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
/** Từ bản cấu hình này hiệu chỉnh tính theo lòng bàn tay. Trước đó tính theo từng màn hình, engine bây giờ không đọc được. */
const PALM_RANGE_VERSION = 3;

/** Nạp một file TypeScript của app. `src` là app/src của bản cần chạy; bản lưu ở chỗ khác vẫn dùng thư viện của app/. */
export const loadModule = async (src, path) => (await runnerImport(join(src, path), { configFile: false, logLevel: 'error', resolve: { alias: { zod: join(LIBRARIES, 'zod/index.js') } } })).module;

export async function loadEngine(src, point) {
  // Trước khi tách thành 5 engine, cùng những hàm này nằm trong core/.
  const session = existsSync(join(src, 'engines')) ? 'engines/session.ts' : 'core/session.ts';
  const [{ initialSession, stepSession }, { createProfiles }, { unpackHand }] = await Promise.all([session, 'shared/defaults.ts', 'shared/recording.ts'].map((path) => loadModule(src, path)));
  const profile = createProfiles()[0];
  return { initialSession, stepSession, unpackHand, profile: point ? { ...profile, pointer: { ...profile.pointer, point } } : profile };
}

/**
 * Chạy một đoạn với bộ thao tác mặc định, theo kiểu ngón `fingers`: 'touch' là chạm ngón cái, 'flick' là búng ngón ra.
 * Chỉ đếm chứ không áp dụng tạm dừng: dừng lệch nhau một lần là lệch mọi thứ sau đó.
 */
export function play({ initialSession, stepSession, profile }, frames, fingers = 'touch') {
  let state = initialSession();
  const styled = { ...profile, fingers };
  return frames.map(({ t, hands, aspect, displays, side, calibrations }) => {
    const { state: next, commands, view, isPauseToggled, times } = stepSession(state, hands, t, {
      profile: styled, displays, calibrations, displaySensitivity: {}, hand: side, cameraId: '', aspect, isPaused: false, now: () => performance.now(),
    });
    state = next;
    return { t, commands, view, isPauseToggled, times, cursor: next.cursor.position };
  });
}

export async function readEntries(file) {
  const entries = [];
  // App bị tắt đột ngột thì file cụt đuôi: vẫn đọc được phần đã ghi.
  for await (const line of createInterface({ input: createReadStream(file).pipe(createGunzip({ finishFlush: constants.Z_SYNC_FLUSH })) })) {
    try { entries.push(JSON.parse(line)); } catch { break; }
  }
  return entries;
}

/**
 * Lấy từ cấu hình lúc ghi những gì thuộc về bàn tay: tay nào, tầm tay đã đo, kiểu ngón. Còn lại dùng mặc định của bản đang chấm,
 * vì đổi mặc định cũng là một thay đổi cần chấm. Cấu hình ghi trước khi có kiểu búng thì tay đang chạm ngón cái.
 */
const habitsOf = ({ version, hand, calibrations, profiles, profileId }) => ({
  version, side: hand, calibrations: version >= PALM_RANGE_VERSION ? calibrations : [], fingers: profiles.find((p) => p.id === profileId)?.fingers ?? 'touch',
});

/** Cắt một lần ghi thành những đoạn liền nhau; bỏ lúc hiệu chỉnh vì khi đó tay không điều khiển gì. */
function runsOf(name, entries, unpackHand) {
  const runs = [];
  let [mode, displays, habits, last] = ['off', [], null, null];
  for (const e of entries) {
    if (e.type === 'start' || e.type === 'config') habits = habitsOf(e.config);
    if (e.type === 'start' || e.type === 'displays') displays = e.displays;
    if (e.type === 'mode') mode = e.mode;
    if (e.type !== 'frame' || mode === 'calibrating') continue;
    const { version, fingers, side, calibrations } = habits;
    if (last === null || e.t <= last || e.t - last > BREAK_MS || fingers !== runs.at(-1).fingers) runs.push({ name, version, fingers, frames: [] });
    last = e.t;
    runs.at(-1).frames.push({ t: e.t, hands: e.hands.map(unpackHand), aspect: e.aspect, displays, side, calibrations, inferenceMs: e.inferenceMs });
  }
  return runs;
}

export async function readRecordings(folder, unpackHand) {
  if (!existsSync(folder)) return [];
  const files = readdirSync(folder).filter((f) => f.endsWith('.jsonl.gz')).sort();
  return (await Promise.all(files.map(async (f) => runsOf(f.slice(0, 19), await readEntries(join(folder, f)), unpackHand)))).flat();
}

const mix = (a, b, k) => a.map((p, i) => ({ x: p.x + (b[i].x - p.x) * k, y: p.y + (b[i].y - p.y) * k, z: p.z + (b[i].z - p.z) * k }));
const between = (a, b, k) => ({ ...(k < 0.5 ? a : b), landmarks: mix(a.landmarks, b.landmarks, k), world: mix(a.world, b.world, k) });
const frameOf = (t, hand) => ({ t, hands: [hand], aspect: ASPECT, displays: DISPLAYS, side: 'any', calibrations: [] });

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

/** Tay ảo làm từng ngón, cả kiểu chạm lẫn kiểu búng, quay qua MediaPipe thật ở nhiều góc tay (xem virtual-hand/touches.mjs). */
export const readActs = (unpackHand) => scenes().flatMap(({ fingers, finger, view, actsAt, frames }) => {
  const hands = frames.map((f) => ({ t: f.t, hand: unpackHand(f.hand) }));
  return SLOWER.flatMap((slower) => RATES.map((rate) => ({ fingers, finger, view, slower, rate, actsAt: actsAt * slower, frames: retime(hands, slower, rate) })));
});

/** Bàn tay ảo ở thế nghỉ của một kiểu ngón, để dời đi theo ý muốn: khung hình cuối trước khi ngón làm việc. */
export function restingHand(unpackHand, fingers) {
  const { frames, startsAt } = scenes().find((s) => s.fingers === fingers);
  return unpackHand(frames.findLast((f) => f.t <= startsAt).hand);
}

/** Dời nguyên bàn tay theo `path(t)`, tính bằng lòng bàn tay; sang phải của người dùng và xuống dưới là dương. */
export const glide = (hand, palm, path, ms) => Array.from({ length: Math.ceil((ms * RATES[0]) / 1000) }, (_, n) => {
  const t = (n * 1000) / RATES[0];
  const { x, y } = path(t);
  return frameOf(t, { ...hand, landmarks: hand.landmarks.map((p) => ({ x: p.x - (x * palm) / ASPECT, y: p.y + y * palm, z: p.z })) });
});
