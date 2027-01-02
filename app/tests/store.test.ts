import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig, saveConfig, upgradeNews } from '../src/main/store';
import { CONFIG_VERSION, defaultConfig, SPEED, USUAL } from '../src/shared/config';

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
    const changed = { ...defaultConfig(), language: 'vi' as const, hand: 'left' as const, speed: 1.5, displayId: 'DP-1', cameraId: 'cam' };
    saveConfig(file, changed);
    expect(loadConfig(file)).toEqual({ config: changed, backup: null, upgradedFrom: null });
    expect(readdirSync(folder)).toEqual(['config.json']);
  });

  it.each([
    ['không phải JSON', '{"version":'], ['mảng', '[]'], ['rỗng', ''], ['bản mới hơn', `{"version":${CONFIG_VERSION + 1}}`], ['tốc độ sai', `{"version":${CONFIG_VERSION},"speed":9}`],
  ])('file hỏng (%s): dùng mặc định và giữ lại bản hỏng', (_, text) => {
    writeFileSync(file, text);
    const { config, backup, upgradedFrom } = loadConfig(file);
    expect(config).toEqual(defaultConfig());
    expect(upgradedFrom).toBeNull();
    expect(readFileSync(backup!, 'utf8')).toBe(text);
    expect(readdirSync(folder)).toEqual([basename(backup!)]);
  });
});

const RANGE = { right: { x: 2, y: 0.1 }, down: { x: -0.1, y: 1.4 }, rest: { x: 0.5, y: 0.6 } };
const measured = (point: string) => ({ point, ...RANGE, createdAt: '2026-12-30T12:21:08.481Z' });
/** Hiệu chỉnh của bản 1 và 2, theo từng màn hình. */
const PER_SCREEN = { scope: 'eDP-1', cameraId: 'cam', aspect: 16 / 9, layout: 'x', matrix: [2.2, -0.3, -0.4, 0.3, 2.5, -1], gain: 390, error: 120, createdAt: '2026-12-30T12:21:08.481Z' };

const profile = (id: string, sensitivity = 1.7, displays: object = { mode: 'single', target: 'DP-1', gap: 'nearest' }) =>
  ({ id, name: id, kind: 'custom', pointer: { enabled: true, mode: 'absolute', sensitivity }, mappings: [], displays });
const old = (version: number, change: object = {}) => ({
  version, language: 'vi', hand: 'left', onboarded: true, camera: { id: 'cam-1', width: 1280, height: 720, fps: 30 },
  profileId: 'media', profiles: [profile('airMouse', 0.6, { mode: 'unified', target: null }), profile('media')],
  calibrations: version < 3 ? [PER_SCREEN] : [measured('thumb'), measured('palm')], ...change,
});
const upgrade = (raw: object) => {
  writeFileSync(file, JSON.stringify(raw));
  return loadConfig(file);
};
const KEPT = { version: CONFIG_VERSION, language: 'vi', hand: 'left', quality: 'low', showHud: true, lens: null, autoFocus: false, postures: [], signs: [], gestures: defaultConfig().gestures, wheel: defaultConfig().wheel, modes: defaultConfig().modes, cameraId: 'cam-1', displayId: 'DP-1' };

describe('nâng cấp cấu hình cũ', () => {
  it.each([
    [1, { ...KEPT, speed: 1, range: null }],
    [2, { ...KEPT, speed: 1.7, range: null }],
    [3, { ...KEPT, speed: 1.7, range: RANGE }],
    [4, { ...KEPT, speed: 1.7, range: RANGE }],
    [5, { ...KEPT, speed: 1.7, range: RANGE }],
  ])('từ bản %i: giữ thứ riêng của người dùng, bản cũ được chép lại nguyên vẹn', (version, expected) => {
    const text = JSON.stringify(old(version));
    writeFileSync(file, text);
    const first = loadConfig(file);
    expect(first).toEqual({ config: expected, backup: `${file}.v${version}`, upgradedFrom: version });
    expect(readFileSync(first.backup!, 'utf8')).toBe(text);
    expect(loadConfig(file)).toEqual({ config: first.config, backup: null, upgradedFrom: null });
  });

  /** Bản 7 chưa có vòng chế độ và thế bốn ngón, bản 6 thì chưa có cả vòng chọn nhanh. */
  const { modes, gestures: { four, ...older }, ...rest } = defaultConfig();
  const seventh = { ...rest, version: 7, language: 'vi', speed: 1.4, range: RANGE, gestures: older, signs: [{ id: 'a', action: { preset: 'copy' }, takes: [Array.from({ length: 66 }, () => 0)] }] };
  const { wheel, ...sixth } = { ...seventh, version: 6 };
  const ADDED = { version: CONFIG_VERSION, modes };
  const CLOSE = { action: { preset: 'closeApp' }, takes: null };

  it('từ bản 6 chưa đổi chữ V: mọi thứ còn nguyên, chữ V mở vòng chọn nhanh và người dùng được báo', () => {
    const loaded = upgrade({ ...sixth, gestures: { ...sixth.gestures, burst: { action: { preset: 'save' }, takes: null }, victory: CLOSE } });
    expect(loaded.config).toEqual({ ...sixth, ...ADDED, wheel, gestures: { ...older, four, burst: { action: { preset: 'save' }, takes: null }, victory: { action: USUAL.victory, takes: null } } });
    expect(upgradeNews(loaded)).toBe('wheelAdded');
    expect(upgradeNews(loadConfig(file))).toBeNull();
  });

  it.each([
    ['chữ V làm việc khác', { action: { preset: 'copy' }, takes: null }],
    ['chữ V không làm gì', { action: null, takes: null }],
    ['đóng ứng dụng bằng thế tay riêng', { ...CLOSE, takes: [Array.from({ length: 66 }, () => 0)] }],
  ])('từ bản 6 mà %s: giữ đúng lựa chọn đó, chỉ báo có thêm vòng chế độ', (_name, victory) => {
    const loaded = upgrade({ ...sixth, gestures: { ...sixth.gestures, victory } });
    expect(loaded.config.gestures.victory).toEqual(victory);
    expect(upgradeNews(loaded)).toBe('modesAdded');
  });

  it('từ bản 7: thứ đã chỉnh còn nguyên, kể cả chữ V đang đóng ứng dụng, chỉ thêm vòng chế độ và thế bốn ngón', () => {
    const mine = { ...seventh, wheel: [{ preset: 'save' }, null, ...wheel.slice(2)], gestures: { ...older, victory: CLOSE } };
    const loaded = upgrade(mine);
    expect(loaded).toEqual({ config: { ...mine, ...ADDED, gestures: { ...mine.gestures, four } }, backup: `${file}.v7`, upgradedFrom: 7 });
    expect(upgradeNews(loaded)).toBe('modesAdded');
    expect(upgradeNews(loadConfig(file))).toBeNull();
  });

  it('từ bản 8: vòng chọn nhanh chưa đổi gì thì ô Hoàn tác thành Esc, đã sửa thì giữ nguyên; không báo gì', () => {
    const usual = ['undo', 'closeApp', 'enter', 'paste', 'copy', 'back'].map((preset) => ({ preset }));
    const eighth = { ...defaultConfig(), version: 8, speed: 1.4 };
    const loaded = upgrade({ ...eighth, wheel: usual });
    expect(loaded.config).toEqual({ ...defaultConfig(), speed: 1.4 });
    expect(loaded.config.wheel[0]).toEqual({ preset: 'escape' });
    expect(upgradeNews(loaded)).toBeNull();
    const mine = [usual[0], { preset: 'save' }, ...usual.slice(2)];
    expect(upgrade({ ...eighth, wheel: mine }).config.wheel).toEqual(mine);
  });

  it('nâng cấp từ bản cũ hơn, hay file hỏng, thì báo chuyện khác', () => {
    expect(upgradeNews(upgrade(old(5)))).toBe('configUpgraded');
    writeFileSync(file, '{"version":');
    expect(upgradeNews(loadConfig(file))).toBe('configReset');
  });

  it('nhiều màn một lúc thì về màn chính; tầm tay đo cho điểm khác thì bỏ; tay nào cũng được thì về tay phải', () => {
    const { config } = upgrade(old(5, { profileId: 'airMouse', hand: 'any', calibrations: [measured('thumb')] }));
    expect(config).toMatchObject({ displayId: null, range: null, hand: 'right' });
  });

  it('tốc độ cũ ngoài khoảng mới thì kẹp lại', () => {
    for (const [sensitivity, speed] of [[5, SPEED.max], [0.2, SPEED.min]] as const) {
      expect(upgrade(old(5, { profiles: [profile('media', sensitivity)] })).config.speed).toBe(speed);
    }
  });

  it.each([
    ['ngôn ngữ', { language: 'fr' }, { language: 'en' }],
    ['tay', { hand: 7 }, { hand: 'right' }],
    ['camera', { camera: { id: 7 } }, { cameraId: null }],
    ['cả danh sách chế độ', { profiles: 'x' }, { speed: 1, displayId: null }],
    ['cả danh sách hiệu chỉnh', { calibrations: 'x' }, { range: null }],
    ['một chế độ khác', { profiles: [null, profile('media')] }, {}],
    ['tốc độ của chế độ đang dùng', { profiles: [{ ...profile('media'), pointer: null }] }, { speed: 1 }],
    ['màn của chế độ đang dùng', { profiles: [{ ...profile('media'), displays: 3 }] }, { displayId: null }],
    ['một mục hiệu chỉnh khác', { calibrations: [3, measured('palm')] }, {}],
    ['tầm tay không dùng được', { calibrations: [{ ...measured('palm'), right: { x: 0, y: 0 } }] }, { range: null }],
  ])('hỏng %s: chỉ mất đúng chỗ đó', (_, change, lost) => {
    const { config, upgradedFrom } = upgrade(old(5, change));
    expect(upgradedFrom).toBe(5);
    expect(config).toEqual({ ...KEPT, speed: 1.7, range: RANGE, ...lost });
  });
});
