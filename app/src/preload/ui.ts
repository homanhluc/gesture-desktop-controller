import { contextBridge, ipcRenderer } from 'electron';
import { API_METHODS, type AppApi } from '../shared/ipc';

const subscribe = (channel: string) => (listener: (value: unknown) => void) => {
  const handler = (_: unknown, value: unknown) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => { ipcRenderer.off(channel, handler); };
};

contextBridge.exposeInMainWorld('app', {
  ...Object.fromEntries(API_METHODS.map((method) => [method, (...args: unknown[]) => ipcRenderer.invoke('api', method, args)])),
  onState: subscribe('state'), onLive: subscribe('live'), onCalibration: subscribe('calibration'),
} as unknown as AppApi);
