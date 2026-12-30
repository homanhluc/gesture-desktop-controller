import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { consent, pointer, sleep, until } from './desk.mjs';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const relayout = (spec) => spawnSync(join(dirname(fileURLToPath(import.meta.url)), '../rigs/x11-layout.sh'), [spec], { stdio: 'inherit' });
const clicks = (target) => target.of('press', 'release').map((e) => `${e.type}${e.button}`).join(' ');
const inside = (e, r) => e.x >= r.x && e.y >= r.y && e.x <= r.x + r.width && e.y <= r.y + r.height;
const start = async (desk) => {
  const isStarted = desk.control('start');
  isStarted.catch(() => undefined);
  await consent();
  await isStarted;
  return until(async () => (await desk.state()).camera.status === 'running');
};
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

export const CASES = [
  {
    name: 'basics', title: '[A1][B1][B2][B4][B5] trỏ, click, kéo thả, chạm hai ngón, cuộn hai ngón bằng tay qua camera', video: 'basics',
    async run({ desk, target, check }) {
      check('camera chạy', await start(desk));
      await sleep(13500);
      const [press, release, dragPress, dragRelease] = target.of('press', 'release');
      check('đúng bốn cú: click, kéo thả, chuột phải', clicks(target) === 'press1 release1 press1 release1 press3 release3', clicks(target));
      check('có di chuyển thật', target.of('motion').length > 20, `${target.of('motion').length} sự kiện`);
      check('click không lệch khi nhả', press && distance(press, release) < 3, press && `${distance(press, release).toFixed(1)} px`);
      check('kéo đi xa rồi thả', dragPress && distance(dragPress, dragRelease) > 100, dragPress && `${distance(dragPress, dragRelease).toFixed(0)} px`);
      const scrolled = target.of('scroll').reduce((s, e) => s + e.dy, 0);
      check('cuộn xuống', scrolled >= 1, `${scrolled.toFixed(1)} nấc`);
      const { metrics } = (await desk.lives()).at(-1);
      check('nhịp khung hình 20–30 fps', metrics.fps >= 20, `${metrics.fps.toFixed(1)} fps, suy luận ${metrics.inferenceMs.toFixed(0)} ms, trễ xử lý p95 ${metrics.latencyP95.toFixed(0)} ms`);
    },
  },
  {
    name: 'ring', title: '[U2] vòng ngắm đi cùng con trỏ thật, không chặn cú bấm, và biến mất khi dừng', video: 'basics',
    async run({ desk, target, check }) {
      await start(desk);
      const gaps = [];
      const until14s = Date.now() + 14000;
      while (Date.now() < until14s) {
        const ring = (await desk.overlays()).find((w) => w.width === w.height);
        if (ring && ['move', 'dragging'].includes((await desk.lives()).at(-1)?.phase)) gaps.push(distance({ x: ring.x + ring.width / 2, y: ring.y + ring.height / 2 }, pointer()));
        await sleep(50);
      }
      check('tâm vòng nằm ở con trỏ thật', gaps.length > 20 && median(gaps) <= 3, `lệch trung vị ${median(gaps)?.toFixed(1)} px trên ${gaps.length} lần đo`);
      check('cú bấm xuyên qua vòng tới ứng dụng', clicks(target) === 'press1 release1 press1 release1 press3 release3', clicks(target));
      await desk.control('stop');
      check('dừng thì không còn lớp phủ nào', await until(async () => (await desk.overlays()).length === 0, 1500), JSON.stringify(await desk.overlays()));
    },
  },
  {
    name: 'screens', title: '[C4] vuốt phải sang màn dọc bên phải, trỏ ở đó, vuốt trái quay về', video: 'screens',
    async run({ desk, target, check }) {
      await start(desk);
      const [laptop, , portrait] = (await desk.state()).displays.map((d) => d.pixels);
      const targetOf = async () => (await desk.state()).targetId;
      check('đang điều khiển màn laptop', await desk.phase('move'));
      const first = await targetOf();
      const second = await until(async () => { const id = await targetOf(); return id && id !== first ? id : null; }, 12000);
      const switchedAt = Date.now();
      check('vuốt phải thì đổi màn', second, `${first} → ${second}`);
      await sleep(1800);
      const inPortrait = target.of('motion').filter((e) => e.at > switchedAt + 200);
      check('con trỏ thật nằm trong màn dọc', inPortrait.length > 5 && inPortrait.every((e) => inside(e, portrait)), `${inPortrait.length} sự kiện, cuối ở ${JSON.stringify(inPortrait.at(-1) && [inPortrait.at(-1).x, inPortrait.at(-1).y])}`);
      check('vuốt trái thì quay về', await until(async () => (await targetOf()) === first, 8000));
      const backAt = Date.now();
      await sleep(1500);
      const back = target.of('motion').filter((e) => e.at > backAt + 200);
      check('con trỏ thật lại nằm trong màn laptop', back.length > 0 && back.every((e) => inside(e, laptop)), `${back.length} sự kiện`);
      check('không bấm gì ngoài ý muốn', clicks(target) === '', clicks(target));
    },
  },
  {
    name: 'pause', title: '[B6][S7] xoè tay giữ yên để tạm dừng và tiếp tục; lúc dừng không thao tác nào lọt ra', video: 'pause',
    async run({ desk, target, check }) {
      await start(desk);
      const mode = async (wanted) => until(async () => (await desk.state()).mode === wanted, 12000);
      check('tạm dừng', await mode('paused'));
      target.clear();
      await sleep(1500);
      check('chỉ và chụm khi đang dừng: chuột thật không nhúc nhích', target.of('motion', 'press', 'release', 'scroll').length === 0, `${target.of('motion').length} di chuyển, bấm: ${clicks(target) || 'không'}`);
      check('làm lại thì tiếp tục', await mode('on'));
      check('di chuột lại được', await until(() => target.of('motion').length > 0, 4000));
    },
  },
  {
    name: 'loseHand', title: '[S1] đang kéo mà tay biến mất thì nhả chuột', video: 'loseHand',
    async run({ desk, target, check }) {
      await start(desk);
      check('đang kéo', await desk.phase('dragging'));
      check('đã nhả', await until(() => target.of('release').length === 1, 4000));
      await sleep(1000);
      check('không nhấn lại', clicks(target) === 'press1 release1', clicks(target));
    },
  },
  {
    name: 'emergency', title: '[S7] dừng khẩn cấp khi đang kéo: nhả chuột và tắt camera', video: 'holdDrag',
    async run({ desk, target, check }) {
      await start(desk);
      check('đang kéo', await desk.phase('dragging'));
      const before = Date.now();
      await desk.control('emergencyStop');
      const release = await until(() => target.of('release')[0], 2000);
      check('nhả ngay', release && release.at - before < 100, release && `${release.at - before} ms`);
      const state = await until(async () => { const s = await desk.state(); return s.camera.status === 'off' ? s : null; }, 3000);
      check('camera tắt, chế độ off', state?.mode === 'off');
      await sleep(1500);
      check('không còn thao tác nào', clicks(target) === 'press1 release1', clicks(target));
    },
  },
  {
    name: 'crash', title: '[S3] app bị giết khi đang kéo: chuột vẫn được nhả', video: 'holdDrag',
    async run({ desk, target, check }) {
      await start(desk);
      check('đang kéo', await desk.phase('dragging'));
      const before = Date.now();
      process.kill(desk.pid, 'SIGKILL');
      const release = await until(() => target.of('release')[0], 3000);
      check('nhả sau khi app chết', release, release && `${release.at - before} ms`);
    },
  },
  {
    name: 'cameraLoss', title: '[S2] mất camera khi đang kéo: nhả, báo trạng thái, tự nối lại, không nhấn lại', video: 'holdDrag',
    async run({ desk, target, check }) {
      const engine = await (async () => { await desk.control('start'); return desk.page('engine'); })();
      await engine.evaluate(() => {
        const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        window.unplugged = false;
        navigator.mediaDevices.getUserMedia = async (c) => {
          if (window.unplugged) throw new DOMException('không có thiết bị', 'NotFoundError');
          const stream = await open(c);
          window.track = stream.getVideoTracks()[0];
          return stream;
        };
      });
      await desk.control('stop');
      await start(desk);
      check('đang kéo', await desk.phase('dragging'));
      await engine.evaluate(() => { window.unplugged = true; window.track.stop(); });
      check('nhả khi mất camera', await until(() => target.of('release').length === 1, 1000));
      check('báo mất camera', await until(async () => (await desk.state()).status === 'cameraDisconnected', 3000));
      await engine.evaluate(() => { window.unplugged = false; });
      check('tự nối lại', await until(async () => (await desk.state()).camera.status === 'running', 5000));
      check('có báo đã nối lại', (await desk.state()).notices.some((n) => n.code === 'cameraRecovered'));
      const pressed = target.of('press').length;
      check('không tự nhấn lại ngay khi có hình', pressed === 1, `${pressed} lần nhấn`);
    },
  },
  {
    name: 'hotplug', rig: 'x11', title: '[C6] rút màn khi đang kéo: nhả chuột, cập nhật bố cục, không gửi toạ độ cũ', video: 'holdDrag',
    async run({ desk, target, check }) {
      await start(desk);
      check('đang kéo', await desk.phase('dragging'));
      const before = await desk.state();
      relayout('1920x1200+0+0');
      check('nhả chuột', await until(() => target.of('release').length === 1, 2000));
      const after = await until(async () => { const s = await desk.state(); return s.displays.length === 1 ? s : null; }, 4000);
      check('app thấy bố cục mới', after, after && `${before.displays.length} → ${after.displays.length} màn`);
      check('có thông báo đổi màn hình', after?.notices.some((n) => n.code === 'displaysChanged'));
      target.clear();
      relayout('1920x1080+0+0 1920x1080+1920+0 1080x1920+3840+0');
      const three = await until(async () => { const s = await desk.state(); return s.displays.length === 3 ? s : null; }, 4000);
      check('cắm lại và đổi vị trí khi đang chạy', three && three.displays[2].pixels.x === 3840, three && three.layout);
      await sleep(1000);
      check('không nhấn lại', target.of('press').length === 0);
      const box = { x: 0, y: 0, width: 4920, height: 1920 };
      check('mọi toạ độ nằm trong desktop mới', target.of('motion').every((e) => inside(e, box)));
      relayout(process.env.GDC_LAYOUT ?? '1920x1200+0+1634 1920x1080+0+554 1080x1920+1920+0');
    },
  },
];
