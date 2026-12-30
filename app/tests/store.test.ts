import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultConfig, loadConfig, saveConfig } from '../src/main/store';
import { CONFIG_VERSION } from '../src/shared/config';
import { createProfiles } from '../src/shared/defaults';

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

  it.each([['không phải JSON', '{"version":'], ['thiếu trường', '{"version":2}'], ['mảng', '[]'], ['rỗng', '']])('file hỏng (%s): dùng mặc định và giữ lại bản hỏng', (_, text) => {
    writeFileSync(file, text);
    const { config, backup } = loadConfig(file);
    expect(config).toEqual(defaultConfig());
    expect(readFileSync(backup!, 'utf8')).toBe(text);
  });
});

describe('nâng cấp cấu hình từ bản cũ', () => {
  const old = () => ({
    ...defaultConfig(), version: 1, language: 'en', hand: 'left', profileId: 'media', shortcuts: { toggle: 'Ctrl+Alt+H', stop: 'Ctrl+Alt+Y' },
    profiles: createProfiles().map((p) => ({ ...p, pointer: { ...p.pointer, mode: 'relative' }, displays: { ...p.displays, mode: 'unified' } })),
  });

  it('giữ cài đặt chung và chế độ đang chọn, còn các chế độ lấy bộ cử chỉ mới', () => {
    writeFileSync(file, JSON.stringify(old()));
    const { config, upgradedFrom } = loadConfig(file);
    expect(config).toMatchObject({ version: CONFIG_VERSION, language: 'en', hand: 'left', profileId: 'media', shortcuts: { toggle: 'Ctrl+Alt+H', stop: 'Ctrl+Alt+Y' } });
    expect(config.profiles).toEqual(createProfiles());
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
