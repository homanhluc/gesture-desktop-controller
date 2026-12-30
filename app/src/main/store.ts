import { copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import { CONFIG_VERSION, configSchema, findConflicts, type Config, type Profile } from '../shared/config';
import { createDefaultConfig, createMapping, createProfiles } from '../shared/defaults';
import { isTouch } from '../shared/gestures';

export const defaultConfig = (): Config => configSchema.parse(createDefaultConfig(process.platform));

export interface LoadedConfig {
  config: Config;
  /** Bản cũ được giữ lại khi file hỏng hoặc vừa nâng cấp. */
  backup: string | null;
  upgradedFrom: number | null;
}

const versionOf = (raw: unknown): number | null => (typeof raw === 'object' && raw !== null && 'version' in raw && typeof raw.version === 'number' ? raw.version : null);

/** Giữ cài đặt chung. Các chế độ lấy lại từ đầu, vì cùng một thông số nay có tác dụng khác hẳn. */
function fromV1(raw: object): Config {
  const defaults = createDefaultConfig(process.platform);
  const wanted = 'profileId' in raw ? raw.profileId : null;
  const profileId = defaults.profiles.find((p) => p.id === wanted)?.id ?? defaults.profileId;
  return configSchema.parse({ ...raw, ...defaults, profileId });
}

/** Phần của bản 2 và bản 3 phải đổi; mọi trường khác để configSchema kiểm tra. */
const oldSchema = z.looseObject({ profiles: z.array(z.looseObject({ pointer: z.looseObject({}), mappings: z.array(z.looseObject({ trigger: z.array(z.string()) })) })) });

/** Việc mới của ngón áp út và ngón út chỉ thêm vào chế độ có sẵn, khi ngón đó còn trống. */
function adoptTouches(profile: Profile): Profile {
  const mappings = profile.mappings.map((m) => (m.trigger.includes('Pinch_Middle') ? { ...m, confidence: createMapping(m.id, m.trigger, m.action).confidence } : m));
  const defaults = createProfiles(process.platform).find((p) => p.id === profile.id)?.mappings ?? [];
  const added = defaults.filter((m) => (m.trigger[0] === 'Pinch_Ring' || m.trigger[0] === 'Pinch_Pinky') && findConflicts([...mappings, m]).length === 0);
  // Xếp cạnh các cú chạm khác, để phần hướng dẫn trong app liền một mạch.
  return { ...profile, mappings: mappings.toSpliced(mappings.findLastIndex((m) => m.trigger.some(isTouch)) + 1, 0, ...added) };
}

/** Bản 2 chỉ khác bộ cử chỉ và điểm dẫn con trỏ, nên giữ mọi thứ người dùng đã chỉnh. Chạm hai ngón nay là ngón giữa chạm ngón cái. */
function fromV2(raw: object): Config {
  const old = oldSchema.parse(raw);
  const profiles = old.profiles.map((p) => ({
    ...p,
    pointer: { ...p.pointer, point: 'palm' },
    mappings: p.mappings.map((m) => ({ ...m, trigger: m.trigger.map((g) => (g === 'Victory_Tap' ? 'Pinch_Middle' : g)) })),
  }));
  const config = configSchema.parse({ ...old, profiles, version: CONFIG_VERSION });
  return { ...config, profiles: config.profiles.map(adoptTouches) };
}

/** Bản 3 mặc định dẫn con trỏ bằng đầu ngón cái, nên cứ chạm là con trỏ bị kéo đi. Tầm tay đã đo vẫn dùng tiếp được. */
function fromV3(raw: object): Config {
  const old = oldSchema.parse(raw);
  const profiles = old.profiles.map((p) => (p.pointer.point === 'thumb' ? { ...p, pointer: { ...p.pointer, point: 'palm' } } : p));
  return configSchema.parse({ ...old, profiles, version: CONFIG_VERSION });
}

function upgrade(raw: object, version: number): Config {
  if (version === 3) return fromV3(raw);
  // Hiệu chỉnh cũ đo theo từng màn hình; nay đo quãng tay thoải mái nên phải đo lại.
  return (version === 2 ? fromV2 : fromV1)({ ...raw, calibrations: [] });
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
    const config = upgrade(raw as object, version);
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
