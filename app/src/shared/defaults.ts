import { CONFIG_VERSION, type Action, type Config, type Mapping, type Profile } from './config';
import { isPose, TAP, type Gesture } from './gestures';

export function createMapping(id: string, trigger: Gesture[], action: Action, overrides: Partial<Mapping> = {}): Mapping {
  const pose = trigger.some(isPose);
  return { id, trigger, action, enabled: true, confidence: pose || trigger.includes('Pinch') ? 0.55 : 0.5, holdMs: pose ? 300 : 30, cooldownMs: pose ? 500 : 100, ...overrides };
}

/** Theo tay đúng tỉ lệ làm mặc định: dùng được ngay không cần hiệu chỉnh, và con trỏ không trôi khỏi chỗ tay chỉ. */
const POINTER: Profile['pointer'] = {
  enabled: true, mode: 'absolute', sensitivity: 1, smoothing: 0.5, acceleration: 1, deadZone: 0.3, maxSpeed: 9000,
};
const SCROLL: Profile['scroll'] = { speed: 1, invert: false };
/** Mỗi lúc một màn: cả màn hình nằm trong tầm xoay cổ tay, muốn sang màn khác thì vuốt. */
const DISPLAYS: Profile['displays'] = { mode: 'switching', target: null, gap: 'nearest' };
const pause = () => createMapping('pause', ['Open_Palm'], { type: 'togglePause' }, { holdMs: 1500, cooldownMs: 1500 });
const rightClick = () => createMapping('right', [TAP], { type: 'click', button: 'right', count: 1 }, { cooldownMs: 300 });
const scrolling = () => [
  createMapping('scroll', ['Victory'], { type: 'scroll' }, { holdMs: 150, cooldownMs: 100 }),
  createMapping('flickUp', ['Swipe_Up'], { type: 'scroll' }),
  createMapping('flickDown', ['Swipe_Down'], { type: 'scroll' }),
];

const airMouse = (): Mapping[] => [
  createMapping('left', ['Pinch'], { type: 'mouseHold', button: 'left' }),
  rightClick(),
  createMapping('double', ['Thumb_Up'], { type: 'click', button: 'left', count: 2 }, { enabled: false, holdMs: 400 }),
  ...scrolling(),
  createMapping('displayLeft', ['Swipe_Left'], { type: 'display', to: 'left' }, { cooldownMs: 400 }),
  createMapping('displayRight', ['Swipe_Right'], { type: 'display', to: 'right' }, { cooldownMs: 400 }),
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
  createMapping('next', ['Swipe_Left'], { type: 'media', key: 'next' }, { cooldownMs: 400 }),
  createMapping('previous', ['Swipe_Right'], { type: 'media', key: 'previous' }, { cooldownMs: 400 }),
  createMapping('volumeUp', ['Thumb_Up'], { type: 'media', key: 'volumeUp' }, { holdMs: 400 }),
  createMapping('volumeDown', ['Thumb_Down'], { type: 'media', key: 'volumeDown' }, { holdMs: 400 }),
  createMapping('mute', ['Victory'], { type: 'media', key: 'mute' }, { holdMs: 700, cooldownMs: 1500 }),
  pause(),
];

const custom = (): Mapping[] => [
  createMapping('left', ['Pinch'], { type: 'mouseHold', button: 'left' }),
  rightClick(),
  ...scrolling(),
  createMapping('copy', ['Thumb_Up'], { type: 'keys', keys: 'Ctrl+C' }, { holdMs: 500, cooldownMs: 1000 }),
  createMapping('paste', ['Thumb_Down'], { type: 'keys', keys: 'Ctrl+V' }, { holdMs: 500, cooldownMs: 1000 }),
  createMapping('sequence', ['Closed_Fist', 'Swipe_Left'], { type: 'keys', keys: 'Ctrl+Z' }, { cooldownMs: 1000 }),
  createMapping('displayNext', ['Swipe_Right'], { type: 'display', to: 'next' }, { cooldownMs: 400 }),
  pause(),
];

const build = (kind: Profile['kind'], name: string, pointer: boolean, mappings: Mapping[]): Profile => ({
  id: kind, name, kind, pointer: { ...POINTER, enabled: pointer }, scroll: { ...SCROLL }, displays: { ...DISPLAYS }, mappings,
});

export const createProfiles = (): Profile[] => [
  build('airMouse', 'Air Mouse', true, airMouse()),
  build('presentation', 'Presentation', false, presentation()),
  build('media', 'Media', false, media()),
  build('custom', 'Custom', true, custom()),
];

/** Phần còn lại lấy giá trị mặc định khai báo trong schema. */
export const createDefaultConfig = (): Pick<Config, 'version' | 'profileId' | 'profiles'> => ({
  version: CONFIG_VERSION, profileId: 'airMouse', profiles: createProfiles(),
});
