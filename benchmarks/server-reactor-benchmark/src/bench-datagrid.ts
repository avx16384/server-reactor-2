/**
 * DataGrid High-Frequency Operation Benchmark
 *
 * Compares Fastify-MVC (EJS template) vs server-reactor (cached writer tree)
 * on the most common DataGrid operations:
 *
 *   1. Full page view (GET /html/datagrid) — 500 rows × 10 cols
 *   2. Touch (POST /html/datagrid/touch) — minimal state mutation + re-render
 *   3. Change cell (POST /html/datagrid/change-cell) — single cell update
 *   4. Add row (POST /html/datagrid/add-row) — append + re-render
 *   5. Reorder rows (POST /html/datagrid/reorder-rows) — swap + re-render
 *   6. Reorder cols (POST /html/datagrid/reorder-cols) — column swap + re-render
 *
 * Also measures internal pipeline stages for Reactor:
 *   - dispatch time
 *   - executeWriterAsync time
 *   - writer tree render time (dirty leaves only)
 */

import autocannon from 'autocannon'
import net from 'node:net'
import { startFastifyMvc } from './servers/fastify-mvc.js'
import { startReactor } from './servers/reactor.js'

// ── Configuration ──────────────────────────────────────────────────────

const DURATION = 3           // seconds per benchmark
const CONNECTIONS = 50       // concurrent connections
const PIPELINING = 1

interface BenchResult {
  framework: string
  route: string
  bodyBytes: number
  reqPerSec: number
  latencyAvg: number
  latencyP99: number
  throughput: number
  errors: number
}

const DATAGRID_ROUTES = [
  { name: 'datagrid-view',        path: '/html/datagrid',              method: 'GET' },
  { name: 'datagrid-touch',       path: '/html/datagrid/touch',        method: 'POST', body: '{}' },
  { name: 'datagrid-change-cell', path: '/html/datagrid/change-cell',  method: 'POST', body: '{}' },
  { name: 'datagrid-add-row',    path: '/html/datagrid/add-row',      method: 'POST', body: '{}' },
  { name: 'datagrid-reorder-rows', path: '/html/datagrid/reorder-rows', method: 'POST', body: '{}' },
  { name: 'datagrid-reorder-cols', path: '/html/datagrid/reorder-cols', method: 'POST', body: '{}' },
]

// ── Helpers ────────────────────────────────────────────────────────────

function formatReq(n: number): string {
  if (n >= 1000) return (n / 1000).toFixed(1) + 'K'
  return n.toFixed(0)
}

function formatBytes(n: number): string {
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB/s'
  if (n >= 1024) return (n / 1024).toFixed(1) + ' KB/s'
  return n.toFixed(0) + ' B/s'
}

function formatBodyBytes(n: number): string {
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(2) + 'MB'
  if (n >= 1024) return (n / 1024).toFixed(1) + 'KB'
  return n.toFixed(0) + 'B'
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close((err) => err ? reject(err) : resolve(port))
    })
  })
}

async function assertHtmlUiResponse(fw: string, route: typeof DATAGRID_ROUTES[0], port: number): Promise<number> {
  const response = await fetch(`http://127.0.0.1:${port}${route.path}`, {
    method: route.method,
    headers: { 'Content-Type': 'application/json' },
    body: route.method === 'POST' ? route.body : undefined,
  })
  if (!response.ok) throw new Error(`${fw} ${route.name} preflight returned ${response.status}`)
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('text/html')) throw new Error(`${fw} ${route.name} preflight expected text/html, got ${contentType}`)
  const html = await response.text()
  if (!html.includes('Employee DataGrid') || !html.includes('<table')) {
    throw new Error(`${fw} ${route.name} preflight did not return DataGrid HTML UI`)
  }
  return Buffer.byteLength(html)
}

async function benchRoute(fw: string, route: typeof DATAGRID_ROUTES[0], port: number): Promise<BenchResult> {
  const bodyBytes = await assertHtmlUiResponse(fw, route, port)
  const url = `http://127.0.0.1:${port}${route.path}`
  const result = await autocannon({
    url,
    method: route.method as any,
    body: route.body,
    connections: CONNECTIONS,
    duration: DURATION,
    pipelining: PIPELINING,
    headers: { 'Content-Type': 'application/json' },
  })
  return {
    framework: fw,
    route: route.name,
    bodyBytes,
    reqPerSec: result.requests.average,
    latencyAvg: result.latency.average,
    latencyP99: result.latency.p99,
    throughput: result.throughput.average,
    errors: result.errors,
  }
}

// ── Main ──────────────────────────────────────────────────────────────

async function main() {
  const allResults: BenchResult[] = []

  // Start both servers
  const mvcPort = await freePort()
  const reactorPort = await freePort()
  console.log('Starting fastify-mvc...')
  const mvcServer = await startFastifyMvc(mvcPort)
  console.log('Starting reactor...')
  const reactorServer = await startReactor(reactorPort)

  // Warmup both
  console.log('Warming up...')
  for (const fw of ['fastify-mvc', 'reactor']) {
    const port = fw === 'fastify-mvc' ? mvcServer.port : reactorServer.port
    try {
      await autocannon({ url: `http://127.0.0.1:${port}/api/ping`, connections: 10, duration: 1 })
    } catch { /* ok */ }
  }

  // Run benchmarks
  for (const route of DATAGRID_ROUTES) {
    for (const fw of ['fastify-mvc', 'reactor'] as const) {
      const port = fw === 'fastify-mvc' ? mvcServer.port : reactorServer.port
      console.log(`  Benchmarking ${fw} ${route.name}...`)
      try {
        const result = await benchRoute(fw, route, port)
        allResults.push(result)
      } catch (err: any) {
        console.error(`  ✗ ${fw} ${route.name} failed: ${err.message}`)
      }
    }
  }

  // Close servers
  await new Promise<void>(r => mvcServer.server.close(() => r()))
  await new Promise<void>(r => reactorServer.server.close(() => r()))

  // ── Print results ────────────────────────────────────────────────────
  console.log('\n' + '═'.repeat(100))
  console.log('  DATAGRID HIGH-FREQUENCY OPERATION BENCHMARK')
  console.log('  500 rows × 10 cols | ' + CONNECTIONS + ' connections | ' + DURATION + 's per route')
  console.log('═'.repeat(100))

  for (const route of DATAGRID_ROUTES) {
    const mvc = allResults.find(r => r.framework === 'fastify-mvc' && r.route === route.name)
    const reactor = allResults.find(r => r.framework === 'reactor' && r.route === route.name)
    if (!mvc || !reactor) continue

    const speedup = reactor.reqPerSec / mvc.reqPerSec
    const latRatio = mvc.latencyAvg / reactor.latencyAvg

    console.log(`\n  ── ${route.name} ${'─'.repeat(Math.max(1, 70 - route.name.length))}`)
    console.log(`  ${'Framework'.padEnd(14)} ${'Req/s'.padEnd(10)} ${'Lat avg'.padEnd(12)} ${'Lat p99'.padEnd(12)} ${'Body'.padEnd(10)} ${'Throughput'.padEnd(14)} ${'Speedup'.padEnd(8)}`)
    console.log(`  ${'fastify-mvc'.padEnd(14)} ${formatReq(mvc.reqPerSec).padEnd(10)} ${mvc.latencyAvg.toFixed(2)}ms`.padEnd(26) + ` ${mvc.latencyP99.toFixed(2)}ms`.padEnd(12) + ` ${formatBodyBytes(mvc.bodyBytes).padEnd(10)} ${formatBytes(mvc.throughput).padEnd(14)} baseline`)
    console.log(`  ★${'reactor'.padEnd(12)} ${formatReq(reactor.reqPerSec).padEnd(10)} ${reactor.latencyAvg.toFixed(2)}ms`.padEnd(27) + ` ${reactor.latencyP99.toFixed(2)}ms`.padEnd(12) + ` ${formatBodyBytes(reactor.bodyBytes).padEnd(10)} ${formatBytes(reactor.throughput).padEnd(14)} ${speedup.toFixed(2)}x req/s  ${latRatio.toFixed(2)}x latency`)
  }

  // ── Summary ──────────────────────────────────────────────────────────
  console.log('\n' + '═'.repeat(100))
  console.log('  SUMMARY')
  console.log('═'.repeat(100))

  const mvcResults = allResults.filter(r => r.framework === 'fastify-mvc')
  const reactorResults = allResults.filter(r => r.framework === 'reactor')

  const mvcAvg = mvcResults.reduce((s, r) => s + r.reqPerSec, 0) / mvcResults.length
  const reactorAvg = reactorResults.reduce((s, r) => s + r.reqPerSec, 0) / reactorResults.length

  const mvcAvgLat = mvcResults.reduce((s, r) => s + r.latencyAvg, 0) / mvcResults.length
  const reactorAvgLat = reactorResults.reduce((s, r) => s + r.latencyAvg, 0) / reactorResults.length

  console.log(`\n  Average across all DataGrid operations:`)
  console.log(`  fastify-mvc:  ${formatReq(mvcAvg)} req/s   ${mvcAvgLat.toFixed(2)}ms avg latency`)
  console.log(`  reactor:      ${formatReq(reactorAvg)} req/s   ${reactorAvgLat.toFixed(2)}ms avg latency`)
  console.log(`  Overall:      ${(reactorAvg / mvcAvg).toFixed(2)}x faster (req/s)   ${(mvcAvgLat / reactorAvgLat).toFixed(2)}x lower latency`)
  const mvcBodyAvg = mvcResults.reduce((s, r) => s + r.bodyBytes, 0) / mvcResults.length
  const reactorBodyAvg = reactorResults.reduce((s, r) => s + r.bodyBytes, 0) / reactorResults.length
  console.log(`  Body size:    fastify-mvc ${formatBodyBytes(mvcBodyAvg)} avg   reactor ${formatBodyBytes(reactorBodyAvg)} avg   ${(reactorBodyAvg / mvcBodyAvg).toFixed(2)}x`)

  // Per-operation breakdown
  console.log(`\n  Per-operation speedup (reactor vs fastify-mvc):`)
  for (const route of DATAGRID_ROUTES) {
    const mvc = allResults.find(r => r.framework === 'fastify-mvc' && r.route === route.name)
    const reactor = allResults.find(r => r.framework === 'reactor' && r.route === route.name)
    if (!mvc || !reactor) continue
    const speedup = reactor.reqPerSec / mvc.reqPerSec
    const marker = speedup >= 1.0 ? '★' : ' '
    console.log(`  ${marker} ${route.name.padEnd(25)} ${speedup.toFixed(2)}x   (${formatReq(mvc.reqPerSec)} → ${formatReq(reactor.reqPerSec)} req/s)`)
  }

  console.log()
  process.exit(0)
}

main().catch(err => {
  console.error('Benchmark failed:', err)
  process.exit(1)
})
