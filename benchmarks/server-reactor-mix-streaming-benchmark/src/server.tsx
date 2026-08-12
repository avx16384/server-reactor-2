import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { createReactorCenter, getSidecarRegistry, useEventHandler, useRendererInfo, useRequest, useValue, type WriterNode } from 'server-reactor'
import { attachWsHttpBridge } from 'server-reactor-channel-ws'
import { Json, Router, Switch } from 'server-reactor-stdlib'
import { createHttpServer } from 'server-reactor-stdlib/http-adapter'

import { isDirectRun } from './servers/direct-run.js'
import {
  BenchmarkReportPage,
  BenchmarkResultDetailPage,
  REPORT_PAGE_DEFS,
  getBenchmarkDetailPageData,
  type BenchmarkReportData,
  type ReportPageId,
} from './report-page.js'
import { UiShowcasePage } from './ui-showcase.js'

const DEFAULT_JSON_PATH = resolve(process.cwd(), 'results/core-benchmark-results.json')
const DEFAULT_PORT = 4182
const DEFAULT_HOST = '127.0.0.1'

export interface BenchmarkReportServerOptions {
  jsonPath: string
  port: number
  host: string
}

class WsSocketAdapter {
  private handlers: { message: ((data: any) => void)[]; close: (() => void)[]; error: ((err: Error) => void)[] } = { message: [], close: [], error: [] }
  constructor(private ws: any) {
    ws.on('message', (data: any) => this.handlers.message.forEach(handler => handler(data)))
    ws.on('close', () => this.handlers.close.forEach(handler => handler()))
    ws.on('error', (err: Error) => this.handlers.error.forEach(handler => handler(err)))
  }
  send(data: string | Buffer): void { this.ws.send(data) }
  close(): void { this.ws.close() }
  on(event: 'message' | 'close' | 'error', handler: any): this {
    if (event === 'message') this.handlers.message.push(handler)
    else if (event === 'close') this.handlers.close.push(handler)
    else this.handlers.error.push(handler)
    return this
  }
}

function jsonError(code: number, message: string): WriterNode {
  return (
    <ensure-response code={code} type="application/json; charset=utf-8">
      <jsonobj>
        <jsonprop name="error" value={message} />
      </jsonobj>
    </ensure-response>
  )
}

function textError(code: number, message: string): WriterNode {
  return (
    <ensure-response code={code} type="text/plain; charset=utf-8">
      <text content={message} />
    </ensure-response>
  )
}

function EmptyFaviconRoute(): WriterNode {
  return (
    <ensure-response code={200} type="image/x-icon" headers={{ 'Cache-Control': 'public, max-age=86400' }}>
      <stream source="" />
    </ensure-response>
  )
}

function loadReport(jsonPath: string): BenchmarkReportData | null {
  if (!existsSync(jsonPath)) return null
  return JSON.parse(readFileSync(jsonPath, 'utf8')) as BenchmarkReportData
}

function RawBenchmarkJson({ jsonPath }: { jsonPath: string }): WriterNode {
  if (!existsSync(jsonPath)) return jsonError(404, `benchmark JSON not found: ${jsonPath}`)
  return (
    <ensure-response type="application/json; charset=utf-8" headers={{ 'Cache-Control': 'no-store' }}>
      <stream source={readFileSync(jsonPath, 'utf8')} />
    </ensure-response>
  )
}

function requestOrigin(): string {
  const req = useRequest()
  const host = String(req.headers.host || req.headers.Host || '127.0.0.1')
  const proto = String(req.headers['x-forwarded-proto'] || req.headers['X-Forwarded-Proto'] || 'http')
  return `${proto}://${host}`
}

function CallbackTransferApiRoute(): WriterNode {
  const renderer = useRendererInfo()
  const origin = requestOrigin()
  const deliveries = useValue<Array<{ id: number; payload: any }>>([])
  const deliveryRows = Array.isArray(deliveries.value) ? deliveries.value : []
  const onPartnerCallback = useEventHandler((payload?: any) => {
    const current = Array.isArray(deliveries.value) ? deliveries.value : []
    deliveries.value = [
      { id: current.length + 1, payload: payload ?? null },
      ...current,
    ].slice(0, 8)
  }, [], { channel: 'ws-fallback' })
  const callbackId = (onPartnerCallback as any).__sidecarId as string
  const callback = getSidecarRegistry(renderer.centerId).getBypassLink(callbackId, { baseUrl: origin })

  return <Json data={{
    demo: 'cross-network-callback-transfer',
    message: 'This API handler uses hooks and returns a dynamic callback function descriptor.',
    state: {
      hook: 'useValue',
      receivedCallbacks: deliveryRows.length,
    },
    callback: {
      id: callback?.id,
      method: callback?.method,
      url: callback?.url,
      channel: callback?.channel,
      args: {
        event: 'payment.authorized',
        txId: 'tx_10086',
        amount: 199,
      },
    },
  }} />
}

function BenchmarkReportRoute({ jsonPath, page }: { jsonPath: string; page: ReportPageId }): WriterNode {
  const report = loadReport(jsonPath)
  if (!report) return textError(404, `benchmark JSON not found: ${jsonPath}`)
  return (
    <ensure-response type="text/html; charset=utf-8" headers={{ 'Cache-Control': 'no-store' }}>
      <BenchmarkReportPage report={report} jsonUrl="/data" page={page} />
    </ensure-response>
  )
}

function BenchmarkDetailRoute({ jsonPath, id }: { jsonPath: string; id: string }): WriterNode {
  const report = loadReport(jsonPath)
  if (!report) return textError(404, `benchmark JSON not found: ${jsonPath}`)
  const data = getBenchmarkDetailPageData(report, id)
  if (!data) return textError(404, `benchmark result not found: ${id}`)
  return (
    <ensure-response type="text/html; charset=utf-8" headers={{ 'Cache-Control': 'no-store' }}>
      <BenchmarkResultDetailPage report={report} jsonUrl="/data" data={data} />
    </ensure-response>
  )
}

const pageRoutes = [
  { path: '/', page: 'advanced-demo' as const },
  { path: '/report', page: 'advanced-demo' as const },
  ...REPORT_PAGE_DEFS.map(def => ({ path: def.path, page: def.id })),
]

function ReportRouter({ jsonPath }: { jsonPath: string }): WriterNode {
  return (
    <Router>
      <Switch
        routes={[
          { path: '/detail/:id', exact: true, component: ({ id }: { id: string }) => <BenchmarkDetailRoute jsonPath={jsonPath} id={id} /> },
          ...pageRoutes.map(route => ({
            path: route.path,
            exact: true,
            component: () => <BenchmarkReportRoute jsonPath={jsonPath} page={route.page} />,
          })),
          { path: '/data', exact: true, component: () => <RawBenchmarkJson jsonPath={jsonPath} /> },
          { path: '/api/callback-transfer', exact: true, component: () => <CallbackTransferApiRoute /> },
          { path: '/benchmark.json', exact: true, component: () => <RawBenchmarkJson jsonPath={jsonPath} /> },
          { path: '/core-benchmark-results.json', exact: true, component: () => <RawBenchmarkJson jsonPath={jsonPath} /> },
          { path: '/favicon.ico', exact: true, component: () => <EmptyFaviconRoute /> },
        ]}
        fallback={() => textError(404, 'not found')}
      />
    </Router>
  )
}

/**
 * Each page group is registered as its OWN reactor instance so that hook
 * slot indices (useValue/useMemo stateSlots/memos) are scoped per tree.
 * A single instance serving many routes shares one HookContext across
 * requests; different trees then collide on slot indices and read stale
 * values from other routes (e.g. useValue returning a report-page string
 * in /ui-showcase). Separate instances give each tree a clean context.
 *
 * Note: these top-level handlers must be plain functions that return null
 * for non-matching paths — NOT arrow functions wrapping JSX. Wrapping in
 * JSX would produce a DynamicWriter that is always truthy, so the first
 * instance would win `writers.find(Boolean)` and the null check would only
 * happen during execution (yielding an empty response).
 */
export function createBenchmarkReportCenter(jsonPath: string) {
  const center = createReactorCenter('server-reactor-mix-streaming-benchmark-report')
  center.register(['request:http'], (props: any) => {
    if (props?.path === '/ui-showcase') return null
    return <ReportRouter jsonPath={jsonPath} />
  })
  center.register(['request:http'], (props: any) => {
    if (props?.path !== '/ui-showcase') return null
    return <UiShowcasePage />
  })
  return center
}

export async function startBenchmarkReportServer(options: BenchmarkReportServerOptions) {
  const center = createBenchmarkReportCenter(options.jsonPath)
  const server = createHttpServer(center, {
    port: options.port,
    host: options.host,
    defaultHeaders: { 'Cache-Control': 'no-store' },
  })
  const wsModule = await import('ws')
  const WsServer = wsModule.WebSocketServer || (wsModule.default as any)?.WebSocketServer || (wsModule as any).Server
  const wss = new WsServer({ server: server.server })
  wss.on('connection', (ws: any) => attachWsHttpBridge(center, new WsSocketAdapter(ws)))
  const port = await server.listen(options.port, options.host)
  const urlHost = options.host === '0.0.0.0' ? '127.0.0.1' : options.host
  const closeHttp = server.close
  return {
    ...server,
    wss,
    close: async () => {
      await new Promise<void>(resolve => wss.close(() => resolve()))
      await closeHttp()
    },
    port,
    url: `http://${urlHost}:${port}/`,
  }
}

function parseArgs(argv: string[]): BenchmarkReportServerOptions {
  let jsonPath = DEFAULT_JSON_PATH
  let port = DEFAULT_PORT
  let host = DEFAULT_HOST
  const positional: string[] = []

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--json') {
      jsonPath = resolve(process.cwd(), argv[++i])
    } else if (arg.startsWith('--json=')) {
      jsonPath = resolve(process.cwd(), arg.slice('--json='.length))
    } else if (arg === '--port') {
      port = Number(argv[++i])
    } else if (arg.startsWith('--port=')) {
      port = Number(arg.slice('--port='.length))
    } else if (arg === '--host') {
      host = argv[++i]
    } else if (arg.startsWith('--host=')) {
      host = arg.slice('--host='.length)
    } else {
      positional.push(arg)
    }
  }

  if (positional[0]) jsonPath = resolve(process.cwd(), positional[0])
  if (!Number.isFinite(port) || port <= 0) port = DEFAULT_PORT

  return { jsonPath, port, host }
}

if (isDirectRun(import.meta.url)) {
  const options = parseArgs(process.argv.slice(2))
  startBenchmarkReportServer(options).then(server => {
    console.log(`Benchmark report server: ${server.url}`)
    console.log(`Benchmark report sidecar WS: ${server.url.replace(/^http/, 'ws')}__reactor_ws`)
    console.log(`Benchmark JSON: ${options.jsonPath}`)
    console.log(`Routes: ${['/', ...REPORT_PAGE_DEFS.map(def => def.path), '/detail/:id', '/data'].join(', ')}`)
  }).catch(err => {
    console.error(err)
    process.exit(1)
  })
}
