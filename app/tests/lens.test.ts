import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TAP_MS } from '../src/engines/action/interaction';
import { GnomeLens } from '../src/engines/device/lens';
import { LENS_ZOOM } from '../src/shared/config';
import { Desk } from './desk';
import type { Player } from './player';
import { isOpen } from './wheels';

const aim = (p: Player) => p.to('point').hold(600);
const press = (p: Player) => p.to('ready').hold(300).to('touchMiddle', 120).hold(TAP_MS + 200).to('ready', 120).hold(300).to('point', 120).hold(400);
const withLens = (): Desk => { const desk = new Desk([]); desk.hasLens = true; return desk.play(aim); };
const opened = (): Desk => withLens().play(press);

describe('[L1] kính lúp trong cả phiên', () => {
  it('giữ ngón giữa thì mở, giữ lần nữa thì đóng, và không lệnh chuột nào ra ngoài', () => {
    const desk = opened();
    expect(desk.state.isMagnified).toBe(true);
    desk.play(press);
    expect(desk.state.isMagnified).toBe(false);
    expect(desk.done).toEqual([]);
  });
  it('mở ngay lúc ngón còn đang chạm', () => {
    expect(withLens().play((p) => p.to('ready').hold(300).to('touchMiddle', 120).hold(TAP_MS + 200)).state.isMagnified).toBe(true);
  });
  it('nhả trước mốc thì luôn là chuột phải, không bao giờ là kính lúp', () => {
    for (const ms of [90, 300, 450, 600]) {
      const desk = withLens().play((p) => p.to('ready').hold(300).to('touchMiddle', 90).hold(ms).to('ready', 90).hold(300));
      expect([desk.done, desk.state.isMagnified], `${ms} ms`).toEqual([['right xuống', 'right lên'], false]);
    }
  });
  it('chụm cả ba đầu ngón, hay vừa giữ vừa đưa tay đi, thì không mở', () => {
    expect(withLens().play((p) => p.to('touchBoth', 120).hold(1500)).state.isMagnified).toBe(false);
    expect(withLens().play((p) => p.to('ready').hold(300).to('touchMiddle', 120).move({ x: 0.5, y: 0.65 }, 400).hold(800)).state.isMagnified).toBe(false);
  });
  it('tắt trong cài đặt hay máy không có thì giữ ngón giữa vẫn không làm gì', () => {
    const desk = new Desk([]).play(aim).play(press);
    expect([desk.state.isMagnified, desk.done]).toEqual([false, []]);
  });
  it('trong vòng chọn nhanh thì giữ ngón giữa vẫn để lấy ô, không mở kính', () => {
    expect(withLens().play((p) => p.to('four').hold(400)).play(press).state.isMagnified).toBe(false);
  });
  it('bấm một cái là ra đúng cú bấm đó rồi kính đóng', () => {
    const desk = opened().play((p) => p.to('pinch', 90).hold(60).to('point', 90).hold(200));
    expect(desk.done).toEqual(['left xuống', 'left lên']);
    expect(desk.state.isMagnified).toBe(false);
  });
  it('đang đè hay kéo thì kính vẫn mở để còn nhìn, nhả ra mới đóng', () => {
    const desk = opened().play((p) => p.to('pinch', 90).hold(500));
    expect([desk.done, desk.state.isMagnified]).toEqual([['left xuống'], true]);
    desk.play((p) => p.to('point', 90).hold(300));
    expect([desk.done, desk.state.isMagnified]).toEqual([['left xuống', 'left lên'], false]);
  });
  it('nắm tay hay tạm dừng thì đóng; mở vòng thì vòng thay chỗ nó', () => {
    expect(opened().play((p) => p.to('fist').hold(300)).state.isMagnified).toBe(false);
    const paused = opened();
    paused.isPaused = true;
    expect(paused.play((p) => p.hold(50)).state.isMagnified).toBe(false);
    const wheel = opened().play((p) => p.to('four').hold(400));
    expect([isOpen(wheel), wheel.state.isMagnified]).toEqual([true, false]);
  });
  it('con trỏ đi chậm lại đúng bằng mức phóng', () => {
    const run = (desk: Desk) => { const from = desk.state.cursor.position!; const to = desk.play((p) => p.move({ x: 0.53, y: 0.5 }, 300).hold(200)).state.cursor.position!; return to.x - from.x; };
    const [plain, slow] = [run(new Desk([]).play(aim).play(press)), run(opened())];
    expect(plain).toBeGreaterThan(50);
    expect(plain / slow).toBeCloseTo(LENS_ZOOM, 0);
  });
});

/** Một gsettings giả, mỗi khoá là một file, để không đụng tới máy đang chạy test. Ghi giá trị sau cùng: thấy giá trị là test xoá thư mục ngay. */
const FAKE = '#!/bin/sh\nf="$FAKE_SETTINGS/$3"\nif [ "$1" = get ]; then cat "$f"; else echo "$3 $4" >> "$FAKE_SETTINGS/log"; printf "%s" "$4" > "$f"; fi\n';
describe.skipIf(process.platform === 'win32')('[L2] kính lúp của GNOME', () => {
  /** Máy dựng bộ cài có lúc chậm gấp bốn, mà mỗi lần mở kính là hơn chục tiến trình con. */
  const SLOW_MS = 20_000;
  const BEFORE = { 'focus-tracking': "'proportional'", 'caret-tracking': "'centered'", 'mouse-tracking': "'push'", 'screen-position': "'top-half'", 'lens-mode': 'true', 'mag-factor': '3.5', 'screen-magnifier-enabled': 'false' };
  let folder = '';
  const settings = () => Object.fromEntries(Object.keys(BEFORE).map((key) => [key, readFileSync(join(folder, 'set', key), 'utf8')]));
  const isOn = () => settings()['screen-magnifier-enabled'] === 'true';
  const isRestored = () => expect(settings()).toEqual(BEFORE);
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'lens-'));
    mkdirSync(join(folder, 'set'));
    for (const [key, value] of Object.entries(BEFORE)) writeFileSync(join(folder, 'set', key), value);
    writeFileSync(join(folder, 'gsettings'), FAKE);
    chmodSync(join(folder, 'gsettings'), 0o755);
    vi.stubEnv('PATH', `${folder}:${process.env.PATH}`);
    vi.stubEnv('FAKE_SETTINGS', join(folder, 'set'));
  });
  afterEach(() => { vi.unstubAllEnvs(); rmSync(folder, { recursive: true, force: true }); });

  it('mở thì phóng cả màn và không hỏi cây trợ năng; đóng thì trả lại đúng cài đặt cũ', async () => {
    const lens = new GnomeLens((message) => { throw new Error(message); });
    lens.show(true);
    await vi.waitFor(() => expect(isOn()).toBe(true), SLOW_MS);
    expect(settings()).toMatchObject({ 'focus-tracking': 'none', 'caret-tracking': 'none', 'screen-position': 'full-screen', 'mag-factor': String(LENS_ZOOM) });
    lens.show(false);
    await vi.waitFor(isRestored, SLOW_MS);
  });
  it('đóng rồi mở lại ngay lúc còn đang trả cài đặt: cuối cùng vẫn mở, và vẫn nhớ đúng cài đặt cũ', async () => {
    const lens = new GnomeLens(() => {});
    lens.show(true);
    await vi.waitFor(() => expect(isOn()).toBe(true), SLOW_MS);
    lens.show(false);
    lens.show(true);
    const switches = () => readFileSync(join(folder, 'set/log'), 'utf8').split('\n').filter((line) => line.startsWith('screen-magnifier')).map((line) => line.split(' ')[1]);
    await vi.waitFor(() => expect(switches()).toEqual(['true', 'false', 'true']), SLOW_MS);
    lens.show(false);
    await vi.waitFor(isRestored, SLOW_MS);
  });
  it('người dùng đang tự bật kính lúp thì để nguyên', async () => {
    writeFileSync(join(folder, 'set', 'screen-magnifier-enabled'), 'true');
    const lens = new GnomeLens(() => {});
    lens.show(true);
    await new Promise((resolve) => { setTimeout(resolve, 200); });
    lens.show(false);
    expect(settings()).toEqual({ ...BEFORE, 'screen-magnifier-enabled': 'true' });
  });
  it('app bị giết lúc kính đang mở thì cài đặt vẫn được trả lại', async () => {
    const script = `const { spawn } = require('node:child_process'); spawn('sh', ['-c', process.argv[1]], { detached: true }); setInterval(() => {}, 1000);`;
    const source = readFileSync(join(import.meta.dirname, '../src/engines/device/lens.ts'), 'utf8').match(/const SCRIPT = `([\s\S]*?)`;/)![1]!;
    const app = spawn(process.execPath, ['-e', script, source.replaceAll('\\\\', '\\').replace('${ALREADY_ON}', '3').replace('${LENS_ZOOM}', String(LENS_ZOOM))]);
    await vi.waitFor(() => expect(isOn()).toBe(true), SLOW_MS);
    app.kill('SIGKILL');
    await vi.waitFor(isRestored, SLOW_MS);
  });
});
