import { defineConfig } from 'vitest/config'
import path from 'path'

// Resolve core (server-reactor) to its source so streaming tests + streaming
// source can import core without depending on a pre-built dist.
const CORE_SRC = path.resolve(__dirname, '../server-reactor/src')

export default defineConfig({
  resolve: {
    alias: {
      'server-reactor/jsx-runtime': path.join(CORE_SRC, 'jsx-runtime.ts'),
      'server-reactor/jsx-dev-runtime': path.join(CORE_SRC, 'jsx-dev-runtime.ts'),
      'server-reactor': path.join(CORE_SRC, 'index.ts'),
    },
  },
})
