import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputController } from '../src/engines/device/controller';
import { InputError, type InputAdapter } from '../src/engines/device/types';
import type { HandSample } from '../src/engines/gesture';
import { displayAt, type Display } from '../src/engines/pointer/topology';
import { Controller, STALL_MS } from '../src/main/controller';
import { MetricsWindow } from '../src/main/metrics';
import { defaultConfig, type Config, type Range } from '../src/shared/config';
import type { Point, Rect } from '../src/shared/geometry';
import type { CalibrationView, EngineCommand, Live } from '../src/shared/ipc';
import { layout, LAYOUTS } from './displays';
import { shape } from './player';
import { CLOSE_HOLD_MS } from '../src/shared/gestures';
import type { Cue } from '../src/shared/lesson';
import { bind } from '../src/main/signs';

const REAL = LAYOUTS['bố cục máy thật']!;
const ASPECT = 16 / 9;
const FRAME_MS = 33;
/** Chiều dài lòng bàn tay, theo chiều cao khung hình. */
const PALM = 0.15;

/** open: xoè, không ngón nào chạm. sword: trỏ và giữa duỗi thẳng cạnh nhau, dẫn được con trỏ. index, middle, both: đầu ngón cái tới chạm. fist: nắm lại nghỉ. victory: chữ V. */
type Pose = 'open' | 'sword' | 'victory' | 'index' | 'middle' | 'both' | 'fist';
const THUMB: Record<Pose, [number, number]> = { open: [-1, -0.8], sword: [-1, -0.8], victory: [0.1, -1.1], index: [-0.35, -1.9], middle: [0, -1.9], both: [-0.1, -1.9], fist: [-1, -0.8] };

/**
 * Bàn tay dựng theo đúng những gì engine đo: toạ độ tính bằng lòng bàn tay, gốc ở cổ tay, x sang phải của người dùng, y xuống dưới.
 * `at` là chỗ cổ tay trong khung hình đã lật gương.
 */
function handAt(pose: Pose, at: Point): HandSample {
  // Chụm ba thì hai đầu ngón sát nhau, bình thường thì tách ra để ngón này chạm không tính cho ngón kia.
  const [index, middle] = pose === 'both' ? [-0.15, -0.05] : pose === 'sword' ? [-0.1, 0] : pose === 'victory' ? [-0.7, 0] : [-0.35, 0];
  const heights = pose === 'fist' ? [-1.5, -1.2, -0.9] : [-1.5, -1.8, -2];
  const points = Array.from({ length: 21 }, (): [number, number] => [0, 0]);
  [points[5], points[9], points[13], points[17]] = [[-0.3, -1], [0, -1], [0.2, -1], [0.4, -1]];
  points[4] = THUMB[pose];
  heights.forEach((y, i) => { [points[6 + i], points[10 + i]] = [[index, y], [middle, y]]; });
  // Áp út và út gập vào lòng bàn tay; các thế khác không cần tới hai ngón này.
  if (pose === 'victory') [-1.3, -1.1, -0.9].forEach((y, i) => { [points[14 + i], points[18 + i]] = [[0.2, y], [0.4, y]]; });
  return {
    side: 'Right', label: 'None', score: 1,
    landmarks: points.map(([x, y]) => ({ x: 1 - (at.x * ASPECT + x * PALM) / ASPECT, y: at.y + y * PALM, z: 0 })),
    world: points.map(([x, y]) => ({ x: x * 0.1, y: y * 0.1, z: 0 })),
  };
}

/** Chữ V làm việc cũ của nó. */
const V_CLOSES: Config['gestures'] = { ...defaultConfig().gestures, victory: { action: { preset: 'closeApp' }, takes: null } };

/** Hệ điều hành giả ghi lại đúng những gì app gửi ra; đồng hồ đi theo khung hình. */
class Rig {
  readonly sent: string[] = [];
  readonly guarded: string[][] = [];
  readonly engine: EngineCommand[] = [];
  readonly cues: [Cue, number][] = [];
  /** Vòng chọn nhanh mà lớp phủ đang được bảo vẽ. */
  wheel: Live['wheel'] = null;
  calibration: CalibrationView | null = null;
  config: Config = defaultConfig();
  displays: readonly Display[] = REAL;
  mouse: Point = { x: 960, y: 2200 };
  isBroken = false;
  /** Màn mà người dùng chưa chia sẻ trong hộp thoại của Wayland. */
  missing: string[] = [];
  /** Khuôn mặt camera đang thấy. Để trống là chưa dò. */
  head: Rect | undefined;
  isMagnified = false;
  grant: Promise<void> = Promise.resolve();
  readonly input: InputController;
  readonly controller: Controller;
  private t = 1000;
  private pose: Pose = 'open';
  private at: Point = { x: 0.5, y: 0.75 };

  constructor() {
    const adapter: InputAdapter = {
      backend: 'x11', start: () => this.grant, stop: async () => {}, position: () => this.mouse, missingDisplays: () => this.missing,
      move: (p) => { if (this.isBroken) throw new InputError('error', 'hỏng'); this.mouse = p; this.sent.push('move'); },
      button: (b, isDown) => { this.sent.push(`${b}:${isDown ? 'xuống' : 'lên'}`); },
      scroll: (notches) => { this.sent.push(`cuộn ${notches}`); },
      openApps: () => { this.sent.push('apps'); },
      closeApp: () => { this.sent.push('đóng ứng dụng'); },
      keys: (keys) => { this.sent.push(keys.join('+')); },
    };
    this.input = new InputController(adapter, { hold: (b) => { this.guarded.push([...b]); }, stop: () => {} }, () => {}, () => {});
    this.controller = new Controller({
      input: this.input, metrics: new MetricsWindow(), config: () => this.config, saveConfig: (next) => this.apply(next), displays: () => this.displays, bound: () => bind(this.config, 'linux'), pointer: () => null, now: () => Date.now(),
      lens: { show: (isOn) => { this.isMagnified = isOn; } }, isLensOn: () => true, focus: null,
      out: {
        engine: (c) => { this.engine.push(c); }, stateChanged: () => {}, live: ({ wheel }) => { this.wheel = wheel; }, frame: () => {},
        calibration: (v) => { this.calibration = v; }, cue: (call, t) => { this.cues.push([call.cue, t]); }, log: () => {},
      },
    });
  }

  /** Đổi cài đặt như main/index làm. */
  apply(next: Config) {
    const before = this.config;
    this.config = next;
    this.controller.configChanged(before, next);
  }
  change(change: Partial<Config>) { this.apply({ ...this.config, ...change }); }

  camera(status: 'running' | 'lost' | 'denied') { this.controller.onEngine({ type: 'camera', status, label: 'cam', width: 1280, height: 720, fps: 30, detail: null }); }

  private feed(hands: HandSample[]) {
    this.t += FRAME_MS;
    vi.advanceTimersByTime(FRAME_MS);
    this.controller.onEngine({ type: 'frame', frame: { t: this.t, arrivedAt: Date.now(), aspect: ASPECT, hands, head: this.head, inferenceMs: 10, brightness: null } });
  }
  /** Giữ một thế tay, tuỳ chọn vừa giữ vừa đưa tay tới `to`. */
  show(pose: Pose, ms: number, to: Point = this.at) {
    const from = this.at;
    const count = Math.max(1, Math.round(ms / FRAME_MS));
    for (let i = 1; i <= count; i++) {
      const k = i / count;
      this.feed([handAt(pose, { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k })]);
    }
    [this.pose, this.at] = [pose, to];
    return this;
  }
  /** Giữ một thế tay lấy từ bộ mẫu. */
  raw(hand: HandSample, ms: number) {
    for (let i = 0; i * FRAME_MS < ms; i++) this.feed([hand]);
    return this;
  }
  hold(ms: number) { return this.show(this.pose, ms); }
  /** Duỗi ngón trỏ rồi mới đưa tay đi: thế vừa thành mà tay còn lao thì engine coi là đang giơ tay lên. */
  move(to: Point, ms: number) { return this.show('sword', 200).show('sword', ms, to); }
  lose(ms: number) {
    for (let t = 0; t < ms; t += FRAME_MS) this.feed([]);
    return this;
  }
  /** Tay đứng yên một nhịp rồi mới chạm: engine bỏ qua cú chạm lúc cả bàn tay còn đang lao đi. */
  tap(pose: Pose) { return this.hold(200).show(pose, 130).show('open', 200); }
  /** Chạm ngón trỏ, giữ cho tới lúc nhấn xuống, rồi mới đưa tay đi. */
  drag(to: Point) { return this.hold(200).show('index', 400).show('index', 300, to); }

  async on() {
    await this.controller.start();
    this.camera('running');
    return this.show('open', 600);
  }
  get buttons() { return this.sent.filter((s) => s !== 'move'); }
}

beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
afterEach(() => { vi.useRealTimers(); });

describe('[A1] bật và tắt', () => {
  it('chưa bật thì khung hình không điều khiển gì và camera không được mở', () => {
    const rig = new Rig().show('open', 500).show('index', 200);
    expect(rig.sent).toEqual([]);
    expect(rig.engine).toEqual([]);
  });

  it('bật thì mở camera, di chuyển và bấm được; tắt thì đóng camera', async () => {
    const rig = await new Rig().on();
    rig.move({ x: 0.6, y: 0.75 }, 300).tap('index');
    expect(rig.sent).toContain('move');
    expect(rig.buttons).toEqual(['left:xuống', 'left:lên']);
    await rig.controller.stop();
    expect(rig.engine).toEqual([{ type: 'start', cameraId: null, quality: 'low' }, { type: 'stop' }]);
  });

  it('ngón giữa là chuột phải, chụm ba rồi thả nhanh, nắm tay hay hạ tay không sinh thao tác', async () => {
    const rig = await new Rig().on();
    rig.tap('middle');
    expect(rig.buttons).toEqual(['right:xuống', 'right:lên']);
    rig.sent.length = 0;
    rig.hold(600).tap('both').show('fist', 1000).lose(1000);
    expect(rig.buttons).toEqual([]);
  });

  it('chụm lúc tay yên rồi kéo vụt đi ngay: nhấn đúng chỗ đang ngắm, con trỏ theo kịp tay', async () => {
    const rig = await new Rig().on();
    rig.move({ x: 0.45, y: 0.75 }, 300).hold(500);
    const aimed = rig.mouse;
    // Ngón mới chạm được hai khung hình thì tay đã vụt đi 0,8 lòng bàn tay trong 200 ms rồi dừng.
    rig.show('index', 70).show('index', 200, { x: 0.45 + (0.8 * PALM) / ASPECT, y: 0.75 });
    for (let n = 0; n < 10 && rig.buttons.length === 0; n++) rig.hold(FRAME_MS);
    expect(rig.buttons).toEqual(['left:xuống']);
    expect(Math.hypot(rig.mouse.x - aimed.x, rig.mouse.y - aimed.y)).toBeLessThan(12);
    rig.hold(500);
    expect(rig.mouse.x - aimed.x).toBeGreaterThan(500);
    expect(rig.show('open', 200).buttons).toEqual(['left:xuống', 'left:lên']);
  });

  it('các ngón khép lại trong lúc cả bàn tay hạ xuống nghỉ thì không phải kéo', async () => {
    const rig = await new Rig().on();
    rig.move({ x: 0.45, y: 0.5 }, 300).hold(200);
    rig.show('index', 70).show('index', 200, { x: 0.47, y: 0.95 }).hold(600).lose(500);
    expect(rig.buttons).toEqual([]);
  });

  it('gán đóng ứng dụng cho chữ V: giữ yên quá hai giây thì đóng đúng một lần', async () => {
    const rig = await new Rig().on();
    rig.change({ gestures: V_CLOSES });
    rig.hold(200).show('victory', CLOSE_HOLD_MS + 2000).show('open', 200);
    expect(rig.buttons).toEqual(['đóng ứng dụng']);
  });

  it('chụm ba giữ lâu hay kéo tay thì không làm gì', async () => {
    const rig = await new Rig().on();
    rig.hold(200).show('both', 300).show('both', CLOSE_HOLD_MS + 500, { x: 0.5, y: 0.65 }).hold(500).show('open', 200);
    expect(rig.buttons).toEqual([]);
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

  it('tạm dừng thì không gửi gì, bật lại thì điều khiển tiếp', async () => {
    const rig = await new Rig().on();
    rig.controller.toggle();
    rig.sent.length = 0;
    rig.move({ x: 0.6, y: 0.75 }, 300).tap('index').tap('both');
    expect([rig.controller.mode, rig.sent]).toEqual(['paused', []]);
    rig.controller.toggle();
    rig.hold(600).tap('index');
    expect(rig.buttons).toEqual(['left:xuống', 'left:lên']);
  });
});

describe('[S1][S2][S3] luôn nhả chuột', () => {
  const dragging = async () => {
    const rig = await new Rig().on();
    rig.drag({ x: 0.7, y: 0.75 });
    expect(rig.buttons).toEqual(['left:xuống']);
    return rig;
  };
  const RELEASED = ['left:xuống', 'left:lên'];

  it('phím tắt dừng nhả ngay trong cùng một nhịp, trước mọi việc khác', async () => {
    const rig = await dragging();
    void rig.controller.stop();
    expect(rig.sent.at(-1)).toBe('left:lên');
    expect(rig.controller.mode).toBe('off');
  });

  it('mất tay: nhả sau một quãng ngắn, còn hụt một khung hình thì không', async () => {
    const rig = await dragging();
    rig.lose(66);
    expect(rig.buttons).toEqual(['left:xuống']);
    rig.lose(200);
    expect(rig.buttons).toEqual(RELEASED);
  });

  it('engine treo, không còn khung hình: tự nhả trong nửa giây', async () => {
    const rig = await dragging();
    vi.advanceTimersByTime(STALL_MS + 250);
    expect(rig.buttons).toEqual(RELEASED);
  });

  it('mất camera: nhả ngay; camera quay lại mà ngón vẫn chạm thì không nhấn lại', async () => {
    const rig = await dragging();
    rig.camera('lost');
    expect(rig.buttons).toEqual(RELEASED);
    expect(rig.controller.status).toBe('cameraDisconnected');
    rig.camera('running');
    rig.hold(1500);
    expect(rig.buttons).toEqual(RELEASED);
  });

  it('tiến trình engine chết: nhả ngay; hỏng quá nhiều lần thì tắt hẳn', async () => {
    const rig = await dragging();
    rig.controller.onEngineCrash(true);
    expect(rig.buttons).toEqual(RELEASED);
    expect(rig.engine.map((c) => c.type)).toEqual(['start', 'start']);
    rig.controller.onEngineCrash(false);
    expect([rig.controller.mode, rig.controller.status]).toEqual(['off', 'error']);
  });

  it('tạm dừng bằng phím tắt: nhả ngay; bật lại mà ngón vẫn chạm thì không nhấn lại', async () => {
    const rig = await dragging();
    rig.controller.toggle();
    expect(rig.buttons).toEqual(RELEASED);
    rig.controller.toggle();
    rig.hold(1500);
    expect(rig.buttons).toEqual(RELEASED);
  });

  it('rút màn hình khi đang kéo: nhả ngay, không chờ khung hình kế tiếp', async () => {
    const rig = await dragging();
    rig.displays = layout('eDP-1 1920x1200+0+0 primary');
    rig.controller.displaysChanged();
    expect(rig.buttons).toEqual(RELEASED);
  });

  it('canh chừng được báo trước khi nhấn và sau khi nhả', async () => {
    const rig = await dragging();
    expect(rig.guarded).toEqual([['left']]);
    await rig.controller.stop();
    expect(rig.guarded.at(-1)).toEqual([]);
  });

  it('hệ điều hành từ chối lệnh: báo lỗi chứ không làm sập vòng lặp, và vẫn nhả', async () => {
    const rig = await dragging();
    rig.isBroken = true;
    rig.move({ x: 0.4, y: 0.75 }, 300);
    expect(rig.controller.status).toBe('error');
    expect(rig.buttons).toEqual(RELEASED);
  });

  it('lệnh bị từ chối, bấm Bật lại khi vẫn đang bật: điều khiển tiếp', async () => {
    const rig = await new Rig().on();
    rig.isBroken = true;
    rig.move({ x: 0.4, y: 0.75 }, 300);
    expect(rig.controller.status).toBe('error');
    rig.isBroken = false;
    await rig.controller.start();
    rig.sent.length = 0;
    rig.move({ x: 0.6, y: 0.75 }, 300);
    expect(rig.controller.status).not.toBe('error');
    expect(rig.sent).toContain('move');
  });
});

describe('dùng chung với chuột thật', () => {
  it('tay rời đi, người dùng đưa chuột thật chỗ khác: tay quay lại đi tiếp từ đó', async () => {
    const rig = await new Rig().on();
    rig.move({ x: 0.55, y: 0.75 }, 300).hold(300).lose(600);
    rig.mouse = { x: 300, y: 1800 };
    rig.lose(100).hold(600);
    expect(Math.hypot(rig.mouse.x - 300, rig.mouse.y - 1800)).toBeLessThan(120);
  });
});

describe('[C3][C4] chọn màn', () => {
  const on = (rig: Rig) => displayAt(REAL, rig.mouse)?.id;

  it('đổi màn trong cài đặt khi đang chạy có hiệu lực ngay', async () => {
    const rig = await new Rig().on();
    rig.move({ x: 0.55, y: 0.75 }, 200);
    expect(on(rig)).toBe('eDP-1');
    for (const id of ['DP-1', 'HDMI-1']) {
      rig.change({ displayId: id });
      rig.move({ x: 0.5, y: 0.75 }, 200).move({ x: 0.55, y: 0.75 }, 200);
      expect(on(rig)).toBe(id);
    }
  });

  it('đổi màn khi đang kéo thì nhả', async () => {
    const rig = await new Rig().on();
    rig.drag({ x: 0.6, y: 0.75 });
    rig.change({ displayId: 'DP-1' });
    rig.hold(100);
    expect(rig.buttons).toEqual(['left:xuống', 'left:lên']);
  });

  it('màn đang chọn bị rút thì về màn chính', async () => {
    const rig = new Rig();
    rig.change({ displayId: 'DP-1' });
    await rig.on();
    rig.move({ x: 0.55, y: 0.75 }, 200);
    expect(on(rig)).toBe('DP-1');
    rig.displays = REAL.filter((d) => d.id !== 'DP-1');
    rig.controller.displaysChanged();
    rig.move({ x: 0.5, y: 0.75 }, 200).move({ x: 0.55, y: 0.75 }, 200);
    expect(on(rig)).toBe('eDP-1');
  });
});

describe('[C7] màn đã chọn chưa được chia sẻ trên Wayland', () => {
  const [shared, other] = REAL.map((d) => d.id) as [string, string];

  it('bật lên thì không gửi cú bấm nào: con trỏ thật còn ở màn cũ. Chọn lại màn đã chia sẻ thì bấm được ngay', async () => {
    const rig = new Rig();
    [rig.missing, rig.config] = [[other], { ...rig.config, displayId: other }];
    (await rig.on()).move({ x: 0.6, y: 0.75 }, 300).tap('index').tap('middle');
    expect(rig.buttons).toEqual([]);
    rig.change({ displayId: shared });
    rig.show('open', 600).tap('index');
    expect(rig.buttons).toEqual(['left:xuống', 'left:lên']);
  });

  it('đang kéo mà đổi sang màn đó: nhả nút, rồi không gửi gì thêm', async () => {
    const rig = new Rig();
    rig.missing = [other];
    rig.change({ displayId: shared });
    (await rig.on()).drag({ x: 0.55, y: 0.75 });
    rig.change({ displayId: other });
    rig.hold(300);
    expect(rig.buttons).toEqual(['left:xuống', 'left:lên']);
    rig.sent.length = 0;
    rig.show('open', 400).move({ x: 0.5, y: 0.75 }, 300).tap('index').tap('middle');
    expect(rig.sent).toEqual([]);
  });
});

describe('đổi cài đặt khi đang chạy', () => {
  const RANGE: Range = { right: { x: 1.3, y: 0 }, down: { x: 0, y: 0.5 }, rest: { x: 0.2, y: 0.2 } };

  it('đổi tầm tay: nhả nút, con trỏ đứng tại chỗ chứ không nhảy', async () => {
    const rig = await new Rig().on();
    rig.drag({ x: 0.6, y: 0.75 });
    const before = rig.mouse;
    rig.change({ range: RANGE });
    expect(rig.buttons).toEqual(['left:xuống', 'left:lên']);
    rig.show('open', 600);
    expect(Math.hypot(rig.mouse.x - before.x, rig.mouse.y - before.y)).toBeLessThan(60);
  });

  // Codex tìm ra: đổi tay giữa lúc kéo thì tay cũ vẫn kéo tiếp, và chữ V đang đếm vẫn gửi Alt+F4.
  it('đổi tay điều khiển giữa lúc kéo: nhả ngay, tay cũ không còn làm được gì', async () => {
    const rig = await new Rig().on();
    rig.drag({ x: 0.6, y: 0.75 });
    rig.change({ hand: 'left' });
    expect(rig.buttons).toEqual(['left:xuống', 'left:lên']);
    rig.sent.length = 0;
    rig.show('index', 400, { x: 0.5, y: 0.75 }).move({ x: 0.4, y: 0.75 }, 400).tap('index');
    expect(rig.sent).toEqual([]);
  });

  it('đổi tay điều khiển lúc chữ V đang đếm: không đóng ứng dụng nào', async () => {
    const rig = await new Rig().on();
    rig.change({ gestures: V_CLOSES });
    rig.hold(200).show('victory', CLOSE_HOLD_MS - 700);
    rig.change({ hand: 'left' });
    rig.hold(CLOSE_HOLD_MS + 1000);
    expect(rig.buttons).toEqual([]);
  });

  it.each<[string, (rig: Rig) => unknown]>([
    ['tạm dừng', (rig) => rig.controller.pause()],
    ['đổi tay điều khiển', (rig) => rig.change({ hand: 'left' })],
    ['đổi một ô của vòng', (rig) => rig.change({ wheel: [null, ...rig.config.wheel.slice(1)] })],
    ['mất tay', (rig) => rig.lose(1500)],
  ])('vòng chọn nhanh đang mở mà %s: vòng đóng, không ra việc nào', async (_, interrupt) => {
    const rig = await new Rig().on();
    rig.hold(200).show('victory', 1500);
    expect(rig.wheel).not.toBeNull();
    interrupt(rig);
    rig.hold(FRAME_MS);
    expect(rig.wheel).toBeNull();
    rig.tap('index');
    expect(rig.buttons.filter((sent) => !sent.startsWith('left'))).toEqual([]);
  });

  it('vòng chọn nhanh đang mở mà tắt điều khiển: không còn gì chạy tiếp', async () => {
    const rig = await new Rig().on();
    rig.hold(200).show('victory', 1500);
    await rig.controller.stop();
    rig.hold(500);
    expect([rig.buttons, rig.controller.mode]).toEqual([[], 'off']);
  });

  it('đổi việc của một thao tác giữa lúc đang giữ: nhả nút, không làm nốt việc cũ', async () => {
    const rig = await new Rig().on();
    rig.drag({ x: 0.6, y: 0.75 });
    rig.change({ gestures: { ...rig.config.gestures, middle: { action: null, takes: null } } });
    expect(rig.buttons).toEqual(['left:xuống', 'left:lên']);
  });

  it('đổi camera thì mở lại camera, đang tắt thì thôi', async () => {
    const off = new Rig();
    off.change({ cameraId: 'cam-2' });
    expect(off.engine).toEqual([]);
    const rig = await new Rig().on();
    rig.change({ cameraId: 'cam-2' });
    expect(rig.engine).toEqual([{ type: 'start', cameraId: null, quality: 'low' }, { type: 'start', cameraId: 'cam-2', quality: 'low' }]);
    rig.change({ quality: 'medium' });
    expect(rig.engine.at(-1)).toEqual({ type: 'start', cameraId: 'cam-2', quality: 'medium' });
  });
});

describe('[D3] hiệu chỉnh qua toàn bộ luồng', () => {
  /** Chỗ cổ tay cách chỗ nghỉ chừng này lòng bàn tay. */
  const spot = (x: number, y: number): Point => ({ x: 0.5 + (x * PALM) / ASPECT, y: 0.75 + y * PALM });
  const calibrating = (rig = new Rig()) => {
    rig.controller.calibrate();
    rig.camera('running');
    return rig.show('open', 600);
  };

  it('tay nghỉ rồi trái, phải, lên, xuống: lưu tầm tay, trả về trạng thái trước, không gửi lệnh nào', () => {
    const rig = calibrating();
    expect(rig.calibration?.step).toBe('rest');
    rig.show('sword', 2500);
    for (const [x, y] of [[-0.6, 0], [0.6, 0], [0, -0.4], [0, 0.4]] as const) rig.move(spot(x, y), 400).hold(1100);
    expect(rig.config.range?.right.x).toBeCloseTo(1.2 * 0.9, 1);
    expect(rig.config.range?.down.y).toBeCloseTo(0.8 * 0.9, 1);
    vi.advanceTimersByTime(3000);
    expect([rig.controller.mode, rig.calibration, rig.sent]).toEqual(['off', null, []]);
  });

  it('chụm ba đầu ngón là thôi: đóng, không lưu, không mở chỗ chọn ứng dụng', async () => {
    const off = calibrating();
    off.show('both', 200);
    expect([off.controller.mode, off.calibration, off.config.range, off.sent]).toEqual(['off', null, null, []]);

    const on = await new Rig().on();
    on.sent.length = 0;
    calibrating(on).show('both', 200);
    expect([on.controller.mode, on.calibration]).toEqual(['on', null]);
    on.hold(300).show('open', 300);
    expect(on.buttons).toEqual([]);
  });

  it('bấm phím bật tắt khi đang đo là thôi đo, lớp phủ không nằm lại', async () => {
    const rig = await new Rig().on();
    calibrating(rig);
    rig.controller.toggle();
    expect([rig.controller.mode, rig.calibration]).toEqual(['on', null]);
  });
});

describe('[D4] đổi tư thế thì tự lấy lại tầm tay đã đo', () => {
  const faceAt = (x: number, y: number): Rect => ({ x, y, width: 0.13, height: 0.23 });
  // Cả hai đều cách xa bàn tay, không thì app tưởng đang chống cằm.
  const [LYING, SITTING] = [faceAt(0.12, 0.45), faceAt(0.25, 0.04)];
  const spot = (x: number, y: number): Point => ({ x: 0.5 + (x * PALM) / ASPECT, y: 0.75 + y * PALM });
  const measure = (rig: Rig, head: Rect | undefined, reach: number) => {
    rig.head = head;
    rig.lose(3500).controller.calibrate();
    rig.camera('running');
    rig.show('open', 600, spot(0, 0)).show('sword', 2500);
    for (const [x, y] of [[-reach, 0], [reach, 0], [0, -0.4], [0, 0.4]] as const) rig.move(spot(x, y), 400).hold(1100);
    return rig.hold(3000);
  };
  /** Đã đo lúc nằm rồi đo lúc ngồi, nên đang dùng tầm tay lúc ngồi. */
  const measured = async () => {
    const rig = measure(measure(await new Rig().on(), LYING, 1), SITTING, 0.5);
    const [sitting, lying] = rig.config.postures.map(({ range }) => range);
    expect(rig.config.postures).toHaveLength(2);
    expect(rig.config.range).toEqual(sitting);
    return { rig, sitting, lying };
  };

  it('nằm xuống rồi nghỉ tay: dùng tầm tay lúc nằm; ngồi dậy thì về tầm tay lúc ngồi', async () => {
    const { rig, sitting, lying } = await measured();
    rig.head = LYING;
    rig.lose(5000);
    expect(rig.config.range).toEqual(lying);
    rig.head = SITTING;
    rig.show('fist', 5000);
    expect(rig.config.range).toEqual(sitting);
  });

  it('tay còn đang làm việc thì chưa đổi, kể cả lúc đang kéo: không nhả thứ đang giữ', async () => {
    const { rig, sitting, lying } = await measured();
    rig.show('open', 600, { x: 0.5, y: 0.75 });
    rig.sent.length = 0;
    rig.drag({ x: 0.55, y: 0.75 });
    rig.head = LYING;
    rig.hold(6000);
    expect([rig.buttons, rig.config.range]).toEqual([['left:xuống'], sitting]);
    rig.show('open', 300).lose(500);
    expect([rig.buttons, rig.config.range]).toEqual([['left:xuống', 'left:lên'], lying]);
  });

  it('đầu chỉ thoáng qua chỗ kia thì không đổi', async () => {
    const { rig, sitting } = await measured();
    rig.head = LYING;
    rig.lose(2000);
    rig.head = SITTING;
    rig.lose(5000);
    expect(rig.config.range).toEqual(sitting);
  });

  it('đo lúc không thấy mặt: dùng đúng số vừa đo, không tự đổi sang số khác', async () => {
    const { rig } = await measured();
    const { postures } = measure(rig, undefined, 0.8).config;
    const { range } = rig.config;
    rig.head = LYING;
    rig.lose(6000);
    expect([rig.config.range, postures.length]).toEqual([range, 2]);
  });
});

describe('[F3] ghi mẫu cử chỉ', () => {
  const COPY = { preset: 'copy' } as const;
  const show3 = (rig: Rig) => { for (let n = 0; n < 3; n++) rig.raw(shape('ily'), 1600).lose(500); return rig; };

  it('đủ ba lần thì tự lưu, về chế độ cũ, và dùng được ngay', async () => {
    const rig = await new Rig().on();
    rig.sent.length = 0;
    rig.controller.recordSign(COPY, null);
    expect(rig.controller.lesson).toMatchObject({ type: 'sample', take: 1, of: 3 });
    show3(rig);
    expect(rig.buttons).toEqual([]);
    expect(rig.controller).toMatchObject({ mode: 'on', lesson: null });
    expect(rig.config.signs).toHaveLength(1);
    expect(rig.config.signs[0]).toMatchObject({ action: COPY });
    expect(rig.config.signs[0]!.takes).toHaveLength(3);
    rig.show('open', 800).raw(shape('ily'), 900);
    expect(rig.buttons).toEqual(['Ctrl+C']);
  });

  it('ghi lại thì thay mẫu cũ chứ không thêm; đủ sáu cái thì không nhận nữa', async () => {
    const rig = await new Rig().on();
    rig.controller.recordSign(COPY, null);
    const { id } = show3(rig).config.signs[0]!;
    rig.controller.recordSign({ preset: 'paste' }, id);
    expect(show3(rig).config.signs).toMatchObject([{ id, action: { preset: 'paste' } }]);
    rig.change({ signs: Array.from({ length: 6 }, (_, n) => ({ ...rig.config.signs[0]!, id: String(n) })) });
    rig.controller.recordSign(COPY, null);
    expect(rig.controller.mode).toBe('on');
  });

  it('đổi thế tay của thao tác có sẵn: đủ ba lần mới đổi, không tốn chỗ của cử chỉ riêng, giữa chừng thôi thì như cũ', async () => {
    const rig = await new Rig().on();
    rig.change({ signs: Array.from({ length: 6 }, (_, n) => ({ id: String(n), action: COPY, takes: [Array.from({ length: 63 }, () => n)] })) });
    const before = rig.config;
    rig.controller.recordSign({ preset: 'chooseApp' }, 'burst');
    rig.raw(shape('ily'), 1600).lose(500);
    rig.controller.cancelLesson();
    expect(rig.config).toBe(before);

    rig.controller.recordSign({ preset: 'chooseApp' }, 'burst');
    show3(rig);
    expect(rig.config).toMatchObject({ signs: before.signs, gestures: { burst: { action: { preset: 'chooseApp' } }, middle: before.gestures.middle } });
    expect(rig.config.gestures.burst.takes).toHaveLength(3);
    rig.sent.length = 0;
    rig.show('open', 800).raw(shape('ily'), 900);
    expect(rig.sent.filter((sent) => sent !== 'move')).toEqual(['apps']);
  });

  it('đang tắt mà ghi mẫu thì chỉ mở camera; huỷ thì tắt lại và không lưu gì', () => {
    const rig = new Rig();
    rig.controller.recordSign(COPY, null);
    rig.camera('running');
    rig.raw(shape('ily'), 1600);
    expect(rig.controller.mode).toBe('sampling');
    rig.controller.cancelLesson();
    expect(rig.controller).toMatchObject({ mode: 'off', lesson: null });
    expect(rig.engine.at(-1)).toEqual({ type: 'stop' });
    expect(rig.config.signs).toEqual([]);
    expect(rig.sent).toEqual([]);
  });
});

describe('[F4] ra đề để ghi dữ liệu có nhãn', () => {
  it('ra từng đề theo giờ, không gửi lệnh nào, xong thì về chế độ cũ', async () => {
    const rig = await new Rig().on();
    rig.sent.length = 0;
    rig.controller.drill();
    expect(rig.controller.lesson).toMatchObject({ type: 'drill', n: 0 });
    for (let n = 0; n < 60 && rig.controller.lesson; n++) rig.show('index', 200).show('open', 1400);
    expect(rig.sent).toEqual([]);
    expect(rig.cues).toHaveLength(36);
    expect(rig.cues.map(([cue]) => cue).filter((cue) => cue === 'middle')).toHaveLength(9);
    expect(rig.cues.map(([, t]) => t)).toEqual(rig.cues.map(([, t]) => t).toSorted((a, b) => a - b));
    expect(rig.controller).toMatchObject({ mode: 'on', lesson: null });
  });

  it('camera hỏng hay bấm dừng thì thôi ra đề', async () => {
    const rig = await new Rig().on();
    rig.controller.drill();
    rig.camera('denied');
    expect(rig.controller.lesson).toBeNull();
    rig.controller.drill();
    await rig.controller.stop();
    expect(rig.controller).toMatchObject({ mode: 'off', lesson: null });
  });
});
