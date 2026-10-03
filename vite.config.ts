import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// BASE_PATH lets the app live under a sub-path, e.g. BASE_PATH=/hackathon-oct-3/ for kuular.site.
// Multi-page: the planner plus read-only /method, /data and /about pages.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        main: page('./index.html'),
        method: page('./method/index.html'),
        data: page('./data/index.html'),
        about: page('./about/index.html'),
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
