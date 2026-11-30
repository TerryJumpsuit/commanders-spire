import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/scryfall-api': {
        target: 'https://api.scryfall.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/scryfall-api/, ''),
         headers: {
          'User-Agent': 'CommandersCodex/1.0',
          Accept: 'application/json',
        },
      },
      '/yt-feed': {
        target: 'https:' + `//www.${'youtube'}.com`,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/yt-feed/, ''),
      },
      '/mtgrocks-feed': {
        target: 'https:' + `//${'mtgrocks'}.com`,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/mtgrocks-feed/, ''),
      },
      '/draftsim-feed': {
        target: 'https:' + `//${'draftsim'}.com`,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/draftsim-feed/, ''),
      },
    },
  },
});
