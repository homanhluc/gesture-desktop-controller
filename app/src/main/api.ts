import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { configSchema } from '../shared/config';
import type { API_METHODS, AppApi, EngineMessage } from '../shared/ipc';

type Method = (typeof API_METHODS)[number];
export type Handlers = Pick<AppApi, Method>;

const none = z.tuple([]);
const ARGUMENTS: Record<Method, z.ZodType<unknown[]>> = {
  getState: none, resetConfig: none, refreshDisplays: none, requestPermission: none, setupShortcuts: none, removeShortcuts: none, listCameras: none, markProblem: none, readLog: none, clearLog: none, openLogFolder: none,
  control: z.tuple([z.enum(['start', 'stop', 'pause', 'resume', 'emergencyStop', 'test'])]),
  // Cấu hình sai không phải lỗi gọi hàm: saveConfig tự kiểm tra và trả về từng chỗ sai để giao diện hiển thị.
  saveConfig: z.tuple([z.unknown()]),
  calibrate: z.tuple([z.string().max(200).nullable()]),
  selectDisplay: z.tuple([z.string().max(200)]),
  dismissNotice: z.tuple([z.number().int()]),
};

export function parseConfig(input: unknown) {
  const result = configSchema.safeParse(input);
  return result.success ? { ok: true as const, config: result.data } : { ok: false as const, problems: result.error.issues.map((i) => ({ path: i.path.join('.'), code: i.message })) };
}

/** Mỗi kênh chỉ nhận tin từ đúng cửa sổ của nó, và chỉ từ khung chính. */
const isFrom = (event: IpcMainEvent | IpcMainInvokeEvent, owns: (id: number) => boolean) => owns(event.sender.id) && event.senderFrame === event.sender.mainFrame;

export function serveApi(owns: (id: number) => boolean, handlers: Handlers, log: (message: string) => void): void {
  ipcMain.handle('api', async (event, method: unknown, args: unknown) => {
    if (!isFrom(event, owns) || typeof method !== 'string' || !Object.hasOwn(ARGUMENTS, method)) throw new Error('từ chối');
    const name = method as Method;
    const parsed = ARGUMENTS[name].parse(args);
    try {
      return await (handlers[name] as (...args: unknown[]) => unknown)(...parsed);
    } catch (error) {
      log(`${name}: ${String(error)}`);
      throw error;
    }
  });
}

export function serveEngine(owns: (id: number) => boolean, onMessage: (message: EngineMessage) => void): void {
  ipcMain.on('engine', (event, message: EngineMessage) => { if (isFrom(event, owns)) onMessage(message); });
}
export function serveOverlay(owns: (id: number) => boolean, onCancel: () => void): void {
  ipcMain.on('overlay:cancel', (event) => { if (isFrom(event, owns)) onCancel(); });
}
