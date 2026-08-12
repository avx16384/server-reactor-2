import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  resolve: {
    alias: {
      'server-reactor-db-stdlib': path.resolve(__dirname, '../server-reactor-db-stdlib/src/index.tsx'),
    }
  },
  esbuild: {
    jsx: 'automatic',
    jsxImportSource: 'server-reactor',
  },
})
