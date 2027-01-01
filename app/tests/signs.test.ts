import { describe, expect, it } from 'vitest';
import { initialSession, stepSession, USUAL_JOBS, type BoundSign, type Command } from '../src/engines/session';
import { SAMPLE_TAKES, shapeOf, startSampling, stepSampling, type HandSample, type Sampling } from '../src/engines/gesture';
import { extractFeatures } from '../src/engines/gesture/landmarks';
import { bind } from '../src/main/signs';
import { defaultConfig, isTooQuick, waitMs, type Config } from '../src/shared/config';
import { distance, type Rect } from '../src/shared/geometry';
import { CLOSE_GRIP_MS, CLOSE_HOLD_MS, VICTORY_HOLD, WHEEL_HOLD } from '../src/shared/gestures';
import type { Key } from '../src/shared/keys';
import { MODES, type Mode } from '../src/shared/wheel';
import { Desk, ILY } from './desk';
import { LAYOUTS } from './displays';
import { ASPECT, blend, Player, shape, type Shape } from './player';

const DISPLAYS = LAYOUTS['bố cục máy thật']!;
const FAR: Rect = { x: 0.05, y: 0.05, width: 0.1, height: 0.17 };

describe('[F2] cử chỉ riêng', () => {
  it('giơ yên nửa giây thì bấm đúng một lần, giữ bao lâu cũng vậy, và mở tay ra không mở ứng dụng', () => {
    const desk = new Desk().play((p) => p.to('point').hold(800).to('ily', 100).hold(350));
    expect(desk.done).toEqual([]);
    expect(desk.play((p) => p.hold(3000).to('palm', 100).hold(200).to('point', 100).hold(300)).done).toEqual(['Ctrl+C']);
  });

  it('âm lượng thì giữ là làm lại đều đều', () => {
    const { done } = new Desk([{ ...ILY, repeats: true, commands: [{ type: 'keys', keys: ['VolumeUp'] }] }]).play((p) => p.to('point').hold(800).to('ily', 100).hold(2500));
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
  const sampled = (name: Shape, view = 0) => { const hand = shape(name, view); return { ...extractFeatures(hand, ASPECT), shape: shapeOf(hand, 'right') }; };
  const show = (state: Sampling, name: Shape | null, ms: number, from: number, signs: readonly BoundSign[] = [], view = 0): Sampling => {
    for (let t = 0; t <= ms; t += 33) state = stepSampling(state, name && sampled(name, view), signs, from + t);
    return state;
  };

  it('giơ yên ba lần, thả ra giữa các lần, là đủ', () => {
    let state = startSampling();
    for (let n = 0; n < SAMPLE_TAKES; n++) state = show(show(state, 'ily', 3000, n * 5000), null, 200, n * 5000 + 3100);
    expect(state).toMatchObject({ problem: null });
    expect(state.takes).toHaveLength(SAMPLE_TAKES);
  });

  it('giống thế thường ngày hoặc trùng cử chỉ đã có thì nói rõ và không ghi', () => {
    for (const name of ['fist', 'palm', 'pinch', 'point', 'burst'] as const) expect(show(startSampling(), name, 1200, 0), name).toMatchObject({ takes: [], problem: 'everyday' });
    expect(show(startSampling(), 'ily', 1200, 0, [ILY])).toMatchObject({ takes: [], problem: 'taken' });
  });

  it('giơ một thao tác có sẵn thì chỉ sang nút Đổi của nó', () => {
    for (const name of ['victory', 'touchMiddle'] as const) expect(show(startSampling(), name, 1200, 0), name).toMatchObject({ takes: [], problem: 'builtin' });
  });

  // Tay ảo giơ mỗi ngón út: đang chỉ mà đổi sang thế này trong 200 ms thì lần nào cũng thành nhấn giữ chuột trái.
  it('ngón cái tựa lên ngón trỏ thì không nhận, vì lúc dùng sẽ ra chuột trái', () => {
    expect(show(startSampling(), 'flickPinky', 1200, 0)).toMatchObject({ takes: [], problem: 'everyday' });
  });

  it('lần sau khác lần đầu thì đòi giơ lại', () => {
    const first = show(show(startSampling(), 'ily', 1200, 0), null, 200, 1300);
    const twisted = shapeOf(shape('ily'), 'right').map((v, i) => (i >= 60 ? -v : v));
    let state = first;
    for (let t = 2000; t <= 3300; t += 33) state = stepSampling(state, { ...sampled('ily'), shape: twisted }, [], t);
    expect(state.takes).toHaveLength(1);
    expect(state.problem).toBe('different');
  });
});

describe('[F5] đổi việc và đổi thế tay của thao tác có sẵn', () => {
  type Gestures = Config['gestures'];
  const usual = defaultConfig().gestures;
  const withGestures = (change: Partial<Gestures>): Config => ({ ...defaultConfig(), gestures: { ...usual, ...change } });
  const boundTo = (change: Partial<Gestures>, os = 'linux') => bind(withGestures(change), os);
  const deskWith = (change: Partial<Gestures>) => { const { signs, jobs } = boundTo(change); return new Desk(signs, false, jobs); };
  const takes = [[...shapeOf(shape('ily'), 'right')]];
  const RIGHT = ['right xuống', 'right lên'];

  const tapMiddle = (p: Player) => p.to('ready').hold(500).to('touchMiddle').hold(200).to('ready').hold(300);
  const burst = (p: Player) => p.to('fist').hold(500).to('burst').hold(400);
  const showV = (p: Player) => p.to('point').hold(500).to('victory').hold(CLOSE_HOLD_MS + 300);
  const showIly = (ms: number) => (p: Player) => p.to('point').hold(800).to('ily', 100).hold(ms);

  it('chưa đổi gì thì là chuột phải, chọn ứng dụng, và mở vòng chọn nhanh', () => {
    expect(boundTo({})).toMatchObject({ signs: [], jobs: USUAL_JOBS });
    expect([tapMiddle, burst].map((script) => deskWith({}).play(script).done)).toEqual([RIGHT, ['apps']]);
    const desk = deskWith({}).play(showV);
    expect([desk.done, desk.views.at(-1)?.phase]).toEqual([[], 'choosing']);
  });

  it('gán đóng ứng dụng cho chữ V thì phải giữ đủ hai giây', () => {
    const close = { victory: { action: { preset: 'closeApp' as const }, takes: null } };
    expect(deskWith(close).play((p) => p.to('point').hold(500).to('victory').hold(CLOSE_HOLD_MS - 300).to('fist').hold(500)).done).toEqual([]);
    expect(deskWith(close).play(showV).done).toEqual(['close']);
  });

  it('một vòng: ô nào máy này không làm được, hay để trống, thì không lấy được; đóng ứng dụng thì phải nắm tay rồi giữ; giữ tay thì chỉ các việc như âm lượng làm lại đều đều', () => {
    const wheel: Config['wheel'] = [{ preset: 'mute' }, null, { preset: 'closeApp' }, { keys: ['Alt', 'F4'] }, { preset: 'copy' }, { preset: 'zoomIn' }];
    const [keys, once, held] = [(...all: Key[]) => ({ jobs: [{ type: 'keys', keys: all }] }), { holdMs: 0, repeats: false }, { holdMs: CLOSE_GRIP_MS, repeats: false }];
    expect(bind({ ...defaultConfig(), wheel }, 'darwin').rings.quick).toEqual([null, null, { jobs: [{ type: 'close' }], ...held }, { ...keys('Alt', 'F4'), ...held }, { ...keys('Meta', 'C'), ...once }, { ...keys('Meta', '='), holdMs: 0, repeats: true }]);
  });

  it('vòng chế độ: mỗi ô mở vòng việc của chế độ đó; chế độ không còn việc nào làm được trên máy này thì không có ô', () => {
    const { modes } = defaultConfig();
    const turnTo = (ring: Mode) => ({ jobs: [{ type: 'wheel', ring }], holdMs: 0, repeats: false });
    expect(bind(defaultConfig(), 'linux').rings.modes).toEqual(MODES.map(turnTo));
    const { rings } = bind({ ...defaultConfig(), modes: { ...modes, read: modes.read.map(() => null) } }, 'darwin');
    expect(rings.modes).toEqual(MODES.map((mode) => (mode === 'read' || mode === 'media' ? null : turnTo(mode))));
  });

  it('đổi việc: thế tay cũ ra việc mới', () => {
    const copy = { action: { preset: 'copy' as const }, takes: null };
    expect(deskWith({ middle: copy }).play(tapMiddle).done).toEqual(['Ctrl+C']);
    expect(deskWith({ burst: copy }).play(burst).done).toEqual(['Ctrl+C']);
    expect(deskWith({ victory: { action: { preset: 'chooseApp' }, takes: null } }).play((p) => p.to('fist').hold(500).to('victory').hold(100)).done).toEqual(['apps']);
    expect(deskWith({ victory: { action: { keys: ['Alt', 'Tab'] }, takes: null } }).play(showV).done).toEqual(['Alt+Tab']);
  });

  it('không làm gì, hoặc việc máy này không làm được, thì không gửi lệnh nào và chữ V không chờ', () => {
    const none = { action: null, takes: null };
    for (const [id, script] of [['middle', tapMiddle], ['burst', burst], ['victory', showV]] as const) expect(deskWith({ [id]: none }).play(script).done, id).toEqual([]);
    expect(boundTo({ victory: none, four: none }).jobs.holds).toEqual({ victory: null, four: null });
    expect(boundTo({ victory: { action: { preset: 'mute' }, takes: null } }, 'darwin').jobs).toMatchObject({ victory: [], holds: { victory: null } });
  });

  it('đổi thế tay: thế mới làm việc đó, thế cũ thôi không làm gì', () => {
    const own = deskWith({ burst: { action: { preset: 'chooseApp' }, takes } });
    expect(own.play(burst).done).toEqual([]);
    expect(own.play(showIly(900)).done).toEqual(['apps']);
  });

  it('đóng ứng dụng bằng thế tay nào cũng phải giữ đủ hai giây', () => {
    const own = deskWith({ victory: { action: { preset: 'closeApp' }, takes } });
    expect(own.play(showIly(CLOSE_HOLD_MS - 300)).done).toEqual([]);
    expect(own.play((p) => p.hold(500)).done).toEqual(['close']);
  });

  it('tự gõ Alt+F4 cũng như chọn Đóng ứng dụng: thế ra việc ngay thì không làm, thế khác phải giữ đủ hai giây', () => {
    const quit = { action: { keys: ['Alt', 'F4'] } };
    expect(deskWith({ middle: { ...quit, takes: null } }).play(tapMiddle).done).toEqual([]);
    expect(deskWith({ burst: { ...quit, takes: null } }).play(burst).done).toEqual([]);
    expect(isTooQuick(withGestures({ middle: { ...quit, takes: null } }), 'middle')).toBe(true);
    expect(isTooQuick(withGestures({ middle: { ...quit, takes } }), 'middle')).toBe(false);
    for (const [change, script] of [[{ victory: { ...quit, takes: null } }, (ms: number) => (p: Player) => p.to('point').hold(500).to('victory').hold(ms)], [{ burst: { ...quit, takes } }, showIly]] as const) {
      expect(deskWith(change).play(script(CLOSE_HOLD_MS - 300)).done).toEqual([]);
      expect(deskWith(change).play(script(CLOSE_HOLD_MS + 400)).done).toEqual(['Alt+F4']);
    }
  });

  it('chuột phải bằng thế tự đặt rơi đúng chỗ đang ngắm, dù đổi thế làm đầu ngón trỏ xê dịch', () => {
    const { signs, jobs } = boundTo({ middle: { action: { preset: 'rightClick' }, takes } });
    for (const ms of [100, 200, 300]) {
      const own = new Desk(signs, false, jobs).play((p) => p.to('point').hold(900));
      const aimed = own.state.cursor.position!;
      expect(own.play((p) => p.to('ily', ms).hold(700)).done, `${ms} ms`).toEqual(RIGHT);
      expect(distance(own.state.cursor.position!, aimed), `${ms} ms`).toBeLessThan(12);
    }
  });

  it('vạch chờ dài đúng quãng phải giữ, việc ra nhanh thì không có vạch', () => {
    expect(waitMs(withGestures({}), 'victory')).toBe(WHEEL_HOLD.raised - 400);
    expect(waitMs(withGestures({ victory: { action: { preset: 'closeApp' }, takes: null } }), 'victory')).toBe(1600);
    expect(waitMs(withGestures({ victory: { action: { preset: 'copy' }, takes: null } }), 'victory')).toBe(VICTORY_HOLD.raised - 400);
    expect(waitMs(withGestures({ victory: { action: { preset: 'closeApp' }, takes } }), 'victory')).toBe(CLOSE_HOLD_MS);
    expect(waitMs(withGestures({ burst: { action: { preset: 'chooseApp' }, takes } }), 'burst')).toBeNull();
    expect(waitMs(withGestures({}), null)).toBeNull();
  });
});
