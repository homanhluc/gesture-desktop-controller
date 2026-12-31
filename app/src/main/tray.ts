import { Menu, Tray, nativeImage } from 'electron';
import { join } from 'node:path';
import type { AppState } from '../shared/ipc';
import { translate } from '../shared/i18n';

export interface TrayActions { show(): void; start(): void; pause(): void; resume(): void; stop(): void; quit(): void }
const icon = (name: string) => nativeImage.createFromPath(join(import.meta.dirname, `../renderer/icons/tray-${name}.png`));

/** Khay hệ thống: luôn thấy được camera đang bật hay tắt và luôn có lối dừng. */
export function createTray(actions: TrayActions): (state: AppState) => void {
  const tray = new Tray(icon('off'));
  let key = '';
  tray.on('click', actions.show);
  return ({ mode, status, config: { language } }) => {
    const next = `${mode}|${status}|${language}`;
    if (next === key) return;
    key = next;
    const t = (name: string) => translate(language, name);
    tray.setImage(icon(mode === 'off' ? 'off' : mode === 'paused' ? 'paused' : 'on'));
    tray.setToolTip(`Gesture Desktop Controller: ${t(`status.${status}`)}`);
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: t(`status.${status}`), enabled: false },
      { type: 'separator' },
      { label: t('tray.start'), click: actions.start, visible: mode === 'off' },
      { label: t('tray.pause'), click: actions.pause, visible: mode === 'on' },
      { label: t('tray.resume'), click: actions.resume, visible: mode === 'paused' },
      { label: t('tray.stop'), click: actions.stop, visible: mode !== 'off' },
      { type: 'separator' },
      { label: t('tray.show'), click: actions.show },
      { label: t('action.quit'), click: actions.quit },
    ]));
  };
}
