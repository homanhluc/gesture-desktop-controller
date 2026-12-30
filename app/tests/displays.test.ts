import type { Display as ElectronDisplay } from 'electron';
import { describe, expect, it, vi } from 'vitest';
import type { X11Monitor } from '../src/engines/device/x11';
import { layout } from './displays';

vi.mock('electron', () => ({ screen: {} }));
const { fromX11, isUnplugged } = await import('../src/main/displays');

const monitor = (name: string, x: number, y: number, width: number, height: number, isPrimary = false) => ({ name, x, y, width, height, isPrimary }) as X11Monitor;
const electron = (id: number, x: number, y: number, width: number, height: number, scaleFactor = 1) =>
  ({ id, bounds: { x: x / scaleFactor, y: y / scaleFactor, width: width / scaleFactor, height: height / scaleFactor }, nativeOrigin: { x, y }, scaleFactor, rotation: 0 }) as ElectronDisplay;

describe('[C1] ghép màn hình của XRandR với Electron', () => {
  const monitors = [monitor('eDP-1', 0, 1634, 1920, 1200, true), monitor('HDMI-1', 0, 554, 1920, 1080), monitor('DP-1', 1920, 0, 1080, 1920)];

  it('ghép theo vị trí thật dù hai bên liệt kê khác thứ tự', () => {
    const found = fromX11(monitors, [electron(3, 1920, 0, 1080, 1920), electron(1, 0, 1634, 1920, 1200), electron(2, 0, 554, 1920, 1080)], 1);
    expect(found.map((d) => [d.name, d.bounds.x, d.bounds.y])).toEqual([['eDP-1', 0, 1634], ['HDMI-1', 0, 554], ['DP-1', 1920, 0]]);
  });

  it('màn mà Electron chưa thấy thì tính vị trí từ XRandR, không mượn chỗ của màn khác', () => {
    const found = fromX11(monitors, [electron(1, 0, 1634, 1920, 1200)], 1);
    expect(found.map((d) => d.bounds)).toEqual(monitors.map(({ x, y, width, height }) => ({ x, y, width, height })));
  });
});

describe('[C6] rút màn đang chọn', () => {
  const both = layout('A 1920x1080+0+0 primary', 'B 1920x1080+1920+0');
  const onlyA = layout('A 1920x1080+0+0 primary');

  it('chỉ báo khi đúng màn đã chọn biến mất', () => {
    expect(isUnplugged('B', both, onlyA)).toBe(true);
    expect(isUnplugged('A', both, onlyA)).toBe(false);
    expect(isUnplugged(null, both, onlyA)).toBe(false);
    // Đã rút từ trước thì không báo lại.
    expect(isUnplugged('B', onlyA, onlyA)).toBe(false);
    expect(isUnplugged('B', onlyA, both)).toBe(false);
  });
});
