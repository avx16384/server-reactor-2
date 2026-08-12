import { defineConfig } from '@farmfe/core';
import orm from 'farm-plugin-orm';

export default defineConfig({
  compilation: {
    input: {
      server: './src/server.tsx',
    },
    output: {
      path: './dist',
      entryFilename: '[entryName].js',
      format: 'esm',
      targetEnv: 'node',
    },
    resolve: {
      strictExports: false,
    },
    external: [
      'better-sqlite3',
      'jose',
      'node:crypto',
      'node:http',
      'node:https',
      'node:path',
      'node:fs',
      'node:stream',
      'node:url',
      'node:util',
      'node:os',
      'node:net',
      'node:buffer',
    ],
    treeShaking: true,
    minify: false,
    sourcemap: false,
  },
  plugins: [['@farmfe/plugin-react', { runtime: 'automatic', importSource: 'server-reactor' }], orm({
    adapter: 'sqlite',
    tableOverrides: {
      UserRow: 'users',
      ArticleRow: 'articles',
      CategoryRow: 'categories',
      TagRow: 'tags',
      SettingRow: 'settings',
    },
    readonlyColumns: ['created_at', 'updated_at'],
  })],
});
