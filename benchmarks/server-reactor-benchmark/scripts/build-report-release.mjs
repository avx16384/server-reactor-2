import { cp, mkdir, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

import { build } from 'esbuild'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const distDir = join(root, 'dist')
const releaseRoot = join(root, 'release')
const releaseDir = join(releaseRoot, 'server-reactor-benchmark-report')
const archivePath = join(releaseRoot, 'server-reactor-benchmark-report.7z')
const templateDir = join(root, 'scripts/report-release')

const packageJson = `{
  "name": "server-reactor-benchmark-report-dist",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "start": "node report-server.mjs results/all-runtime-benchmark-results.json --host 127.0.0.1 --port 4813",
    "start:core": "node report-server.mjs results/core-benchmark-results.json --host 127.0.0.1 --port 4813"
  },
  "engines": {
    "node": ">=24 <25"
  }
}
`

const packageLockJson = `{
  "name": "server-reactor-benchmark-report-dist",
  "version": "0.1.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "server-reactor-benchmark-report-dist",
      "version": "0.1.0",
      "engines": {
        "node": ">=24 <25"
      }
    }
  }
}
`

const readme = `# server-reactor benchmark report

This folder is the portable benchmark report server package.

Run on another machine with Node.js 24:

\`\`\`bash
npm start
\`\`\`

Direct Node command:

\`\`\`bash
node report-server.mjs results/all-runtime-benchmark-results.json --host 127.0.0.1 --port 4813
\`\`\`

Open:

\`\`\`text
http://127.0.0.1:4813/runtime-compare
\`\`\`

Core-only data:

\`\`\`bash
npm run start:core
\`\`\`

Production deploy:

\`\`\`bash
HOST=0.0.0.0 PORT=4813 ./deploy.sh deploy
\`\`\`

The server is a bundled Node module. No Rust, Cargo, pnpm, or workspace checkout is required on the deploy machine.
The \`results/\` directory contains benchmark JSON data, and \`demo-snippets/\` contains the source snippets rendered by the advanced demo page.
`

async function copyIfExists(source, target) {
  if (existsSync(source)) await cp(source, target, { recursive: true })
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed with exit code ${result.status}`)
  }
}

await rm(distDir, { recursive: true, force: true })
await rm(releaseDir, { recursive: true, force: true })
await mkdir(distDir, { recursive: true })

await build({
  entryPoints: [join(root, 'src/report-server.tsx')],
  outfile: join(distDir, 'report-server.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  jsx: 'automatic',
  jsxImportSource: 'server-reactor',
  packages: 'bundle',
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
})

await cp(join(root, 'results'), join(distDir, 'results'), { recursive: true })
await cp(join(root, 'src/demo-snippets'), join(distDir, 'demo-snippets'), { recursive: true })
await writeFile(join(distDir, 'package.json'), packageJson)
await writeFile(join(distDir, 'package-lock.json'), packageLockJson)
await writeFile(join(distDir, 'README.md'), readme)

await mkdir(releaseRoot, { recursive: true })
await cp(distDir, releaseDir, { recursive: true })
await copyIfExists(join(templateDir, 'deploy.sh'), join(releaseDir, 'deploy.sh'))
await copyIfExists(join(templateDir, 'deploy.cmd'), join(releaseDir, 'deploy.cmd'))

await rm(archivePath, { force: true })
run('7z', ['a', '-t7z', archivePath, 'server-reactor-benchmark-report'], releaseRoot)

console.log(`report release folder: ${releaseDir}`)
console.log(`report release archive: ${archivePath}`)
