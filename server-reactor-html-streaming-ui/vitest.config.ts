import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  resolve: {
    alias: {
      'server-reactor-html-streaming-ui': path.resolve(__dirname, 'src/index.tsx'),
      'server-reactor/jsx-dev-runtime': path.resolve(__dirname, '../server-reactor/dist/jsx-dev-runtime.js'),
      'server-reactor/jsx-runtime': path.resolve(__dirname, '../server-reactor/dist/jsx-runtime.js'),
    },
  },
})
