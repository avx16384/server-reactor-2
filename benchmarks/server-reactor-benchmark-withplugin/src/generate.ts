import { existsSync, cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { transformServerReactorJsx } from 'farm-plugin-server-reactor'

const require = createRequire(import.meta.url)
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

export const projectRoot = resolve(__dirname, '..')
export const generatedRoot = process.env.SERVER_REACTOR_WITHPLUGIN_GENERATED_DIR
  ? resolve(process.env.SERVER_REACTOR_WITHPLUGIN_GENERATED_DIR)
  : join(projectRoot, 'generated')
export const generatedSrcRoot = join(generatedRoot, 'src')

export interface WithPluginGenerateStats {
  generatedAt: string
  sourcePackage: string
  sourceRoot: string
  outputRoot: string
  transformedFiles: number
  transformedTags: number
  jsxFiles: number
}

function isDirectRun(metaUrl: string): boolean {
  const entry = process.argv[1]
  return entry ? metaUrl === pathToFileURL(entry).href : false
}

function resolveBenchmarkRoot(): string {
  return dirname(require.resolve('server-reactor-benchmark/package.json'))
}

function ensureJsxImportSource(source: string): string {
  let output = source
  if (!output.includes('@jsxImportSource')) {
    output = `/** @jsxImportSource server-reactor */\n${output}`
  }
  if (!output.includes('@jsxRuntime')) {
    output = `/** @jsxRuntime automatic */\n${output}`
  }
  return output
}

function visitFiles(dir: string, onFile: (file: string) => void): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      visitFiles(full, onFile)
      continue
    }
    onFile(full)
  }
}

export function generateWithPluginSources(): WithPluginGenerateStats {
  const benchmarkRoot = resolveBenchmarkRoot()
  const sourceRoot = join(benchmarkRoot, 'src')
  if (!existsSync(sourceRoot)) {
    throw new Error(`server-reactor-benchmark src directory not found: ${sourceRoot}`)
  }

  rmSync(generatedRoot, { recursive: true, force: true })
  mkdirSync(generatedSrcRoot, { recursive: true })
  cpSync(sourceRoot, generatedSrcRoot, { recursive: true })

  let transformedFiles = 0
  let transformedTags = 0
  let jsxFiles = 0

  visitFiles(generatedSrcRoot, (file) => {
    if (!file.endsWith('.tsx') && !file.endsWith('.jsx')) return

    jsxFiles++
    const input = ensureJsxImportSource(readFileSync(file, 'utf8'))
    const result = transformServerReactorJsx(input, file)
    writeFileSync(file, result.changed ? result.code : input)

    if (result.changed) {
      transformedFiles++
      transformedTags += result.stats.rewrittenTags
    }
  })

  const stats: WithPluginGenerateStats = {
    generatedAt: new Date().toISOString(),
    sourcePackage: 'server-reactor-benchmark',
    sourceRoot: 'server-reactor-benchmark/src',
    outputRoot: relative(projectRoot, generatedSrcRoot),
    transformedFiles,
    transformedTags,
    jsxFiles,
  }

  writeFileSync(join(generatedRoot, 'transform-stats.json'), `${JSON.stringify(stats, null, 2)}\n`)
  return stats
}

if (isDirectRun(import.meta.url)) {
  const stats = generateWithPluginSources()
  console.log(JSON.stringify(stats, null, 2))
}
