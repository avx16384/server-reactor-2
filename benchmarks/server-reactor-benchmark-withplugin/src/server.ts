import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

type ServerKind = 'reactor' | 'reactor-custom'

function parseKind(value: string | undefined): ServerKind {
  if (value === 'reactor' || value === 'reactor-custom') return value
  throw new Error(`Unknown with-plugin server kind "${value ?? ''}". Use reactor or reactor-custom.`)
}

function closeServer(handle: { server?: { close?: (callback?: () => void) => void } }) {
  const server = handle.server
  if (!server?.close) {
    process.exit(0)
    return
  }

  const timer = setTimeout(() => process.exit(0), 2000)
  timer.unref()
  server.close(() => {
    clearTimeout(timer)
    process.exit(0)
  })
}

const kind = parseKind(process.argv[2])
const port = Number(process.env.PORT) || (kind === 'reactor' ? 3013 : 3015)
process.env.SERVER_REACTOR_WITHPLUGIN_GENERATED_DIR ??= join(
  process.cwd(),
  'generated',
  `${kind}-${port}`,
)

const { generateWithPluginSources, generatedSrcRoot } = await import('./generate.js')
const stats = generateWithPluginSources()
console.log(`[withplugin] transformed ${stats.transformedTags} tags in ${stats.transformedFiles}/${stats.jsxFiles} JSX files`)

const serverFile = kind === 'reactor'
  ? join(generatedSrcRoot, 'servers', 'reactor.tsx')
  : join(generatedSrcRoot, 'servers', 'reactor-custom.tsx')
const mod = await import(`${pathToFileURL(serverFile).href}?t=${Date.now()}`)
const handle = kind === 'reactor'
  ? await mod.startReactor(port)
  : await mod.startReactorCustom(port)

process.once('SIGTERM', () => closeServer(handle))
process.once('SIGINT', () => closeServer(handle))
