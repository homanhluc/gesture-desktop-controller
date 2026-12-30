import { copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import { CONFIG_VERSION, configSchema, findConflicts, type Config, type Profile } from '../shared/config';
import { createDefaultConfig, createMapping, createProfiles } from '../shared/defaults';
import { isFinger } from '../shared/gestures';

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

/** Phần của bản 2 tới bản 4 phải đổi; mọi trường khác để configSchema kiểm tra. */
const oldSchema = z.looseObject({ profiles: z.array(z.looseObject({ pointer: z.looseObject({}), mappings: z.array(z.looseObject({ trigger: z.array(z.string()) })) })) });
/** Tên cũ của các ngón, khi chỉ có một cách ra hiệu là chạm vào ngón cái. Chạm hai ngón của bản 2 nay là ngón giữa. */
const RENAMED: Readonly<Record<string, string>> = { Pinch: 'Finger_Index', Victory_Tap: 'Finger_Middle', Pinch_Middle: 'Finger_Middle', Pinch_Ring: 'Finger_Ring', Pinch_Pinky: 'Finger_Pinky' };

/** Từ bản 5, tay nắm hờ và búng ngón là mặc định, con trỏ theo tâm bàn tay để bấm không kéo nó đi. Mọi thứ khác giữ như người dùng đã chỉnh. */
function toFlicks(raw: object): Config {
  const old = oldSchema.parse(raw);
  const profiles = old.profiles.map((p) => ({
    ...p,
    fingers: 'flick',
    pointer: { ...p.pointer, point: p.pointer.point === undefined || p.pointer.point === 'thumb' ? 'palm' : p.pointer.point },
    mappings: p.mappings.map((m) => ({ ...m, trigger: m.trigger.map((g) => RENAMED[g] ?? g) })),
  }));
  return configSchema.parse({ ...old, profiles, version: CONFIG_VERSION });
}

/** Việc mới của ngón áp út và ngón út chỉ thêm vào chế độ có sẵn, khi ngón đó còn trống. */
function adoptFingers(profile: Profile): Profile {
  const mappings = profile.mappings.map((m) => (m.trigger.includes('Finger_Middle') ? { ...m, confidence: createMapping(m.id, m.trigger, m.action).confidence } : m));
  const defaults = createProfiles(process.platform).find((p) => p.id === profile.id)?.mappings ?? [];
  const added = defaults.filter((m) => (m.trigger[0] === 'Finger_Ring' || m.trigger[0] === 'Finger_Pinky') && findConflicts([...mappings, m]).length === 0);
  // Xếp cạnh các ngón khác, để phần hướng dẫn trong app liền một mạch.
  return { ...profile, mappings: mappings.toSpliced(mappings.findLastIndex((m) => m.trigger.some(isFinger)) + 1, 0, ...added) };
}

/** Bản 3 và 4 để áp út đổi ứng dụng, út quay lại. Búng áp út khó hơn út nhiều, nên hai việc đổi chỗ, trừ khi người dùng đã tự xếp. */
function swapRingAndPinky(profile: Profile): Profile {
  const swapped = profile.mappings.map((m) => {
    if (m.id === 'apps' && m.trigger.join() === 'Finger_Ring') return createMapping(m.id, ['Finger_Pinky'], m.action, { enabled: m.enabled });
    return m.id === 'back' && m.trigger.join() === 'Finger_Pinky' ? createMapping(m.id, ['Finger_Ring'], m.action, { enabled: m.enabled }) : m;
  });
  return findConflicts(swapped).length === 0 ? { ...profile, mappings: swapped } : profile;
}

function upgrade(raw: object, version: number): Config {
  // Hiệu chỉnh trước bản 3 đo theo từng màn hình; nay đo quãng tay thoải mái nên phải đo lại.
  if (version === 1) return fromV1({ ...raw, calibrations: [] });
  const config = toFlicks(version === 2 ? { ...raw, calibrations: [] } : raw);
  return { ...config, profiles: config.profiles.map(version === 2 ? adoptFingers : swapRingAndPinky) };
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
