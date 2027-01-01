import { describe, expect, it } from 'vitest';
import { REPEAT, shapeOf } from '../src/engines/gesture';
import { bind } from '../src/main/signs';
import { defaultConfig } from '../src/shared/config';
import { MODES, slotAngle, SLOTS, type Mode } from '../src/shared/wheel';
import { Desk, ILY } from './desk';
import { shape, type Player } from './player';
import { isOpen, lit, out, picks, point, tap } from './wheels';

const openByFour = (p: Player) => p.to('point').hold(500).to('four').hold(300);
const opened = (): Desk => new Desk([]).play(openByFour);
const ringOf = (desk: Desk) => desk.views.at(-1)?.wheel?.ring;
const slotOf = (mode: Mode) => MODES.indexOf(mode);
/** Chỉ một ngón về một ô rồi bấm, xong đưa ngón về giữa. */
const click = (slot: number) => (p: Player) => tap(point(slotAngle(slot))(p)).move(out(0, 0), 200).hold(150);
const KEYS: Record<Mode, readonly string[]> = {
  window: ['Alt+Tab', 'Meta+Up', 'Meta+Right', 'Meta+H', 'Meta+D', 'Meta+Left'],
  slides: ['Shift+F5', 'F5', 'PageDown', 'B', 'Escape', 'PageUp'],
  media: ['PlayPause', 'VolumeUp', 'NextTrack', 'VolumeDown', 'VolumeMute', 'PreviousTrack'],
  read: ['PageUp', 'Ctrl+=', 'F11', 'Ctrl+-', 'PageDown', 'Ctrl+0'],
  edit: ['Ctrl+X', 'Ctrl+A', 'Ctrl+Shift+Z', 'Ctrl+S', 'Ctrl+F', 'Ctrl+Z'],
  web: ['Ctrl+T', 'Ctrl+W', 'Ctrl+Tab', 'Ctrl+R', 'Ctrl+Shift+T', 'Ctrl+Shift+Tab'],
};

describe('[W4] vòng chế độ, rồi vòng việc của chế độ đó', () => {
  it('giơ thẳng bốn ngón với ngón cái gập vào thì mở vòng chế độ ngay, không phải giữ', () => {
    const desk = new Desk([]).play((p) => p.to('point').hold(500).to('four').hold(200));
    expect([ringOf(desk), desk.views.at(-1)?.phase, desk.done]).toEqual(['modes', 'choosing', []]);
  });

  it.each(['palm', 'burst', 'point', 'ready', 'fist', 'thumbUp', 'ily', 'pinchOpen'] as const)('thế %s giơ bao lâu cũng không mở vòng nào', (name) => {
    expect(isOpen(new Desk([]).play((p) => p.to('point').hold(500).to(name).hold(5000)))).toBe(false);
  });

  it.each(MODES)('chế độ %s: bấm chọn chế độ rồi bấm chọn việc: đúng một việc, và app về lại bình thường', (mode) => {
    for (const slot of SLOTS) {
      const desk = opened().play(click(slotOf(mode)));
      expect([ringOf(desk), desk.done], `${mode} ${slot}`).toEqual([mode, []]);
      desk.play(click(slot));
      expect(desk.done, `${mode} ${slot}`).toEqual([KEYS[mode][slot]]);
      expect(picks(desk)).toEqual([['modes', slotOf(mode), null], [mode, slot, 'pick']]);
      // Chuột lại như thường: chạm một cái là bấm trái.
      desk.play((p) => p.hold(500)).play(tap).play((p) => p.hold(300));
      expect([isOpen(desk), desk.done.slice(1)], `${mode} ${slot}`).toEqual([false, ['left xuống', 'left lên']]);
    }
  });

  it('bấm trong vòng mà ba ngón kia vẫn duỗi thì lấy xong vòng không tự mở lại; hạ thế đó rồi giơ lại thì mở được', () => {
    const desk = opened().play(click(slotOf('media'))).play((p) => point(slotAngle(slotOf('media')))(p).to('pinch', 90).hold(60).to('four', 90).hold(2000));
    expect([isOpen(desk), desk.done]).toEqual([false, ['NextTrack']]);
    expect(ringOf(desk.play((p) => p.to('point').hold(700).to('four').hold(300)))).toBe('modes');
  });

  it('chọn chế độ rồi để đó thì vòng sau không tự lấy ô nào, để lâu thì vòng tự đóng', () => {
    const desk = opened().play(click(2)).play((p) => p.hold(3000));
    expect([ringOf(desk), desk.done]).toEqual(['media', []]);
    desk.play((p) => p.hold(6000));
    expect([isOpen(desk), desk.done]).toEqual([false, []]);
  });

  it.each<[string, (p: Player) => unknown]>([
    ['hạ tay ra khỏi khung hình', (p) => p.lose(400)],
    ['đang sáng một ô mà hạ tay xuống rồi co ngón', (p) => p.move(out(0), 200).hold(300).move({ x: 0.5, y: 0.75 }, 350).to('fist', 150).hold(1500)],
    ['nắm tay', (p) => p.to('fist', 130).hold(1200)],
  ])('đã vào vòng việc mà %s thì thôi, không ra việc gì', (_, leave) => {
    const desk = opened().play(click(2));
    expect(ringOf(desk)).toBe('media');
    desk.play(leave);
    expect([isOpen(desk), desk.done]).toEqual([false, []]);
  });

  const holdVolume = (ms: number) => opened().play(click(2)).play(point(slotAngle(1))).play((p) => p.to('pinch', 90).hold(ms));

  it('âm lượng: bấm là một nấc; chạm rồi giữ thì tăng đều đều tới lúc nhấc ngón', () => {
    expect(opened().play(click(2)).play(click(1)).done).toEqual(['VolumeUp']);
    const desk = holdVolume(500);
    expect([desk.done, isOpen(desk)]).toEqual([['VolumeUp'], true]);
    desk.play((p) => p.hold(REPEAT.afterMs + REPEAT.everyMs * 4));
    const { length } = desk.done;
    expect(length).toBeGreaterThanOrEqual(5);
    expect(new Set(desk.done)).toEqual(new Set(['VolumeUp']));
    desk.play((p) => p.to('point', 130).hold(1500));
    expect([desk.done.length - length <= 1, isOpen(desk)]).toEqual([true, false]);
  });

  it('đang giữ để tăng âm lượng mà hạ tay xuống, mất tay hay bấm tạm dừng thì dừng ngay', () => {
    for (const [name, leave] of [['hạ tay', (desk: Desk) => desk.play((p) => p.move({ x: 0.5, y: 0.8 }, 250))], ['mất tay', (desk: Desk) => desk.play((p) => p.lose(250))], ['tạm dừng', (desk: Desk) => { desk.isPaused = true; desk.play((p) => p.hold(40)); }]] as const) {
      const desk = holdVolume(REPEAT.afterMs + 1000);
      leave(desk);
      const { length } = desk.done;
      expect([isOpen(desk), desk.play((p) => p.hold(1500)).done.length - length], name).toEqual([false, 0]);
    }
  });

  it('ô trống, hay chế độ không còn việc nào, thì không lấy được', () => {
    const desk = opened();
    const { modes } = defaultConfig();
    desk.rings = bind({ ...defaultConfig(), modes: { ...modes, media: SLOTS.map(() => null), web: [null, ...modes.web.slice(1)] } }, 'linux').rings;
    expect(lit(desk.play(point(slotAngle(2))))).toBeNull();
    desk.play((p) => p.move(out(0, 0), 200).hold(400)).play(click(slotOf('web')));
    expect(ringOf(desk)).toBe('web');
    expect(desk.play(click(0)).done).toEqual([]);
  });

  it('ai đã đặt đúng thế bốn ngón cho một cử chỉ riêng từ trước thì cử chỉ đó vẫn chạy, vòng không mở', () => {
    const mine = { ...ILY, id: 'mine', takes: [shapeOf(shape('four', 1), 'right'), shapeOf(shape('four', 5), 'right')] };
    const desk = new Desk([mine]).play(openByFour).play((p) => p.hold(1500));
    expect([desk.done, isOpen(desk)]).toEqual([['Ctrl+C'], false]);
    // Cử chỉ riêng khác thế này thì không ảnh hưởng gì.
    expect(isOpen(new Desk([ILY]).play(openByFour))).toBe(true);
  });

  it('hụt một phần năm số khung hình: không bao giờ ra việc của ô khác, và hầu như lần nào cũng xong', () => {
    const outcomes = SLOTS.flatMap((slot) => Array.from({ length: 30 }, (_, seed) => {
      let n = seed * 7919 + slot + 1;
      const desk = opened();
      const mode = MODES[(slot + seed) % MODES.length]!;
      desk.isLost = () => { n = (n * 48271) % 2147483647; return n / 2147483647 < 0.2; };
      desk.play(click(slotOf(mode))).play(click(slot));
      const wanted = KEYS[mode][slot]!;
      return desk.done.length === 0 ? 'hụt' : desk.done.every((job) => job === wanted) ? 'đúng' : `nhầm ${mode} ${slot}: ${desk.done.join()}`;
    }));
    expect(outcomes.filter((o) => o.startsWith('nhầm'))).toEqual([]);
    expect(outcomes.filter((o) => o === 'đúng').length / outcomes.length).toBeGreaterThan(0.95);
  });
});
