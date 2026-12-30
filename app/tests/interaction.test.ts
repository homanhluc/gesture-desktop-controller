import { describe, expect, it } from 'vitest';
import { CLOSE_HOLD_MS } from '../src/shared/gestures';
import { Player, type Shape } from './player';

const pointing = () => new Player().to('point').hold(500).reset();
const relaxed = () => new Player().to('ready').hold(500).reset();
const types = (p: Player) => p.intents.map((i) => i.type);
const LEFT_CLICK = { type: 'click', button: 'left' };
const RIGHT_CLICK = { type: 'click', button: 'right' };

describe('[B2] click', () => {
  it('chạm nhanh ngón trỏ là một click trái, ngón giữa là một click phải', () => {
    expect(pointing().to('pinch').hold(66).to('point').hold(300).intents).toEqual([LEFT_CLICK]);
    expect(relaxed().to('touchMiddle').hold(200).to('ready').hold(300).intents).toEqual([RIGHT_CLICK]);
  });

  it('giữ ngón trỏ là đè; tay rung nhẹ không thành kéo và con trỏ đứng yên', () => {
    const p = pointing().to('pinch').hold(1500);
    expect(p.intents).toEqual([{ type: 'press', button: 'left', count: 1 }]);
    expect(p.last.result.state.phase).toBe('pressed');
    expect(p.last.result.isFrozen).toBe(true);
  });

  it('giữ ngón giữa quá lâu là đang nghỉ tay, không bấm', () => {
    expect(relaxed().to('touchMiddle').hold(1500).to('ready').hold(300).intents).toEqual([]);
  });

  it('[A6] vừa vung tay vừa khép ngón thì không bấm', () => {
    const p = new Player({ at: { x: 0.2, y: 0.5 } }).to('point').hold(500).reset().to('pinch', 130, { x: 0.8, y: 0.5 }).hold(66).to('point').hold(300);
    expect(p.intents).toEqual([]);
  });
});

describe('[B3] double click', () => {
  const tap = (p: Player) => p.to('pinch', 66).hold(66).to('point', 66);
  const second = (between: (p: Player) => Player) => tap(between(tap(pointing()))).hold(200).intents;

  it('chạm hai lần liền nhau: lần hai mang số đếm 2', () => {
    expect(second((p) => p.hold(100))).toEqual([LEFT_CLICK, { type: 'press', button: 'left', count: 2 }, { type: 'release', button: 'left', count: 2 }]);
  });

  it('chạm lần hai quá muộn, hoặc ở chỗ khác, là hai click đơn', () => {
    expect(second((p) => p.hold(700))).toEqual([LEFT_CLICK, LEFT_CLICK]);
    expect(second((p) => p.move({ x: 0.7, y: 0.5 }, 200).hold(150))).toEqual([LEFT_CLICK, LEFT_CLICK]);
  });
});

describe('[B4] kéo thả', () => {
  it('giữ ngón trỏ và di tay: nhấn, kéo, thả đúng một lần', () => {
    const p = pointing().to('pinch').hold(400).move({ x: 0.75, y: 0.5 }, 600);
    expect(p.last.result.state.phase).toBe('dragging');
    expect(p.last.result.isFrozen).toBe(false);
    expect(types(p.to('point').hold(300))).toEqual(['press', 'release']);
  });
});

describe('[B5] chụm ba ngón', () => {
  const pinched = () => relaxed().to('touchBoth').hold(300);
  const notches = (p: Player) => p.intents.reduce((sum, i) => sum + (i.type === 'scroll' ? i.notches : 0), 0);

  it('chụm rồi thả thì không làm gì', () => {
    expect(pinched().to('ready').hold(400).intents).toEqual([]);
  });

  it('kéo xuống là cuộn xuống, kéo lên là cuộn lên, càng xa càng nhanh', () => {
    const [near, far, up] = [0.56, 0.62, 0.38].map((y) => notches(pinched().move({ x: 0.5, y }, 300).hold(500)));
    expect(near).toBeGreaterThan(0);
    expect(far).toBeGreaterThan(near! * 2);
    expect(up).toBeLessThan(0);
  });

  it('đưa tay về chỗ cũ hoặc thả ra là dừng, không cuộn ngược lại', () => {
    const back = pinched().move({ x: 0.5, y: 0.6 }, 300).move({ x: 0.5, y: 0.5 }, 300);
    expect(back.intents.every((i) => i.type === 'scroll' && i.notches >= 0)).toBe(true);
    expect(notches(back.reset().hold(500))).toBeCloseTo(0, 1);
    expect(pinched().move({ x: 0.5, y: 0.6 }, 300).to('ready').hold(100).reset().hold(500).intents).toEqual([]);
  });

  it('giữ yên thì đóng ứng dụng đúng một lần; cổ tay lật lúc khép ngón thì bỏ cả cú', () => {
    expect(types(pinched().hold(CLOSE_HOLD_MS + 2000))).toEqual(['close']);
    expect(relaxed().to('touchBoth').bend({ twist: 60 }, 120).hold(CLOSE_HOLD_MS + 1000).intents).toEqual([]);
  });
});

describe('[S2][S5] an toàn khi mất tay', () => {
  it('đang kéo mà mất tay: nhả đúng một lần trong 200 ms, tay quay lại còn chụm cũng không kéo tiếp', () => {
    const p = pointing().to('pinch').hold(400).move({ x: 0.75, y: 0.5 }, 500);
    const lostAt = p.last.t;
    p.reset().lose(1000);
    const release = p.steps.filter((s) => s.result.intents.length > 0);
    expect(release.flatMap((s) => s.result.intents)).toEqual([{ type: 'release', button: 'left', count: 1 }]);
    expect(release[0]!.t - lostAt).toBeLessThanOrEqual(200);
    expect(p.reset().to('pinch', 33).hold(1500).intents).toEqual([]);
  });

  it('đang cuộn mà mất tay thì thôi cuộn', () => {
    expect(relaxed().to('touchBoth').hold(300).move({ x: 0.5, y: 0.62 }, 300).lose(300).reset().lose(500).intents).toEqual([]);
  });
});

describe('[S6] nghỉ tay', () => {
  it.each(['point', 'ready', 'palm'] as Shape[])('từ %s nắm tay nghỉ rồi mở ra thì không bấm, không cuộn', (from) => {
    const p = new Player().to(from).hold(400).reset().to('fist').hold(4000).to('point').hold(400);
    expect(p.intents).toEqual([]);
  });

  it('[S7] đang tạm dừng thì mọi cử chỉ đều vô hiệu', () => {
    const p = pointing();
    p.isPaused = true;
    p.to('pinch').hold(400).to('point').hold(200).to('touchBoth').hold(2500).to('palm').hold(500);
    expect(p.intents).toEqual([]);
    expect(p.steps.every((s) => s.result.isFrozen)).toBe(true);
  });
});
