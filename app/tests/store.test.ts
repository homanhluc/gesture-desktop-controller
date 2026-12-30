import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultConfig, loadConfig, saveConfig } from '../src/main/store';
import { CONFIG_VERSION } from '../src/shared/config';
import { createMapping, createProfiles } from '../src/shared/defaults';
import type { PointerPoint } from '../src/shared/points';

let folder = '';
let file = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'gdc-store-'));
  file = join(folder, 'config.json');
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

describe('[D1] lưu và đọc cấu hình', () => {
  it('chưa có file thì dùng mặc định; ghi rồi đọc lại đúng như cũ', () => {
    expect(loadConfig(file)).toEqual({ config: defaultConfig(), backup: null, upgradedFrom: null });
    const changed = { ...defaultConfig(), language: 'en' as const, hand: 'left' as const };
    saveConfig(file, changed);
    expect(loadConfig(file)).toEqual({ config: changed, backup: null, upgradedFrom: null });
    expect(readdirSync(folder)).toEqual(['config.json']);
  });

  it.each([
    ['không phải JSON', '{"version":'], ['thiếu trường', `{"version":${CONFIG_VERSION}}`], ['mảng', '[]'], ['rỗng', ''],
    ['bản 1 có số sai', '{"version":1,"camera":{"fps":"nhanh"}}'], ['bản 2 thiếu trường', '{"version":2}'], ['bản 2 có chế độ sai', '{"version":2,"profileId":"a","profiles":[{"id":"a","mappings":[]}]}'],
    ['bản 3 thiếu trường', '{"version":3}'],
  ])('file hỏng (%s): dùng mặc định và giữ lại bản hỏng', (_, text) => {
    writeFileSync(file, text);
    const { config, backup, upgradedFrom } = loadConfig(file);
    expect(config).toEqual(defaultConfig());
    expect(upgradedFrom).toBeNull();
    expect(readFileSync(backup!, 'utf8')).toBe(text);
    expect(readdirSync(folder)).toEqual([basename(backup!)]);
  });
});

/** Hiệu chỉnh kiểu cũ, theo từng màn hình. */
const OLD_CALIBRATION = { scope: 'eDP-1', cameraId: 'cam', aspect: 16 / 9, layout: 'eDP-1@0,0,1920x1200*1/0', matrix: [2.2, -0.3, -0.4, 0.3, 2.5, -1], gain: 390, error: 120, createdAt: '2026-12-30T12:21:08.481Z' };

describe('nâng cấp cấu hình từ bản 1', () => {
  const old = () => ({
    ...defaultConfig(), version: 1, language: 'en', hand: 'left', profileId: 'media', shortcuts: { toggle: 'Ctrl+Alt+H', stop: 'Ctrl+Alt+Y' }, calibrations: [OLD_CALIBRATION],
    profiles: createProfiles(process.platform).map((p) => ({ ...p, pointer: { ...p.pointer, mode: 'relative' }, displays: { ...p.displays, mode: 'unified' } })),
  });

  it('giữ cài đặt chung và chế độ đang chọn, còn các chế độ lấy bộ cử chỉ mới', () => {
    writeFileSync(file, JSON.stringify(old()));
    const { config, upgradedFrom } = loadConfig(file);
    expect(config).toMatchObject({ version: CONFIG_VERSION, language: 'en', hand: 'left', profileId: 'media', shortcuts: { toggle: 'Ctrl+Alt+H', stop: 'Ctrl+Alt+Y' }, calibrations: [] });
    expect(config.profiles).toEqual(createProfiles(process.platform));
    expect(upgradedFrom).toBe(1);
  });

  it('bản cũ được chép lại nguyên vẹn, và lần mở sau không nâng cấp nữa', () => {
    const text = JSON.stringify(old());
    writeFileSync(file, text);
    const first = loadConfig(file);
    expect(readFileSync(first.backup!, 'utf8')).toBe(text);
    expect(loadConfig(file)).toEqual({ config: first.config, backup: null, upgradedFrom: null });
  });

  it('chế độ đang chọn không còn thì về Air Mouse', () => {
    writeFileSync(file, JSON.stringify({ ...old(), profileId: 'tự tạo' }));
    expect(loadConfig(file).config.profileId).toBe('airMouse');
  });
});

describe('nâng cấp cấu hình từ bản 2', () => {
  const NEW_TOUCHES = ['Finger_Ring', 'Finger_Pinky'];
  const OLD_TOUCHES: Record<string, object> = { Finger_Index: { trigger: ['Pinch'] }, Finger_Middle: { trigger: ['Victory_Tap'], confidence: 0.5 } };
  /** Đúng như bản 2 ghi ra khi chưa ai chỉnh gì: chưa chọn được điểm dẫn, chuột phải là chạm hai ngón, ngón áp út và ngón út chưa có việc. */
  const profiles = () => createProfiles(process.platform).map(({ fingers: _style, pointer: { point: _, ...pointer }, ...p }) => ({
    ...p,
    pointer,
    mappings: p.mappings.filter((m) => !NEW_TOUCHES.includes(m.trigger[0]!)).map((m) => ({ ...m, ...OLD_TOUCHES[m.trigger[0]!] })),
  }));
  const upgrade = (change: object) => {
    writeFileSync(file, JSON.stringify({ ...defaultConfig(), version: 2, profiles: profiles(), ...change }));
    return loadConfig(file);
  };

  it('chưa chỉnh gì thì thành đúng bộ mặc định mới, bản cũ được chép lại nguyên vẹn', () => {
    const text = JSON.stringify({ ...defaultConfig(), version: 2, profiles: profiles() });
    const { config, backup, upgradedFrom } = upgrade({});
    expect(config).toEqual(defaultConfig());
    expect(upgradedFrom).toBe(2);
    expect(backup).toBe(`${file}.v2`);
    expect(readFileSync(backup!, 'utf8')).toBe(text);
    expect(loadConfig(file)).toEqual({ config, backup: null, upgradedFrom: null });
  });

  it('khoá một màn thì vẫn khoá màn đó, còn hiệu chỉnh kiểu cũ thì bỏ', () => {
    const displays = { mode: 'single', target: 'eDP-1', gap: 'nearest' };
    const { config } = upgrade({ profiles: profiles().map((p) => (p.id === 'airMouse' ? { ...p, displays } : p)), calibrations: [OLD_CALIBRATION] });
    expect(config).toEqual({ ...defaultConfig(), profiles: createProfiles(process.platform).map((p) => (p.id === 'airMouse' ? { ...p, displays } : p)) });
  });

  it('giữ mọi thứ người dùng đã chỉnh trong một chế độ có sẵn', () => {
    const [airMouse, ...rest] = profiles();
    const own = createMapping('own', ['ILoveYou'], { type: 'keys', keys: 'Ctrl+T' });
    const pointer = { ...airMouse!.pointer, mode: 'relative', sensitivity: 1.7 };
    const scroll = { speed: 2.5, invert: true };
    // Tắt chuột phải, bỏ vuốt đổi màn, thêm một cử chỉ của riêng mình.
    const mappings = [...airMouse!.mappings.filter((m) => m.action.type !== 'display').map((m) => (m.id === 'right' ? { ...m, enabled: false } : m)), own];
    const { config } = upgrade({ profileId: 'custom', language: 'en', profiles: [{ ...airMouse, name: 'Của tôi', pointer, scroll, mappings }, ...rest] });
    expect(config).toMatchObject({ profileId: 'custom', language: 'en' });
    expect(config.profiles[0]).toMatchObject({ name: 'Của tôi', pointer: { ...pointer, point: 'palm' }, scroll });
    expect(config.profiles[0]!.mappings.map((m) => `${m.id}${m.enabled ? '' : ' tắt'}`)).toEqual(['left', 'right tắt', 'apps', 'back', 'double tắt', 'scroll', 'flickUp', 'flickDown', 'pause', 'own']);
    expect(config.profiles[0]!.mappings.at(-1)).toEqual(own);
    expect(config.profiles.slice(1)).toEqual(createProfiles(process.platform).slice(1));
  });

  it('chế độ tự tạo chỉ đổi chạm hai ngón thành ngón giữa, không bị thêm việc lạ', () => {
    const undo = createMapping('undo', ['Closed_Fist', 'Finger_Middle'], { type: 'keys', keys: 'Ctrl+Z' });
    const mine = { ...profiles()[0]!, id: 'mine', name: 'Riêng', mappings: [{ ...undo, trigger: ['Closed_Fist', 'Victory_Tap'] }] };
    const { config } = upgrade({ profileId: 'mine', profiles: [...profiles(), mine] });
    expect(config.profileId).toBe('mine');
    expect(config.profiles.at(-1)).toEqual({ ...mine, fingers: 'flick', pointer: { ...mine.pointer, point: 'palm' }, mappings: [undo] });
  });

  it('ngón đã có việc thì giữ việc đó, chỉ ngón còn trống nhận việc mới', () => {
    const ring = { ...createMapping('ring', ['Closed_Fist', 'Finger_Ring'], { type: 'keys', keys: 'F5' }), trigger: ['Closed_Fist', 'Pinch_Ring'] };
    const { config } = upgrade({ profiles: profiles().map((p) => (p.id === 'airMouse' ? { ...p, mappings: [...p.mappings, ring] } : p)) });
    const triggers = config.profiles[0]!.mappings.map((m) => m.trigger.join('+'));
    expect(triggers).toContain('Closed_Fist+Finger_Ring');
    expect(triggers).not.toContain('Finger_Ring');
    expect(triggers).toContain('Finger_Pinky');
  });
});

describe('nâng cấp cấu hình từ bản 3', () => {
  const REACH = { point: 'thumb' as const, right: { x: 2, y: 0.1 }, down: { x: -0.1, y: 1.4 }, rest: { x: 0.5, y: 0.6 }, createdAt: '2026-12-30T12:21:08.481Z' };
  const following = (...points: PointerPoint[]) => createProfiles(process.platform).map((p, i) => ({ ...p, pointer: { ...p.pointer, sensitivity: 1.6, point: points[i] ?? points[0]! } }));

  it('con trỏ đang theo ngón cái thì chuyển sang tâm bàn tay, tầm tay đã đo và mọi thứ khác giữ nguyên', () => {
    const old = { ...defaultConfig(), language: 'en' as const, profiles: following('thumb'), calibrations: [REACH] };
    const text = JSON.stringify({ ...old, version: 3 });
    writeFileSync(file, text);
    const { config, backup, upgradedFrom } = loadConfig(file);
    expect(config).toEqual({ ...old, profiles: following('palm') });
    expect([upgradedFrom, backup]).toEqual([3, `${file}.v3`]);
    expect(readFileSync(backup!, 'utf8')).toBe(text);
    expect(loadConfig(file)).toEqual({ config, backup: null, upgradedFrom: null });
  });

  it('đã tự chọn điểm khác thì giữ điểm đó', () => {
    writeFileSync(file, JSON.stringify({ ...defaultConfig(), version: 3, profiles: following('thumb', 'index') }));
    expect(loadConfig(file).config.profiles.map((p) => p.pointer.point)).toEqual(['palm', 'index', 'palm', 'palm']);
  });
});

describe('nâng cấp cấu hình từ bản 4', () => {
  /** Bản 4 chỉ có kiểu chạm ngón cái, áp út đổi ứng dụng còn út quay lại. */
  const OLD_NAMES: Record<string, string> = { Finger_Index: 'Pinch', Finger_Middle: 'Pinch_Middle', Finger_Pinky: 'Pinch_Ring', Finger_Ring: 'Pinch_Pinky' };
  const touching = () => createProfiles(process.platform).map(({ fingers: _, ...p }) => ({ ...p, mappings: p.mappings.map((m) => ({ ...m, trigger: m.trigger.map((g) => OLD_NAMES[g] ?? g) })) }));
  const upgrade = (profiles: object[]) => {
    writeFileSync(file, JSON.stringify({ ...defaultConfig(), version: 4, profiles }));
    return loadConfig(file);
  };

  it('chưa chỉnh gì thì thành đúng bộ búng ngón mặc định, bản cũ được giữ lại', () => {
    expect(upgrade(touching())).toEqual({ config: defaultConfig(), backup: `${file}.v4`, upgradedFrom: 4 });
  });

  it('ngón áp út đã có việc riêng thì hai ngón không đổi chỗ', () => {
    const [airMouse, ...rest] = touching();
    const own = { ...createMapping('own', ['Finger_Ring'], { type: 'keys', keys: 'F5' }), trigger: ['Pinch_Ring'] };
    const { mappings } = upgrade([{ ...airMouse, mappings: [...airMouse!.mappings.filter((m) => m.id !== 'apps'), own] }, ...rest]).config.profiles[0]!;
    expect(['own', 'back'].map((id) => mappings.find((m) => m.id === id)?.trigger)).toEqual([['Finger_Ring'], ['Finger_Pinky']]);
  });
});
