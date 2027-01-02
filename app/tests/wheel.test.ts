import { describe, expect, it } from 'vitest';
import { LIT, openedWheel, stepWheel, type Wheel, type WheelInput, type WheelStep } from '../src/engines/action';
import { DEFAULT_RANGE } from '../src/engines/pointer';
import { CLOSE_GRIP_MS, WHEEL_HOLD } from '../src/shared/gestures';
import { SLOTS, slotAngle } from '../src/shared/wheel';
import { Desk } from './desk';
import { layout } from './displays';
import type { Player } from './player';
import { isOpen, lit, out, picks, point, tap, toward } from './wheels';

describe('[W1] chọn ô theo hướng ngón trỏ', () => {
  const FREE = SLOTS.map(() => 0);
  const step = (was: Wheel, change: Partial<WheelInput> = {}): WheelStep => stepWheel(was, { t: 100, pull: null, isClicked: false, pressedSince: null, isFist: false, isLowered: false, slots: FREE, ...change });
  /** Ngón chỉ về một hướng, dài bằng mấy lần mức đủ để ô sáng. */
  const at = (degrees: number, times: number, was: Wheel = openedWheel(0), change: Partial<WheelInput> = {}): WheelStep => step(was, { pull: toward(degrees, times * LIT.palms), ...change });
  const litOn = (slot: number): Wheel => ({ ...openedWheel(0), lit: slot });

  it('trỏ về ô nào thì ô đó sáng, ngón còn ở giữa thì chưa ô nào', () => {
    for (const slot of SLOTS) for (const off of [-25, 0, 25]) expect(at(slotAngle(slot) + off, 1.2).wheel?.lit, `ô ${slot} lệch ${off}`).toBe(slot);
    expect(at(0, 0.9).wheel?.lit).toBeNull();
  });

  it('ngón run ở ranh giới hai ô thì vòng không nhấp nháy, buông ngón về giữa thì ô vẫn sáng', () => {
    expect(at(35, 1.2, litOn(2)).wheel?.lit).toBe(2);
    expect(at(60, 1.5, litOn(2)).wheel?.lit).toBe(3);
    expect(at(0, 0, litOn(2)).wheel?.lit).toBe(2);
    expect(at(180, 1.2, litOn(2)).wheel?.lit).toBe(5);
  });

  it('ô trống không sáng, nên bấm ở đó không lấy gì và vòng vẫn mở', () => {
    const slots = SLOTS.map((slot) => (slot === 2 ? null : 0));
    const empty = at(0, 1.5, undefined, { slots }).wheel!;
    expect(empty.lit).toBeNull();
    expect(step(empty, { slots, isClicked: true })).toMatchObject({ wheel: { lit: null }, picked: null });
  });

  it('chỉ cú bấm mới lấy ô đang sáng; chỉ vào, nắm tay hay hạ tay đều không lấy', () => {
    expect(step(litOn(5), { isClicked: true })).toEqual({ wheel: null, picked: 5 });
    expect(at(180, 3, litOn(5)).picked).toBeNull();
    for (const rest of [{ isFist: true }, { isLowered: true }]) {
      const resting = step(litOn(5), rest).wheel!;
      expect(step(resting, { t: 1000, ...rest })).toEqual({ wheel: null, picked: null });
    }
  });

  it('nắm tay thoáng qua lúc đổi từ bốn ngón sang chỉ một ngón thì vòng vẫn mở', () => {
    const folding = step(openedWheel(0), { isFist: true }).wheel!;
    expect(step(folding, { t: 500, isFist: true }).wheel?.restsSince).toBe(100);
    expect(step(folding, { t: 500 }).wheel?.restsSince).toBeNull();
  });

  it('chụm ngón kéo sang ô khác ngay trước lúc chạm thì lấy ô mắt đã thấy; ô mới đã sáng đủ lâu, hay trước đó chưa ô nào sáng, thì lấy ô mới', () => {
    const press = (wheel: Wheel, t: number) => {
      const touched = step(wheel, { t, pressedSince: t }).wheel!;
      return [touched.lit, step(touched, { t: t + 60, isClicked: true }).picked];
    };
    const slid = at(slotAngle(4), 1.5, litOn(5), { t: 1000 }).wheel!;
    expect(slid.lit).toBe(4);
    expect(press(slid, 1100)).toEqual([5, 5]);
    expect(press(slid, 1300)).toEqual([4, 4]);
    expect(press(at(0, 1.5).wheel!, 150)).toEqual([2, 2]);
  });

  it('vừa sang ô trống mà bấm thì không lấy lại ô trước, dù đi qua mấy ô', () => {
    const slots = SLOTS.map((slot) => (slot === 3 ? null : 0));
    const press = (wheel: Wheel, t: number) => step(step(wheel, { t, pressedSince: t, slots }).wheel!, { t: t + 60, isClicked: true, slots });
    const empty = at(slotAngle(3), 1.5, litOn(2), { t: 1000, slots }).wheel!;
    for (const t of [1066, 1132, 1300]) expect(press(empty, t), `${t}`).toMatchObject({ wheel: { lit: null }, picked: null });
    const passing = at(slotAngle(2), 1.5, litOn(1), { t: 1000, slots }).wheel!;
    expect(press(at(slotAngle(3), 1.5, passing, { t: 1066, slots }).wheel!, 1132)).toMatchObject({ wheel: { lit: null }, picked: null });
  });

  it('ô phải giữ thì bấm nhanh chưa lấy, giữ đủ lâu mới lấy', () => {
    const slots = SLOTS.map((slot) => (slot === 1 ? CLOSE_GRIP_MS : 0));
    expect(step(litOn(1), { slots, isClicked: true })).toMatchObject({ wheel: { lit: 1 }, picked: null });
    expect(step(litOn(1), { slots, t: CLOSE_GRIP_MS, pressedSince: 100 }).picked).toBeNull();
    expect(step(litOn(1), { slots, t: CLOSE_GRIP_MS + 100, pressedSince: 100 })).toEqual({ wheel: null, picked: 1 });
  });
});

const openByV = (p: Player) => p.to('point').hold(500).to('victory').hold(500);
const opened = (): Desk => new Desk([]).play(openByV);

describe('[W2] vòng chọn nhanh trong cả phiên', () => {
  it.each(['point', 'fist'] as const)('từ thế %s mà bật chữ V lên thì vòng mở ngay, và chỉ mở thôi thì chưa ra việc nào', (from) => {
    const desk = new Desk([]).play((p) => p.to(from).hold(500).to('victory').hold(250));
    expect(isOpen(desk)).toBe(true);
    expect(desk.views.at(-1)?.phase).toBe('choosing');
    expect(desk.done).toEqual([]);
  });

  it('hai ngón đã giơ sẵn, chỉ có ngón cái mới khép vào: phải giữ yên thêm mới mở, vì đó có thể chỉ là ngón cái trôi vào', () => {
    const desk = new Desk([]).play((p) => p.to('poised').hold(1000).to('victory').hold(WHEEL_HOLD.raised - 200));
    expect(isOpen(desk)).toBe(false);
    expect(isOpen(desk.play((p) => p.hold(400)))).toBe(true);
  });

  // Ngón giữa gập lại để thôi cũng là "mới đây còn gập". Trên tay thật vòng đã mở đúng lúc người dùng bỏ chữ V.
  it.each(['point', 'fist'] as const)('hai ngón giơ sẵn, chưa giữ đủ đã thôi về thế %s: vòng không mở', (to) => {
    const desk = new Desk([]).play((p) => p.to('poised').hold(1000).to('victory').hold(WHEEL_HOLD.raised - 300).to(to).hold(600));
    expect(desk.views.some((view) => view.wheel !== null)).toBe(false);
  });

  const JOBS = [[0, 'Escape'], [2, 'Enter'], [3, 'Ctrl+V'], [4, 'Ctrl+C'], [5, 'Alt+Left']] as const;
  it.each(JOBS)('chỉ một ngón về ô %i rồi chạm ngón cái: ra đúng việc của ô đó, không bấm chuột, con trỏ thật không nhúc nhích', (slot, job) => {
    const desk = opened();
    const { from } = desk.state.wheel!;
    const before = desk.commands.length;
    desk.play(point(slotAngle(slot)));
    expect(lit(desk)).toBe(slot);
    desk.play(tap);
    expect(desk.commands.slice(before, before + 1).filter((c) => c.type === 'move')).toEqual([]);
    expect(desk.state.cursor.position!.x).toBeCloseTo(from.x, -1);
    expect(desk.done).toEqual([job]);
    expect(picks(desk)).toEqual([['quick', slot, 'pick']]);
    expect(isOpen(desk)).toBe(false);
    expect(desk.play((p) => p.hold(2000)).done).toEqual([job]);
  });

  it('ô đóng ứng dụng: chạm phớt thì chưa đóng và vòng vẫn mở, chạm rồi giữ mới đóng, đang giữ mà hạ tay thì thôi', () => {
    const aimed = () => opened().play(point(slotAngle(1)));
    expect(lit(aimed())).toBe(1);
    const grazed = aimed().play(tap);
    expect([grazed.done, isOpen(grazed)]).toEqual([[], true]);
    expect(aimed().play((p) => p.to('pinch', 90).hold(CLOSE_GRIP_MS + 300)).done).toEqual(['close']);
    const lowered = aimed().play((p) => p.to('pinch', 90).hold(300).move({ x: 0.5, y: 0.75 }, 250).to('fist', 130).hold(1500));
    expect([lowered.done, isOpen(lowered)]).toEqual([[], false]);
  });

  it('đang giữ ô đóng ứng dụng mà mất dấu tay: không đóng trong lúc không thấy tay, dù chỉ còn thiếu một khung hình', () => {
    for (let held = CLOSE_GRIP_MS - 250; held < CLOSE_GRIP_MS; held += 33) {
      const desk = opened().play(point(slotAngle(1))).play((p) => p.to('pinch', 90).hold(held));
      if (desk.done.length > 0) break;
      expect(desk.play((p) => p.lose(600)).done, `giữ ${held} ms`).toEqual([]);
    }
  });

  it('đang giữ mà hụt một khung hình rồi thấy lại thì vẫn đóng, không phải làm lại', () => {
    const desk = opened().play(point(slotAngle(1))).play((p) => p.to('pinch', 90).hold(CLOSE_GRIP_MS / 2).lose(33).hold(CLOSE_GRIP_MS / 2 + 200));
    expect(desk.done).toEqual(['close']);
  });

  it('đã hiệu chỉnh kiểu ngả tay, tay gần hay xa camera hơn trước khi mở vòng: bấm tại chỗ vẫn lấy, hạ tay vẫn thôi', () => {
    for (const lean of [4, -4]) for (const scale of [0.86, 1.15]) {
      const desk = new Desk([]);
      desk.range = { ...DEFAULT_RANGE, lean };
      desk.play((p) => p.to('point').hold(500));
      desk.scale = scale;
      desk.play((p) => p.hold(700)).play(openByV).play(point(slotAngle(2)));
      expect(desk.play(tap).done, `${lean} ${scale}`).toEqual(['Enter']);
    }
    const lowered = new Desk([]);
    lowered.range = { ...DEFAULT_RANGE, lean: 4 };
    lowered.play(openByV).play(point(slotAngle(1))).play((p) => p.to('pinch', 90).hold(300).move({ x: 0.5, y: 0.75 }, 250).to('fist', 130).hold(1500));
    expect([lowered.done, isOpen(lowered)]).toEqual([[], false]);
  });

  it('đưa tay quá đà thì giữa vòng đi theo, nên chưa về tới giữa là đã sang được ô bên kia', () => {
    const desk = opened().play((p) => p.to('point').hold(300).move(out(0, 0.3), 300).hold(300));
    expect(lit(desk)).toBe(2);
    expect(lit(desk.play((p) => p.move(out(0, 0.1), 200).hold(200)))).toBe(5);
  });

  it('đưa xa rồi thả lỏng tay về thì ô vừa chỉ vẫn sáng, không nhảy sang ô đối diện', () => {
    for (const slot of SLOTS) {
      const desk = opened().play((p) => p.to('point').hold(300).move(out(slotAngle(slot), 0.14), 250).hold(200));
      const before = desk.views.length;
      desk.play((p) => p.move(out(slotAngle(slot), 0.01), 300).hold(300));
      expect(new Set(desk.views.slice(before).map((v) => v.wheel?.lit))).toEqual(new Set([slot]));
    }
  });

  it('chỉ một ô rồi buông ngón về giữa thì ô đó vẫn sáng, không nhảy sang ô đối diện', () => {
    for (const slot of SLOTS) {
      const desk = opened().play(point(slotAngle(slot)));
      const before = desk.views.length;
      desk.play((p) => p.move(out(0, 0), 200).hold(400));
      expect(new Set(desk.views.slice(before).map((v) => v.wheel?.lit))).toEqual(new Set([slot]));
    }
  });

  it('gập ngón giữa để chuyển từ chữ V sang chỉ một ngón thì không ô nào tự sáng', () => {
    for (const ms of [66, 100, 200, 300]) {
      const desk = opened();
      const before = desk.views.length;
      desk.play((p) => p.to('point', ms).hold(600));
      expect(desk.views.slice(before).map((v) => v.wheel?.lit), `${ms} ms`).toEqual(desk.views.slice(before).map(() => null));
    }
  });

  it('gập ngón giữa xong chỉ ngay thì ô đó sáng luôn, và chỉ ô đó sáng, kể cả khi lúc gập bàn tay trôi ngược lại', () => {
    for (const slot of SLOTS) {
      const desk = opened();
      const before = desk.views.length;
      desk.play((p) => p.to('point', 130, out(slotAngle(slot) + 180, 0.04)).hold(33).move(out(slotAngle(slot), 0.01), 150).hold(200));
      expect(new Set(desk.views.slice(before).map((v) => v.wheel?.lit)), `ô ${slot}`).toEqual(new Set([null, slot]));
    }
  });

  it('vừa gập ngón giữa vừa đưa đi luôn thì không ô nào khác sáng nhầm, chỉ thêm một chút là trúng', () => {
    for (const slot of [2, 5]) {
      const desk = opened().play((p) => p.to('point', 100, out(slotAngle(slot), 0.02)).move(out(slotAngle(slot)), 200).hold(200));
      expect([null, slot]).toContain(lit(desk));
      expect(lit(desk.play((p) => p.move(out(slotAngle(slot), 0.1), 200).hold(200)))).toBe(slot);
    }
  });

  it('đang trỏ vào một ô mà gập ngón giữa lại thì ô đó vẫn sáng', () => {
    const desk = opened().play((p) => p.move(out(180), 200).hold(150));
    expect(lit(desk)).toBe(5);
    expect(lit(desk.play((p) => p.to('point', 120).hold(400)))).toBe(5);
    expect(desk.play(tap).done).toEqual(['Alt+Left']);
  });

  it('lúc vòng mở thì không lệnh di chuột nào được gửi, đóng rồi con trỏ đi tiếp từ chỗ cũ', () => {
    const desk = opened();
    const { from } = desk.state.wheel!;
    const before = desk.commands.length;
    desk.play(point(0)).play((p) => p.move(out(180), 300).hold(200));
    expect(desk.commands).toHaveLength(before);
    desk.play((p) => p.lose(400));
    expect(isOpen(desk)).toBe(false);
    expect(desk.state.cursor.position).toEqual(from);
    expect(desk.done).toEqual([]);
  });

  it.each([0, 60, 120, 180, 240])('lấy xong ô hướng %d° thì ngón buông về giữa không kéo con trỏ đi', (degrees) => {
    const desk = opened().play(point(degrees));
    const from = desk.state.cursor.position!;
    desk.play(tap).play((p) => p.move({ x: 0.5, y: 0.5 }, 300).hold(300));
    expect(isOpen(desk)).toBe(false);
    const { x, y } = desk.state.cursor.position!;
    expect(Math.hypot(x - from.x, y - from.y)).toBeLessThan(40);
  });

  it('lấy xong mà đưa ngón đi tiếp luôn, hay đưa đi sau khi đã về giữa, thì con trỏ theo ngay', () => {
    for (const path of [(p: Player) => p.move(out(0, 0.2), 400), (p: Player) => p.move({ x: 0.5, y: 0.5 }, 300).move(out(180, 0.15), 400)]) {
      const desk = opened().play(point(0)).play(tap);
      const from = desk.state.cursor.position!;
      desk.play(path);
      expect(Math.abs(desk.state.cursor.position!.x - from.x)).toBeGreaterThan(200);
    }
  });

  it.each<[string, (desk: Desk) => unknown]>([
    ['nắm tay', (desk) => desk.play((p) => p.to('fist', 100).hold(1200))],
    ['hạ tay ra khỏi khung hình', (desk) => desk.play((p) => p.lose(400))],
    ['đang sáng một ô mà hạ tay ra khỏi khung hình', (desk) => desk.play((p) => p.move(out(180), 200).hold(300).lose(400))],
    ['hạ tay xuống ngay trong khung hình rồi mới co ngón', (desk) => desk.play((p) => p.move(out(180), 200).hold(300).move({ x: 0.5, y: 0.75 }, 350).to('fist', 150).hold(1500))],
    ['để đó không trỏ gì', (desk) => desk.play((p) => p.to('point').hold(9000))],
    ['bấm tạm dừng', (desk) => { desk.isPaused = true; desk.play((p) => p.hold(40)); }],
    ['rút màn hình', (desk) => { desk.displays = layout('A 1920x1080+0+0 primary'); desk.play((p) => p.hold(40)); }],
  ])('thôi bằng cách %s: vòng đóng, không ra việc gì', (_, leave) => {
    const desk = opened();
    expect(isOpen(desk)).toBe(true);
    leave(desk);
    expect(isOpen(desk)).toBe(false);
    expect(desk.done).toEqual([]);
  });

  it('chữ V vẫn giơ nguyên sau khi vòng đóng thì vòng không tự mở lại', () => {
    const desk = opened().play((p) => p.hold(9000));
    expect(isOpen(desk)).toBe(false);
    expect(desk.play((p) => p.hold(3000)).views.at(-1)?.phase).not.toBe('choosing');
  });

  it('chạm rồi giữ và đưa tay đi thì chỉ lấy ô đó, không thành kéo chuột', () => {
    const desk = opened().play(point(0)).play((p) => p.to('pinch', 90).hold(400).move(out(180, 0.2), 400).hold(200).to('point').hold(300));
    expect(desk.done).toEqual(['Enter']);
  });

  it('bung tay, chạm ngón giữa hay chụm ba ngón lúc vòng mở thì không ra việc riêng của chúng', () => {
    const desk = opened().play((p) => p.to('ready').hold(200).to('touchMiddle').hold(200).to('ready').hold(200).to('touchBoth').hold(300).to('ready').hold(200));
    expect(desk.done).toEqual([]);
  });

  it('lấy xong thì chuột lại như thường: cú chạm sau là bấm trái, không nối thành bấm đúp', () => {
    const desk = opened().play(point(0)).play(tap).play((p) => p.hold(200)).play(tap);
    expect(desk.done).toEqual(['Enter', 'left xuống', 'left lên']);
    expect(desk.commands.filter((c) => c.type === 'button').every((c) => c.clicks === 1)).toBe(true);
  });

  it('hụt một phần năm số khung hình, ở bất cứ chỗ nào: không bao giờ ra việc của ô khác hay thành cú bấm, và hầu như lần nào cũng lấy được', () => {
    const SEEDS = 40;
    const MISSED = 0.2;
    const outcomes = SLOTS.flatMap((slot) => Array.from({ length: SEEDS }, (_, seed) => {
      let n = seed * 7919 + slot + 1;
      const desk = opened();
      desk.isLost = () => { n = (n * 48271) % 2147483647; return n / 2147483647 < MISSED; };
      desk.play((p) => p.to('point').hold(300).move(out(slotAngle(slot)), 200).hold(200).to('pinch', 90).hold(CLOSE_GRIP_MS + 400).to('point', 90).hold(500));
      const wanted = slot === 1 ? 'close' : JOBS.find(([id]) => id === slot)![1];
      return desk.done.length === 0 ? 'hụt' : desk.done.join() === wanted ? 'đúng' : `nhầm ${desk.done.join()}`;
    }));
    expect(outcomes.filter((o) => o.startsWith('nhầm'))).toEqual([]);
    expect(outcomes.filter((o) => o === 'đúng').length / outcomes.length).toBeGreaterThan(0.98);
  });
});
