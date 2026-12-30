import type { Display } from '../src/engines/pointer/topology';
import { markMirrors } from '../src/engines/pointer/topology';

/** "id RộngxCao+X+Y [*scale] [primary]". Mặc định toạ độ logic = vật lý / scale như Windows và X11. */
export function layout(...specs: string[]): Display[] {
  return markMirrors(
    specs.map((spec) => {
      const m = /^(\S+) (\d+)x(\d+)([+-]\d+)([+-]\d+)(?: \*([\d.]+))?( primary)?$/.exec(spec);
      if (!m) throw new Error(`layout sai: ${spec}`);
      const [width, height, x, y] = [m[2], m[3], m[4], m[5]].map(Number) as [number, number, number, number];
      const scale = Number(m[6] ?? 1);
      return {
        id: m[1]!, name: m[1]!, scale, rotation: height > width ? 90 : 0, isPrimary: Boolean(m[7]), isInternal: false, mirrorOf: null,
        pixels: { x, y, width, height },
        bounds: { x: x / scale, y: y / scale, width: width / scale, height: height / scale },
      };
    }),
  );
}

/** Các cấu hình bắt buộc ở mục 5.5 của spec (trừ cắm/rút và đổi bố cục khi đang chạy, kiểm ở rig). */
export const LAYOUTS: Record<string, Display[]> = {
  'hai màn cùng độ phân giải': layout('A 1920x1080+0+0 primary', 'B 1920x1080+1920+0'),
  'hai màn khác độ phân giải': layout('A 1920x1080+0+0 primary', 'B 2560x1440+1920+0'),
  'ba màn cùng lúc': layout('A 1920x1080+0+0 primary', 'B 1920x1080+1920+0', 'C 1920x1080+3840+0'),
  'ba màn khác độ phân giải': layout('A 1920x1080+0+0', 'B 2560x1440+1920+0 primary', 'C 1366x768+4480+0'),
  'ngang và dọc': layout('A 1920x1080+0+0 primary', 'B 1080x1920+1920-400'),
  'khác DPI scaling': layout('A 3840x2160+0+0 *2 primary', 'B 1920x1080+3840+500', 'C 2560x1440+5760+0 *1.25'),
  'lệch cả hai trục': layout('A 1920x1080+0+300 primary', 'B 1920x1080+2000-900'),
  'toạ độ âm bên trái và phía trên': layout('A 1920x1080+0+0 primary', 'B 1920x1080-1920-200', 'C 2560x1440-300-1440'),
  'bố cục máy thật': layout('eDP-1 1920x1200+0+1634 primary', 'HDMI-1 1920x1080+0+554', 'DP-1 1080x1920+1920+0'),
};
