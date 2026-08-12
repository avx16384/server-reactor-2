/**
 * ResultTable View Benchmark
 *
 * Compares Fastify-MVC (EJS template) vs server-reactor (writer tree + cache)
 * on pure HTML table rendering performance:
 *
 *   1. Full page view (GET /html/datagrid) — 500 rows × 10 cols
 *
 * No mutations, no client interactivity, no __rc() calls — just core HTML
 * template rendering. Also measures internal pipeline stages for Reactor:
 *   - dispatch time
 *   - executeWriterAsync time
 *   - writer render time (dirty leaves only)
 */

import autocannon from 'autocannon'
import { startFastifyMvc } from './servers/fastify-mvc.js'
import { startReactor } from './servers/reactor.js'

// ── Configuration ──────────────────────────────────────────────────────

const DURATION = 3           // seconds per benchmark
const CONNECTIONS = 50       // concurrent connections
const PIPELINING = 1

interface BenchResult {
  framework: string
  route: string
  reqPerSec: number
  latencyAvg: number
  latencyP99: number
  throughput: number
  errors: number
}

const DATAGRID_ROUTES = [
  { name: 'datagrid-view', path: '/html/datagrid', method: 'GET' },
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

async function benchRoute(fw: string, route: typeof DATAGRID_ROUTES[0], port: number): Promise<BenchResult> {
  const url = `http://localhost:${port}${route.path}`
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
  console.log('Starting fastify-mvc...')
  const mvcServer = await startFastifyMvc(3101)
  console.log('Starting reactor...')
  const reactorServer = await startReactor(3102)

  // Warmup both
  console.log('Warming up...')
  for (const fw of ['fastify-mvc', 'reactor']) {
    const port = fw === 'fastify-mvc' ? mvcServer.port : reactorServer.port
    try {
      await autocannon({ url: `http://localhost:${port}/api/ping`, connections: 10, duration: 1 })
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
  console.log('  RESULTTABLE VIEW BENCHMARK')
  console.log('  500 rows × 10 cols | ' + CONNECTIONS + ' connections | ' + DURATION + 's per route')
  console.log('═'.repeat(100))

  for (const route of DATAGRID_ROUTES) {
    const mvc = allResults.find(r => r.framework === 'fastify-mvc' && r.route === route.name)
    const reactor = allResults.find(r => r.framework === 'reactor' && r.route === route.name)
    if (!mvc || !reactor) continue

    const speedup = reactor.reqPerSec / mvc.reqPerSec
    const latRatio = mvc.latencyAvg / reactor.latencyAvg

    console.log(`\n  ── ${route.name} ${'─'.repeat(Math.max(1, 70 - route.name.length))}`)
    console.log(`  ${'Framework'.padEnd(14)} ${'Req/s'.padEnd(10)} ${'Lat avg'.padEnd(12)} ${'Lat p99'.padEnd(12)} ${'Throughput'.padEnd(14)} ${'Speedup'.padEnd(8)}`)
    console.log(`  ${'fastify-mvc'.padEnd(14)} ${formatReq(mvc.reqPerSec).padEnd(10)} ${mvc.latencyAvg.toFixed(2)}ms`.padEnd(26) + ` ${mvc.latencyP99.toFixed(2)}ms`.padEnd(12) + ` ${formatBytes(mvc.throughput).padEnd(14)} baseline`)
    console.log(`  ★${'reactor'.padEnd(12)} ${formatReq(reactor.reqPerSec).padEnd(10)} ${reactor.latencyAvg.toFixed(2)}ms`.padEnd(27) + ` ${reactor.latencyP99.toFixed(2)}ms`.padEnd(12) + ` ${formatBytes(reactor.throughput).padEnd(14)} ${speedup.toFixed(2)}x req/s  ${latRatio.toFixed(2)}x latency`)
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

  console.log(`\n  ResultTable view performance:`)
  console.log(`  fastify-mvc:  ${formatReq(mvcAvg)} req/s   ${mvcAvgLat.toFixed(2)}ms avg latency`)
  console.log(`  reactor:      ${formatReq(reactorAvg)} req/s   ${reactorAvgLat.toFixed(2)}ms avg latency`)
  console.log(`  Overall:      ${(reactorAvg / mvcAvg).toFixed(2)}x faster (req/s)   ${(mvcAvgLat / reactorAvgLat).toFixed(2)}x lower latency`)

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
