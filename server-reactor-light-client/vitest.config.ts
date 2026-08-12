import { defineConfig } from 'vitest/config'
import path from 'path'

// Resolve core (server-reactor) to its source so light-client tests +
// light-client source can import core without depending on a pre-built dist.
// This mirrors the streaming-ui / mix-streaming test setup and keeps the
// module-level `currentContext` singleton shared between core + extension.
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
