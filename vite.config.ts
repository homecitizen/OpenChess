import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          const opening = /\/src\/data\/eco-([a-e])\.json$/.exec(id.replaceAll('\\', '/'));
          if (opening) return `opening-${opening[1]}`;
        },
      },
    },
  },
});
