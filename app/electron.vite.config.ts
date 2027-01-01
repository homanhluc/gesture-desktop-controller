import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  main: { build: { rollupOptions: { input: { index: resolve('src/main/index.ts'), guard: resolve('src/engines/device/guard.ts'), lens: resolve('src/engines/device/lensHost.ts') } } } },
  // Preload chạy trong sandbox nên phải là một file CommonJS không import gì khác ngoài electron.
  preload: {
    build: {
      externalizeDeps: false,
      rollupOptions: { input: { ui: resolve('src/preload/ui.ts'), engine: resolve('src/preload/engine.ts'), overlay: resolve('src/preload/overlay.ts') }, output: { format: 'cjs', entryFileNames: '[name].cjs' } },
    },
  },
  renderer: {
    root: 'src/renderer',
    publicDir: resolve('resources'),
    plugins: [react()],
    build: { rollupOptions: { input: { ui: resolve('src/renderer/ui/index.html'), engine: resolve('src/renderer/engine/index.html'), overlay: resolve('src/renderer/overlay/index.html') } } },
  },
});
