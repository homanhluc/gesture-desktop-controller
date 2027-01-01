import type { Action, PresetId } from '../../shared/actions';
import type { Mode } from '../../shared/wheel';

/** Hình của một việc, trên khung 24 × 24. `line` vẽ bằng nét, `solid` tô kín: nhìn từ xa thì mảng đặc dễ nhận hơn nét. */
export interface Icon { line?: string; solid?: string }

const SPEAKER = 'M2.8 9.4v5.2h3.4l5 4.2V5.2l-5 4.2z';
const TAB = 'M1.8 20H5V7a2.6 2.6 0 0 1 2.6-2.6h8.8A2.6 2.6 0 0 1 19 7v13h3.2';
const WINDOW = 'M3 4.5h18v15H3z';
const TITLE_BAR = 'M3 4.5h18v4.4H3z';
const SCREEN = 'M2.8 4h18.4v12.2H2.8zM12 16.4V20M7.8 20.2h8.4';
const PAGE = 'M5 3h14v18H5z';
const LENS = 'M16.8 10.2a6.6 6.6 0 1 1-13.2 0a6.6 6.6 0 0 1 13.2 0zM15 15l6 6';
const MOUSE = 'M12 2.6a6.2 6.2 0 0 1 6.2 6.2v6.4a6.2 6.2 0 0 1-12.4 0V8.8A6.2 6.2 0 0 1 12 2.6zM5.8 10.6h12.4M12 2.6v8';

const PRESET_ICONS: Readonly<Record<PresetId, Icon>> = {
  volumeUp: { solid: SPEAKER, line: 'M15 12h6.6M18.3 8.7v6.6' },
  volumeDown: { solid: SPEAKER, line: 'M15 12h6.6' },
  mute: { solid: SPEAKER, line: 'M15.6 9.5l5 5M20.6 9.5l-5 5' },
  playPause: { solid: 'M3.4 5v14l9.2-7z', line: 'M16.2 6v12M20.6 6v12' },
  nextTrack: { solid: 'M2.8 5.6v12.8l8-6.4zM10.8 5.6v12.8l8-6.4z', line: 'M20.8 6v12' },
  previousTrack: { solid: 'M21.2 5.6v12.8l-8-6.4zM13.2 5.6v12.8l-8-6.4z', line: 'M3.2 6v12' },
  quickWheel: { solid: 'M10.4 4.6a2.7 2.7 0 1 1-5.4 0a2.7 2.7 0 0 1 5.4 0zM19.0 4.6a2.7 2.7 0 1 1-5.4 0a2.7 2.7 0 0 1 5.4 0zM23.3 12.0a2.7 2.7 0 1 1-5.4 0a2.7 2.7 0 0 1 5.4 0zM19.0 19.4a2.7 2.7 0 1 1-5.4 0a2.7 2.7 0 0 1 5.4 0zM10.4 19.4a2.7 2.7 0 1 1-5.4 0a2.7 2.7 0 0 1 5.4 0zM6.1 12.0a2.7 2.7 0 1 1-5.4 0a2.7 2.7 0 0 1 5.4 0z' },
  modeWheel: { solid: 'M2.8 8.2L12 3l9.2 5.2-9.2 5.2z', line: 'M3.2 12.4l8.8 5 8.8-5M3.2 16.6l8.8 5 8.8-5' },
  chooseApp: { solid: 'M3.6 3.6h7v7h-7zM13.4 3.6h7v7h-7zM3.6 13.4h7v7h-7zM13.4 13.4h7v7h-7z' },
  closeApp: { line: 'M3 4.5h18v15H3zM3 8.6h18M9.6 11.7l4.8 4.8M14.4 11.7l-4.8 4.8' },
  switchApp: { line: 'M8.4 8.2V4h12.6v10.4h-4.2M3 8.2h13.8V20H3z' },
  snapLeft: { solid: 'M3 4.5h8.8v15H3z', line: WINDOW },
  snapRight: { solid: 'M12.2 4.5H21v15h-8.8z', line: WINDOW },
  maximize: { solid: TITLE_BAR, line: `${WINDOW}M8.2 15.8l3.8-3.8 3.8 3.8` },
  minimize: { solid: TITLE_BAR, line: `${WINDOW}M8.2 12.4l3.8 3.8 3.8-3.8` },
  showDesktop: { line: SCREEN },
  screenshot: { solid: 'M15.2 12a3.2 3.2 0 1 1-6.4 0a3.2 3.2 0 0 1 6.4 0z', line: 'M3.4 8.4v-4h4.4M16.2 4.4h4.4v4M20.6 15.6v4h-4.4M7.8 19.6H3.4v-4' },
  fullscreen: { line: 'M14 3.8h6.2V10M20 4l-6.4 6.4M10 20.2H3.8V14M4 20l6.4-6.4' },
  back: { line: 'M20.6 12H4M10.8 5L3.8 12l7 7' },
  forward: { line: 'M3.4 12H20M13.2 5l7 7-7 7' },
  newTab: { line: `${TAB}M12 9v6.8M8.6 12.4h6.8` },
  closeTab: { line: `${TAB}M9.6 10l4.8 4.8M14.4 10l-4.8 4.8` },
  nextTab: { line: `${TAB}M8.4 12.4h7M12.8 9.4l3 3-3 3` },
  previousTab: { line: `${TAB}M15.6 12.4h-7M11.2 9.4l-3 3 3 3` },
  reopenTab: { line: `${TAB}M8.6 9.4v3.4H12M8.9 12.6a3.6 3.6 0 1 1 1 2.8` },
  reload: { line: 'M19.8 12a7.8 7.8 0 1 1-2.3-5.5M20 3v4.8h-4.8' },
  nextPage: { line: `${PAGE}M8.4 12h7.2M12.6 8.8l3.2 3.2-3.2 3.2` },
  previousPage: { line: `${PAGE}M15.6 12H8.4M11.4 8.8L8.2 12l3.2 3.2` },
  zoomIn: { line: `${LENS}M10.2 7.2v6M7.2 10.2h6` },
  zoomOut: { line: `${LENS}M7.2 10.2h6` },
  zoomReset: { line: `${LENS}M7.4 8.8H13M7.4 11.6H13` },
  startSlides: { solid: 'M9.6 6.6v7l6-3.5z', line: SCREEN },
  resumeSlides: { solid: 'M11 6.6v7l6-3.5z', line: `${SCREEN}M7.8 6.8v6.6` },
  blackScreen: { solid: 'M2.8 4h18.4v12.2H2.8z', line: SCREEN },
  copy: { line: 'M8.6 8.6h11.8v12H8.6zM15.6 8.4V3.4H3.8v12h4.6' },
  cut: { line: 'M8.8 17.4a2.9 2.9 0 1 1-5.8 0a2.9 2.9 0 0 1 5.8 0zM21 17.4a2.9 2.9 0 1 1-5.8 0a2.9 2.9 0 0 1 5.8 0zM7.6 15.2L16.8 3.4M16.4 15.2L7.2 3.4' },
  paste: { solid: 'M8.4 2.4h7.2v4H8.4z', line: 'M8 4.4H4.4v16.2h15.2V4.4H16M12 10v6.4M9.2 13.8l2.8 2.8 2.8-2.8' },
  undo: { line: 'M8.6 4.4L3.6 9.4l5 5M4 9.4h10.4a5.4 5.4 0 0 1 0 10.8H8.6' },
  redo: { line: 'M15.4 4.4l5 5-5 5M20 9.4H9.6a5.4 5.4 0 0 0 0 10.8h5.8' },
  selectAll: { solid: 'M7.8 7.8h8.4v8.4H7.8z', line: 'M3.6 7V3.6H7M17 3.6h3.4V7M20.4 17v3.4H17M7 20.4H3.6V17M10.6 3.6h2.8M10.6 20.4h2.8M3.6 10.6v2.8M20.4 10.6v2.8' },
  save: { line: 'M12 3.4v11M7.4 10l4.6 4.6 4.6-4.6M3.6 15.4v5h16.8v-5' },
  find: { line: LENS },
  rightClick: { solid: 'M12 2.6a6.2 6.2 0 0 1 6.2 6.2v1.8H12z', line: MOUSE },
  enter: { line: 'M20.2 4.6v7.8H4.4M9.4 7.2l-5.2 5.2 5.2 5.2' },
  escape: { line: 'M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0zM8.8 8.8l6.4 6.4M15.2 8.8l-6.4 6.4' },
  space: { line: 'M3.4 9.4v6h17.2v-6' },
};
const KEYS: Icon = { solid: 'M5 8.6h2.4V11H5zM9 8.6h2.4V11H9zM13 8.6h2.4V11H13zM17 8.6h2.4V11H17z', line: 'M2.4 5.4h19.2v13.2H2.4zM7.4 14.6h9.2' };

const MODE_ICONS: Readonly<Record<Mode, Icon>> = {
  window: { solid: TITLE_BAR, line: WINDOW },
  slides: { line: 'M2.8 4h18.4v11.4H2.8zM12 15.6v1.8M12 17.4l-4.2 4M12 17.4l4.2 4M7.8 12.2V9.8M12 12.2V7M16.2 12.2V8.6' },
  media: { solid: 'M9.6 17.8a3.2 3.2 0 1 1-6.4 0a3.2 3.2 0 0 1 6.4 0zM20.4 15.6a3.2 3.2 0 1 1-6.4 0a3.2 3.2 0 0 1 6.4 0z', line: 'M9.4 17.6V5.6l10.8-2.4v12.2' },
  read: { line: 'M12 6.2C9.6 4.4 6.4 4 2.8 4.4v13.8c3.6-.4 6.8 0 9.2 1.8c2.4-1.8 5.6-2.2 9.2-1.8V4.4c-3.6-.4-6.8 0-9.2 1.8zM12 6.2V20' },
  edit: { solid: 'M3.4 20.6l1.4-5.2 3.8 3.8z', line: 'M4.8 15.4L16.2 4l3.8 3.8L8.6 19.2zM13.4 6.8l3.8 3.8' },
  web: { line: 'M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0zM3.2 12h17.6M12 3c2.8 2.6 4 5.6 4 9s-1.2 6.4-4 9c-2.8-2.6-4-5.6-4-9s1.2-6.4 4-9z' },
};
/** Tổ hợp tự gõ thì không biết nó làm gì, nên chỉ vẽ bàn phím. */
export const iconOf = (job: Action | Mode): Icon => (typeof job === 'string' ? MODE_ICONS[job] : 'preset' in job ? PRESET_ICONS[job.preset] : KEYS);

/** Hình cho dấu cạnh con trỏ, những việc không gán được cho cử chỉ nào. */
export const MARKS = {
  left: { solid: 'M12 2.6a6.2 6.2 0 0 0-6.2 6.2v1.8H12z', line: MOUSE },
  drag: { line: 'M12 3v18M3 12h18M9 5.8L12 2.8l3 3M9 18.2l3 3 3-3M5.8 9l-3 3 3 3M18.2 9l3 3-3 3' },
  up: { line: 'M5.4 12.4L12 5.8l6.6 6.6M5.4 19L12 12.4l6.6 6.6' },
  down: { line: 'M5.4 5L12 11.6 18.6 5M5.4 11.6L12 18.2l6.6-6.6' },
  scroll: { line: 'M6.4 9L12 3.4 17.6 9M6.4 15l5.6 5.6 5.6-5.6' },
  camera: { line: 'M2.8 6.4h11.6v11.2H2.8zM14.4 10.4l6.6-3.4v10l-6.6-3.4' },
  noCamera: { line: 'M7 6.4h7.4v11.2H2.8V6.4M14.4 10.4l6.6-3.4v10l-6.6-3.4M3 3l18 18' },
  locked: { solid: 'M4.8 10.8h14.4v9.8H4.8z', line: 'M7.8 10.6V7.8a4.2 4.2 0 0 1 8.4 0v2.8' },
  error: { line: 'M12 4v10.4M12 19.4v.2' },
} as const satisfies Record<string, Icon>;
