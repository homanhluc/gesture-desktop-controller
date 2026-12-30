import { contextBridge, ipcRenderer } from 'electron';
import type { OverlayView } from '../shared/ipc';

export interface OverlayBridge { onView(listener: (view: OverlayView) => void): void; cancel(): void }

const bridge: OverlayBridge = {
  onView: (listener) => { ipcRenderer.on('overlay', (_, view: OverlayView) => listener(view)); },
  cancel: () => ipcRenderer.send('overlay:cancel'),
};
contextBridge.exposeInMainWorld('overlay', bridge);
