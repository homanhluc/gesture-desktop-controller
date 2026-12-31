import { describe, expect, it } from 'vitest';
import { initialSession, stepSession, type BoundSign, type Command, type SessionState } from '../src/engines/session';
import { SAMPLE_TAKES, shapeOf, startSampling, stepSampling, type HandSample, type Sampling } from '../src/engines/gesture';
import type { Rect } from '../src/shared/geometry';
import { LAYOUTS } from './displays';
import { ASPECT, blend, Player, shape, type Shape } from './player';

const DISPLAYS = LAYOUTS['bố cục máy thật']!;
const ILY: BoundSign = { id: 'ily', takes: [shapeOf(shape('ily'), 'right')], keys: ['Ctrl', 'C'], repeats: false };
const FAR: Rect = { x: 0.05, y: 0.05, width: 0.1, height: 0.17 };

/** Kịch bản tay đi qua cả phiên, có mẫu cử chỉ và có khung mặt. */
class Desk {
  state: SessionState = initialSession();
  commands: Command[] = [];
  away = 0;
  head: Rect | null = null;
  private readonly player = new Player();
  constructor(public signs: readonly BoundSign[] = [ILY], public isPaused = false) {
    this.player.feed = (hands) => {
      this.player.t += 33;
      const { state, commands, view } = stepSession(this.state, hands, this.player.t, { config: { hand: 'right', speed: 1, displayId: null, range: null }, displays: DISPLAYS, aspect: ASPECT, isPaused: this.isPaused, signs: this.signs, head: this.head });
      this.state = state;
      this.commands.push(...commands);
      if (view.isAway) this.away++;
    };
  }
  play(script: (p: Player) => unknown): this {
    script(this.player);
    return this;
  }
  get done(): string[] { return this.commands.flatMap((c) => (c.type === 'move' ? [] : c.type === 'keys' ? [c.keys.join('+')] : c.type === 'button' ? [`${c.button} ${c.isDown ? 'xuống' : 'lên'}`] : [c.type])); }
}

describe('[F2] cử chỉ riêng', () => {
  it('giơ yên nửa giây thì bấm đúng một lần, giữ bao lâu cũng vậy, và mở tay ra không mở ứng dụng', () => {
    const desk = new Desk().play((p) => p.to('point').hold(800).to('ily', 100).hold(350));
    expect(desk.done).toEqual([]);
    expect(desk.play((p) => p.hold(3000).to('palm', 100).hold(200).to('point', 100).hold(300)).done).toEqual(['Ctrl+C']);
  });

  it('âm lượng thì giữ là làm lại đều đều', () => {
    const { done } = new Desk([{ ...ILY, repeats: true, keys: ['VolumeUp'] }]).play((p) => p.to('point').hold(800).to('ily', 100).hold(2500));
    expect(done.length).toBeGreaterThan(5);
    expect(new Set(done)).toEqual(new Set(['VolumeUp']));
  });

  it('lướt qua thế đó, đang tạm dừng, hay chưa có mẫu nào thì không làm gì', () => {
    const show = (p: Player) => p.to('point').hold(800).to('ily', 100).hold(2000);
    expect(new Desk().play((p) => p.to('point').hold(800).to('ily', 100).hold(200).to('point', 100).hold(800)).done).toEqual([]);
    expect(new Desk([ILY], true).play(show).done).toEqual([]);
    expect(new Desk([]).play(show).done).toEqual([]);
  });

  it('thao tác chuột bình thường không bị nhận thành cử chỉ riêng', () => {
    const work = (p: Player) => p.to('point').hold(900).to('pinch', 100).hold(100).to('point', 100).hold(600).to('fist', 150).hold(1500).to('point', 100).hold(500);
    const { done } = new Desk().play(work);
    expect(done).toContain('left xuống');
    expect(done).toEqual(new Desk([]).play(work).done);
  });

  it('con trỏ đứng yên trong lúc giơ, để phím tới đúng chỗ đang xem', () => {
    const desk = new Desk().play((p) => p.to('point').hold(800).to('ily', 100).hold(300));
    const at = desk.state.cursor.position!;
    desk.play((p) => p.hold(1500));
    expect(Math.hypot(desk.state.cursor.position!.x - at.x, desk.state.cursor.position!.y - at.y)).toBeLessThan(2);
  });
});

/** Tay ảo to hơn mặt trong ảnh nhiều, nên thu nhỏ quanh tâm để ra cỡ tay đặt sát mặt. */
const small = (hand: HandSample): HandSample => ({ ...hand, landmarks: hand.landmarks.map((p) => ({ x: 0.5 + (p.x - 0.5) * 0.5, y: 0.5 + (p.y - 0.5) * 0.5, z: p.z })) });

describe('[A5] tay đang làm việc khác', () => {
  const FACE: Rect = { x: 0.38, y: 0.25, width: 0.24, height: 0.42 };
  const session = (head: Rect | null) => {
    let state = initialSession();
    const done: Command[] = [];
    let isAway = false;
    let t = 1000;
    const feed = (name: Shape, ms: number) => {
      for (let i = 0; i * 33 < ms; i++) {
        const result = stepSession(state, [small(blend(shape(name), shape(name), 0))], (t += 33), { config: { hand: 'right', speed: 1, displayId: null, range: null }, displays: DISPLAYS, aspect: ASPECT, isPaused: false, head });
        [state, isAway] = [result.state, result.view.isAway];
        done.push(...result.commands.filter((c) => c.type !== 'move'));
      }
    };
    // Mặt được thấy trước khi tay che.
    state = stepSession(state, [], t, { config: { hand: 'right', speed: 1, displayId: null, range: null }, displays: DISPLAYS, aspect: ASPECT, isPaused: false, head }).state;
    for (let n = 0; n < 4; n++) { feed('point', 600); feed('pinch', 130); feed('point', 200); feed('palm', 300); }
    return { done, isAway };
  };

  it('cùng một chuỗi cử động: ở xa mặt thì là lệnh, ở trên mặt thì không là gì cả', () => {
    expect(session(FAR).done.length).toBeGreaterThan(0);
    expect(session(FAR).isAway).toBe(false);
    expect(session(FACE)).toEqual({ done: [], isAway: true });
  });
});

describe('[F3] ghi mẫu', () => {
  const at = { x: 0.5, y: 0.5 };
  const show = (state: Sampling, name: Shape | null, ms: number, from: number, signs: readonly BoundSign[] = [], view = 0): Sampling => {
    for (let t = 0; t <= ms; t += 33) state = stepSampling(state, name ? { shape: shapeOf(shape(name, view), 'right'), center: at, palm: { x: 0.1, y: 0.15 } } : null, signs, from + t);
    return state;
  };

  it('giơ yên ba lần, thả ra giữa các lần, là đủ', () => {
    let state = startSampling();
    for (let n = 0; n < SAMPLE_TAKES; n++) state = show(show(state, 'ily', 3000, n * 5000), null, 200, n * 5000 + 3100);
    expect(state).toMatchObject({ problem: null });
    expect(state.takes).toHaveLength(SAMPLE_TAKES);
  });

  it('giống thế thường ngày hoặc trùng cử chỉ đã có thì nói rõ và không ghi', () => {
    for (const name of ['fist', 'palm', 'pinch', 'point', 'victory'] as const) expect(show(startSampling(), name, 1200, 0), name).toMatchObject({ takes: [], problem: 'everyday' });
    expect(show(startSampling(), 'ily', 1200, 0, [ILY])).toMatchObject({ takes: [], problem: 'taken' });
  });

  it('lần sau khác lần đầu thì đòi giơ lại', () => {
    const first = show(show(startSampling(), 'ily', 1200, 0), null, 200, 1300);
    const twisted = shapeOf(shape('ily'), 'right').map((v, i) => (i >= 60 ? -v : v));
    let state = first;
    for (let t = 2000; t <= 3300; t += 33) state = stepSampling(state, { shape: twisted, center: at, palm: { x: 0.1, y: 0.15 } }, [], t);
    expect(state.takes).toHaveLength(1);
    expect(state.problem).toBe('different');
  });
});
