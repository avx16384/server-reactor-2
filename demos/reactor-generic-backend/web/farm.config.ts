import { defineConfig } from '@farmfe/core';
import vue from '@vitejs/plugin-vue';
import farmPostcss from '@farmfe/js-plugin-postcss';
import path from 'node:path';

const hostNodeModules = path.resolve(process.cwd(), 'node_modules');

export default defineConfig({
  vitePlugins: [vue()],
  plugins: [farmPostcss()],
  compilation: {
    resolve: {
      alias: {
        vue: path.join(hostNodeModules, 'vue'),
        pinia: path.join(hostNodeModules, 'pinia'),
        'vue-router': path.join(hostNodeModules, 'vue-router'),
        'core-js': path.join(hostNodeModules, 'core-js'),
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api/ws': {
        target: 'ws://localhost:3100',
        changeOrigin: true,
        ws: true,
      },
      '/api': {
        target: 'http://localhost:3100',
        changeOrigin: true,
      },
    },
  },
});
