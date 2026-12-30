import { describe, expect, it } from 'vitest';
import { layoutSignature, neighbor, nextDisplay, switchTarget, usable } from '../src/engines/pointer/topology';
import { LAYOUTS, layout } from './displays';

const real = LAYOUTS['bố cục máy thật']!;

describe('[C4] chọn màn hình kề theo vị trí thật', () => {
  it('suy ra hàng xóm từ vị trí, không từ thứ tự ID', () => {
    const shuffled = layout('Z 1920x1080+0+0', 'A 1920x1080+3840+0', 'M 1920x1080+1920+0 primary');
    expect(neighbor(shuffled, 'Z', 'right')?.id).toBe('M');
    expect(neighbor(shuffled, 'M', 'right')?.id).toBe('A');
    expect(neighbor(shuffled, 'A', 'left')?.id).toBe('M');
    expect(neighbor(shuffled, 'Z', 'left')).toBeUndefined();
  });

  it('bố cục xếp chồng + màn dọc: đi được tới mọi màn', () => {
    expect(neighbor(real, 'eDP-1', 'up')?.id).toBe('HDMI-1');
    expect(neighbor(real, 'HDMI-1', 'down')?.id).toBe('eDP-1');
    expect(neighbor(real, 'eDP-1', 'right')?.id).toBe('DP-1');
    expect(neighbor(real, 'HDMI-1', 'right')?.id).toBe('DP-1');
    // DP-1 chung cạnh dài hơn với HDMI-1 (1080px) so với eDP-1 (286px)
    expect(neighbor(real, 'DP-1', 'left')?.id).toBe('HDMI-1');
  });

  it('chuyển tuần tự đi qua đủ các màn rồi quay lại', () => {
    const visited = real.reduce<string[]>((ids) => [...ids, nextDisplay(real, ids.at(-1)!)!.id], ['eDP-1']);
    expect(new Set(visited)).toEqual(new Set(['eDP-1', 'HDMI-1', 'DP-1']));
    expect(visited.at(-1)).toBe('eDP-1');
  });
});

describe('[C4] vuốt để chuyển màn', () => {
  it('có màn ở phía đó thì sang đúng màn đó', () => {
    expect(switchTarget(real, 'eDP-1', 'up', null)?.id).toBe('HDMI-1');
    expect(switchTarget(real, 'eDP-1', 'right', null)?.id).toBe('DP-1');
    expect(switchTarget(real, 'HDMI-1', 'down', null)?.id).toBe('eDP-1');
  });

  it('vuốt ngược lại thì về đúng màn vừa rời, dù phía đó có hai màn', () => {
    expect(switchTarget(real, 'DP-1', 'left', 'eDP-1')?.id).toBe('eDP-1');
    expect(switchTarget(real, 'DP-1', 'left', 'HDMI-1')?.id).toBe('HDMI-1');
    expect(switchTarget(real, 'DP-1', 'left', null)?.id).toBe('HDMI-1');
  });

  it.each(['bố cục máy thật', 'ba màn cùng lúc', 'toạ độ âm bên trái và phía trên'])('%s: mọi màn khác luôn cách đúng một cú vuốt trái hoặc phải', (name) => {
    const displays = LAYOUTS[name]!;
    for (const { id: from } of displays) {
      const others = displays.map((d) => d.id).filter((id) => id !== from);
      for (const previous of [null, ...others]) {
        const reached = (['left', 'right'] as const).map((to) => switchTarget(displays, from, to, previous)?.id);
        expect(reached.sort(), `từ ${from}, trước đó ${previous}`).toEqual([...others].sort());
      }
    }
  });

  it('bốn màn một hàng: vuốt quá mép thì vòng sang mép kia', () => {
    const row = layout('A 1920x1080+0+0 primary', 'B 1920x1080+1920+0', 'C 1920x1080+3840+0', 'D 1920x1080+5760+0');
    expect(switchTarget(row, 'A', 'left', null)?.id).toBe('D');
    expect(switchTarget(row, 'D', 'right', null)?.id).toBe('A');
  });

  it('hai màn cạnh nhau: vuốt ngang phía nào cũng sang màn kia; một màn thì ở nguyên', () => {
    const two = LAYOUTS['hai màn cùng độ phân giải']!;
    for (const to of ['left', 'right'] as const) for (const [from, other] of [['A', 'B'], ['B', 'A']] as const) expect(switchTarget(two, from, to, null)?.id).toBe(other);
    expect(switchTarget(layout('A 1920x1080+0+0 primary'), 'A', 'left', null)).toBeUndefined();
  });
});

describe('[C1] danh sách màn hình', () => {
  it('màn nhân bản không được tính là vùng riêng', () => {
    const mirrored = layout('A 1920x1080+0+0 primary', 'B 1920x1080+0+0', 'C 1920x1080+1920+0');
    expect(mirrored[1]!.mirrorOf).toBe('A');
    expect(usable(mirrored).map((d) => d.id)).toEqual(['A', 'C']);
    expect(neighbor(mirrored, 'A', 'right')?.id).toBe('C');
  });

  it('[C6] chữ ký đổi khi vị trí, độ phân giải, scale hoặc hướng xoay đổi', () => {
    const base = layoutSignature(layout('A 1920x1080+0+0 primary', 'B 1920x1080+1920+0'));
    for (const changed of ['B 1920x1080+1920+10', 'B 2560x1440+1920+0', 'B 1920x1080+1920+0 *1.5', 'B 1080x1920+1920+0']) {
      expect(layoutSignature(layout('A 1920x1080+0+0 primary', changed))).not.toBe(base);
    }
    expect(layoutSignature(layout('B 1920x1080+1920+0', 'A 1920x1080+0+0 primary'))).toBe(base);
  });
});
