/**
 * Diagnostic: Why is WS slower than HTTP at high concurrency?
 *
 * Tests:
 * 1. Raw bridge processing time (decode → dispatch → encode) without WS I/O
 * 2. WS throughput with varying connections but fixed total in-flight requests
 * 3. HTTP vs WS with same load generator (autocannon for both where possible)
 * 4. Per-request latency breakdown
 */

import autocannon from 'autocannon'
import { WebSocket } from 'ws'
import http from 'http'
import { createReactorCenter, useRequest, useState, useMutableState, useValue, useMemo, $static, StaticWriter, executeWriterAsync, type WriterNode } from 'server-reactor'
import { Json, HtmlPage } from 'server-reactor-stdlib'
import { createWsHttpBridge, attachWsHttpBridge, encodeRequestFrame, encodeRequestFrameJson, decodeRequestFrame, decodeResponseFrame, type WsHttpRequestFrame, type WsTransportMode } from 'server-reactor-channel-ws'
import { USERS, PRODUCTS, ORDERS, METRICS } from './shared.js'

const fire = (autocannon as any).default || autocannon

// ── Minimal test component ──────────────────────────────────────────

function ApiPing(): WriterNode {
  return <Json data={{ pong: true }} />
}

function BenchRouter(): WriterNode {
  const req = useRequest()
  if (req.path === '/api/ping') return ApiPing()
  return <Json data={{ error: 'Not found' }} />
}

// ── Servers ──────────────────────────────────────────────────────────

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

function startHttpServer(center: ReturnType<typeof createReactorCenter>, port: number) {
  const server = http.createServer(async (req, res) => {
    const url = req.url || '/'
    const [path, queryStr] = url.split('?')
    const query: Record<string, string> = {}
    if (queryStr) for (const pair of queryStr.split('&')) { const [k, v] = pair.split('='); query[k] = v || '' }
    const event = {
      type: 'request:http', timestamp: Date.now(), source: 'diag',
      data: { method: 'GET', url, path, query, params: {}, headers: { 'content-type': 'application/json' }, body: undefined },
    }
    try {
      const writers = await center.dispatch(event)
      const writer = writers[0]
      if (!writer) { res.writeHead(404); res.end(); return }
      const result = await executeWriterAsync(writer, event.data)
      if (result.json !== undefined) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(result.json))
      } else {
        res.writeHead(200, { 'Content-Type': 'text/html' })
        res.end(result.html)
      }
    } catch (err) { res.writeHead(500); res.end(String(err)) }
  })
  return new Promise<{ server: http.Server; port: number }>(resolve => {
    server.listen(port, () => resolve({ server, port }))
  })
}

function startWsServer(center: ReturnType<typeof createReactorCenter>, port: number) {
  const server = http.createServer()
  let wss: any
  return new Promise<{ server: http.Server; wss: any; port: number }>(async resolve => {
    const wsModule = await import('ws')
    const WsServer = wsModule.WebSocketServer || wsModule.default?.WebSocketServer || wsModule.Server
    wss = new WsServer({ server })
    wss.on('connection', (ws: any) => attachWsHttpBridge(center, new WsSocketAdapter(ws)))
    server.listen(port, () => resolve({ server, wss, port }))
  })
}

// ── Test 1: Raw bridge processing time ───────────────────────────────

async function testBridgeProcessingTime(center: ReturnType<typeof createReactorCenter>) {
  console.log('── Test 1: Raw Bridge Processing Time ──\n')

  const frame: WsHttpRequestFrame = { type: 'request', requestId: 'bench-0', method: 'GET', path: '/api/ping' }

  // Pre-encode the binary frame
  const binFrame = encodeRequestFrame(frame, 'bin+msgpack')
  const jsonFrame = encodeRequestFrameJson(frame, 'json+json')

  const N = 10000

  // Test binary decode speed
  let t0 = process.hrtime.bigint()
  for (let i = 0; i < N; i++) decodeRequestFrame(binFrame)
  let t1 = process.hrtime.bigint()
  const binDecodeUs = Number(t1 - t0) / 1000 / N

  // Test JSON decode speed
  t0 = process.hrtime.bigint()
  for (let i = 0; i < N; i++) JSON.parse(jsonFrame)
  t1 = process.hrtime.bigint()
  const jsonDecodeUs = Number(t1 - t0) / 1000 / N

  // Test center.dispatch (sync path)
  const event = {
    type: 'request:ws', timestamp: Date.now(), source: 'diag',
    data: { method: 'GET', url: '/api/ping', path: '/api/ping', query: {}, params: {}, headers: {}, body: undefined },
  }
  t0 = process.hrtime.bigint()
  for (let i = 0; i < N; i++) center.dispatchSync(event as any)
  t1 = process.hrtime.bigint()
  const dispatchUs = Number(t1 - t0) / 1000 / N

  // Test executeWriterAsync (sync result)
  const writers = center.dispatchSync(event as any)
  const writer = writers[0]
  t0 = process.hrtime.bigint()
  for (let i = 0; i < N; i++) executeWriterAsync(writer, event.data)
  t1 = process.hrtime.bigint()
  const executeUs = Number(t1 - t0) / 1000 / N

  // Test full pipeline: decode → dispatch → execute
  t0 = process.hrtime.bigint()
  for (let i = 0; i < N; i++) {
    const f = decodeRequestFrame(binFrame)
    const ev = { type: 'request:ws', timestamp: Date.now(), source: 'diag', data: { method: f!.method, url: f!.path, path: f!.path, query: {}, params: {}, headers: {}, body: undefined } }
    const ws = center.dispatchSync(ev as any)
    if (ws[0]) executeWriterAsync(ws[0], ev.data)
  }
  t1 = process.hrtime.bigint()
  const fullPipelineUs = Number(t1 - t0) / 1000 / N

  // HTTP dispatch for comparison
  const httpEvent = {
    type: 'request:http', timestamp: Date.now(), source: 'diag',
    data: { method: 'GET', url: '/api/ping', path: '/api/ping', query: {}, params: {}, headers: {}, body: undefined },
  }
  t0 = process.hrtime.bigint()
  for (let i = 0; i < N; i++) center.dispatchSync(httpEvent as any)
  t1 = process.hrtime.bigint()
  const httpDispatchUs = Number(t1 - t0) / 1000 / N

  console.log('  Operation              | Time (μs)')
  console.log('  ───────────────────────┼───────────')
  console.log(`  Binary frame decode    | ${binDecodeUs.toFixed(2)}`)
  console.log(`  JSON frame decode      | ${jsonDecodeUs.toFixed(2)}`)
  console.log(`  WS dispatch (sync)     | ${dispatchUs.toFixed(2)}`)
  console.log(`  HTTP dispatch (sync)   | ${httpDispatchUs.toFixed(2)}`)
  console.log(`  Execute writer (sync)  | ${executeUs.toFixed(2)}`)
  console.log(`  Full WS pipeline       | ${fullPipelineUs.toFixed(2)}`)
  console.log(`  Theoretical max WS     | ${(1_000_000 / fullPipelineUs).toFixed(0)} req/s (single-thread)`)
  console.log()
}

// ── Test 2: Fixed in-flight, varying connections ─────────────────────

async function testFixedInflight(wsPort: number) {
  console.log('── Test 2: Fixed 1000 In-Flight, Varying Connections ──\n')

  const TOTAL_INFLIGHT = 1000
  const DURATION = 3
  const configs = [
    { conns: 10, pipe: 100 },
    { conns: 50, pipe: 20 },
    { conns: 100, pipe: 10 },
    { conns: 200, pipe: 5 },
    { conns: 500, pipe: 2 },
    { conns: 1000, pipe: 1 },
  ]

  console.log('  Conns | Pipe | req/s   | Notes')
  console.log('  ──────┼──────┼─────────┼──────')

  for (const { conns, pipe } of configs) {
    const startTime = Date.now()
    let completed = 0
    const errors = { count: 0 }

    const promises: Promise<void>[] = []
    for (let c = 0; c < conns; c++) {
      promises.push((async () => {
        const ws = new WebSocket(`ws://localhost:${wsPort}`)
        ws.binaryType = 'nodebuffer'
        await new Promise<void>((resolve, reject) => {
          ws.on('open', resolve)
          ws.on('error', reject)
        })

        let inFlight = 0
        const sendBatch = () => {
          while (inFlight < pipe && Date.now() - startTime < DURATION * 1000) {
            const frame: WsHttpRequestFrame = { type: 'request', requestId: `${c}_${completed}_${inFlight}`, method: 'GET', path: '/api/ping' }
            ws.send(encodeRequestFrame(frame, 'bin+msgpack'))
            inFlight++
          }
        }

        ws.on('message', () => {
          completed++
          inFlight--
          if (Date.now() - startTime < DURATION * 1000) sendBatch()
        })

        ws.on('error', () => { errors.count++ })
        sendBatch()

        await new Promise<void>(resolve => {
          const check = () => {
            if (Date.now() - startTime > DURATION * 1000 + 2000) { ws.close(); resolve() }
            else setTimeout(check, 200)
          }
          setTimeout(check, DURATION * 1000 + 500)
        })
      })())
    }

    await Promise.all(promises)
    const elapsed = (Date.now() - startTime) / 1000 - 0.5
    const rps = elapsed > 0 ? Math.round(completed / elapsed) : 0
    console.log(`  ${String(conns).padStart(5)} | ${String(pipe).padStart(4)} | ${String(rps).padEnd(7)} | errors: ${errors.count}`)
  }
  console.log()
}

// ── Test 3: HTTP vs WS same load ─────────────────────────────────────

async function testHttpVsWsSameLoad(httpPort: number, wsPort: number) {
  console.log('── Test 3: HTTP vs WS — Same Concurrency ──\n')

  const DURATION = 3
  const configs = [
    { conns: 10, pipe: 1 },
    { conns: 50, pipe: 10 },
    { conns: 200, pipe: 20 },
  ]

  for (const { conns, pipe } of configs) {
    // HTTP
    const httpResult = await fire({ url: `http://localhost:${httpPort}/api/ping`, connections: conns, pipelining: pipe, duration: DURATION })

    // WS
    const startTime = Date.now()
    let completed = 0
    const promises: Promise<void>[] = []
    for (let c = 0; c < conns; c++) {
      promises.push((async () => {
        const ws = new WebSocket(`ws://localhost:${wsPort}`)
        ws.binaryType = 'nodebuffer'
        await new Promise<void>((resolve, reject) => { ws.on('open', resolve); ws.on('error', reject) })
        let inFlight = 0
        const sendBatch = () => {
          while (inFlight < pipe && Date.now() - startTime < DURATION * 1000) {
            ws.send(encodeRequestFrame({ type: 'request', requestId: `${c}_${inFlight}`, method: 'GET', path: '/api/ping' }, 'bin+msgpack'))
            inFlight++
          }
        }
        ws.on('message', () => { completed++; inFlight--; if (Date.now() - startTime < DURATION * 1000) sendBatch() })
        ws.on('error', () => {})
        sendBatch()
        await new Promise<void>(resolve => {
          const check = () => { if (Date.now() - startTime > DURATION * 1000 + 2000) { ws.close(); resolve() } else setTimeout(check, 200) }
          setTimeout(check, DURATION * 1000 + 500)
        })
      })())
    }
    await Promise.all(promises)
    const elapsed = (Date.now() - startTime) / 1000 - 0.5
    const wsRps = elapsed > 0 ? Math.round(completed / elapsed) : 0

    const ratio = httpResult.requests.average > 0 ? (wsRps / httpResult.requests.average * 100).toFixed(1) + '%' : 'N/A'
    console.log(`  ${conns}c/${pipe}p: HTTP=${httpResult.requests.average.toFixed(0)} req/s  WS=${wsRps} req/s  ratio=${ratio}`)
  }
  console.log()
}

// ── Test 4: WS client overhead — raw echo vs bridge ──────────────────

async function testClientOverhead(wsPort: number) {
  console.log('── Test 4: WS Client Raw Throughput (echo baseline) ──\n')

  // Start a raw echo WS server on a different port
  const echoServer = http.createServer()
  const wsModule = await import('ws')
  const WsServer = wsModule.WebSocketServer || wsModule.default?.WebSocketServer || wsModule.Server
  const echoWss = new WsServer({ server: echoServer })
  const echoPort = wsPort + 100

  echoWss.on('connection', (ws: any) => { ws.on('message', (data: any) => ws.send(data)) })

  await new Promise<void>(resolve => echoServer.listen(echoPort, () => resolve()))

  // Test raw echo throughput
  const DURATION = 3
  const CONNS = 50
  const PIPE = 10
  const startTime = Date.now()
  let completed = 0

  const promises: Promise<void>[] = []
  for (let c = 0; c < CONNS; c++) {
    promises.push((async () => {
      const ws = new WebSocket(`ws://localhost:${echoPort}`)
      ws.binaryType = 'nodebuffer'
      await new Promise<void>((resolve, reject) => { ws.on('open', resolve); ws.on('error', reject) })
      let inFlight = 0
      const sendBatch = () => {
        while (inFlight < PIPE && Date.now() - startTime < DURATION * 1000) {
          ws.send(encodeRequestFrame({ type: 'request', requestId: `${c}_${inFlight}`, method: 'GET', path: '/api/ping' }, 'bin+msgpack'))
          inFlight++
        }
      }
      ws.on('message', () => { completed++; inFlight--; if (Date.now() - startTime < DURATION * 1000) sendBatch() })
      ws.on('error', () => {})
      sendBatch()
      await new Promise<void>(resolve => {
        const check = () => { if (Date.now() - startTime > DURATION * 1000 + 2000) { ws.close(); resolve() } else setTimeout(check, 200) }
        setTimeout(check, DURATION * 1000 + 500)
      })
    })())
  }
  await Promise.all(promises)
  const elapsed = (Date.now() - startTime) / 1000 - 0.5
  const echoRps = elapsed > 0 ? Math.round(completed / elapsed) : 0

  // Now test bridge throughput with same config
  let bridgeCompleted = 0
  const startTime2 = Date.now()
  const promises2: Promise<void>[] = []
  for (let c = 0; c < CONNS; c++) {
    promises2.push((async () => {
      const ws = new WebSocket(`ws://localhost:${wsPort}`)
      ws.binaryType = 'nodebuffer'
      await new Promise<void>((resolve, reject) => { ws.on('open', resolve); ws.on('error', reject) })
      let inFlight = 0
      const sendBatch = () => {
        while (inFlight < PIPE && Date.now() - startTime2 < DURATION * 1000) {
          ws.send(encodeRequestFrame({ type: 'request', requestId: `${c}_${inFlight}`, method: 'GET', path: '/api/ping' }, 'bin+msgpack'))
          inFlight++
        }
      }
      ws.on('message', () => { bridgeCompleted++; inFlight--; if (Date.now() - startTime2 < DURATION * 1000) sendBatch() })
      ws.on('error', () => {})
      sendBatch()
      await new Promise<void>(resolve => {
        const check = () => { if (Date.now() - startTime2 > DURATION * 1000 + 2000) { ws.close(); resolve() } else setTimeout(check, 200) }
        setTimeout(check, DURATION * 1000 + 500)
      })
    })())
  }
  await Promise.all(promises2)
  const elapsed2 = (Date.now() - startTime2) / 1000 - 0.5
  const bridgeRps = elapsed2 > 0 ? Math.round(bridgeCompleted / elapsed2) : 0

  console.log(`  Raw echo:     ${echoRps} req/s (client → server → client, no processing)`)
  console.log(`  WS bridge:    ${bridgeRps} req/s (client → bridge → reactor → bridge → client)`)
  console.log(`  Bridge overhead: ${echoRps > 0 ? ((1 - bridgeRps / echoRps) * 100).toFixed(1) + '%' : 'N/A'} of echo throughput`)
  console.log(`  Client ceiling: ${echoRps} req/s (WS client can't exceed this)`)
  console.log()

  echoServer.close()
}

// ── Main ─────────────────────────────────────────────────────────────

async function main() {
  console.log('═══ WS vs HTTP Bottleneck Diagnostic ═══\n')

  const center = createReactorCenter('diag-ws')
  center.register(['request:http', 'request:ws'], BenchRouter)

  const httpPort = 3070 + Math.floor(Math.random() * 100)
  const wsPort = 3080 + Math.floor(Math.random() * 100)

  const httpHandle = await startHttpServer(center, httpPort)
  const wsHandle = await startWsServer(center, wsPort)
  console.log(`  HTTP: http://localhost:${httpPort}`)
  console.log(`  WS:   ws://localhost:${wsPort}\n`)

  await testBridgeProcessingTime(center)
  await testFixedInflight(wsPort)
  await testHttpVsWsSameLoad(httpPort, wsPort)
  await testClientOverhead(wsPort)

  // ── Conclusion ──
  console.log('═══ Analysis ═══\n')
  console.log('  Key factors why WS < HTTP at high concurrency:')
  console.log('  1. HTTP uses autocannon (C addon) — can push far more load than JS WS client')
  console.log('  2. WS client runs on same Node.js event loop as the server — competes for CPU')
  console.log('  3. Each WS message: frame decode + dispatch + execute + frame encode')
  console.log('  4. HTTP: native C parser → JS handler → native socket write (less JS overhead)')
  console.log('  5. WS bridge processes messages serially per socket (no true parallelism)')

  httpHandle.server.close()
  wsHandle.server.close()
  ;(wsHandle as any).wss?.close()
}

main().catch(console.error)
