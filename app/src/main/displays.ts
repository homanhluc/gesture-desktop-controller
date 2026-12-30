import { screen, type Display as ElectronDisplay } from 'electron';
import { markMirrors, type Display } from '../engines/pointer';
import type { Rect } from '../shared/geometry';
import { readX11Monitors, type X11Monitor } from '../engines/device';

const INTERNAL_PORT = /^(eDP|LVDS|DSI)/i;
const HOTPLUG_EVENTS = ['display-added', 'display-removed', 'display-metrics-changed'] as const;
/** Sau khi cắm rút, driver còn báo thêm vài lần trong khoảng này; đọc lại cho chắc. */
const SETTLE_MS = 700;

const common = (d: ElectronDisplay, primaryId: number) => ({ bounds: { ...d.bounds }, scale: d.scaleFactor, rotation: d.rotation, isPrimary: d.id === primaryId, mirrorOf: null });

/** Electron trên Linux không cho biết tên cổng và đổi ID sau mỗi lần cắm, nên lấy tên và vị trí từ XRandR. */
export function fromX11(monitors: readonly X11Monitor[], electron: readonly ElectronDisplay[], primaryId: number): Display[] {
  const usualScale = electron.find((d) => d.id === primaryId)?.scaleFactor ?? 1;
  return monitors.map(({ name, isPrimary, ...pixels }) => {
    const match = electron.find((d) => d.nativeOrigin.x === pixels.x && d.nativeOrigin.y === pixels.y);
    // Electron báo chậm hơn XRandR khi vừa cắm màn: tự tính vị trí thay vì mượn chỗ của màn khác.
    const place = match ? common(match, primaryId) : { bounds: scaled(pixels, 1 / usualScale), scale: usualScale, rotation: 0, mirrorOf: null };
    return { ...place, id: name, name, isPrimary, isInternal: INTERNAL_PORT.test(name), pixels };
  });
}

const scaled = ({ x, y, width, height }: Rect, k: number): Rect => ({ x: x * k, y: y * k, width: width * k, height: height * k });

export function readDisplays(os: string): Display[] {
  const all = screen.getAllDisplays();
  const primaryId = screen.getPrimaryDisplay().id;
  if (os === 'linux') {
    const monitors = readX11Monitors();
    if (monitors.length > 0) return markMirrors(fromX11(monitors, all, primaryId));
  }
  return markMirrors(all.map((d, i) => ({
    ...common(d, primaryId), id: String(d.id), name: d.label || `Display ${i + 1}`, isInternal: d.internal,
    // macOS nhận toạ độ input theo point nên không nhân với độ phóng.
    pixels: os === 'win32' ? screen.dipToScreenRect(null, d.bounds) : { ...d.bounds },
  })));
}

/** Màn người dùng đã chọn vừa bị rút. */
export function isUnplugged(wanted: string | null, before: readonly Display[], after: readonly Display[]): boolean {
  const has = (all: readonly Display[]) => all.some((d) => d.id === wanted);
  return has(before) && !has(after);
}

/** Báo ngay khi màn hình đổi, rồi báo thêm một lần khi hệ thống đã ổn định. */
export function watchDisplays(onChange: () => void): void {
  let timer: NodeJS.Timeout | undefined;
  const changed = () => {
    onChange();
    clearTimeout(timer);
    timer = setTimeout(onChange, SETTLE_MS);
  };
  for (const event of HOTPLUG_EVENTS) screen.on(event as 'display-added', changed);
}
