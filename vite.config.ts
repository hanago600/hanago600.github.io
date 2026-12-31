import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  publicDir: false,
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    commonjsOptions: {
      include: [/node_modules/, /morse\/js\//, /keyer\/js\//, /signal\/js\//, /cw-defense\/js\//],
    },
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        notFound: path.resolve(__dirname, '404.html'),
        morse: path.resolve(__dirname, 'morse/index.html'),
        keyer: path.resolve(__dirname, 'keyer/index.html'),
        signal: path.resolve(__dirname, 'signal/index.html'),
        cwDefense: path.resolve(__dirname, 'cw-defense/index.html'),
        hamGuide: path.resolve(__dirname, 'ham-guide/index.html'),
      },
    },
  },
});
