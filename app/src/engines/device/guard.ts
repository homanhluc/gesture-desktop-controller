import { createNativeAdapter } from './adapters';
import { letGo, type Held } from './types';

/**
 * Tiến trình canh chừng. Nếu app chính chết khi đang giữ chuột hoặc phím (crash, bị kill), kênh IPC đứt
 * và tiến trình này nhả thay, vì Windows, macOS và X11 không tự nhả.
 */
const adapter = createNativeAdapter(process.platform);
const ready = adapter?.start([]).catch((error: Error) => console.error(`[guard] ${error.message}`));
let held: readonly Held[] = [];

process.on('message', (names: Held[]) => { held = names; });
process.on('disconnect', async () => {
  await ready;
  if (adapter) for (const name of held) letGo(adapter, name, null);
  await adapter?.stop();
  process.exit(0);
});
process.send?.('ready');
