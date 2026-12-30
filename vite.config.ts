import { defineConfig, mergeConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { onlineConfig } from './online/vite.online.ts';

const online = onlineConfig({
  id: 'tracesmith',
  title: 'Tracesmith online: get the numbers out of a chart image, free',
  text: 'Turn a picture of a chart into data in the browser: curves, scatter plots and bars. 在线从图表图片里提取数据，免费，图片不上传。',
  alias: [{ find: 'pngjs', replacement: fileURLToPath(new URL('./online/png.ts', import.meta.url)) }],
});

export default defineConfig(({ mode }) =>
  mergeConfig(
    {
      root: 'web',
      plugins: [react()],
      build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 1200 },
      server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:5288' } },
    },
    mode === 'online' ? online : {},
  ),
);
