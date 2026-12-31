import { describe, expect, it } from 'vitest';
import { displayAt, layoutSignature, targetOf, usable } from '../src/engines/pointer/topology';
import { LAYOUTS, layout } from './displays';

const real = LAYOUTS['bố cục máy thật']!;

describe('[C1] danh sách màn hình', () => {
  it('màn nhân bản không được tính là vùng riêng', () => {
    const mirrored = layout('A 1920x1080+0+0 primary', 'B 1920x1080+0+0', 'C 1920x1080+1920+0');
    expect(mirrored[1]!.mirrorOf).toBe('A');
    expect(usable(mirrored).map((d) => d.id)).toEqual(['A', 'C']);
  });

  it('chỗ nào thuộc màn nào, và vùng trống giữa các màn không thuộc màn nào', () => {
    expect(displayAt(real, { x: 1919, y: 2833 })?.id).toBe('eDP-1');
    expect(displayAt(real, { x: 1920, y: 100 })?.id).toBe('DP-1');
    expect(displayAt(real, { x: 2500, y: 2500 })).toBeUndefined();
  });

  it('[C6] chữ ký đổi khi vị trí, độ phân giải, scale hoặc hướng xoay đổi', () => {
    const base = layoutSignature(layout('A 1920x1080+0+0 primary', 'B 1920x1080+1920+0'));
    for (const changed of ['B 1920x1080+1920+10', 'B 2560x1440+1920+0', 'B 1920x1080+1920+0 *1.5', 'B 1080x1920+1920+0']) {
      expect(layoutSignature(layout('A 1920x1080+0+0 primary', changed))).not.toBe(base);
    }
    expect(layoutSignature(layout('B 1920x1080+1920+0', 'A 1920x1080+0+0 primary'))).toBe(base);
  });
});

describe('[C3] màn được điều khiển', () => {
  it('là màn đã chọn; chưa chọn hoặc màn đó đã rút thì là màn chính', () => {
    expect(targetOf(real, 'DP-1')?.id).toBe('DP-1');
    expect(targetOf(real, null)?.id).toBe('eDP-1');
    expect(targetOf(real, null, { x: 2000, y: 100 })?.id).toBe('DP-1');
    expect(targetOf(real, null, { x: 2500, y: 2500 })?.id).toBe('eDP-1');
    expect(targetOf(real, 'eDP-1', { x: 2000, y: 100 })?.id).toBe('eDP-1');
    expect(targetOf(real, 'đã rút')?.id).toBe('eDP-1');
  });

  it('chọn đúng màn nhân bản thì về màn chính; không màn nào là chính thì lấy màn đầu', () => {
    expect(targetOf(layout('A 1920x1080+0+0 primary', 'B 1920x1080+0+0'), 'B')?.id).toBe('A');
    expect(targetOf(layout('A 1920x1080+0+0', 'B 1920x1080+1920+0'), null)?.id).toBe('A');
    expect(targetOf([], null)).toBeUndefined();
  });
});
