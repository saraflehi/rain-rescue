import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths let the build run from any sub-folder, including GitHub Pages.
  base: './',
  build: { chunkSizeWarningLimit: 1600 },
});
