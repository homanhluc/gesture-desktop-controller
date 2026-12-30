import type { Button } from '../../shared/config';
import { createNativeAdapter } from './adapters';

/**
 * Tiến trình canh chừng. Nếu app chính chết khi đang giữ chuột (crash, bị kill), kênh IPC đứt
 * và tiến trình này nhả thay, vì Windows, macOS và X11 không tự nhả.
 */
const adapter = createNativeAdapter(process.platform);
const ready = adapter?.start([]).catch((error: Error) => console.error(`[guard] ${error.message}`));
let held: readonly Button[] = [];

process.on('message', (buttons: Button[]) => { held = buttons; });
process.on('disconnect', async () => {
  await ready;
  if (adapter) for (const button of held) adapter.button(button, false, 1, null);
  await adapter?.stop();
  process.exit(0);
});
process.send?.('ready');
