import { describe, expect, it } from 'vitest';
import { initialSession, stepSession, type Command, type SessionContext, type SessionResult, type SessionState } from '../src/engines/session';
import { displayAt, type Display } from '../src/engines/pointer/topology';
import type { Profile } from '../src/shared/config';
import { createMapping, createProfiles } from '../src/shared/defaults';
import { center, distance, type Point } from '../src/shared/geometry';
import { layout, LAYOUTS } from './displays';
import { Player } from './player';
import { loadRealHand, loadRealMoves, TRUTH, type RealSegment } from './realHand';

const REAL = LAYOUTS['bố cục máy thật']!;
const airMouse = createProfiles()[0]!;
const profileWith = (displays: Partial<Profile['displays']>, pointer: Partial<Profile['pointer']> = {}): Profile =>
  ({ ...airMouse, displays: { ...airMouse.displays, ...displays }, pointer: { ...airMouse.pointer, ...pointer } });

/** Phát kịch bản tay qua cả phiên; cho phép đổi màn hình hoặc cấu hình giữa chừng. */
class Desk {
  state: SessionState = initialSession();
  readonly log: { t: number; result: SessionResult }[] = [];
  private readonly player: Player;
  constructor(public profile: Profile, public displays: readonly Display[] = REAL, at?: Point, mouse: Point | null = null) {
    this.state = { ...this.state, cursor: { ...this.state.cursor, position: mouse } };
    this.player = new Player({ profile, ...(at && { at }) });
    const feed = this.player.feed.bind(this.player);
    this.player.feed = (hands) => {
      feed(hands);
      const ctx: SessionContext = { profile: this.profile, displays: this.displays, calibrations: [], displaySensitivity: {}, hand: 'right', cameraId: 'cam', aspect: 16 / 9, isPaused: false };
      const result = stepSession(this.state, hands, this.player.t, ctx);
      this.state = result.state;
      this.log.push({ t: this.player.t, result });
    };
  }
  play(script: (p: Player) => unknown): this {
    script(this.player);
    return this;
  }
  get commands(): Command[] { return this.log.flatMap((l) => l.result.commands); }
  get position(): Point { return this.state.cursor.position!; }
  clear(): this {
    this.log.length = 0;
    return this;
  }
}
const buttons = (commands: readonly Command[]) => commands.filter((c) => c.type === 'button').map((c) => (c.isDown ? `xuống${c.clicks}` : 'lên'));

describe('[B2] bấm đúng chỗ', () => {
  it('khép ngón không kéo con trỏ đi: bấm cách chỗ đang ngắm dưới 15 px', () => {
    const desk = new Desk(airMouse).play((p) => p.to('point').hold(900));
    const aimed = desk.position;
    desk.clear().play((p) => p.to('closing25', 33).to('closing50', 33).to('closing75', 33).to('pinch', 33).hold(150));
    expect(buttons(desk.commands)).toEqual(['xuống1']);
    expect(distance(desk.position, aimed)).toBeLessThan(15);
  });

  it('nhả ở đúng chỗ đã nhấn, và mở ngón ra không làm con trỏ chao đi', () => {
    const desk = new Desk(airMouse).play((p) => p.to('point').hold(900).to('pinch', 100).hold(150));
    const pressed = desk.position;
    desk.clear().play((p) => p.to('point', 130).hold(500));
    expect(desk.commands[0], 'phải nhả trước rồi mới di').toMatchObject({ type: 'button', isDown: false });
    expect(Math.max(...desk.commands.flatMap((c) => (c.type === 'move' ? [distance(c.at, pressed)] : [0])))).toBeLessThan(25);
  });

  it('[B3] double click: lần bấm hai trùng khít chỗ lần đầu', () => {
    const desk = new Desk(airMouse).play((p) => p.to('point').hold(700).to('pinch', 66).hold(66));
    const first = desk.position;
    desk.play((p) => p.to('point', 66).move({ x: 0.505, y: 0.5 }, 66).hold(66).to('pinch', 66).hold(66));
    expect(buttons(desk.commands)).toEqual(['xuống1', 'lên', 'xuống2']);
    expect(desk.position).toEqual(first);
  });

  it('bấm chuột phải bằng chạm hai ngón: hai lệnh xuống và lên liền nhau, con trỏ đứng yên', () => {
    const desk = new Desk(airMouse).play((p) => p.to('point').hold(800));
    const aimed = desk.position;
    desk.clear().play((p) => p.to('victory', 66).hold(250).to('point', 66).hold(100));
    expect(desk.commands.filter((c) => c.type === 'button')).toEqual([{ type: 'button', button: 'right', isDown: true, clicks: 1 }, { type: 'button', button: 'right', isDown: false, clicks: 1 }]);
    expect(distance(desk.position, aimed)).toBeLessThan(15);
  });
});

describe('[B2] tay thật: bấm vào đúng chỗ ngay trước khi khép ngón', () => {
  const { aspect, frames } = loadRealHand();
  it.each(['absolute', 'relative'] as const)('chế độ %s', (mode) => {
    let state = initialSession();
    const log = frames.map((f) => {
      const result = stepSession(state, f.hands, f.t + 1000, { profile: profileWith({}, { mode }), displays: REAL, calibrations: [], displaySensitivity: {}, hand: 'right', cameraId: 'cam', aspect, isPaused: false });
      state = result.state;
      return { t: f.t / 1000, at: result.state.cursor.position, result };
    });
    for (const click of TRUTH.clicks) {
      const i = log.findIndex((l) => l.t >= click - 0.1 && l.result.commands.some((c) => c.type === 'button' && c.isDown));
      // Vị trí con trỏ trong nửa giây trước cú bấm phải có lúc trùng chỗ bấm, và quãng đó không phải lúc ngón đang tụt.
      const before = log.slice(i - 15, i - 2).flatMap((l) => (l.at ? [distance(l.at, log[i]!.at!)] : []));
      expect(Math.min(...before), `bấm lúc ${click}s`).toBeLessThan(30);
    }
  });
});

describe('[B1][F] tay thật', () => {
  const { pointing, circles, clicks } = loadRealMoves();
  const named = (segments: readonly RealSegment[]) => segments.map((s) => [s.name, s] as const);
  const replay = ({ frames, aspect }: RealSegment) => {
    let state = initialSession();
    return frames.map((f) => {
      const result = stepSession(state, f.hands, f.t + 1000, { profile: airMouse, displays: REAL, calibrations: [], displaySensitivity: {}, hand: 'right', cameraId: 'cam', aspect, isPaused: false });
      state = result.state;
      return { t: f.t / 1000, result, at: state.cursor.position, hand: state.gesture.hand, isPress: result.commands.some((c) => c.type === 'button' && c.isDown) };
    });
  };

  it.each(named(pointing))('%s: con trỏ không khựng lần nào', (_, segment) => {
    const phases = replay(segment).map((l) => l.result.view.phase);
    expect(phases.slice(phases.indexOf('move')).filter((phase) => phase !== 'move')).toEqual([]);
  });

  it.each(named(circles))('%s: con trỏ đi theo đúng đầu ngón, không bị ghìm lại', (_, segment) => {
    const gaps = replay(segment).flatMap(({ result, hand }) => {
      const { control, phase } = result.view;
      return control && hand && phase === 'move' ? [Math.hypot((control.x - hand.tip.x) / hand.palm.x, (control.y - hand.tip.y) / hand.palm.y)] : [];
    });
    // Ngón trỏ lao về phía ngón cái rồi mới lượn đi thì vẫn bị ghìm một nhịp, nhưng phải đuổi kịp ngay.
    expect(gaps.length).toBeGreaterThan(80);
    expect(gaps.filter((gap) => gap > 0.1).length / gaps.length).toBeLessThan(0.2);
    expect(gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length).toBeLessThan(0.06);
  });

  it('đang vẽ vòng nhanh mà ngón giữa bị nhận nhầm thoáng qua: con trỏ không giật lùi về chỗ cũ', () => {
    const log = replay(circles[1]!);
    const stops = log.flatMap((l, i) => (i > 0 && l.result.view.phase === 'tracking' && log[i - 1]!.result.view.phase === 'move' ? [distance(l.at!, log[i - 1]!.at!)] : []));
    expect(stops.length).toBeGreaterThan(0);
    expect(Math.max(...stops)).toBeLessThan(120);
  });

  it.each(named(clicks))('[B2] %s: bấm trúng chỗ đang ngắm và con trỏ không bị kéo đi trước khi bấm', (_, segment) => {
    const log = replay(segment);
    const [, from, to] = segment.expected[0]!;
    const i = log.findIndex((l) => l.isPress && l.t >= from && l.t <= to);
    expect(i, 'có bấm').toBeGreaterThan(0);
    const { t, at } = log[i]!;
    const gap = (l: { at: Point | null }) => distance(l.at!, at!);
    const aimed = log.filter((l) => l.at && t - l.t > 0.15 && t - l.t < 0.45).map(gap);
    expect(Math.min(...aimed), 'lệch khỏi chỗ ngắm (px)').toBeLessThan(20);
    expect(Math.max(...log.filter((l) => l.at && t - l.t > 0 && t - l.t < 0.14).map(gap)), 'bị kéo đi (px)').toBeLessThan(110);
  });
});

describe('[C2][C3][C4] ba chế độ màn hình', () => {
  it('[C2] Unified: tay quét ngang là con trỏ đi qua cả ba màn', () => {
    const three = LAYOUTS['ba màn cùng lúc']!;
    const desk = new Desk(profileWith({ mode: 'unified' }), three).play((p) => p.to('point').hold(500).move({ x: 0.25, y: 0.5 }, 700).hold(200)).clear().play((p) => p.move({ x: 0.85, y: 0.5 }, 1500).hold(300));
    const visited = desk.commands.filter((c) => c.type === 'move').map((c) => displayAt(three, c.at)?.id);
    expect([...new Set(visited)]).toEqual(['A', 'B', 'C']);
  });

  it.each(REAL.map((d) => d.id))('[C3] Single: chỉ điều khiển trong %s', (id) => {
    const desk = new Desk(profileWith({ mode: 'single', target: id }, { mode: 'absolute' }), REAL).play((p) => p.to('point').hold(500).move({ x: 0.9, y: 0.9 }, 1200).move({ x: 0.9, y: 0.55 }, 800).move({ x: 0.1, y: 0.9 }, 1200));
    const moves = desk.commands.filter((c) => c.type === 'move');
    expect(moves.length).toBeGreaterThan(30);
    expect(new Set(moves.map((c) => displayAt(REAL, c.at)?.id))).toEqual(new Set([id]));
  });

  const swipe = (dx: number, dy = 0) => (p: Player) => p.to('palm').hold(320).move({ x: 0.5 + dx, y: 0.5 + dy }, 250).hold(200);
  const switches = (desk: Desk) => desk.log.map((l) => l.result.switchedTo).filter(Boolean);
  const centerOf = (id: string) => center(REAL.find((d) => d.id === id)!.pixels);

  it('[C4] mặc định mỗi lúc một màn, bắt đầu ở màn đang có con trỏ thật', () => {
    expect(airMouse.displays.mode).toBe('switching');
    for (const { id } of REAL) expect(new Desk(airMouse, REAL, undefined, centerOf(id)).play((p) => p.to('point').hold(500)).state.targetId).toBe(id);
    expect(new Desk(airMouse).play((p) => p.to('point').hold(500)).state.targetId).toBe('eDP-1');
  });

  it('[C4] đẩy tay hết cỡ về mọi phía, con trỏ vẫn ở trong màn đang điều khiển', () => {
    const desk = new Desk(airMouse).play((p) => p.to('point').hold(500).move({ x: 0.95, y: 0.5 }, 300).move({ x: 0.5, y: 0.05 }, 300).move({ x: 0.05, y: 0.5 }, 300));
    expect(new Set(desk.commands.flatMap((c) => (c.type === 'move' ? [displayAt(REAL, c.at)?.id] : [])))).toEqual(new Set(['eDP-1']));
  });

  it('[C4] vuốt phải sang màn bên phải theo bố cục thật, con trỏ tới giữa màn đó; vuốt trái là quay về', () => {
    const desk = new Desk(airMouse, REAL, { x: 0.3, y: 0.5 }).play((p) => p.to('point').hold(500)).clear().play(swipe(0.25));
    expect(switches(desk)).toEqual(['DP-1']);
    expect(desk.position).toEqual(centerOf('DP-1'));
    desk.clear().play((p) => p.to('point').hold(900)).play(swipe(-0.25));
    expect(switches(desk)).toEqual(['eDP-1']);
  });

  it('[C4] sang màn mới: tay chỉ ở đâu thì con trỏ cũng bắt đầu từ giữa màn đó', () => {
    const desk = new Desk(airMouse, REAL, { x: 0.3, y: 0.5 }).play((p) => p.to('point').hold(500)).play(swipe(0.25)).play((p) => p.to('point').hold(600));
    expect(distance(desk.position, centerOf('DP-1'))).toBeLessThan(60);
  });

  it('[C4] vuốt về phía không có màn nào thì đi vòng sang màn khác', () => {
    const desk = new Desk(airMouse, REAL, { x: 0.7, y: 0.5 }).play((p) => p.to('point').hold(500)).play(swipe(-0.25));
    expect(switches(desk)).toEqual(['HDMI-1']);
  });

  it.each(['single', 'unified'] as const)('chế độ %s: vuốt không chuyển màn và không phát lệnh nào', (mode) => {
    const desk = new Desk(profileWith({ mode, target: 'eDP-1' }), REAL, { x: 0.3, y: 0.5 }).play((p) => p.to('point').hold(500)).clear().play(swipe(0.25));
    expect(desk.commands.filter((c) => c.type !== 'move')).toEqual([]);
    expect(switches(desk)).toEqual([]);
  });

  it('khoá một màn: cử chỉ được gán "sang màn kế tiếp" vẫn đổi được màn mục tiêu', () => {
    const profile = { ...profileWith({ mode: 'single', target: 'eDP-1' }), mappings: [createMapping('next', ['Closed_Fist'], { type: 'display', to: 'next' })] };
    expect(switches(new Desk(profile).play((p) => p.to('point').hold(500).to('fist').hold(600)))).toEqual(['DP-1']);
  });
});

describe('[C6] cấu hình màn hình đổi khi đang chạy', () => {
  const without = (id: string) => layout('HDMI-1 1920x1080+0+0', 'eDP-1 1920x1200+0+1080 primary', 'DP-1 1080x1920+1920+0').filter((d) => d.id !== id);

  it('đang kéo mà rút màn: nhả chuột ngay, không kéo tiếp, con trỏ về trong màn còn lại', () => {
    const desk = new Desk(airMouse, REAL, undefined, { x: 2400, y: 900 }).play((p) => p.to('point').hold(600).to('pinch').hold(120).move({ x: 0.55, y: 0.5 }, 300));
    expect(displayAt(REAL, desk.position)?.id).toBe('DP-1');
    desk.displays = without('DP-1');
    desk.clear().play((p) => p.hold(33));
    expect(buttons(desk.commands)).toEqual(['lên']);
    desk.play((p) => p.hold(1500));
    expect(buttons(desk.commands)).toEqual(['lên']);
    expect(displayAt(desk.displays, desk.position)).toBeDefined();
  });

  it('[C3] màn mục tiêu bị rút: về màn chính, có báo chuyển màn', () => {
    const desk = new Desk(profileWith({ mode: 'single', target: 'DP-1' })).play((p) => p.to('point').hold(500));
    desk.displays = without('DP-1');
    desk.clear().play((p) => p.hold(200));
    expect(desk.log.map((l) => l.result.switchedTo).filter(Boolean)).toEqual(['eDP-1']);
    expect(displayAt(desk.displays, desk.position)?.id).toBe('eDP-1');
  });

  it('sau khi đổi bố cục, mọi toạ độ gửi đi đều nằm trong bố cục mới', () => {
    const desk = new Desk(profileWith({ mode: 'unified' }), REAL, { x: 0.3, y: 0.8 }).play((p) => p.to('point').hold(500));
    desk.displays = without('DP-1');
    desk.clear().play((p) => p.move({ x: 0.8, y: 0.2 }, 800).move({ x: 0.2, y: 0.8 }, 800));
    for (const c of desk.commands) if (c.type === 'move') expect(displayAt(desk.displays, c.at)).toBeDefined();
  });

  it('màn nhân bản không tạo thêm vùng điều khiển', () => {
    const mirrored = layout('A 1920x1080+0+0 primary', 'B 1920x1080+0+0');
    const desk = new Desk(profileWith({ mode: 'switching' }), mirrored, { x: 0.3, y: 0.5 }).play((p) => p.to('point').hold(500).to('palm').hold(320).move({ x: 0.75, y: 0.5 }, 250));
    expect(desk.state.targetId).toBe('A');
  });

  it('không còn màn nào thì không gửi lệnh di chuyển và không lỗi', () => {
    const desk = new Desk(airMouse, []).play((p) => p.to('point').hold(500).move({ x: 0.7, y: 0.5 }, 300));
    expect(desk.commands).toEqual([]);
  });
});
