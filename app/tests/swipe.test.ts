import { describe, expect, it } from 'vitest';
import { initialGesture, rulesFor, stepGesture } from '../src/engines/gesture/gesture';
import type { HandSample } from '../src/engines/gesture/landmarks';
import { createProfiles } from '../src/shared/defaults';
import { isSwipe } from '../src/shared/gestures';
import { Player, type Shape } from './player';
import { loadRealMoves } from './realHand';

const airMouse = createProfiles('linux')[0]!;
const swipes = (p: Player) => p.events.filter((e) => e.startsWith('begin:Swipe'));
/** Bàn tay xoè đặt yên ở góc nghỉ tự nhiên của tay phải khi tì khuỷu tay. */
const resting = (name: Shape = 'palm', roll = -10) => new Player({ profile: airMouse }).to(name).bend({ roll }, 33).hold(500).reset();

describe('[A5] vuốt bằng cổ tay, khuỷu tay tì bàn', () => {
  it('gạt hẳn bàn tay sang một bên cho đúng một cú vuốt, đưa tay về không tính', () => {
    expect(swipes(resting().bend({ roll: -75 }, 180).bend({ roll: -10 }, 250).hold(400))).toEqual(['begin:Swipe_Left']);
    expect(swipes(resting().bend({ roll: 55 }, 180).bend({ roll: -10 }, 250).hold(400))).toEqual(['begin:Swipe_Right']);
  });

  it('lấy đà sang phải rồi mới vuốt trái: chỉ tính cú vuốt trái', () => {
    expect(swipes(resting().bend({ roll: 25 }, 100).bend({ roll: -70 }, 200).bend({ roll: -10 }, 200).hold(300))).toEqual(['begin:Swipe_Left']);
  });

  it('giữ tay nghiêng rồi mới đưa về vẫn không phải vuốt ngược chiều', () => {
    expect(swipes(resting().bend({ roll: -80 }, 180).hold(900).bend({ roll: -5 }, 180).hold(300))).toEqual(['begin:Swipe_Left']);
  });

  it('vẫy nhẹ qua lại không phải là vuốt', () => {
    const p = resting();
    for (let i = 0; i < 4; i++) p.bend({ roll: 12 }, 133).bend({ roll: -32 }, 133);
    expect(swipes(p.hold(300))).toEqual([]);
  });

  it('hất bàn tay xuống rồi đưa lên cho đúng một cú vuốt xuống', () => {
    expect(swipes(resting().bend({ pitch: 105 }, 130).bend({ pitch: 0 }, 200).hold(400))).toEqual(['begin:Swipe_Down']);
  });

  it('bàn tay đang gập, hất lên cho đúng một cú vuốt lên', () => {
    expect(swipes(resting().bend({ pitch: 100 }, 600).hold(300).reset().bend({ pitch: 0 }, 130).hold(400))).toEqual(['begin:Swipe_Up']);
  });
});

describe('[S6] động tác thường ngày không phải là vuốt', () => {
  it.each([
    ['hạ cả cánh tay xuống nghỉ', () => resting().move({ x: 0.5, y: 0.95 }, 250).hold(300)],
    ['giơ cả cánh tay lên', () => resting().move({ x: 0.5, y: 0.1 }, 250).hold(300)],
    ['nắm tay lại', () => resting().to('fist', 100).hold(400)],
    ['xoè tay ra', () => resting('fist').to('palm', 66).hold(400)],
    ['đang chỉ thì xoè tay ra', () => resting('point').to('palm', 66).hold(400)],
    ['nắm tay rồi gạt', () => resting('fist').bend({ roll: -75 }, 180).hold(400)],
    ['chỉ tay rồi gạt', () => resting('point').bend({ roll: -75 }, 180).hold(400)],
    ['nghiêng tay từ từ', () => resting().bend({ roll: -75 }, 1500).hold(400)],
  ])('%s', (_, run) => expect(swipes(run())).toEqual([]));
});

describe('[A6][F] tay thật của người dùng', () => {
  const rules = rulesFor(airMouse.mappings, false);
  const play = (frames: { t: number; hands: HandSample[] }[], aspect: number) => {
    let state = initialGesture();
    return frames.flatMap(({ t, hands }) => {
      const frame = stepGesture(state, hands, t + 1000, aspect, rules, 'right');
      state = frame.state;
      return frame.events.flatMap((e) => (e.type === 'begin' && isSwipe(e.gesture) ? [{ gesture: e.gesture, at: t / 1000 }] : []));
    });
  };

  it.each(loadRealMoves().swipes.map((s) => [s.name, s] as const))('%s', (_, { frames, aspect, expected, allowed }) => {
    const found = play(frames, aspect);
    const isIn = (f: { gesture: string; at: number }, [gesture, from, to]: readonly [string, number, number]) => f.gesture === gesture && f.at >= from && f.at <= to;
    for (const window of expected) expect(found.filter((f) => isIn(f, window)), `${window.join(' ')} trong ${JSON.stringify(found)}`).toHaveLength(1);
    expect(found.filter((f) => ![...expected, ...allowed].some((window) => isIn(f, window)))).toEqual([]);
  });
});
