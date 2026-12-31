import { describe, expect, it } from 'vitest';
import { initialSession, stepSession, type Command, type SessionContext, type SessionResult, type SessionState } from '../src/engines/session';
import { displayAt, type Display } from '../src/engines/pointer/topology';
import type { Config } from '../src/shared/config';
import { distance, type Point } from '../src/shared/geometry';
import { layout, LAYOUTS } from './displays';
import { Player } from './player';
import { loadRealHand, loadRealMoves, TRUTH, type RealSegment } from './realHand';

const REAL = LAYOUTS['bố cục máy thật']!;
const contextOf = (config: Partial<Config>, displays: readonly Display[], aspect = 16 / 9): SessionContext =>
  ({ config: { hand: 'right', speed: 1, displayId: null, range: null, ...config }, displays, aspect, isPaused: false });

/** Phát kịch bản tay qua cả phiên; cho phép đổi màn hình hoặc cấu hình giữa chừng. */
class Desk {
  state: SessionState = initialSession();
  readonly log: { t: number; result: SessionResult }[] = [];
  private readonly player = new Player();
  constructor(public config: Partial<Config> = {}, public displays: readonly Display[] = REAL) {
    const feed = this.player.feed.bind(this.player);
    this.player.feed = (hands) => {
      feed(hands);
      const result = stepSession(this.state, hands, this.player.t, contextOf(this.config, this.displays));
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
const buttons = (commands: readonly Command[]) => commands.flatMap((c) => (c.type === 'button' ? [`${c.button} ${c.isDown ? `xuống${c.clicks}` : 'lên'}`] : []));
const moves = (commands: readonly Command[]) => commands.flatMap((c) => (c.type === 'move' ? [c.at] : []));

describe('[B2] bấm đúng chỗ', () => {
  it('khép ngón không kéo con trỏ đi: bấm cách chỗ đang ngắm dưới 15 px', () => {
    const desk = new Desk().play((p) => p.to('point').hold(900));
    const aimed = desk.position;
    desk.clear().play((p) => p.to('closing25', 33).to('closing50', 33).to('closing75', 33).to('pinch', 33).hold(400));
    expect(buttons(desk.commands)).toEqual(['left xuống1']);
    expect(distance(desk.position, aimed)).toBeLessThan(15);
  });

  it('đang đưa tay ngang mà bấm luôn: ngón trỏ co xuống không kéo con trỏ tụt theo', () => {
    const desk = new Desk().play((p) => p.to('point').hold(900).move({ x: 0.53, y: 0.5 }, 260));
    const { y } = desk.position;
    desk.clear().play((p) => p.to('pinch', 260, { x: 0.56, y: 0.5 }).hold(66).to('point', 100));
    expect(buttons(desk.commands)).toEqual(['left xuống1', 'left lên']);
    expect(Math.max(...moves(desk.commands).map((at) => at.y - y))).toBeLessThan(20);
  });

  it('nhả ở đúng chỗ đã nhấn, và mở ngón ra không làm con trỏ chao đi', () => {
    const desk = new Desk().play((p) => p.to('point').hold(900).to('pinch', 100).hold(400));
    const pressed = desk.position;
    desk.clear().play((p) => p.to('point', 130).hold(500));
    expect(desk.commands[0], 'phải nhả trước rồi mới di').toMatchObject({ type: 'button', isDown: false });
    expect(Math.max(0, ...moves(desk.commands).map((at) => distance(at, pressed)))).toBeLessThan(25);
  });

  it('[B3] double click: lần bấm hai trùng khít chỗ lần đầu', () => {
    const desk = new Desk().play((p) => p.to('point').hold(700).to('pinch', 66).hold(66).to('point', 66));
    const first = desk.position;
    desk.play((p) => p.move({ x: 0.505, y: 0.5 }, 66).hold(66).to('pinch', 66).hold(66));
    expect(buttons(desk.commands)).toEqual(['left xuống1', 'left lên', 'left xuống2']);
    expect(desk.position).toEqual(first);
  });

  it('chuột phải: hai lệnh xuống và lên liền nhau', () => {
    const desk = new Desk().play((p) => p.to('ready').hold(800)).clear().play((p) => p.to('touchMiddle').hold(200).to('ready').hold(100));
    expect(buttons(desk.commands)).toEqual(['right xuống1', 'right lên']);
  });
});

/** Toạ độ tay của người dùng thật, ghi hồi con trỏ còn theo cách cũ: chỉ dùng để kiểm cú chạm và chỗ bấm. */
describe('[B1][B2][F] tay thật', () => {
  const { pointing, circles, clicks } = loadRealMoves();
  const named = (segments: readonly RealSegment[]) => segments.map((s) => [s.name, s] as const);
  const replay = ({ frames, aspect }: Pick<RealSegment, 'frames' | 'aspect'>) => {
    let state = initialSession();
    return frames.map((f) => {
      const result = stepSession(state, f.hands, f.t + 1000, contextOf({}, REAL, aspect));
      state = result.state;
      return { t: f.t / 1000, at: state.cursor.position, phase: result.view.phase, act: result.view.act, isNew: state.gesture.contact?.since === f.t + 1000 };
    });
  };

  it('video 44 giây: nhận đủ các cú chạm nhìn thấy, trễ không quá 100 ms', () => {
    const log = replay(loadRealHand());
    for (const click of TRUTH.clicks) expect(log.filter((l) => l.isNew && l.t >= click - 0.05 && l.t <= click + 0.1), `chạm lúc ${click}s`).toHaveLength(1);
  });

  it.each(named(clicks))('%s: bấm trái trong lúc tay đang làm cú đó', (_, segment) => {
    const [, from, to] = segment.expected[0]!;
    // Bấm nhanh thì gửi lúc ngón mở ra, giữ thì gửi sau 250 ms, nên muộn hơn lúc chạm.
    expect(replay(segment).filter((l) => l.act === 'left' && l.t >= from && l.t <= to + 0.3)).toHaveLength(1);
  });

  it('di chuột liên tục, ngón cái lúc gần lúc xa: con trỏ không khựng, không bấm nhầm', () => {
    const log = replay(pointing[0]!);
    const phases = log.map((l) => l.phase);
    expect(phases.slice(phases.indexOf('move')).filter((phase) => phase !== 'move').length).toBeLessThan(phases.length * 0.1);
    expect(log.flatMap((l) => (l.act ? [l.act] : []))).toEqual([]);
  });

  it.each(named(circles))('%s: vẽ vòng không ra việc gì', (_, segment) => {
    expect(replay(segment).flatMap((l) => (l.act ? [l.act] : []))).toEqual([]);
  });
});

describe('[C3][C6] màn hình', () => {
  it.each(REAL.map((d) => d.id))('chọn %s thì con trỏ chỉ ở trong màn đó', (id) => {
    const desk = new Desk({ displayId: id }).play((p) => p.to('point').hold(500).move({ x: 0.9, y: 0.8 }, 1200).move({ x: 0.9, y: 0.4 }, 800).move({ x: 0.1, y: 0.8 }, 1200));
    expect(moves(desk.commands).length).toBeGreaterThan(15);
    expect(new Set(moves(desk.commands).map((at) => displayAt(REAL, at)?.id))).toEqual(new Set([id]));
  });

  const SIDE = layout('A 1920x1080+0+0 primary', 'B 1920x1080+1920+0');
  const sweep = (p: Player) => p.to('point').hold(600).move({ x: 0.9, y: 0.5 }, 700).hold(200).to('fist').hold(300).move({ x: 0.5, y: 0.5 }, 400).to('point').hold(600).move({ x: 0.8, y: 0.5 }, 700);

  it('dùng mọi màn: đẩy qua mép là con trỏ sang màn bên cạnh, kéo ngược lại thì về', () => {
    const desk = new Desk({}, SIDE).play(sweep);
    expect(displayAt(SIDE, desk.position)?.id).toBe('B');
    desk.play((p) => p.move({ x: 0.1, y: 0.5 }, 900));
    expect(displayAt(SIDE, desk.position)?.id).toBe('A');
    expect(buttons(desk.commands)).toEqual([]);
  });

  it('đang kéo thì mang luôn sang màn bên cạnh, không nhả giữa chừng', () => {
    const desk = new Desk({}, SIDE).play((p) => p.to('point').hold(600).move({ x: 0.75, y: 0.5 }, 500).to('pinch', 100).hold(400).move({ x: 0.98, y: 0.5 }, 700).hold(200));
    expect(displayAt(SIDE, desk.position)?.id).toBe('B');
    expect(buttons(desk.commands)).toEqual(['left xuống1']);
    desk.play((p) => p.to('point', 100).hold(300));
    expect(buttons(desk.commands)).toEqual(['left xuống1', 'left lên']);
    expect(displayAt(SIDE, desk.position)?.id).toBe('B');
  });

  it('đang kéo mà rút màn: nhả chuột ngay, không kéo tiếp, con trỏ về trong màn còn lại', () => {
    const desk = new Desk({ displayId: 'DP-1' }).play((p) => p.to('point').hold(600).to('pinch').hold(400).move({ x: 0.55, y: 0.5 }, 300));
    expect(displayAt(REAL, desk.position)?.id).toBe('DP-1');
    desk.displays = layout('HDMI-1 1920x1080+0+0', 'eDP-1 1920x1200+0+1080 primary');
    desk.clear().play((p) => p.hold(1500));
    expect(desk.log[0]!.result.commands[0]).toMatchObject({ type: 'button', isDown: false });
    expect(buttons(desk.commands)).toEqual(['left lên']);
    expect(displayAt(desk.displays, desk.position)).toBeDefined();
  });

  it('không còn màn nào thì không gửi lệnh nào và không lỗi', () => {
    expect(new Desk({}, []).play((p) => p.to('point').hold(500).move({ x: 0.7, y: 0.5 }, 300)).commands).toEqual([]);
  });
});
