import { resolve } from 'node:path';
import { configDefaults } from 'vitest/config';
import { defineConfig } from 'vite';
import viteReact from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Late Edition (/mini) is the same app with its own page, mini.html: its own name, icon,
 * manifest and fonts. The Go server serves it for /mini in production; this does in dev.
 */
const lateEditionPage = () => ({
  name: 'late-edition-page',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      const path = req.url?.split('?')[0] ?? '';
      if (
        (path === '/mini' || path.startsWith('/mini/')) &&
        !path.slice(1).includes('.') &&
        req.headers.accept?.includes('text/html')
      ) {
        req.url = '/mini.html';
      }
      next();
    });
  },
});

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [viteReact(), tailwindcss(), lateEditionPage()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        mini: resolve(__dirname, 'mini.html'),
      },
    },
  },
  server: {
    // Same-origin API in dev, like production where the Go server serves the app
    proxy: { '/api': process.env.API_PROXY ?? 'http://localhost:8080' },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    // Agent worktrees hold full copies of src
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
    },
  },
});
