// Chạy trong Electron thật: vẽ một nút lên màn, rồi để đúng phần nhìn màn hình của app đi tìm nó.
import { app, BrowserWindow } from 'electron';
import { readDisplays } from '../../app/src/main/displays';
import { Focus, shotEyes } from '../../app/src/main/focus';

const AREA = { x: 120, y: 120, width: 420, height: 320 };
const BUTTON = { x: 200, y: 150, size: 24 };
const PAGE = `<body style="margin:0;background:#fff"><div style="position:absolute;left:${BUTTON.x}px;top:${BUTTON.y}px;width:${BUTTON.size}px;height:${BUTTON.size}px;background:#111"></div>`;
const WAIT_MS = 20_000;

void app.whenReady().then(async () => {
  const notes: string[] = [];
  const displays = readDisplays(process.platform);
  const main = displays.find((d) => d.isPrimary)!;
  const window = new BrowserWindow({ ...AREA, x: main.bounds.x + AREA.x, y: main.bounds.y + AREA.y, frame: false, alwaysOnTop: true });
  await window.loadURL(`data:text/html,${encodeURIComponent(PAGE)}`);
  const focus = new Focus(shotEyes(() => displays, (message) => notes.push(message)), () => []);
  const k = main.pixels.width / main.bounds.width;
  const { x, y } = window.getContentBounds();
  const wanted = { x: main.pixels.x + (x - main.bounds.x + BUTTON.x) * k, y: main.pixels.y + (y - main.bounds.y + BUTTON.y) * k, width: BUTTON.size * k, height: BUTTON.size * k };
  const started = Date.now();
  let found = null;
  while (!found && Date.now() - started < WAIT_MS) {
    await new Promise((resolve) => { setTimeout(resolve, 33); });
    found = focus.targetAt({ x: wanted.x - 12 * k, y: wanted.y + 12 * k });
  }
  console.log(`KẾT QUẢ ${JSON.stringify({ wanted, found, ms: Date.now() - started, notes: [...new Set(notes)], displays: displays.map(({ id, pixels, scale }) => ({ id, pixels, scale })) })}`);
  app.exit(0);
});
