/**
 * WS HTTP Emulation Bridge Benchmark.
 *
 * Tests the performance of dispatching request:ws events through
 * the same ReactorCenter that serves request:http — measuring
 * the overhead of the WS transport bridge vs raw HTTP.
 *
 * Usage:
 *   npx tsx src/bench-ws-bridge.ts
 */

import autocannon from 'autocannon'
import { WebSocket } from 'ws'
import http from 'http'
import { createReactorCenter, useRequest, useState, useMutableState, useValue, useMemo, $static, StaticWriter, executeWriterAsync, type WriterNode } from 'server-reactor'
import { Json, HtmlPage } from 'server-reactor-stdlib'
import { createWsHttpBridge, attachWsHttpBridge, encodeRequestFrame, encodeRequestFrameJson, type WsHttpBridge, type WsHttpRequestFrame, type WsHttpResponseFrame, type WsTransportMode } from 'server-reactor-channel-ws'
import { USERS, PRODUCTS, ORDERS, METRICS } from './shared.js'

const fire = (autocannon as any).default || autocannon

// ── Shared ReactorCenter — serves both HTTP and WS ──────────────────

const DashCSS = $static(() => <style>{`body{font-family:sans-serif;margin:0;background:#f8f9fa}.header{background:#1a1a2e;color:#fff;padding:1rem 2rem}.container{max-width:1200px;margin:1rem auto}.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:1rem}.metric{background:#fff;border-radius:8px;padding:1rem;text-align:center}.metric .value{font-size:1.6rem;font-weight:700}.metric .label{color:#888;font-size:.8rem}table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden}th{background:#f5f5f5;padding:8px 12px;text-align:left;font-weight:600}td{padding:8px 12px;border-top:1px solid #eee}`}</style>)

function ApiPing(): WriterNode {
  return <Json data={{ pong: true, transport: 'auto' }} />
}

function ApiUsers(): WriterNode {
  const req = useRequest()
  const { active, role, limit } = req.query
  let result = USERS
  if (active === 'true') result = result.filter(u => u.active)
  if (role) result = result.filter(u => u.role === role)
  if (limit) result = result.slice(0, Number(limit))
  return <Json data={{ users: result, total: result.length }} />
}

function DashboardPage(): WriterNode {
  const [views, setViews] = useState(0)
  setViews(views + 1)
  const filteredOrders = useMemo(() => ORDERS.slice(0, 50), [views])
  const orderRows = new StaticWriter(
    filteredOrders.map(o =>
      `<tr><td>#${o.id}</td><td>User ${o.userId}</td><td>$${o.total.toFixed(2)}</td><td>${o.status}</td><td>${o.date}</td></tr>`
    ).join('')
  )
  return (
    <HtmlPage title="Dashboard">
      {DashCSS}
      <div class="container">
        <div class="metrics">
          <div class="metric"><div class="value">{METRICS.orders}</div><div class="label">Orders</div></div>
          <div class="metric"><div class="value">{METRICS.customers}</div><div class="label">Customers</div></div>
        </div>
        <h2>Recent Orders (views: {views})</h2>
        <table>
          <thead><tr><th>Order</th><th>Customer</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
          {orderRows}
        </table>
      </div>
    </HtmlPage>
  )
}

// ── Dense State-Changing Components ────────────────────────────────

/** useState counter — increments on every request, triggers cache invalidation */
function CounterPage(): WriterNode {
  const [count, setCount] = useState(0)
  setCount(count + 1)
  return <Json data={{ count, hook: 'useState' }} />
}

/** useMutableState counter — in-place mutation, zero-copy */
function MutableCounterPage(): WriterNode {
  const [count, , markDirty] = useMutableState(0)
  count.value = count.value + 1
  markDirty()
  return <Json data={{ count: count.value, hook: 'useMutableState' }} />
}

/** useValue counter — reactive box, obj.value=xxx auto-marks dirty */
function ValueCounterPage(): WriterNode {
  const count = useValue(0)
  count.value = count.value + 1
  return <Json data={{ count: count.value, hook: 'useValue' }} />
}

/** Dense table with useState — 50 rows, each request mutates state + full re-render */
function DenseTablePage(): WriterNode {
  const [views, setViews] = useState(0)
  const [total, setTotal] = useState(0)
  setViews(views + 1)
  setTotal(total + ORDERS.slice(0, 50).reduce((s, o) => s + o.total, 0))
  const rows = useMemo(() =>
    ORDERS.slice(0, 50).map(o =>
      `<tr><td>#${o.id}</td><td>User ${o.userId}</td><td>$${o.total.toFixed(2)}</td><td>${o.status}</td><td>${o.date}</td></tr>`
    ).join(''), [views])
  return (
    <HtmlPage title={`Dense Table #${views}`}>
      {DashCSS}
      <div class="container">
        <div class="metrics">
          <div class="metric"><div class="value">{views}</div><div class="label">Views</div></div>
          <div class="metric"><div class="value">${total.toFixed(2)}</div><div class="label">Total</div></div>
        </div>
        <table>
          <thead><tr><th>Order</th><th>Customer</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
          <StaticWriter>{rows}</StaticWriter>
        </table>
      </div>
    </HtmlPage>
  )
}

function BenchRouter(): WriterNode {
  const req = useRequest()
  const path = req.path as string
  if (path === '/api/ping') return ApiPing()
  if (path === '/api/users') return ApiUsers()
  if (path === '/html/dashboard') return DashboardPage()
  // Dense state-changing routes
  if (path === '/api/counter') return CounterPage()
  if (path === '/api/mutable-counter') return MutableCounterPage()
  if (path === '/api/value-counter') return ValueCounterPage()
  if (path === '/html/dense-table') return DenseTablePage()
  return <Json data={{ error: 'Not found' }} />
}

// ── HTTP Server ──────────────────────────────────────────────────────

function makeEventData(method: string, url: string, body?: any) {
  const [path, queryStr] = url.split('?')
  const query: Record<string, string> = {}
  if (queryStr) {
    for (const pair of queryStr.split('&')) {
      const [k, v] = pair.split('=')
      query[decodeURIComponent(k)] = decodeURIComponent(v || '')
    }
  }
  return {
    type: 'request:http',
    timestamp: Date.now(),
    source: 'bench',
    data: { method, url, path, query, params: {}, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined },
  }
}

function startHttpServer(center: ReturnType<typeof createReactorCenter>, port: number) {
  const server = http.createServer(async (req, res) => {
    const method = req.method || 'GET'
    const url = req.url || '/'
    let body: any
    if (method === 'POST') {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk)
      try { body = JSON.parse(Buffer.concat(chunks).toString()) } catch { body = undefined }
    }
    const event = makeEventData(method, url, body)
    try {
      const writers = await center.dispatch(event)
      const writer = writers[0]
      if (!writer) { res.writeHead(404); res.end('Not found'); return }
      const result = await executeWriterAsync(writer, event.data)
      const isJson = url.startsWith('/api/')
      if (result.json !== undefined) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(result.json))
      } else {
        res.writeHead(200, { 'Content-Type': 'text/html' })
        res.end(result.html)
      }
    } catch (err) {
      res.writeHead(500); res.end(String(err))
    }
  })
  return new Promise<{ server: http.Server; port: number }>(resolve => {
    server.listen(port, () => resolve({ server, port }))
  })
}

// ── WS Bridge Server ─────────────────────────────────────────────────

// Minimal WsSocket adapter for the 'ws' library
class WsSocketAdapter {
  private handlers: { message: ((data: any) => void)[]; close: (() => void)[]; error: ((err: Error) => void)[] } = { message: [], close: [], error: [] }
  constructor(private ws: any) {
    ws.on('message', (data: any) => this.handlers.message.forEach(h => h(data)))
    ws.on('close', () => this.handlers.close.forEach(h => h()))
    ws.on('error', (err: Error) => this.handlers.error.forEach(h => h(err)))
  }
  send(data: string | Buffer) { this.ws.send(data) }
  close() { this.ws.close() }
  on(event: 'message' | 'close' | 'error', handler: any) {
    if (event === 'message') this.handlers.message.push(handler)
    else if (event === 'close') this.handlers.close.push(handler)
    else this.handlers.error.push(handler)
    return this
  }
}

function startWsBridgeServer(center: ReturnType<typeof createReactorCenter>, port: number) {
  // Dynamic import for ws
  let wss: any
  const server = http.createServer()
  
  return new Promise<{ server: http.Server; wss: any; port: number }>(async (resolve) => {
    const wsModule = await import('ws')
    const WsServer = wsModule.WebSocketServer || wsModule.default?.WebSocketServer || wsModule.Server
    wss = new WsServer({ server })
    
    wss.on('connection', (ws: any) => {
      const adapter = new WsSocketAdapter(ws)
      attachWsHttpBridge(center, adapter)
    })
    
    server.listen(port, () => resolve({ server, wss, port }))
  })
}

// ── Benchmark Runner ─────────────────────────────────────────────────

interface BenchResult {
  name: string
  transport: 'http' | WsTransportMode
  route: string
  connections: number
  pipelining: number
  requestsPerSec: number
  latencyAvg: number
  latencyP99: number
  errors: number
  bytesPerSec: number
  phase: 'load' | 'bandwidth' | 'heavy'
}

const DURATION = 3
const RESULTS: BenchResult[] = []

async function benchHttp(port: number, route: string, name: string, connections: number, pipelining: number): Promise<BenchResult> {
  const result = await fire({
    url: `http://localhost:${port}${route}`,
    method: 'GET',
    connections,
    pipelining,
    duration: DURATION,
  })
  return {
    name,
    transport: 'http',
    route,
    connections,
    pipelining,
    requestsPerSec: result.requests.average,
    latencyAvg: result.latency.average,
    latencyP99: result.latency.p99,
    errors: result.errors,
    bytesPerSec: result.throughput.average,
    phase: 'load' as const,
  }
}

async function benchWs(
  port: number, route: string, name: string,
  mode: WsTransportMode, connections: number, pipelining: number,
  bandwidthBps?: number,
): Promise<BenchResult> {
  const errors = { count: 0 }
  const startTime = Date.now()
  let completed = 0
  let totalBytes = 0
  const isBinary = mode.startsWith('bin')
  const BANDWIDTH_BUCKET_INTERVAL = 100 // ms

  const promises: Promise<void>[] = []
  for (let c = 0; c < connections; c++) {
    promises.push((async () => {
      const ws = new WebSocket(`ws://localhost:${port}`)
      if (isBinary) ws.binaryType = 'nodebuffer'
      await new Promise<void>((resolve, reject) => {
        ws.on('open', resolve)
        ws.on('error', reject)
      })

      let inFlight = 0
      let localCompleted = 0
      let localBytes = 0
      let lastSendTime = Date.now()
      let bytesSentInBucket = 0

      const sendBatch = () => {
        while (inFlight < pipelining && Date.now() - startTime < DURATION * 1000) {
          // Bandwidth throttle: if bandwidthBps is set, limit send rate per bucket
          if (bandwidthBps) {
            const now = Date.now()
            const bucketElapsed = now - lastSendTime
            if (bucketElapsed > BANDWIDTH_BUCKET_INTERVAL) {
              bytesSentInBucket = 0
              lastSendTime = now
            }
            if (bytesSentInBucket > bandwidthBps * BANDWIDTH_BUCKET_INTERVAL / 1000) {
              break // throttle — wait for next bucket
            }
          }

          const frame: WsHttpRequestFrame = {
            type: 'request',
            requestId: `${c}_${localCompleted}_${inFlight}`,
            method: 'GET',
            path: route,
          }
          let sent: Buffer | string
          if (isBinary) {
            sent = encodeRequestFrame(frame, mode)
          } else {
            sent = encodeRequestFrameJson(frame, mode)
          }
          ws.send(sent)
          const pktSize = typeof sent === 'string' ? Buffer.byteLength(sent) : (sent as Buffer).length
          bytesSentInBucket += pktSize
          localBytes += pktSize
          inFlight++

          // Under bandwidth throttle, send one per batch to pace responses
          if (bandwidthBps) break
        }
      }

      ws.on('message', (data: any) => {
        const respSize = typeof data === 'string' ? Buffer.byteLength(data) : (data as Buffer).length
        localBytes += respSize
        localCompleted++
        completed++
        inFlight--
        if (Date.now() - startTime < DURATION * 1000) {
          sendBatch()
        }
      })

      ws.on('error', () => { errors.count++ })

      sendBatch()

      await new Promise<void>(resolve => {
        const check = () => {
          if (Date.now() - startTime > DURATION * 1000 + 2000) {
            ws.close()
            totalBytes += localBytes
            resolve()
          } else {
            setTimeout(check, 200)
          }
        }
        setTimeout(check, DURATION * 1000 + 500)
      })
    })())
  }

  await Promise.all(promises)

  const elapsed = (Date.now() - startTime) / 1000 - 0.5
  const rps = elapsed > 0 ? completed / elapsed : 0
  const bps = elapsed > 0 ? totalBytes / elapsed : 0

  return {
    name,
    transport: mode,
    route,
    connections,
    pipelining,
    requestsPerSec: Math.round(rps),
    latencyAvg: 0,
    latencyP99: 0,
    errors: errors.count,
    bytesPerSec: Math.round(bps),
    phase: bandwidthBps ? 'bandwidth' as const : 'load' as const,
  }
}

// ── Main ─────────────────────────────────────────────────────────────

const WS_MODES: WsTransportMode[] = ['bin+msgpack', 'bin+json', 'json+msgpack', 'json+json']

// Load profiles: [label, connections, pipelining]
const LOAD_PROFILES = [
  { label: 'light',    conns: 10,  pipe: 1  },
  { label: 'normal',   conns: 50,  pipe: 10 },
  { label: 'dense',    conns: 200, pipe: 20 },
  { label: 'extreme',  conns: 500, pipe: 50 },
]

// 3 Mbps = 375 KB/s = 3,000,000 bits/s → 375,000 bytes/s
const BANDWIDTH_3MBPS = 3_000_000 / 8

async function main() {
  const filter = process.argv[2]
  const profileFilter = process.argv[3]

  console.log('═══ WS HTTP Emulation Bridge Benchmark ═══\n')
  console.log(`Duration: ${DURATION}s`)
  console.log(`Load profiles: ${LOAD_PROFILES.map(p => `${p.label}(${p.conns}c/${p.pipe}p)`).join(', ')}`)
  console.log(`WS modes: ${WS_MODES.join(', ')}`)
  console.log(`Bandwidth test: 3Mbps (${BANDWIDTH_3MBPS} B/s)\n`)

  // Create shared center — serves both HTTP and WS
  const center = createReactorCenter('bench-ws-bridge')
  center.register(['request:http', 'request:ws'], BenchRouter)

  const httpPort = 3070 + Math.floor(Math.random() * 100)
  const wsPort = 3080 + Math.floor(Math.random() * 100)

  console.log('Starting servers...')
  const httpHandle = await startHttpServer(center, httpPort)
  const wsHandle = await startWsBridgeServer(center, wsPort)
  console.log(`  HTTP: http://localhost:${httpPort}`)
  console.log(`  WS:   ws://localhost:${wsPort}`)
  console.log(`  Same ReactorCenter — both transports\n`)

  const route = '/api/ping'
  const name = 'api-ping'

  // ── Phase 1: Load scaling — HTTP vs best WS mode at each profile ──
  console.log('═══ Phase 1: Load Scaling (api-ping) ═══\n')

  for (const profile of LOAD_PROFILES) {
    if (profileFilter && !profile.label.includes(profileFilter)) continue

    console.log(`── ${profile.label} (${profile.conns} connections × ${profile.pipe} pipelining) ──`)

    // HTTP
    console.log(`  HTTP...`)
    const httpResult = await benchHttp(httpPort, route, name, profile.conns, profile.pipe)
    RESULTS.push(httpResult)
    console.log(`    ${httpResult.requestsPerSec.toFixed(0)} req/s | avg: ${httpResult.latencyAvg.toFixed(2)}ms | p99: ${httpResult.latencyP99.toFixed(2)}ms | ${httpResult.bytesPerSec} B/s`)

    // All 4 WS modes
    for (const mode of WS_MODES) {
      console.log(`  WS ${mode}...`)
      const wsResult = await benchWs(wsPort, route, name, mode, profile.conns, profile.pipe)
      RESULTS.push(wsResult)
      const ratio = httpResult.requestsPerSec > 0 ? (wsResult.requestsPerSec / httpResult.requestsPerSec * 100).toFixed(1) + '%' : 'N/A'
      console.log(`    ${wsResult.requestsPerSec} req/s | errors: ${wsResult.errors} | ${wsResult.bytesPerSec} B/s | vs HTTP: ${ratio}`)
    }
    console.log()
  }

  // ── Phase 2: Bandwidth-constrained (3Mbps) — serialization overhead ──
  console.log('═══ Phase 2: Bandwidth-Constrained 3Mbps (api-ping) ═══\n')

  const bwProfile = LOAD_PROFILES.find(p => p.label === 'normal')!
  for (const mode of WS_MODES) {
    console.log(`  WS ${mode} @ 3Mbps...`)
    const wsResult = await benchWs(wsPort, route, name, mode, bwProfile.conns, bwProfile.pipe, BANDWIDTH_3MBPS)
    RESULTS.push(wsResult)
    console.log(`    ${wsResult.requestsPerSec} req/s | errors: ${wsResult.errors} | ${wsResult.bytesPerSec} B/s`)
  }
  console.log()

  // ── Phase 3: Heavy payload routes ──
  console.log('═══ Phase 3: Heavy Payload (normal load) ═══\n')

  const heavyRoutes = [
    { name: 'api-users', route: '/api/users' },
    { name: 'html-dashboard', route: '/html/dashboard' },
  ]

  for (const scenario of heavyRoutes) {
    if (filter && !scenario.name.includes(filter)) continue
    const profile = LOAD_PROFILES.find(p => p.label === 'normal')!

    console.log(`── ${scenario.name} (${profile.conns}c × ${profile.pipe}p) ──`)

    const httpResult = await benchHttp(httpPort, scenario.route, scenario.name, profile.conns, profile.pipe)
    httpResult.phase = 'heavy'
    RESULTS.push(httpResult)
    console.log(`  HTTP: ${httpResult.requestsPerSec.toFixed(0)} req/s | avg: ${httpResult.latencyAvg.toFixed(2)}ms | ${httpResult.bytesPerSec} B/s`)

    for (const mode of WS_MODES) {
      const wsResult = await benchWs(wsPort, scenario.route, scenario.name, mode, profile.conns, profile.pipe)
      wsResult.phase = 'heavy'
      RESULTS.push(wsResult)
      const ratio = httpResult.requestsPerSec > 0 ? (wsResult.requestsPerSec / httpResult.requestsPerSec * 100).toFixed(1) + '%' : 'N/A'
      console.log(`  WS ${mode}: ${wsResult.requestsPerSec} req/s | ${wsResult.bytesPerSec} B/s | vs HTTP: ${ratio}`)
    }
    console.log()
  }

  // ── Summary ──
  console.log('═══ Summary ═══\n')

  const httpResults = RESULTS.filter(r => r.transport === 'http')

  // Phase 1 summary
  console.log('── Load Scaling (api-ping) ──')
  console.log('  Profile         | Transport     | req/s   | B/s      | vs HTTP')
  console.log('  ────────────────┼───────────────┼─────────┼──────────┼────────')
  for (const r of RESULTS.filter(r => r.phase === 'load')) {
    const httpBase = httpResults.find(h => h.name === r.name && h.connections === r.connections && h.pipelining === r.pipelining)
    const ratio = (r.transport !== 'http' && httpBase && httpBase.requestsPerSec > 0)
      ? (r.requestsPerSec / httpBase.requestsPerSec * 100).toFixed(1) + '%'
      : 'baseline'
    const tag = `${r.connections}c/${r.pipelining}p`
    const transport = String(r.transport)
    console.log(`  ${tag.padEnd(15)} | ${transport.padEnd(13)} | ${String(r.requestsPerSec).padEnd(7)} | ${String(r.bytesPerSec).padEnd(8)} | ${ratio}`)
  }

  console.log()
  console.log('── Bandwidth-Constrained 3Mbps (api-ping) ──')
  console.log('  Transport       | req/s   | B/s')
  console.log('  ────────────────┼─────────┼──────────')
  for (const r of RESULTS.filter(r => r.phase === 'bandwidth')) {
    const transport = String(r.transport)
    console.log(`  ${transport.padEnd(15)} | ${String(r.requestsPerSec).padEnd(7)} | ${String(r.bytesPerSec).padEnd(8)}`)
  }

  console.log()
  console.log('── Heavy Payload (50c/10p) ──')
  console.log('  Scenario        | Transport     | req/s   | B/s      | vs HTTP')
  console.log('  ────────────────┼───────────────┼─────────┼──────────┼────────')
  for (const r of RESULTS.filter(r => r.phase === 'heavy')) {
    const httpBase = httpResults.find(h => h.name === r.name && h.connections === r.connections)
    const ratio = (r.transport !== 'http' && httpBase && httpBase.requestsPerSec > 0)
      ? (r.requestsPerSec / httpBase.requestsPerSec * 100).toFixed(1) + '%'
      : 'baseline'
    const transport = String(r.transport)
    console.log(`  ${r.name.padEnd(16)} | ${transport.padEnd(13)} | ${String(r.requestsPerSec).padEnd(7)} | ${String(r.bytesPerSec).padEnd(8)} | ${ratio}`)
  }

  // Cleanup
  httpHandle.server.close()
  wsHandle.server.close()
  ;(wsHandle as any).wss?.close()
}

main().catch(console.error)
