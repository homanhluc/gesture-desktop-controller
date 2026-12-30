import { describe, expect, it } from 'vitest';
import type { Mapping, Profile } from '../src/shared/config';
import { createMapping, createProfiles } from '../src/shared/defaults';
import type { Point } from '../src/shared/geometry';
import { FLICK_NOTCHES } from '../src/engines/action/interaction';
import { Player } from './player';

const [airMouse, presentation, media, custom] = createProfiles() as [Profile, Profile, Profile, Profile];
const withMapping = (...mappings: Mapping[]): Profile => ({ ...airMouse, mappings });
const pointing = (profile = airMouse) => new Player({ profile }).to('point').hold(500).reset();
const types = (p: Player) => p.intents.map((i) => i.type);

describe('[B2] click', () => {
  it('chụm nhanh là một lần nhấn rồi nhả', () => {
    const p = pointing().to('pinch').hold(120).to('point').hold(300);
    expect(p.intents).toEqual([{ type: 'press', button: 'left', count: 1 }, { type: 'release', button: 'left' }]);
  });

  it('tay rung nhẹ khi đang nhấn vẫn là click, không thành kéo', () => {
    const p = pointing().to('pinch').hold(800);
    expect(new Set(p.steps.map((s) => s.result.state.phase))).not.toContain('dragging');
    expect(p.last.result.isFrozen).toBe(true);
  });

  it('[B2] chạm hai ngón cho đúng một click phải và con trỏ đứng yên lúc bấm', () => {
    const p = pointing().to('victory', 66).hold(250).to('point', 66).hold(300);
    expect(p.intents).toEqual([{ type: 'click', button: 'right', count: 1 }]);
  });

  it('giơ hai ngón giữ yên bao lâu cũng không bấm gì', () => {
    expect(pointing().to('victory', 66).hold(3000).to('point', 66).hold(300).intents).toEqual([]);
  });
});

describe('[B3] double click', () => {
  it('chụm hai lần liền nhau: lần hai mang số đếm 2', () => {
    const p = pointing().to('pinch', 66).hold(66).to('point', 66).hold(100).to('pinch', 66).hold(66).to('point', 66).hold(200);
    expect(p.intents.filter((i) => i.type === 'press')).toMatchObject([{ count: 1 }, { count: 2 }]);
  });

  it('chụm lần hai quá muộn, hoặc ở chỗ khác, là hai click đơn', () => {
    const late = pointing().to('pinch', 66).hold(66).to('point', 66).hold(700).to('pinch', 66).hold(100);
    const elsewhere = pointing().to('pinch', 66).hold(66).to('point', 66).move({ x: 0.7, y: 0.5 }, 150).hold(66).to('pinch', 66).hold(100);
    for (const p of [late, elsewhere]) expect(p.intents.filter((i) => i.type === 'press')).toMatchObject([{ count: 1 }, { count: 1 }]);
  });
});

describe('[B4] kéo thả', () => {
  it('chụm giữ và di tay: nhấn, kéo, thả đúng một lần', () => {
    const p = pointing().to('pinch').hold(120).move({ x: 0.75, y: 0.5 }, 600);
    expect(p.last.result.state.phase).toBe('dragging');
    expect(p.last.result.isFrozen).toBe(false);
    p.to('point').hold(300);
    expect(types(p)).toEqual(['press', 'release']);
  });
});

describe('[B5] cuộn', () => {
  const scrolling = (profile = airMouse) => pointing(profile).to('victory').hold(400).reset();
  const total = (p: Player, axis: 'dx' | 'dy') => p.intents.reduce((s, i) => s + (i.type === 'scroll' ? i[axis] : 0), 0);

  it('giơ hai ngón đứng yên thì chưa cuộn', () => {
    const p = scrolling().hold(500);
    expect(p.last.result.state.phase).toBe('scrolling');
    expect(p.intents).toEqual([]);
  });

  it.each([['xuống', { x: 0.5, y: 0.62 }, 'dy', 1], ['lên', { x: 0.5, y: 0.38 }, 'dy', -1], ['phải', { x: 0.62, y: 0.5 }, 'dx', 1], ['trái', { x: 0.38, y: 0.5 }, 'dx', -1]] as const)('đưa tay %s thì cuộn đúng hướng đó', (_, to, axis, sign) => {
    const p = scrolling().move(to, 600).hold(500);
    expect(Math.sign(total(p, axis))).toBe(sign);
    expect(total(p, axis === 'dx' ? 'dy' : 'dx')).toBeCloseTo(0, 5);
  });

  it('đưa tay xa hơn thì cuộn nhanh hơn, và đảo chiều được', () => {
    const near = scrolling().move({ x: 0.5, y: 0.58 }, 400).hold(600);
    const far = scrolling().move({ x: 0.5, y: 0.7 }, 400).hold(600);
    const inverted = scrolling({ ...airMouse, scroll: { speed: 1, invert: true } }).move({ x: 0.5, y: 0.7 }, 400).hold(600);
    expect(total(far, 'dy')).toBeGreaterThan(total(near, 'dy') * 2);
    expect(total(inverted, 'dy')).toBeLessThan(0);
  });

  it('gập ngón giữa lại là dừng cuộn ngay, không bấm chuột phải', () => {
    const p = scrolling().move({ x: 0.5, y: 0.65 }, 400).to('point', 66).hold(100).reset().hold(500);
    expect(p.intents).toEqual([]);
  });

  it('chỉ gập hai ngón tay xuống, cổ tay đứng yên, cũng cuộn được', () => {
    expect(total(scrolling().bend({ pitch: 50 }, 200).hold(400), 'dy')).toBeGreaterThan(0.5);
  });

  it('đưa tay về chỗ cũ là dừng, không cuộn ngược lại', () => {
    const p = scrolling().move({ x: 0.5, y: 0.65 }, 200).move({ x: 0.5, y: 0.5 }, 200).hold(300);
    expect(p.intents.every((i) => i.type === 'scroll' && i.dy >= 0)).toBe(true);
    expect(p.reset().hold(500).intents).toEqual([]);
  });
});

describe('[S2][S5] an toàn khi mất tay', () => {
  it('đang kéo mà mất tay: nhả đúng một lần trong 200 ms, tay quay lại còn chụm cũng không kéo tiếp', () => {
    const p = pointing().to('pinch').hold(120).move({ x: 0.75, y: 0.5 }, 500).reset();
    const lostAt = p.steps.length === 0 ? p.t : p.last.t;
    p.lose(1000);
    const release = p.steps.filter((s) => s.result.intents.length > 0);
    expect(release.flatMap((s) => s.result.intents)).toEqual([{ type: 'release', button: 'left' }]);
    expect(release[0]!.t - lostAt).toBeLessThanOrEqual(200);
    p.reset().to('pinch', 33).hold(1500);
    expect(p.intents).toEqual([]);
  });

  it('đang cuộn mà mất tay thì thôi cuộn', () => {
    const p = pointing().to('victory').hold(700).move({ x: 0.5, y: 0.7 }, 300).lose(300).reset().lose(500);
    expect(p.intents).toEqual([]);
  });
});

describe('[B5] vuốt cả bàn tay để cuộn trang', () => {
  const flick = (profile = airMouse) => new Player({ profile, at: { x: 0.5, y: 0.45 } }).to('palm').hold(400).reset().bend({ pitch: 100 }, 130);
  const amounts = (p: Player) => p.intents.flatMap((i) => (i.type === 'scroll' ? [i.dy] : []));
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

  it('một cú hất xuống cuộn xuống một đoạn, nhanh lúc đầu rồi chậm dần, không phát lệnh nào khác', () => {
    const p = flick().bend({ pitch: 0 }, 250).hold(700);
    const list = amounts(p);
    expect(new Set(types(p))).toEqual(new Set(['scroll']));
    expect(sum(list)).toBeCloseTo(FLICK_NOTCHES, 1);
    expect(list.length).toBeGreaterThan(5);
    expect(list.every((v, i) => v > 0 && (i === 0 || i === list.length - 1 || v <= list[i - 1]! * 1.6))).toBe(true);
    expect(p.last.result.intents).toEqual([]);
  });

  it('theo tốc độ cuộn đã chọn và đảo chiều được', () => {
    expect(sum(amounts(flick({ ...airMouse, scroll: { speed: 2, invert: true } }).bend({ pitch: 0 }, 250).hold(900)))).toBeCloseTo(-2 * FLICK_NOTCHES, 1);
  });

  it('đang trôi mà giơ ngón trỏ ra chỉ thì dừng cuộn ngay, như chạm tay vào trang đang trôi', () => {
    const p = flick().bend({ pitch: 0 }, 100).to('point', 33);
    for (let i = 0; i < 10 && !p.last.frame.state.isPointing; i++) p.hold(33);
    expect(p.last.frame.state.isPointing).toBe(true);
    expect(amounts(p)).not.toEqual([]);
    expect(amounts(p.reset().hold(600))).toEqual([]);
  });

  it('[S1] mất tay hoặc tạm dừng thì thôi trôi', () => {
    expect(amounts(flick().lose(300).reset().lose(500))).toEqual([]);
    const paused = flick().reset();
    paused.isPaused = true;
    expect(amounts(paused.hold(600))).toEqual([]);
  });
});

describe('[B6] tạm dừng', () => {
  it('giơ bàn tay xoè đứng yên 1,5 giây mới tạm dừng, làm lại thì tiếp tục', () => {
    const p = pointing().to('palm').hold(1200).to('point').hold(300);
    expect(p.isPaused).toBe(false);
    p.to('palm').hold(1700).to('point').hold(400);
    expect(p.isPaused).toBe(true);
    p.hold(1500).to('palm').hold(1700);
    expect(p.isPaused).toBe(false);
  });

  it('[S6] tay xoè nhưng còn đang di thì không tạm dừng', () => {
    const p = pointing().to('palm');
    for (let i = 0; i < 6; i++) p.move({ x: i % 2 ? 0.45 : 0.58, y: 0.5 }, 450);
    expect(p.isPaused).toBe(false);
  });

  it('[S7] đang tạm dừng thì mọi cử chỉ khác đều vô hiệu', () => {
    const p = pointing().to('palm').hold(1700).to('point').hold(300).reset();
    p.to('pinch').hold(300).to('point').hold(200).to('victory', 66).hold(300).to('point', 66).hold(300).to('victory').hold(500).move({ x: 0.5, y: 0.7 }, 400);
    expect(p.intents).toEqual([]);
    expect(p.steps.every((s) => s.result.isFrozen)).toBe(true);
  });
});

describe('[S8] không có hai thao tác chạy cùng lúc', () => {
  it('đang giữ chuột thì thế tay khác không phát lệnh', () => {
    const everything = withMapping(
      createMapping('l', ['Finger_Index'], { type: 'mouseHold', button: 'left' }),
      createMapping('fist', ['Closed_Fist'], { type: 'keys', keys: 'A' }),
      createMapping('palm', ['Open_Palm'], { type: 'media', key: 'mute' }),
    );
    const p = pointing(everything).to('pinch').hold(200).to('fist', 100).hold(200);
    expect(types(p).filter((t) => t !== 'release')).toEqual(['press']);
  });
});

describe('[P1][P2] các chế độ khác', () => {
  it('Presentation: vuốt trái là phím Right, không di con trỏ', () => {
    const p = new Player({ profile: presentation, at: { x: 0.7, y: 0.5 } }).to('palm').hold(320).reset().move({ x: 0.3, y: 0.5 }, 250).hold(200);
    expect(p.intents).toEqual([{ type: 'keys', keys: 'Right' }]);
    expect(p.steps.every((s) => s.result.isFrozen)).toBe(true);
  });

  it('Media: giữ ngón cái lên thì âm lượng tăng đều; play/pause chỉ phát một lần', () => {
    const up = new Player({ profile: media }).to('thumbUp').hold(2500);
    const presses = up.intents.filter((i) => i.type === 'media' && i.key === 'volumeUp').length;
    expect(presses).toBeGreaterThanOrEqual(7);
    expect(presses).toBeLessThanOrEqual(12);
    const play = new Player({ profile: media }).to('point').hold(400).to('pinch').hold(1000).to('point').hold(300);
    expect(play.intents).toEqual([{ type: 'media', key: 'playPause' }]);
  });

  it('[M4] Custom: nắm tay rồi xoè ra vuốt trái là một phím tắt; làm quá chậm thì không', () => {
    const undo = (pauseMs: number) => new Player({ profile: custom }).to('point').hold(400).to('fist').hold(450).to('palm').hold(pauseMs).bend({ roll: -75 }, 180).bend({ roll: 0 }, 200).hold(300);
    expect(undo(250).intents).toEqual([{ type: 'keys', keys: 'Ctrl+Z' }]);
    const slow = new Player({ profile: custom }).to('point').hold(400).to('fist').hold(450).to('point').hold(2000).to('palm').hold(250).bend({ roll: -75 }, 180).hold(300);
    expect(slow.intents).toEqual([]);
  });

  it('[S6] nắm tay nghỉ hoặc để tay thả lỏng thì không chế độ nào tự làm gì', () => {
    for (const profile of [airMouse, presentation, media, custom]) {
      expect(new Player({ profile }).to('point').hold(400).to('fist').hold(4000).to('point').hold(400).intents, profile.name).toEqual([]);
    }
  });
});

describe('[B1] di chuột liên tục thì con trỏ không khựng', () => {
  const frozenShare = (p: Player) => p.steps.filter((s) => s.result.isFrozen).length / p.steps.length;

  it('ngón cái lại gần hoặc ra xa ngón trỏ trong lúc di', () => {
    const p = pointing();
    for (let i = 0; i < 4; i++) p.to('closing50', 66, { x: 0.45 + i * 0.05, y: 0.5 }).to('point', 66, { x: 0.47 + i * 0.05, y: 0.5 });
    expect(frozenShare(p)).toBe(0);
  });

  it('bấm xong mở ngón ra, tay đứng yên thì con trỏ không tự trôi', () => {
    const p = pointing().to('pinch').hold(120).to('point').hold(100).reset().hold(700);
    const palm = p.last.frame.state.hand!.palm;
    const [first, last] = [p.steps[0]!, p.last].map((s) => s.result.control!) as [Point, Point];
    expect(Math.hypot((last.x - first.x) / palm.x, (last.y - first.y) / palm.y)).toBeLessThan(0.03);
  });

  it('khi kéo thả, xoay cổ tay đưa con trỏ đi xa như khi chỉ', () => {
    const travel = (name: 'point' | 'pinch') => {
      const p = pointing().to(name).hold(200);
      const from = p.last.result.control!;
      const to = p.bend({ roll: -30 }, 300).last.result.control!;
      return Math.hypot(to.x - from.x, to.y - from.y);
    };
    expect(travel('pinch') / travel('point')).toBeGreaterThan(0.75);
  });
});
