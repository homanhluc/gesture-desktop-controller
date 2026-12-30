import { CONFIG_VERSION, LIMITS, type Action, type Config, type Mapping, type Profile } from './config';
import { isPose, isTouch, type Gesture } from './gestures';

/** Nghỉ giữa hai lần để một cử chỉ không thành hai. Việc lỡ tay khó quay lại thì nghỉ lâu hơn. */
const COOLDOWN_MS: Record<Action['type'], number> = { mouseHold: 100, scroll: 100, click: 300, switchApp: 300, display: 400, media: 400, keys: 600, togglePause: 1500 };

/** Áp út khó chạm sát: camera thấy nó còn cách ngón cái xa hơn các ngón khác. */
const confidenceFor = (trigger: readonly Gesture[]) => (trigger.includes('Pinch_Ring') ? 0.45 : trigger.some((g) => isPose(g) || isTouch(g)) ? 0.55 : 0.5);
function holdFor(trigger: readonly Gesture[], { type }: Action): number {
  if (trigger.some(isPose)) return type === 'togglePause' ? 1500 : type === 'scroll' ? 150 : 300;
  if (type === 'togglePause' && trigger.length === 1) return LIMITS.pauseHoldMs;
  return trigger.some((g) => isTouch(g) && g !== 'Pinch') ? 50 : 30;
}

/** Thông số hợp với cử chỉ và việc được gán, nên đổi việc cho một cử chỉ không phải chỉnh gì thêm. */
export const createMapping = (id: string, trigger: Gesture[], action: Action, overrides: Partial<Mapping> = {}): Mapping => ({
  id, trigger, action, enabled: true, confidence: confidenceFor(trigger), holdMs: holdFor(trigger, action), cooldownMs: COOLDOWN_MS[action.type], ...overrides,
});

/**
 * Theo tay đúng tỉ lệ làm mặc định: dùng được ngay không cần hiệu chỉnh, và con trỏ không trôi khỏi chỗ tay chỉ.
 * Tâm bàn tay đứng yên lúc các ngón co lại để chạm, nên bấm không kéo con trỏ đi.
 */
const POINTER: Profile['pointer'] = {
  enabled: true, point: 'palm', mode: 'absolute', sensitivity: 1, smoothing: 0.5, acceleration: 1, deadZone: 0.3, maxSpeed: 9000,
};
const SCROLL: Profile['scroll'] = { speed: 1, invert: false };
/** Mỗi lúc một màn: cả màn hình nằm trong tầm xoay cổ tay, muốn sang màn khác thì vuốt. */
const DISPLAYS: Profile['displays'] = { mode: 'switching', target: null, gap: 'nearest' };
const pause = () => createMapping('pause', ['Open_Palm'], { type: 'togglePause' });
/** Mỗi đầu ngón chạm vào ngón cái là một việc. */
const touches = () => [
  createMapping('left', ['Pinch'], { type: 'mouseHold', button: 'left' }),
  createMapping('right', ['Pinch_Middle'], { type: 'click', button: 'right', count: 1 }),
  createMapping('apps', ['Pinch_Ring'], { type: 'switchApp' }),
  createMapping('back', ['Pinch_Pinky'], { type: 'keys', keys: 'Alt+Left' }),
];
const scrolling = () => [
  createMapping('scroll', ['Victory'], { type: 'scroll' }),
  createMapping('flickUp', ['Swipe_Up'], { type: 'scroll' }),
  createMapping('flickDown', ['Swipe_Down'], { type: 'scroll' }),
];

const airMouse = (): Mapping[] => [
  ...touches(),
  createMapping('double', ['Thumb_Up'], { type: 'click', button: 'left', count: 2 }, { enabled: false, holdMs: 400 }),
  ...scrolling(),
  createMapping('displayLeft', ['Swipe_Left'], { type: 'display', to: 'left' }),
  createMapping('displayRight', ['Swipe_Right'], { type: 'display', to: 'right' }),
  pause(),
];

/** Phím bắt đầu trình chiếu khác nhau theo ứng dụng; F5 hợp với PowerPoint và Impress, đổi được trong giao diện. */
const presentation = (): Mapping[] => [
  createMapping('next', ['Swipe_Left'], { type: 'keys', keys: 'Right' }, { cooldownMs: 400 }),
  createMapping('previous', ['Swipe_Right'], { type: 'keys', keys: 'Left' }, { cooldownMs: 400 }),
  createMapping('start', ['Thumb_Up'], { type: 'keys', keys: 'F5' }, { holdMs: 800, cooldownMs: 2000 }),
  createMapping('exit', ['Thumb_Down'], { type: 'keys', keys: 'Escape' }, { holdMs: 800, cooldownMs: 2000 }),
  createMapping('blank', ['Victory'], { type: 'keys', keys: 'B' }, { holdMs: 700, cooldownMs: 1500 }),
  pause(),
];

const media = (): Mapping[] => [
  createMapping('playPause', ['Pinch'], { type: 'media', key: 'playPause' }, { cooldownMs: 600 }),
  createMapping('next', ['Swipe_Left'], { type: 'media', key: 'next' }),
  createMapping('previous', ['Swipe_Right'], { type: 'media', key: 'previous' }),
  createMapping('volumeUp', ['Thumb_Up'], { type: 'media', key: 'volumeUp' }, { holdMs: 400 }),
  createMapping('volumeDown', ['Thumb_Down'], { type: 'media', key: 'volumeDown' }, { holdMs: 400 }),
  createMapping('mute', ['Victory'], { type: 'media', key: 'mute' }, { holdMs: 700, cooldownMs: 1500 }),
  pause(),
];

const custom = (): Mapping[] => [
  ...touches(),
  ...scrolling(),
  createMapping('copy', ['Thumb_Up'], { type: 'keys', keys: 'Ctrl+C' }, { holdMs: 500, cooldownMs: 1000 }),
  createMapping('paste', ['Thumb_Down'], { type: 'keys', keys: 'Ctrl+V' }, { holdMs: 500, cooldownMs: 1000 }),
  createMapping('sequence', ['Closed_Fist', 'Swipe_Left'], { type: 'keys', keys: 'Ctrl+Z' }, { cooldownMs: 1000 }),
  createMapping('displayNext', ['Swipe_Right'], { type: 'display', to: 'next' }),
  pause(),
];

const build = (kind: Profile['kind'], name: string, pointer: boolean, mappings: Mapping[]): Profile => ({
  id: kind, name, kind, pointer: { ...POINTER, enabled: pointer }, scroll: { ...SCROLL }, displays: { ...DISPLAYS }, mappings,
});

/** Trên macOS các phím tắt này dùng Cmd (Super) thay cho Ctrl và Alt. */
const MAC_KEYS: Readonly<Record<string, string>> = { 'Alt+Left': 'Super+Left', 'Ctrl+C': 'Super+C', 'Ctrl+V': 'Super+V', 'Ctrl+Z': 'Super+Z' };
const forMac = (mapping: Mapping): Mapping => {
  const keys = mapping.action.type === 'keys' && MAC_KEYS[mapping.action.keys];
  return keys ? { ...mapping, action: { type: 'keys', keys } } : mapping;
};

export function createProfiles(os: NodeJS.Platform): Profile[] {
  const adapted = (mappings: Mapping[]) => (os === 'darwin' ? mappings.map(forMac) : mappings);
  return [
    build('airMouse', 'Air Mouse', true, adapted(airMouse())),
    build('presentation', 'Presentation', false, adapted(presentation())),
    build('media', 'Media', false, adapted(media())),
    build('custom', 'Custom', true, adapted(custom())),
  ];
}

/** Phần còn lại lấy giá trị mặc định khai báo trong schema. */
export const createDefaultConfig = (os: NodeJS.Platform): Pick<Config, 'version' | 'profileId' | 'profiles'> => ({
  version: CONFIG_VERSION, profileId: 'airMouse', profiles: createProfiles(os),
});
