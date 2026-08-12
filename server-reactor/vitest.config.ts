import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  resolve: {
    alias: {
      'server-reactor/jsx-runtime': path.resolve(__dirname, 'src/jsx-runtime.ts'),
      'server-reactor/jsx-dev-runtime': path.resolve(__dirname, 'src/jsx-dev-runtime.ts'),
      'server-reactor': path.resolve(__dirname, 'src/index.ts'),
    }
  }
})
