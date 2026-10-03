import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// BASE_PATH lets the app live under a sub-path, e.g. BASE_PATH=/hackathon-oct-3/ for kuular.site.
// Multi-page: the planner plus read-only /method, /data and /about pages.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
  // Local development: `npm run dev:api` serves /api on :8080 (reading .env); the dev server forwards to it.
  server: {
    proxy: { '/api': 'http://localhost:8080' },
  },
  build: {
    // MapLibre alone is about 1 MB minified (278 KB gzipped); it is split out and cached, so the warning is noise.
    chunkSizeWarningLimit: 1100,
    rollupOptions: {
      input: {
        main: page('./index.html'),
        method: page('./method/index.html'),
        data: page('./data/index.html'),
        about: page('./about/index.html'),
      },
      output: {
        // MapLibre and React change rarely; separate chunks stay cached across app releases.
        manualChunks(id) {
          if (id.includes('node_modules/maplibre-gl')) return 'maplibre';
          if (id.includes('node_modules/react')) return 'react';
          return undefined;
        },
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
