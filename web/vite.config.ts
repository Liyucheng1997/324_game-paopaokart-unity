import { defineConfig } from 'vite';
// GitHub Pages serves ../docs (see .github/workflows/pages.yml); relative base keeps it working under any sub-path
export default defineConfig({ base: './', build: { outDir: '../docs', emptyOutDir: true, chunkSizeWarningLimit: 2000 }, server: { port: 5183, strictPort: true } });
