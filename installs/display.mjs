import { spawnSync } from 'node:child_process';

const NAMES = ['DISPLAY', 'XAUTHORITY', 'WAYLAND_DISPLAY'];
const GNOME_COOKIE = /\/\.mutter-Xwaylandauth\./;
const readSystemd = () => spawnSync('systemctl', ['--user', 'show-environment'], { encoding: 'utf8' }).stdout ?? '';

/**
 * GNOME khởi động lại là đổi mã vào màn hình, còn terminal mở từ trước (tmux, IDE) vẫn giữ mã cũ nên app chết ngay với "Invalid MIT-MAGIC-COOKIE-1".
 * systemd của người dùng luôn biết mã của phiên đang chạy. Chỉ thay khi cả hai đều là mã của GNOME, để không đụng tới SSH hay desktop ảo.
 */
export function liveDisplay(env = process.env, read = readSystemd) {
  if (!GNOME_COOKIE.test(env.XAUTHORITY ?? '')) return env;
  const live = Object.fromEntries(read().split('\n').map((line) => line.split(/=(.*)/s).slice(0, 2)).filter(([name]) => NAMES.includes(name)));
  return GNOME_COOKIE.test(live.XAUTHORITY ?? '') ? { ...env, ...live } : env;
}
