import { contextBridge, ipcRenderer } from 'electron';
import type { EngineCommand, EngineMessage } from '../shared/ipc';

export interface EngineBridge { send(message: EngineMessage): void; onCommand(listener: (command: EngineCommand) => void): void }

const bridge: EngineBridge = {
  send: (message) => ipcRenderer.send('engine', message),
  onCommand: (listener) => { ipcRenderer.on('engine', (_, command: EngineCommand) => listener(command)); },
};
contextBridge.exposeInMainWorld('engine', bridge);
