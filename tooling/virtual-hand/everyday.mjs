// Tạo lại các thế tay thường ngày mà cử chỉ riêng không được trùng: node tooling/virtual-hand/everyday.mjs
// Chạm áp út và chạm út không ra lệnh gì, nhưng tay thả lỏng thật hay trông như vậy (90 tới 151 lần trong 162 phút) nên cũng phải tránh.
// Lấy từ mẫu bàn tay ảo của bộ test, mỗi thế là trung bình 12 góc nhìn. Không dùng bản ghi tay của người dùng.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { loadModule } from '../score/replay.mjs';

const APP = join(import.meta.dirname, '../../app');
const NAMES = ['point', 'palm', 'ready', 'fist', 'victory', 'four', 'poised', 'thumbUp', 'pinch', 'pinchOpen', 'touchIndex', 'touchMiddle', 'touchRing', 'touchPinky', 'grip'];
const [{ shapeOf, averageShape }, { unpackHand }] = await Promise.all([loadModule(join(APP, 'src'), 'engines/gesture/shape.ts'), loadModule(join(APP, 'src'), 'shared/recording.ts')]);

const hands = JSON.parse(readFileSync(join(APP, 'tests/fixtures/hands.json'), 'utf8')).filter((h) => !h.photo);
const shapes = Object.fromEntries(NAMES.map((name) => [name, hands.filter((h) => h.name === name).map((h) => shapeOf({ world: h.world.map(([x, y, z]) => ({ x, y, z })) }, 'right'))]));
// Thế dẫn con trỏ bằng hai ngón chỉ có trong các cảnh quay riêng.
const scenes = JSON.parse(gunzipSync(readFileSync(join(import.meta.dirname, '../score/touches.json.gz'))));
shapes.sword = scenes.filter((s) => s.touch === 'sword').map((s) => shapeOf(unpackHand(s.frames.at(-1).hand), 'right'));

const rows = Object.entries(shapes).map(([name, all]) => `  "${name}": ${JSON.stringify(averageShape(all).map((v) => Math.round(v * 1e3) / 1e3))}`);
writeFileSync(join(APP, 'src/engines/gesture/everyday.json'), `{\n${rows.join(',\n')}\n}\n`);
console.log(`${rows.length} thế tay`);
