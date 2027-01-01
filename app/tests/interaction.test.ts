import { describe, expect, it } from 'vitest';
import { CLOSE_HOLD_MS, VICTORY_HOLD, type Hold } from '../src/shared/gestures';
import { Player, type Shape } from './player';

const pointing = () => new Player().to('point').hold(500).reset();
const relaxed = () => new Player().to('ready').hold(500).reset();
/** Thao tác đổi được việc thì gọi bằng tên thao tác. */
const types = (p: Player) => p.intents.map((i) => (i.type === 'job' ? i.gesture : i.type));
const LEFT_CLICK = { type: 'click', button: 'left' };
const MIDDLE_TAP = { type: 'job', gesture: 'middle' };

describe('[B2] click', () => {
  it('chạm nhanh ngón trỏ là một click trái, ngón giữa là việc gán cho nó, đúng một lần', () => {
    expect(pointing().to('pinch').hold(66).to('point').hold(300).intents).toEqual([LEFT_CLICK]);
    expect(relaxed().to('touchMiddle').hold(200).to('ready').hold(300).intents).toEqual([MIDDLE_TAP]);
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

describe('[B5] cuộn bằng ngón cái', () => {
  const at = (y: number) => ({ x: 0.5, y });
  const thumb = () => new Player().to('fist').hold(500).to('thumbUp').hold(500);
  const notches = (p: Player) => p.intents.reduce((sum, i) => sum + (i.type === 'scroll' ? i.notches : 0), 0);

  it('ngón cái vuốt lên là cuộn xuống, vuốt xuống là cuộn lên; vuốt chậm thì trang đi đều theo tay, càng xa càng nhiều', () => {
    const [near, far, down] = [0.44, 0.38, 0.56].map((y) => notches(thumb().reset().move(at(y), 1200).hold(300)));
    expect(near).toBeGreaterThan(1.5);
    expect(far! / near!).toBeGreaterThan(1.6);
    expect(far!).toBeLessThan(9);
    expect(down).toBeLessThan(-1.5);
  });

  it('vuốt chậm mà dừng thì trang dừng theo; vuốt nhanh thì trang trôi tiếp rồi tự dừng', () => {
    expect(Math.abs(notches(thumb().move(at(0.42), 1000).hold(100).reset().hold(1000)))).toBeLessThan(0.7);
    const quick = thumb().move(at(0.42), 130).reset().hold(3000);
    expect(notches(quick)).toBeGreaterThan(4);
    expect(notches(quick.reset().hold(500))).toBeCloseTo(0, 1);
  });

  it('vừa giơ ngón cái vừa đưa tay, chưa khựng lại, thì vuốt chưa có hiệu lực', () => {
    expect(new Player().to('fist').hold(500).to('thumbUp', 66).reset().move(at(0.4), 400).intents).toEqual([]);
  });

  it('đưa ngón về thì trang không lùi, vuốt tiếp cùng chiều thì trang đi ngay, không phải chờ', () => {
    const back = thumb().move(at(0.42), 1000).hold(100).reset().move(at(0.5), 400);
    expect(notches(back)).toBeCloseTo(0, 1);
    expect(notches(back.reset().move(at(0.42), 600))).toBeGreaterThan(3);
  });

  it('muốn đổi chiều thì dừng ngón một chút; đưa về quá đà mà không dừng thì trang vẫn đứng yên', () => {
    const back = () => thumb().move(at(0.42), 1000).move(at(0.5), 400);
    expect(notches(back().reset().move(at(0.58), 400))).toBeCloseTo(0, 1);
    expect(notches(back().hold(700).reset().move(at(0.58), 600))).toBeLessThan(-2);
  });

  it('đưa ngón về thật chậm cũng không thành vuốt ngược', () => {
    expect(notches(thumb().move(at(0.42), 1000).hold(100).reset().move(at(0.54), 1400))).toBeCloseTo(0, 0);
  });

  it('trang đang trôi mà đưa ngón về thì vẫn trôi nốt, gập ngón cái lại thì dừng', () => {
    const flicked = () => thumb().move(at(0.42), 130);
    expect(notches(flicked().reset().move(at(0.5), 300))).toBeGreaterThan(3);
    expect(notches(flicked().to('fist', 66).hold(200).reset().hold(500))).toBe(0);
  });

  it('giơ yên thì trang đứng yên, và con trỏ cũng đứng yên suốt lúc cuộn', () => {
    expect(thumb().reset().hold(4000).intents).toEqual([]);
    expect(thumb().reset().move(at(0.42), 300).hold(500).steps.every((s) => s.result.isFrozen)).toBe(true);
  });

  it.each(['fist', 'grip', 'thumbDown', 'palm', 'point'] as Shape[])('thế %s đưa lên xuống thì không cuộn', (name) => {
    const p = new Player().to(name).hold(1500).move(at(0.42), 400).move(at(0.5), 400);
    expect(types(p).filter((type) => type === 'scroll')).toEqual([]);
  });
});

describe('[B6] chụm ba ngón', () => {
  const pinched = () => relaxed().to('touchBoth').hold(300);

  it('thả ngay, kéo đi hay giữ lâu đều không làm gì', () => {
    expect(pinched().to('ready').hold(400).intents).toEqual([]);
    expect(pinched().move({ x: 0.5, y: 0.4 }, 400).to('ready').hold(400).intents).toEqual([]);
    expect(pinched().hold(CLOSE_HOLD_MS + 2000).to('ready').hold(400).intents).toEqual([]);
  });
});

describe('giơ chữ V để đóng ứng dụng', () => {
  const victory = () => new Player().to('point').hold(500).to('victory').hold(200);
  const phases = (p: Player) => p.steps.map((s) => s.result.state.phase);

  it('giữ yên hai giây thì đóng đúng một lần, giữ thêm bao lâu cũng vậy', () => {
    expect(victory().hold(CLOSE_HOLD_MS - 400).intents).toEqual([]);
    expect(types(victory().hold(CLOSE_HOLD_MS * 3))).toEqual(['victory']);
  });

  it('hạ xuống giơ lại thì đóng được tiếp', () => {
    expect(types(victory().hold(CLOSE_HOLD_MS).to('point').hold(300).to('victory').hold(CLOSE_HOLD_MS + 300))).toEqual(['victory', 'victory']);
  });

  it('tay đi thì đếm lại từ đầu', () => {
    const moved = victory().hold(1200).move({ x: 0.6, y: 0.5 }, 300);
    expect(moved.hold(CLOSE_HOLD_MS - 400).intents).toEqual([]);
    expect(types(moved.hold(600))).toEqual(['victory']);
  });

  it('vạch chờ chỉ hiện khi tay đã đứng yên một nhịp, và tắt khi đóng xong', () => {
    expect(phases(victory())).not.toContain('closing');
    expect(phases(victory().hold(600)).at(-1)).toBe('closing');
    expect(phases(victory().hold(CLOSE_HOLD_MS + 300)).at(-1)).toBe('move');
  });

  it('đóng xong rồi mở cả bàn tay ra thì không mở chỗ chọn ứng dụng', () => {
    expect(types(victory().hold(CLOSE_HOLD_MS + 300).to('palm').hold(600))).toEqual(['victory']);
  });

  it.each(['point', 'palm', 'fist', 'ily', 'thumbUp', 'ready', 'pinch'] as Shape[])('thế %s giữ lâu thì không đóng', (name) => {
    expect(types(new Player().to(name).hold(CLOSE_HOLD_MS * 2))).not.toContain('victory');
  });
});

describe('chữ V làm việc khác', () => {
  const having = (victory: Hold | null) => Object.assign(new Player(), { holds: { victory, four: null } });
  const flick = (p: Player) => p.to('fist').hold(500).to('victory');

  it('đang nắm tay mà bật hai ngón ra thì ra việc ngay, giữ tiếp cũng chỉ một lần', () => {
    expect(types(flick(having(VICTORY_HOLD)).hold(100))).toEqual(['victory']);
    expect(types(flick(having(VICTORY_HOLD)).hold(3000).to('palm').hold(600))).toEqual(['victory']);
  });

  it('giơ lên từ lúc đang dẫn con trỏ thì phải yên một giây', () => {
    const raised = having(VICTORY_HOLD).to('point').hold(500).to('victory').hold(VICTORY_HOLD.raised - 200);
    expect(types(raised)).toEqual([]);
    expect(types(raised.hold(400))).toEqual(['victory']);
  });

  it('đóng ứng dụng thì bật ra từ nắm tay cũng phải giữ đủ hai giây', () => {
    const closing = flick(new Player()).hold(CLOSE_HOLD_MS - 300);
    expect(types(closing)).toEqual([]);
    expect(types(closing.hold(500))).toEqual(['victory']);
  });

  it('không gán việc nào thì giơ bao lâu cũng không chờ, không ra gì', () => {
    const idle = flick(having(null)).hold(CLOSE_HOLD_MS * 2);
    expect(types(idle)).toEqual([]);
    expect(idle.steps.map((s) => s.result.state.phase)).not.toContain('closing');
  });
});

// Trên tay thật, cứ 40 cú chuột trái thì một cú là do nắm tay lại, và cú bung ngay sau đó bị bỏ qua.
describe('nắm tay lại để nghỉ', () => {
  it.each([[500, 120], [500, 160], [600, 100]])('ngón cái quẹt ngón trỏ rồi khép dần trong %i ms: không đè chuột trái, bung ngay sau đó vẫn nhận', (ms, touched) => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const p = new Player({ seed }).to('point').hold(700).to('pinch', 100).hold(touched).to('fist', ms).hold(600).to('burst', 100).hold(400);
      expect(types(p), `hạt ${seed}`).toEqual(['burst']);
    }
  });
});

describe('bung tay chọn ứng dụng xong', () => {
  const opened = () => new Player().to('fist').hold(500).to('burst').hold(400);

  it('tay khép lại mà ngón quệt nhau thì không bấm, kể cả giữ lâu', () => {
    expect(types(opened())).toEqual(['burst']);
    expect(opened().reset().to('pinch', 100).hold(66).to('ready').hold(300).intents).toEqual([]);
    expect(opened().reset().to('pinch', 100).hold(1000).to('ready').hold(300).intents).toEqual([]);
  });

  it('một nhịp sau thì bấm được ngay', () => {
    expect(types(opened().reset().to('ready').hold(450).to('pinch').hold(66).to('ready').hold(300))).toEqual(['click']);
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
    const p = new Player().to('fist').hold(500).to('thumbUp').hold(1200).move({ x: 0.5, y: 0.42 }, 130).hold(66);
    expect(types(p)).toContain('scroll');
    expect(p.lose(300).reset().lose(500).intents).toEqual([]);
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
