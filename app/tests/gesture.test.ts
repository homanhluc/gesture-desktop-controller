import { describe, expect, it } from 'vitest';
import { initialGesture, rulesFor, stepGesture } from '../src/engines/gesture/gesture';
import type { Mapping, Profile } from '../src/shared/config';
import { createMapping, createProfiles } from '../src/shared/defaults';
import { POSES } from '../src/shared/gestures';
import { FRAME_MS, Player, shape, type Shape } from './player';
import { random } from './random';
import { loadRealHand, TRUTH } from './realHand';

const airMouse = createProfiles()[0]!;
const withMappings = (mappings: Mapping[]): Profile => ({ ...airMouse, mappings });
const allPoses = withMappings(POSES.map((g) => createMapping(g, [g], { type: 'keys', keys: 'A' })));
const POSE_SHAPES: [Shape, string][] = [['palm', 'Open_Palm'], ['fist', 'Closed_Fist'], ['victory', 'Victory'], ['thumbUp', 'Thumb_Up'], ['thumbDown', 'Thumb_Down'], ['ily', 'ILoveYou']];
const count = (events: string[], wanted: string) => events.filter((e) => e === wanted).length;

describe('[A5] chụm ngón', () => {
  it('chụm rồi thả cho đúng một begin và một end', () => {
    const p = new Player({ profile: airMouse }).to('point').hold(500).to('pinch').hold(300).to('point').hold(500);
    expect(p.events).toEqual(['begin:Finger_Index', 'end:Finger_Index']);
  });

  it.each([[60], [100], [200], [350]])('khép trong %d ms vẫn nhận', (ms) => {
    const p = new Player({ profile: airMouse }).to('point').hold(500).to('pinch', ms).hold(250).to('point', ms).hold(300);
    expect(p.events).toEqual(['begin:Finger_Index', 'end:Finger_Index']);
  });

  it('nhận trong vòng ba khung hình kể từ lúc hai ngón chạm nhau', () => {
    const p = new Player({ profile: airMouse }).to('point').hold(500).to('pinch', 100);
    const touched = p.last.t;
    p.hold(300);
    const begin = p.steps.find((s) => s.frame.events.some((e) => e.type === 'begin'))!;
    expect(begin.t - touched).toBeLessThanOrEqual(3 * (FRAME_MS + 6));
  });

  it('[B7] giữ chụm rất lâu không sinh thêm lần bấm nào', () => {
    const p = new Player({ profile: airMouse }).to('point').hold(500).to('pinch').hold(10_000);
    expect(p.events).toEqual(['begin:Finger_Index']);
  });

  it('[A6] nắm cả bàn tay từ tay xoè không phải là chụm, kể cả khi giữ lâu', () => {
    const p = new Player({ profile: airMouse }).to('palm').hold(200).reset().to('pinch', 130).hold(2000);
    expect(p.events).not.toContain('begin:Finger_Index');
  });

  it('[S5] tay xuất hiện đã chụm sẵn thì không bấm, phải mở ra trước', () => {
    const p = new Player({ profile: airMouse }).to('pinch').hold(1500);
    expect(p.events).toEqual([]);
    p.to('point').hold(300).to('pinch').hold(200);
    expect(p.events).toEqual(['begin:Finger_Index']);
  });

  it('[A6] vừa vung tay vừa khép ngón thì không bấm', () => {
    const p = new Player({ profile: airMouse, at: { x: 0.2, y: 0.5 } }).to('point').hold(500).reset().to('pinch', 130, { x: 0.8, y: 0.5 });
    expect(p.events).toEqual([]);
  });
});

describe('[A4] giữ thế tay', () => {
  it.each(POSE_SHAPES)('%s giữ đủ lâu cho đúng một begin, bỏ ra cho một end', (name, gesture) => {
    const p = new Player({ profile: allPoses }).to('point').hold(500).to(name).hold(900).to('point').hold(400);
    expect([count(p.events, `begin:${gesture}`), count(p.events, `end:${gesture}`)]).toEqual([1, 1]);
  });

  it.each(POSE_SHAPES)('[S1] %s loé lên một khung hình không sinh sự kiện', (name) => {
    const p = new Player({ profile: allPoses }).to('point').hold(500).flash(name).hold(500);
    expect(p.events).toEqual([]);
  });

  it('[A6] bỏ ra trước khi đủ thời gian giữ thì không kích hoạt', () => {
    const p = new Player({ profile: allPoses }).to('point').hold(500).to('victory', 66).hold(150).to('point', 66).hold(400);
    expect(p.events).toEqual([]);
  });

  it('điểm số chập chờn quanh ngưỡng không gây bật tắt liên tục', () => {
    const rules = { Victory: { confidence: 0.55, holdMs: 200, cooldownMs: 100 } };
    const next = random(3);
    let state = initialGesture();
    const events: string[] = [];
    for (let i = 0; i < 200; i++) {
      const hand = shape('victory');
      const frame = stepGesture(state, [{ ...hand, score: 0.1 + next() * 0.35 }], 1000 + i * 33, 16 / 9, rules, 'right');
      state = frame.state;
      events.push(...frame.events.map((e) => e.type));
    }
    expect(events).toEqual(['begin']);
  });

  it('[S4] cooldown chặn kích hoạt lại quá sớm', () => {
    const profile = withMappings([createMapping('v', ['Victory'], { type: 'keys', keys: 'A' }, { holdMs: 150, cooldownMs: 2000 })]);
    const p = new Player({ profile }).to('point').hold(400);
    for (let i = 0; i < 4; i++) p.to('victory', 66).hold(300).to('point', 66).hold(100);
    expect(count(p.events, 'begin:Victory')).toBe(1);
  });
});

describe('[A5] chạm hai ngón: giơ ngón giữa lên cạnh ngón trỏ rồi gập lại', () => {
  const taps = (p: Player) => count(p.events, 'begin:Victory_Tap');
  const pointing = () => new Player({ profile: airMouse }).to('point').hold(500).reset();

  it.each([[150], [300], [500]])('giơ hai ngón %d ms rồi gập ngón giữa cho đúng một lần chạm', (ms) => {
    const p = pointing().to('victory', 66).hold(ms).to('point', 66).hold(400);
    expect(taps(p)).toBe(1);
    expect(p.events.at(-1)).toBe('begin:Victory_Tap');
  });

  it.each([
    ['giơ quá lâu', (p: Player) => p.to('victory', 66).hold(1000).to('point', 66)],
    ['vừa giơ vừa di tay, tức là đang cuộn', (p: Player) => p.to('victory', 66).hold(100).move({ x: 0.5, y: 0.6 }, 200).hold(100).to('point', 66)],
    ['không quay lại thế chỉ', (p: Player) => p.to('victory', 66).hold(250).to('fist', 66)],
    ['đang xoè tay rồi khép dần về thế chỉ', (p: Player) => p.to('palm').hold(400).to('victory', 100).hold(200).to('point', 66)],
    ['[S1] ngón giữa loé lên một khung hình', (p: Player) => p.flash('victory')],
  ])('%s thì không phải là chạm', (_, play) => {
    expect(taps(play(pointing()).hold(400) as Player)).toBe(0);
  });

  it('[S4] cooldown chặn chạm lặp quá sớm', () => {
    const profile = withMappings([createMapping('t', ['Victory_Tap'], { type: 'click', button: 'right', count: 1 }, { cooldownMs: 3000 })]);
    const p = new Player({ profile }).to('point').hold(500);
    for (let i = 0; i < 3; i++) p.to('victory', 66).hold(200).to('point', 66).hold(200);
    expect(taps(p)).toBe(1);
  });
});

describe('[B1] đang chỉ thì không bị coi là thôi chỉ vì những xáo trộn nhỏ', () => {
  const pointing = () => new Player({ profile: airMouse }).to('point').hold(500).reset();
  const isPointing = (p: Player) => p.steps.map((s) => s.frame.state.isPointing);

  it('ngón trỏ hơi co lại rồi duỗi ra', () => {
    expect(isPointing(pointing().to('closing50', 100).hold(200).to('point', 100).hold(200))).not.toContain(false);
  });

  it('[S6] bàn tay buông thõng thì không phải đang chỉ, dù ngón trỏ có duỗi', () => {
    const p = pointing().bend({ roll: 165 }, 300).hold(200).reset().hold(500);
    expect(isPointing(p)).not.toContain(true);
  });

  it('[S6] đầu ngón ra khỏi khung hình thì thôi chỉ', () => {
    const p = pointing().move({ x: 0.5, y: 0.02 }, 400).hold(200).reset().hold(300);
    expect(isPointing(p)).not.toContain(true);
  });
});

describe('[A5] vuốt', () => {
  const swipe = (dx: number, dy: number, ms: number, name: Shape = 'palm') =>
    new Player({ profile: airMouse, at: { x: 0.5 - dx / 2, y: 0.5 - dy / 2 } }).to(name).hold(320).reset().move({ x: 0.5 + dx / 2, y: 0.5 + dy / 2 }, ms).hold(250);
  const swipes = (p: Player) => p.events.filter((e) => e.includes('Swipe'));

  it.each([[0.4, 'Swipe_Right'], [-0.4, 'Swipe_Left']])('đưa cả bàn tay ngang %d khung hình cho đúng một %s', (dx, wanted) => {
    expect(swipes(swipe(dx, 0, 250))).toEqual([`begin:${wanted}`]);
  });

  it('[S6] đưa tay về chỗ cũ không phải là vuốt ngược chiều', () => {
    const p = swipe(-0.4, 0, 250).move({ x: 0.7, y: 0.5 }, 250).hold(300);
    expect(swipes(p)).toEqual(['begin:Swipe_Left']);
  });

  it.each([
    ['đưa tay chậm', () => swipe(0.4, 0, 1500)],
    ['đi chéo', () => swipe(0.25, 0.45, 250)],
    ['quãng ngắn', () => swipe(0.1, 0, 120)],
    ['[S6] di con trỏ thật nhanh bằng ngón trỏ', () => swipe(0.5, 0, 200, 'point')],
    ['nắm tay vung nhanh', () => swipe(0.4, 0, 200, 'fist')],
  ])('%s không phải là vuốt', (_, run) => expect(swipes(run())).toEqual([]));
});

describe('[A5] mất và bám lại tay', () => {
  it('model bỏ sót vài khung hình thì vẫn giữ', () => {
    const p = new Player({ profile: airMouse }).to('point').hold(500).to('pinch').hold(200).lose(66).hold(300);
    expect(p.events).toEqual(['begin:Finger_Index']);
    expect(p.steps.some((s) => s.frame.isLost)).toBe(false);
  });

  it('[S2] mất tay lâu thì báo mất đúng một lần, trong vòng 200 ms', () => {
    const p = new Player({ profile: airMouse }).to('point').hold(500).to('pinch').hold(200);
    const lostAt = p.last.t;
    p.lose(2000);
    const lost = p.steps.filter((s) => s.frame.isLost);
    expect(lost).toHaveLength(1);
    expect(lost[0]!.t - lostAt).toBeLessThanOrEqual(200);
  });

  it('[A2] chỉ nhận tay đã chọn, và không nhảy sang tay khác khi đang bám', () => {
    const left = { ...shape('palm'), side: 'Left' as const };
    const rules = rulesFor(airMouse.mappings, false);
    let state = initialGesture();
    state = stepGesture(state, [left], 1000, 16 / 9, rules, 'right').state;
    expect(state.tracking).toBe('none');
    state = stepGesture(state, [left, shape('point')], 1033, 16 / 9, rules, 'right').state;
    expect(state.hand?.side).toBe('Right');
  });
});

describe('[A6][F] tay thật trước webcam', () => {
  const { aspect, frames } = loadRealHand();
  const rules = rulesFor(airMouse.mappings, false);
  let state = initialGesture();
  const events = frames.flatMap(({ t, hands }) => {
    const frame = stepGesture(state, hands, t + 1000, aspect, rules, 'right');
    state = frame.state;
    return frame.events.map((e) => ({ ...e, at: t / 1000 }));
  });
  const begins = (g: string) => events.filter((e) => e.type === 'begin' && e.gesture === g).map((e) => e.at);
  const near = (a: number, b: number, tolerance: number) => Math.abs(a - b) <= tolerance;

  it('nhận đủ các cú bấm thật, mỗi cú đúng một lần, trễ không quá 100 ms', () => {
    for (const click of TRUTH.clicks) expect(begins('Finger_Index').filter((at) => at >= click - 0.05 && at <= click + 0.1), `bấm lúc ${click}s`).toHaveLength(1);
  });

  it('không có cú bấm nào ngoài ý muốn trong lúc nắm, xoè, vung và hạ tay', () => {
    const isExpected = (at: number) => TRUTH.clicks.some((c) => near(at, c, 0.12)) || TRUTH.ambiguous.some(([from, to]) => at >= from && at <= to);
    expect(begins('Finger_Index').filter((at) => !isExpected(at))).toEqual([]);
  });

  it('nhận đủ các lần gạt tay bằng cổ tay, không tính nhịp gạt về', () => {
    expect(begins('Swipe_Left')).toHaveLength(TRUTH.swipesLeft.length);
    TRUTH.swipesLeft.forEach((at, i) => expect(near(begins('Swipe_Left')[i]!, at, 0.12), `gạt lúc ${at}s`).toBe(true));
    // Hất xuống chỉ được nhận khi tay bật lên lại, nên trễ hơn mốc nhìn thấy trên video một chút.
    expect(begins('Swipe_Down')).toHaveLength(TRUTH.swipesDown.length);
    TRUTH.swipesDown.forEach((at, i) => expect(near(begins('Swipe_Down')[i]!, at, 0.3), `hất lúc ${at}s`).toBe(true));
    expect([...begins('Swipe_Right'), ...begins('Swipe_Up')]).toEqual([]);
  });

  it('không tự tạm dừng và không tự bấm chuột phải', () => {
    expect([...begins('Open_Palm'), ...begins('Victory_Tap')]).toEqual([]);
  });

  it('nhận ra hai lần giơ ngón trỏ và ngón giữa, kể cả khi ngón cái xoè ra hoặc tay đưa ngang', () => {
    const seen = begins('Victory');
    expect(seen).toHaveLength(2);
    expect(Math.abs(seen[0]! - 16.8)).toBeLessThan(0.4);
    expect(Math.abs(seen[1]! - 20.9)).toBeLessThan(0.4);
  });
});
