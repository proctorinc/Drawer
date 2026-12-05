import { resolve } from 'node:path';
import { configDefaults } from 'vitest/config';
import { defineConfig } from 'vite';
import viteReact from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Late Edition (/mini) and Wishlist (/wish) are the same app with their own pages,
 * mini.html and wish.html: their own names, icons, manifests and fonts. The Go server
 * serves them in production (see server/internal/routes/hosts.go); this does in dev.
 */
const OWN_PAGES = ['mini', 'wish'];
const ownPages = () => ({
  name: 'own-pages',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      const path = req.url?.split('?')[0] ?? '';
      const page = OWN_PAGES.find(
        (name) => path === `/${name}` || path.startsWith(`/${name}/`),
      );
      if (
        page &&
        !path.slice(1).includes('.') &&
        req.headers.accept?.includes('text/html')
      ) {
        req.url = `/${page}.html`;
      }
      next();
    });
  },
});

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [viteReact(), tailwindcss(), ownPages()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        mini: resolve(__dirname, 'mini.html'),
        wish: resolve(__dirname, 'wish.html'),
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
