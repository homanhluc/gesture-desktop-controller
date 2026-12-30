import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { displayAt, type Display } from '../src/engines/pointer/topology';
import { Controller, STALL_MS } from '../src/main/controller';
import { InputController } from '../src/engines/device/controller';
import { InputError, type InputAdapter } from '../src/engines/device/types';
import { MetricsWindow } from '../src/main/metrics';
import type { Config } from '../src/shared/config';
import type { Point } from '../src/shared/geometry';
import type { CalibrationView, EngineCommand, NoticeCode } from '../src/shared/ipc';
import { defaultConfig } from '../src/main/store';
import { layout, LAYOUTS } from './displays';
import { Player } from './player';

const REAL = LAYOUTS['bố cục máy thật']!;

/** Hệ điều hành giả ghi lại đúng những gì app gửi ra; đồng hồ đi theo khung hình. */
class Rig {
  readonly sent: string[] = [];
  readonly guarded: string[][] = [];
  readonly engine: EngineCommand[] = [];
  readonly notices: NoticeCode[] = [];
  readonly switched: string[] = [];
  calibration: CalibrationView | null = null;
  config: Config = defaultConfig();
  displays: readonly Display[] = REAL;
  mouse: Point = { x: 960, y: 2200 };
  isBroken = false;
  grant: Promise<void> = Promise.resolve();
  readonly input: InputController;
  readonly controller: Controller;
  readonly player: Player;

  constructor(profile?: string, at: Point = { x: 0.5, y: 0.5 }) {
    if (profile) this.config = { ...this.config, profileId: profile };
    const adapter: InputAdapter = {
      backend: 'x11', start: () => this.grant, stop: async () => {}, position: () => this.mouse,
      move: (p) => { if (this.isBroken) throw new InputError('error', 'hỏng'); this.mouse = p; this.sent.push('move'); },
      button: (b, isDown) => { this.sent.push(`${b}:${isDown ? 'xuống' : 'lên'}`); },
      scroll: () => { this.sent.push('scroll'); }, key: (k, isDown) => { this.sent.push(`${k}:${isDown ? 'xuống' : 'lên'}`); }, media: (k) => { this.sent.push(k); },
    };
    this.input = new InputController(adapter, { hold: (b) => { this.guarded.push([...b]); }, stop: () => {} }, () => {}, () => {}, 'Super');
    this.controller = new Controller({
      input: this.input, metrics: new MetricsWindow(), config: () => this.config, saveConfig: (c) => { this.config = c; }, displays: () => this.displays, pointer: () => null, now: () => Date.now(),
      out: {
        engine: (c) => { this.engine.push(c); }, stateChanged: () => {}, live: () => {}, frame: () => {}, switched: (d) => { this.switched.push(d.id); },
        calibration: (v) => { this.calibration = v; }, notice: (n) => { this.notices.push(n); }, log: () => {},
      },
    });
    this.player = new Player({ profile: this.config.profiles[0]!, at });
    const advance = this.player.feed.bind(this.player);
    this.player.feed = (hands) => {
      advance(hands);
      vi.advanceTimersByTime(33);
      this.controller.onEngine({ type: 'frame', frame: { t: this.player.t, arrivedAt: Date.now(), aspect: 16 / 9, hands: [...hands], inferenceMs: 10, brightness: null } });
    };
  }
  camera(status: 'running' | 'lost' | 'denied') { this.controller.onEngine({ type: 'camera', status, label: 'cam', width: 1280, height: 720, fps: 30, detail: null, id: 'cam' }); }
  async on() {
    await this.controller.start();
    this.camera('running');
    this.player.to('point').hold(600);
    return this;
  }
  get buttons() { return this.sent.filter((s) => s.startsWith('left') || s.startsWith('right')); }
}

beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
afterEach(() => { vi.useRealTimers(); });

describe('[A1] bật và tắt', () => {
  it('chưa bật thì khung hình không điều khiển gì và camera không được mở', () => {
    const rig = new Rig();
    rig.player.to('point').hold(500).to('pinch').hold(200);
    expect(rig.sent).toEqual([]);
    expect(rig.engine).toEqual([]);
  });

  it('bật thì mở camera, di chuyển và bấm được; tắt thì đóng camera', async () => {
    const rig = await new Rig().on();
    rig.player.move({ x: 0.6, y: 0.5 }, 300).to('pinch').hold(150).to('point').hold(200);
    expect(rig.sent).toContain('move');
    expect(rig.buttons).toEqual(['left:xuống', 'left:lên']);
    await rig.controller.stop();
    expect(rig.engine.map((c) => c.type)).toEqual(['start', 'stop']);
  });

  it('không có quyền điều khiển thì không bật camera', async () => {
    const rig = new Rig();
    rig.grant = Promise.reject(new InputError('needsPermission', 'darwin.accessibility'));
    await rig.controller.start();
    expect(rig.controller.mode).toBe('off');
    expect(rig.controller.status).toBe('permissionRequired');
    expect(rig.engine).toEqual([]);
  });

  it('bấm dừng trong lúc đang chờ người dùng đồng ý: đồng ý muộn cũng không tự bật', async () => {
    const rig = new Rig();
    let allow = () => {};
    rig.grant = new Promise((resolve) => { allow = resolve; });
    const starting = rig.controller.start();
    await rig.controller.stop();
    allow();
    await starting;
    expect(rig.controller.mode).toBe('off');
    expect(rig.engine.some((c) => c.type === 'start')).toBe(false);
  });

  it('bấm Bật hai lần trong lúc chờ đồng ý: bật bình thường, không tự đóng lại', async () => {
    const rig = new Rig();
    let allow = () => {};
    rig.grant = new Promise((resolve) => { allow = resolve; });
    const clicks = [rig.controller.start(), rig.controller.start()];
    allow();
    await Promise.all(clicks);
    expect(rig.controller.mode).toBe('on');
    expect(rig.input.isReady).toBe(true);
    expect(rig.engine.map((c) => c.type)).toEqual(['start']);
  });

  it('chế độ thử: xử lý đủ nhưng không gửi gì ra hệ điều hành', () => {
    const rig = new Rig();
    rig.controller.test();
    rig.camera('running');
    rig.player.to('point').hold(500).move({ x: 0.7, y: 0.5 }, 300).to('pinch').hold(200);
    expect(rig.sent).toEqual([]);
  });
});

describe('[S1][S2][S3] luôn nhả chuột', () => {
  const dragging = async () => {
    const rig = await new Rig().on();
    rig.player.to('pinch').hold(120).move({ x: 0.7, y: 0.5 }, 300);
    expect(rig.buttons).toEqual(['left:xuống']);
    return rig;
  };

  it('dừng khẩn cấp nhả ngay trong cùng một nhịp, trước mọi việc khác', async () => {
    const rig = await dragging();
    void rig.controller.emergencyStop();
    expect(rig.sent.at(-1)).toBe('left:lên');
    expect(rig.controller.mode).toBe('off');
    await vi.runAllTimersAsync();
    expect(rig.notices).toContain('emergencyStopped');
  });

  it('engine treo, không còn khung hình: tự nhả trong nửa giây', async () => {
    const rig = await dragging();
    vi.advanceTimersByTime(STALL_MS + 250);
    expect(rig.buttons).toEqual(['left:xuống', 'left:lên']);
  });

  it('mất camera: nhả ngay; camera quay lại mà tay vẫn chụm thì không nhấn lại', async () => {
    const rig = await dragging();
    rig.camera('lost');
    expect(rig.buttons).toEqual(['left:xuống', 'left:lên']);
    expect(rig.controller.status).toBe('cameraDisconnected');
    rig.camera('running');
    rig.player.hold(1500);
    expect(rig.buttons).toEqual(['left:xuống', 'left:lên']);
    expect(rig.notices).toContain('cameraRecovered');
  });

  it('tạm dừng bằng phím tắt: nhả ngay; bật lại mà tay vẫn chụm thì không nhấn lại', async () => {
    const rig = await dragging();
    rig.controller.toggle();
    expect(rig.buttons).toEqual(['left:xuống', 'left:lên']);
    rig.controller.toggle();
    rig.player.hold(1500);
    expect(rig.buttons).toEqual(['left:xuống', 'left:lên']);
  });

  it('rút màn hình khi đang kéo: nhả ngay, không chờ khung hình kế tiếp', async () => {
    const rig = await dragging();
    rig.displays = layout('eDP-1 1920x1200+0+0 primary');
    rig.controller.displaysChanged();
    expect(rig.buttons).toEqual(['left:xuống', 'left:lên']);
  });

  it('canh chừng được báo trước khi nhấn và sau khi nhả', async () => {
    const rig = await dragging();
    expect(rig.guarded).toEqual([['left']]);
    await rig.controller.stop();
    expect(rig.guarded.at(-1)).toEqual([]);
  });

  it('hệ điều hành từ chối lệnh: báo lỗi chứ không làm sập vòng lặp', async () => {
    const rig = await new Rig().on();
    rig.isBroken = true;
    rig.player.move({ x: 0.7, y: 0.5 }, 300);
    expect(rig.controller.status).toBe('error');
  });
});

describe('[B6] tạm dừng bằng cử chỉ', () => {
  it('giữ bàn tay xoè lâu chỉ đổi trạng thái một lần', async () => {
    const rig = await new Rig().on();
    rig.player.to('palm').hold(5000);
    expect(rig.controller.mode).toBe('paused');
    rig.sent.length = 0;
    rig.player.to('point').hold(500).move({ x: 0.7, y: 0.5 }, 300).to('pinch').hold(200);
    expect(rig.sent).toEqual([]);
    rig.player.to('point').hold(300).to('palm').hold(1800);
    expect(rig.controller.mode).toBe('on');
  });
});

describe('dùng chung với chuột thật', () => {
  const awayAndBack = async (mode: 'absolute' | 'relative') => {
    const rig = new Rig();
    rig.config = { ...rig.config, profiles: rig.config.profiles.map((p) => ({ ...p, pointer: { ...p.pointer, mode } })) };
    await rig.on();
    expect(rig.controller.targetId).toBe('eDP-1');
    rig.player.lose(600);
    rig.mouse = { x: 2400, y: 900 };
    rig.player.lose(100).to('point', 33).hold(500).move({ x: 0.505, y: 0.5 }, 66);
    return rig;
  };

  it('tay rời đi, người dùng đưa chuột thật sang màn khác: tay quay lại điều khiển màn đó', async () => {
    const rig = await awayAndBack('absolute');
    expect(rig.controller.targetId).toBe('DP-1');
    expect(displayAt(REAL, rig.mouse)?.id).toBe('DP-1');
  });

  it('kiểu touchpad: đi tiếp từ đúng chỗ con trỏ thật đang đứng', async () => {
    const rig = await awayAndBack('relative');
    expect(Math.hypot(rig.mouse.x - 2400, rig.mouse.y - 900)).toBeLessThan(80);
  });
});

describe('[C3][C4] chọn màn', () => {
  const withMode = (rig: Rig, displays: Partial<Config['profiles'][number]['displays']>) => {
    const before = rig.config;
    rig.config = { ...before, profiles: before.profiles.map((p) => (p.id === before.profileId ? { ...p, displays: { ...p.displays, ...displays } } : p)) };
    rig.controller.configChanged(before, rig.config);
  };

  it('đổi màn mục tiêu trong cài đặt khi đang chạy có hiệu lực ngay', async () => {
    const rig = await new Rig().on();
    withMode(rig, { mode: 'single', target: 'DP-1' });
    rig.player.move({ x: 0.6, y: 0.5 }, 300);
    expect(rig.controller.targetId).toBe('DP-1');
    withMode(rig, { mode: 'single', target: 'HDMI-1' });
    rig.player.move({ x: 0.5, y: 0.5 }, 300);
    expect(rig.controller.targetId).toBe('HDMI-1');
    expect(rig.mouse.y).toBeGreaterThanOrEqual(554);
    expect(rig.mouse.y).toBeLessThan(1634);
  });

  it('bấm chọn màn trong app: con trỏ sang giữa màn đó và có phản hồi', async () => {
    const rig = await new Rig().on();
    withMode(rig, { mode: 'switching' });
    rig.player.hold(100);
    rig.controller.selectDisplay('DP-1');
    rig.player.hold(200);
    expect(rig.switched).toEqual(['DP-1']);
    expect(rig.controller.targetId).toBe('DP-1');
  });
});

describe('[D3] hiệu chỉnh qua toàn bộ luồng', () => {
  it('chỉ lần lượt năm mục tiêu: lưu hiệu chỉnh, trả về trạng thái trước, và không gửi lệnh nào', async () => {
    const rig = new Rig('airMouse', { x: 0.3, y: 0.3 });
    rig.controller.calibrate('eDP-1');
    rig.camera('running');
    const spots: Point[] = [{ x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 }, { x: 0.7, y: 0.65 }, { x: 0.3, y: 0.65 }, { x: 0.5, y: 0.475 }];
    rig.player.to('point').hold(500);
    for (const spot of spots) rig.player.move(spot, 400).hold(1300);
    expect(rig.config.calibrations).toHaveLength(1);
    expect(rig.controller.calibrations()).toMatchObject({ 'eDP-1': 'valid', 'DP-1': 'none', desktop: 'none' });
    vi.advanceTimersByTime(2000);
    expect(rig.controller.mode).toBe('off');
    expect(rig.calibration).toBeNull();
    expect(rig.sent).toEqual([]);
  });

  it('đổi bố cục màn hình: hiệu chỉnh cũ bị đánh dấu và có thông báo', async () => {
    const rig = new Rig();
    rig.config = { ...rig.config, calibrations: [{ scope: 'desktop', cameraId: 'cam', aspect: 16 / 9, layout: 'khác', matrix: [1, 0, 0, 0, 1, 0], gain: 900, error: 1, createdAt: '' }] };
    await rig.on();
    rig.controller.displaysChanged();
    expect(rig.notices).toContain('calibrationStale');
    expect(rig.controller.calibrations().desktop).toBe('layoutChanged');
  });
});
