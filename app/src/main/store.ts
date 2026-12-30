import { copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { CONFIG_VERSION, configSchema, type Config } from '../shared/config';
import { createDefaultConfig } from '../shared/defaults';

export const defaultConfig = (): Config => configSchema.parse(createDefaultConfig());

export interface LoadedConfig {
  config: Config;
  /** Bản cũ được giữ lại khi file hỏng hoặc vừa nâng cấp. */
  backup: string | null;
  upgradedFrom: number | null;
}

const versionOf = (raw: unknown): number | null => (typeof raw === 'object' && raw !== null && 'version' in raw && typeof raw.version === 'number' ? raw.version : null);

/** Giữ cài đặt chung. Các chế độ lấy lại từ đầu, vì cùng một thông số nay có tác dụng khác hẳn. */
function upgrade(raw: object): Config {
  const defaults = createDefaultConfig();
  const wanted = 'profileId' in raw ? raw.profileId : null;
  const profileId = defaults.profiles.find((p) => p.id === wanted)?.id ?? defaults.profileId;
  return configSchema.parse({ ...raw, ...defaults, profileId });
}

/** Đọc cấu hình. File hỏng được giữ lại dưới tên khác để người dùng còn cứu được, app chạy bằng mặc định. */
export function loadConfig(file: string): LoadedConfig {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { config: defaultConfig(), backup: null, upgradedFrom: null };
    throw error;
  }
  try {
    const raw: unknown = JSON.parse(text);
    const version = versionOf(raw);
    if (version === null || version >= CONFIG_VERSION) return { config: configSchema.parse(raw), backup: null, upgradedFrom: null };
    const config = upgrade(raw as object);
    const backup = `${file}.v${version}`;
    copyFileSync(file, backup);
    saveConfig(file, config);
    return { config, backup, upgradedFrom: version };
  } catch {
    const backup = `${file}.hong-${Date.now()}`;
    renameSync(file, backup);
    return { config: defaultConfig(), backup, upgradedFrom: null };
  }
}

/** Ghi ra file tạm rồi đổi tên, để mất điện giữa chừng không làm hỏng cấu hình đang có. */
export function saveConfig(file: string, config: Config): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(config, null, 2), { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}
