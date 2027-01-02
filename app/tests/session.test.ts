import { Desk as FullDesk } from './desk';
import { describe, expect, it } from 'vitest';
import { initialSession, stepSession, type Command, type SessionContext, type SessionResult, type SessionState } from '../src/engines/session';
import { startCalibration, stepCalibration } from '../src/engines/pointer/calibration';
import { DEFAULT_RANGE } from '../src/engines/pointer/range';
import { displayAt, type Display } from '../src/engines/pointer/topology';
import type { Config } from '../src/shared/config';
import { distance, type Point } from '../src/shared/geometry';
import { layout, LAYOUTS } from './displays';
import { Player, type Shape } from './player';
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

/** Người dùng tựa lưng, tay tựa yên: chỉ cổ tay và ngón cử động, biên độ nhỏ. */
describe('[B1] tay tựa yên vẫn đưa được con trỏ', () => {
  /** Con trỏ và chỗ nghỉ của tay đều ở giữa màn, để đi hướng nào cũng còn chỗ. */
  const aiming = () => {
    const desk = new Desk({ range: { ...DEFAULT_RANGE, rest: { x: 0.5, y: 0.5 } } });
    return desk.play((p) => p.to('point').hold(900));
  };
  const went = (desk: Desk, script: (p: Player) => unknown): Point => {
    const { x, y } = desk.position;
    desk.clear().play(script);
    return { x: desk.position.x - x, y: desk.position.y - y };
  };

  it.each([['phải', 25], ['trái', -25]] as const)('chỉ ngón trỏ đưa sang %s: con trỏ sang theo cả phần tư màn', (_, side) => {
    const { x, y } = went(aiming(), (p) => p.aim({ side }, 300).hold(300));
    expect(x * Math.sign(side)).toBeGreaterThan(400);
    expect(Math.abs(y)).toBeLessThan(Math.abs(x) / 2);
  });

  it('chỉ ngón trỏ chúi xuống rồi ngẩng lên: con trỏ xuống theo, rồi về gần chỗ cũ', () => {
    const desk = aiming();
    const { y } = went(desk, (p) => p.aim({ down: 15 }, 300).hold(400));
    expect(y).toBeGreaterThan(150);
    expect(Math.abs(y + went(desk, (p) => p.aim({ down: 0 }, 300).hold(400)).y)).toBeLessThan(y * 0.25);
    expect(buttons(desk.commands)).toEqual([]);
  });

  it('chỉ xoay cổ tay: con trỏ đi theo đầu ngón, không phải theo lòng bàn tay', () => {
    expect(went(aiming(), (p) => p.bend({ roll: 15 }, 300).hold(300)).x).toBeGreaterThan(400);
  });

  it('hiệu chỉnh chỉ bằng ngón trỏ, bàn tay không nhúc nhích: qua đủ năm bước, rồi chính ngón đó đưa con trỏ tới cả bốn mép', () => {
    const { id, pixels: { x, y, width, height } } = REAL.find((d) => d.isPrimary)!;
    const { log } = new Desk({ displayId: id }).play((p) => p.to('point').hold(3200).aim({ side: -25 }, 400).hold(1200).aim({ side: 25 }, 600).hold(1200).aim({ side: 0 }, 400).hold(7000).aim({ down: 50 }, 500).hold(1200));
    const { range } = log.reduce((measured, { t, result: { state: { gesture: { hand, aiming: { isOn } } }, view: { control } } }) =>
      (measured.range ? measured : stepCalibration(measured, hand && control && isOn ? { control, palm: hand.palm } : null, t)), startCalibration());
    expect(range).not.toBeNull();

    /** Đưa ngón từ đầu này sang đầu kia tầm của nó, hai lượt. */
    const sweep = (p: Player, from: object, to: object) => [from, to, from, to].reduce<Player>((player, end) => player.aim(end, 500).hold(400), p);
    const at = moves(new Desk({ displayId: id, range }).play((p) => sweep(sweep(p.to('point').hold(900), { side: -25 }, { side: 25 }).aim({ side: 0 }, 400), { down: 0 }, { down: 50 })).commands);
    const [xs, ys] = [at.map((p) => p.x), at.map((p) => p.y)];
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([x, x + width - 1, y, y + height - 1]);
  });

  it('đang kéo mà chỉ xoay cổ tay: thứ đang kéo đi theo chỗ hai ngón chụm', () => {
    const desk = aiming().play((p) => p.to('pinch', 100).hold(400).move({ x: 0.53, y: 0.5 }, 200).hold(200));
    expect(desk.log.at(-1)!.result.view.phase).toBe('dragging');
    expect(went(desk, (p) => p.bend({ roll: 15 }, 300).hold(300)).x).toBeGreaterThan(300);
    expect(buttons(desk.commands)).toEqual([]);
  });

  it('chụm ngón giữ yên rồi chỉ xoay cổ tay, bàn tay không đi: vẫn bôi chọn được, bắt đầu đúng chỗ đang ngắm', () => {
    const desk = aiming();
    const aimed = desk.position;
    desk.clear().play((p) => p.to('pinch', 100).hold(400));
    expect(buttons(desk.commands)).toEqual(['left xuống1']);
    expect(distance(desk.position, aimed)).toBeLessThan(15);
    const { x } = went(desk, (p) => p.bend({ roll: 25 }, 500).hold(200));
    expect(desk.log.at(-1)!.result.view.phase).toBe('dragging');
    expect(x).toBeGreaterThan(200);
    desk.clear().play((p) => p.to('point', 130).hold(300));
    expect(buttons(desk.commands)).toEqual(['left lên']);
  });

  it('kéo xong nhả ra rồi bấm lại ngay: cú sau rơi đúng chỗ vừa thả, không về chỗ ngón kéo tới lúc nhả', () => {
    const desk = aiming().play((p) => p.to('pinch', 100).hold(400).bend({ roll: 25 }, 400).hold(200).to('point', 100));
    const dropped = desk.position;
    desk.clear().play((p) => p.hold(33).to('pinch', 66).hold(300));
    expect(buttons(desk.commands)).toEqual(['left xuống1']);
    expect(distance(desk.position, dropped)).toBeLessThan(15);
  });

  it('giữ yên rồi mở ngón ra: là một cú bấm, không thành kéo nên bấm tiếp ngay vẫn là double click', () => {
    const desk = aiming().play((p) => p.to('pinch', 100).hold(330).to('point', 100));
    expect(desk.log.some(({ result }) => result.view.phase === 'dragging')).toBe(false);
    desk.clear().play((p) => p.hold(66).to('pinch', 66).hold(66));
    expect(buttons(desk.commands)).toEqual(['left xuống2']);
  });

  it('bấm xong bàn tay hạ về chỗ cũ: con trỏ ở lại chỗ vừa bấm', () => {
    const desk = aiming().play((p) => p.to('pinch', 100, { x: 0.5, y: 0.485 }).hold(66));
    const { x, y } = went(desk, (p) => p.to('point', 130, { x: 0.5, y: 0.5 }).hold(500));
    expect(Math.hypot(x, y)).toBeLessThan(25);
    expect(buttons(desk.commands)).toEqual(['left xuống1', 'left lên']);
  });

  it('đang đưa cả tay mà ngón giữa duỗi ra hay khép lại: con trỏ vẫn đi cùng bàn tay, không đứng chờ xem có phải bấm chuột phải không', () => {
    const across = (shape: Shape) => went(aiming(), (p) => p.to(shape, 200, { x: 0.58, y: 0.5 })).x;
    expect(across('victory')).toBeGreaterThan(across('point') / 2);
  });

  it('co ngón để nghỉ rồi chỉ lại chỗ khác, như nhấc chuột lên đặt lại: con trỏ ở yên', () => {
    const { x, y } = went(aiming(), (p) => p.to('fist', 130).hold(400).aim({ side: -20 }, 100).to('point', 130).hold(500));
    expect(Math.hypot(x, y)).toBeLessThan(40);
  });
});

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

describe('[P10] nhích thật chậm', () => {
  it('con trỏ thật vẫn tới đúng chỗ: lúc bấm, chỗ gửi đi cách chỗ đang ngắm không quá 1 px', () => {
    for (const x of [0.025, 0.05, 0.1]) for (const way of [1, -1]) {
      const desk = new FullDesk([]).play((p) => p.to('point').hold(800).sway({ x: x * way, y: 0 }, 1320).hold(700));
      const sent = desk.commands.findLast((c) => c.type === 'move')!.at;
      const aimed = desk.state.cursor.position!;
      expect(Math.hypot(sent.x - aimed.x, sent.y - aimed.y), `${x * way}`).toBeLessThan(1);
    }
  });
});
