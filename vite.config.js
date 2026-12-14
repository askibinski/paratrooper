import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths, so the build can be hosted in any (sub)directory.
  base: './',
  build: {
    sourcemap: true,
  },
  server: {
    open: true,
  },
});
