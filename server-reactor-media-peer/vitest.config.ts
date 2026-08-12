import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  resolve: {
    alias: {
      'eventbus-ts': path.resolve(__dirname, '../../eventbus-ts/src/index.ts'),
    },
  },
})
