// Chạy: node --test installs/
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveDisplay } from './display.mjs';

const OLD = { PATH: '/bin', DISPLAY: ':0', XAUTHORITY: '/run/user/1000/.mutter-Xwaylandauth.OLD' };
const LIVE = 'HOME=/home/a\nDISPLAY=:1\nWAYLAND_DISPLAY=wayland-0\nXAUTHORITY=/run/user/1000/.mutter-Xwaylandauth.NEW\n';

test('terminal giữ mã cũ thì dùng mã của phiên đang chạy, biến khác giữ nguyên', () => {
  assert.deepEqual(liveDisplay(OLD, () => LIVE), { PATH: '/bin', DISPLAY: ':1', WAYLAND_DISPLAY: 'wayland-0', XAUTHORITY: '/run/user/1000/.mutter-Xwaylandauth.NEW' });
});
test('không có systemd, hoặc không phải mã của GNOME, thì để nguyên', () => {
  assert.equal(liveDisplay(OLD, () => ''), OLD);
  const ssh = { DISPLAY: 'localhost:10', XAUTHORITY: '/home/a/.Xauthority' };
  assert.equal(liveDisplay(ssh, () => LIVE), ssh);
});
