import { copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import { ringOf } from '../shared/actions';
import { CONFIG_VERSION, configSchema, defaultConfig, OLD_WHEEL, SPEED, USUAL, USUAL_WHEEL, type Config } from '../shared/config';
import { clamp } from '../shared/geometry';
import type { NoticeCode } from '../shared/ipc';

export interface LoadedConfig {
  config: Config;
  /** Bản cũ được giữ lại khi file hỏng hoặc vừa nâng cấp. */
  backup: string | null;
  upgradedFrom: number | null;
}

const versionOf = (raw: unknown): number | null => (typeof raw === 'object' && raw !== null && 'version' in raw && typeof raw.version === 'number' ? raw.version : null);

const oldProfile = z.object({
  id: z.string(),
  pointer: z.object({ sensitivity: z.number() }).catch({ sensitivity: 1 }),
  displays: z.object({ mode: z.string(), target: configSchema.shape.displayId }).catch({ mode: '', target: null }),
});

/** Phần của bản 1 tới bản 5 còn ý nghĩa. Chỗ nào thiếu hay sai thì chỉ mất đúng chỗ đó. */
const oldSchema = z.object({
  language: configSchema.shape.language.catch('en'),
  hand: configSchema.shape.hand.catch('right'),
  camera: z.object({ id: configSchema.shape.cameraId }).catch({ id: null }),
  profileId: z.string().catch(''),
  profiles: z.array(oldProfile.nullable().catch(null)).catch([]),
  calibrations: z.array(z.looseObject({ point: z.string() }).nullable().catch(null)).catch([]),
});

/** Bản cài đặt cuối cùng chưa có vòng chọn nhanh. */
const BEFORE_WHEEL = 6;
/** Và bản cuối cùng chưa có vòng chế độ. */
const BEFORE_MODES = 7;
const isSame = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
/**
 * Từ bản 6 giữ nguyên mọi thứ, chỉ thêm phần mới. Vòng chọn nhanh chưa sửa gì thì theo bộ việc mới. Riêng chữ V ở bản 6 có sẵn việc đóng ứng dụng:
 * chưa đổi gì thì giờ nó mở vòng chọn nhanh, và đóng ứng dụng là một ô trong vòng.
 */
function addWheels(raw: object, version: number): Config {
  const saved = configSchema.parse({ ...raw, version: CONFIG_VERSION });
  const config: Config = isSame(saved.wheel, OLD_WHEEL) ? { ...saved, wheel: [...USUAL_WHEEL] } : saved;
  if (version > BEFORE_WHEEL) return config;
  const { action, takes } = config.gestures.victory;
  const isUsual = takes === null && action !== null && 'preset' in action && action.preset === 'closeApp';
  return isUsual ? { ...config, gestures: { ...config.gestures, victory: { action: USUAL.victory, takes } } } : config;
}

/** Từ bản 6 chỉ còn một cách điều khiển, nên chế độ và bảng cử chỉ bị bỏ, chỉ giữ thứ riêng của từng người. */
function upgrade(raw: object, version: number): Config {
  if (version >= BEFORE_WHEEL) return addWheels(raw, version);
  const { language, hand, camera, profileId, profiles, calibrations } = oldSchema.parse(raw);
  // Tốc độ của bản 1 và tầm tay đo trước bản 3 tính theo cách khác, mang sang là sai.
  const profile = profiles.find((p) => p?.id === profileId);
  const measured = version >= 3 ? calibrations.find((c) => c?.point === 'palm') : undefined;
  return {
    ...defaultConfig(), language, hand, cameraId: camera.id,
    speed: clamp((version >= 2 ? profile?.pointer.sensitivity : undefined) ?? 1, SPEED.min, SPEED.max),
    displayId: profile?.displays.mode === 'single' ? profile.displays.target : null,
    range: configSchema.shape.range.catch(null).parse(measured),
  };
}

/** Sau khi đọc cấu hình thì phải báo gì cho người dùng. null là không có gì để báo. */
export function upgradeNews({ config, backup, upgradedFrom }: LoadedConfig): NoticeCode | null {
  if (!backup) return null;
  if (upgradedFrom === null) return 'configReset';
  if (upgradedFrom < BEFORE_WHEEL) return 'configUpgraded';
  if (upgradedFrom > BEFORE_MODES) return null;
  return upgradedFrom === BEFORE_WHEEL && ringOf(config.gestures.victory.action) === 'quick' ? 'wheelAdded' : 'modesAdded';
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
