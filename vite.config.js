import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 700, license: { fileName: 'THIRD-PARTY-NOTICES.md' } },
});
