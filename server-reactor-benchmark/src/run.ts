/**
 * Benchmark runner — starts each server, runs autocannon, reports results.
 *
 * Usage:
 *   npx tsx src/run.ts          # run all benchmarks
 *   npx tsx src/run.ts api      # run only API benchmarks
 *   npx tsx src/run.ts html     # run only HTML benchmarks
 */

import autocannon from 'autocannon'
import { startExpress } from './servers/express.js'
import { startFastify } from './servers/fastify.js'
import { startReactor } from './servers/reactor.js'
import { startReactorCustom } from './servers/reactor-custom.js'
import { startNunjucks } from './servers/nunjucks.js'
import { startFastifyEJS } from './servers/fastify-ejs.js'
import { startFastifyMvc } from './servers/fastify-mvc.js'

// ── Configuration ──────────────────────────────────────────────────────

const DURATION = 1           // seconds per benchmark
const CONNECTIONS = 50       // concurrent connections
const PIPELINING = 1         // pipelining factor

type Framework = 'express' | 'fastify' | 'reactor' | 'reactor-custom' | 'nunjucks' | 'fastify-ejs' | 'fastify-mvc'

interface BenchRoute {
  name: string
  path: string
  method: 'GET' | 'POST'
  body?: string
  category: 'api' | 'html' | 'complex' | 'mixed' | 'datagrid-mutation' | 'datagrid-mixed' | 'island' | 'hooks'
}

const ROUTES: BenchRoute[] = [
  // API benchmarks
  { name: 'ping', path: '/api/ping', method: 'GET', category: 'api' },
  { name: 'users-list', path: '/api/users', method: 'GET', category: 'api' },
  { name: 'users-filter', path: '/api/users?active=true&role=admin', method: 'GET', category: 'api' },
  { name: 'user-by-id', path: '/api/users/42', method: 'GET', category: 'api' },
  { name: 'echo', path: '/api/echo', method: 'POST', body: JSON.stringify({ hello: 'world' }), category: 'api' },
  { name: 'compute', path: '/api/compute?n=1000', method: 'GET', category: 'api' },
  // HTML benchmarks
  { name: 'html-user-list', path: '/html/users', method: 'GET', category: 'html' },
  { name: 'html-user-detail', path: '/html/users/42', method: 'GET', category: 'html' },
  // Complex dashboard benchmarks — useState + useMemo + $static + memo
  { name: 'html-dashboard', path: '/html/dashboard', method: 'GET', category: 'complex' },
  { name: 'html-dashboard-filter', path: '/html/dashboard?status=shipped', method: 'GET', category: 'complex' },
  // Edge boundary benchmarks — EdgeWriter + useState + $static
  { name: 'html-dashboard-edge', path: '/html/dashboard-edge', method: 'GET', category: 'complex' },
  // Provider + Autowire benchmarks
  { name: 'html-dashboard-themed', path: '/html/dashboard-themed', method: 'GET', category: 'complex' },
  // Stateful API benchmarks — useState mutation across requests
  { name: 'create-order', path: '/api/orders', method: 'POST', body: JSON.stringify({ productId: 1, quantity: 2 }), category: 'complex' },
  { name: 'update-product', path: '/api/products', method: 'POST', body: JSON.stringify({ price: 19.99, stock: 50 }), category: 'complex' },
  // DataGrid — complex HTML (500 rows × 10 cols) + mutations
  { name: 'html-datagrid', path: '/html/datagrid', method: 'GET', category: 'complex' },
  { name: 'html-datagrid-touch', path: '/html/datagrid/touch', method: 'POST', body: JSON.stringify({ touch: true }), category: 'complex' },
  { name: 'html-datagrid-add-row', path: '/html/datagrid/add-row', method: 'POST', body: JSON.stringify({}), category: 'datagrid-mutation' },
  { name: 'html-datagrid-remove-row', path: '/html/datagrid/remove-row', method: 'POST', body: JSON.stringify({}), category: 'datagrid-mutation' },
  { name: 'html-datagrid-change-cell', path: '/html/datagrid/change-cell', method: 'POST', body: JSON.stringify({}), category: 'datagrid-mutation' },
  { name: 'html-datagrid-reorder-rows', path: '/html/datagrid/reorder-rows', method: 'POST', body: JSON.stringify({}), category: 'datagrid-mutation' },
  { name: 'html-datagrid-reorder-cols', path: '/html/datagrid/reorder-cols', method: 'POST', body: JSON.stringify({}), category: 'datagrid-mutation' },
  // DataGrid mixed — interleaved full render + mutations (tests 2-level cache + binary split patch)
  { name: 'datagrid-mix-view', path: '/html/datagrid', method: 'GET', category: 'datagrid-mixed' },
  { name: 'datagrid-mix-touch', path: '/html/datagrid/touch', method: 'POST', body: JSON.stringify({ touch: true }), category: 'datagrid-mixed' },
  { name: 'datagrid-mix-change', path: '/html/datagrid/change-cell', method: 'POST', body: JSON.stringify({}), category: 'datagrid-mixed' },
  { name: 'datagrid-mix-reorder-rows', path: '/html/datagrid/reorder-rows', method: 'POST', body: JSON.stringify({}), category: 'datagrid-mixed' },
  { name: 'datagrid-mix-reorder-cols', path: '/html/datagrid/reorder-cols', method: 'POST', body: JSON.stringify({}), category: 'datagrid-mixed' },
  // Island / Partial Refresh — dynamic dispatch benchmarks
  { name: 'island-dashboard', path: '/html/island-dashboard', method: 'GET', category: 'island' },
  { name: 'shadow-island-dashboard', path: '/html/shadow-island-dashboard', method: 'GET', category: 'island' },
  { name: 'partial-dashboard', path: '/html/partial-dashboard', method: 'GET', category: 'island' },
  { name: 'island-hoc-dashboard', path: '/html/island-hoc-dashboard', method: 'GET', category: 'island' },
  // Hooks — useOnce, useEventHandler benchmarks
  { name: 'useonce', path: '/html/useonce', method: 'GET', category: 'hooks' },
  { name: 'event-handler', path: '/html/event-handler', method: 'GET', category: 'hooks' },
]

// ── Mixed-route pool for realistic random-access benchmarks ────────────

// Generate many unique routes to simulate real-world traffic diversity
// This tests routing performance, cache behavior under route thrashing,
// and framework overhead when different endpoints are hit randomly.

const MIXED_ROUTE_POOL: BenchRoute[] = [
  // API routes (lightweight, high-freq)
  { name: 'mixed-api-ping', path: '/api/ping', method: 'GET', category: 'mixed' },
  { name: 'mixed-api-users', path: '/api/users', method: 'GET', category: 'mixed' },
  { name: 'mixed-api-users-active', path: '/api/users?active=true', method: 'GET', category: 'mixed' },
  { name: 'mixed-api-users-role', path: '/api/users?role=admin', method: 'GET', category: 'mixed' },
  { name: 'mixed-api-compute', path: '/api/compute?n=500', method: 'GET', category: 'mixed' },
  // Per-user API routes (50 unique paths — tests parametric routing at scale)
  ...Array.from({ length: 50 }, (_, i) => ({
    name: `mixed-api-user-${i + 1}`,
    path: `/api/users/${i + 1}`,
    method: 'GET' as const,
    category: 'mixed' as const,
  })),
  // HTML routes (medium weight)
  { name: 'mixed-html-users', path: '/html/users', method: 'GET', category: 'mixed' },
  ...Array.from({ length: 20 }, (_, i) => ({
    name: `mixed-html-user-${i + 1}`,
    path: `/html/users/${i + 1}`,
    method: 'GET' as const,
    category: 'mixed' as const,
  })),
  // Dashboard routes (heavy, complex rendering)
  { name: 'mixed-dashboard', path: '/html/dashboard', method: 'GET', category: 'mixed' },
  { name: 'mixed-dashboard-shipped', path: '/html/dashboard?status=shipped', method: 'GET', category: 'mixed' },
  { name: 'mixed-dashboard-pending', path: '/html/dashboard?status=pending', method: 'GET', category: 'mixed' },
  { name: 'mixed-dashboard-edge', path: '/html/dashboard-edge', method: 'GET', category: 'mixed' },
  { name: 'mixed-dashboard-themed', path: '/html/dashboard-themed', method: 'GET', category: 'mixed' },
  // POST routes (stateful mutations)
  { name: 'mixed-create-order', path: '/api/orders', method: 'POST', body: JSON.stringify({ productId: 1, quantity: 2 }), category: 'mixed' },
  { name: 'mixed-update-product', path: '/api/products', method: 'POST', body: JSON.stringify({ price: 19.99, stock: 50 }), category: 'mixed' },
  // Island / Partial Refresh routes
  { name: 'mixed-island-dashboard', path: '/html/island-dashboard', method: 'GET', category: 'mixed' },
  { name: 'mixed-shadow-island-dashboard', path: '/html/shadow-island-dashboard', method: 'GET', category: 'mixed' },
  { name: 'mixed-partial-dashboard', path: '/html/partial-dashboard', method: 'GET', category: 'mixed' },
  { name: 'mixed-island-hoc-dashboard', path: '/html/island-hoc-dashboard', method: 'GET', category: 'mixed' },
  { name: 'mixed-useonce', path: '/html/useonce', method: 'GET', category: 'mixed' },
  { name: 'mixed-event-handler', path: '/html/event-handler', method: 'GET', category: 'mixed' },
]

// ── Result types ───────────────────────────────────────────────────────

interface BenchResult {
  framework: Framework
  route: string
  category: string
  requestsPerSec: number
  latencyAvg: number
  latencyP99: number
  throughputBytes: number
  errors: number
  timeouts: number
}

// ── Server lifecycle ───────────────────────────────────────────────────

type ServerHandle = { server: any; port: number; close: () => Promise<void> }

async function startServer(fw: Framework): Promise<ServerHandle> {
  const basePort = { express: 3001, fastify: 3002, reactor: 3003, 'reactor-custom': 3005, nunjucks: 3004, 'fastify-ejs': 3006, 'fastify-mvc': 3007 }[fw]
  const port = basePort + Math.floor(Math.random() * 100) // avoid port conflicts

  let handle: any
  switch (fw) {
    case 'express': handle = await startExpress(port); break
    case 'fastify': handle = await startFastify(port); break
    case 'reactor': handle = await startReactor(port); break
    case 'reactor-custom': handle = await startReactorCustom(port); break
    case 'nunjucks': handle = await startNunjucks(port); break
    case 'fastify-ejs': handle = await startFastifyEJS(port); break
    case 'fastify-mvc': handle = await startFastifyMvc(port); break
  }

  return {
    server: handle.server,
    port: handle.port,
    close: () => new Promise<void>((resolve, reject) => {
      if (fw === 'fastify' || fw === 'fastify-ejs' || fw === 'fastify-mvc') {
        // Fastify has its own close
        handle.app ? handle.app.close().then(() => resolve()).catch(() => resolve())
          : handle.server.close ? handle.server.close(() => resolve()) : resolve()
      } else {
        handle.server.close ? handle.server.close(() => resolve()) : resolve()
      }
    }),
  }
}

// ── Run single benchmark ───────────────────────────────────────────────

async function runBench(
  fw: Framework,
  route: BenchRoute,
  port: number,
): Promise<BenchResult> {
  const url = `http://localhost:${port}${route.path}`

  const result = await autocannon({
    url,
    method: route.method,
    body: route.body,
    connections: CONNECTIONS,
    duration: DURATION,
    pipelining: PIPELINING,
    headers: { 'Content-Type': 'application/json' },
  })

  return {
    framework: fw,
    route: route.name,
    category: route.category,
    requestsPerSec: result.requests.average,
    latencyAvg: result.latency.average,
    latencyP99: result.latency.p99,
    throughputBytes: result.throughput.average,
    errors: result.errors,
    timeouts: result.timeouts,
  }
}

// ── Run mixed-route benchmark (random access across many routes) ────────

async function runMixedBench(
  fw: Framework,
  port: number,
  duration: number,
): Promise<BenchResult> {
  const baseUrl = `http://localhost:${port}`

  // Build autocannon requests array from the mixed route pool
  // Each request randomly picks a route — autocannon cycles through them
  const requests = MIXED_ROUTE_POOL.map(r => ({
    method: r.method,
    path: r.path,
    body: r.body,
    headers: { 'Content-Type': 'application/json' },
  }))

  const result = await autocannon({
    url: baseUrl,
    connections: CONNECTIONS,
    duration,
    pipelining: PIPELINING,
    requests,
  })

  return {
    framework: fw,
    route: `mixed-${MIXED_ROUTE_POOL.length}-routes`,
    category: 'mixed',
    requestsPerSec: result.requests.average,
    latencyAvg: result.latency.average,
    latencyP99: result.latency.p99,
    throughputBytes: result.throughput.average,
    errors: result.errors,
    timeouts: result.timeouts,
  }
}

// ── Formatting ─────────────────────────────────────────────────────────

function formatNumber(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M'
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K'
  return n.toFixed(1)
}

function formatBytes(n: number): string {
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB/s'
  if (n >= 1024) return (n / 1024).toFixed(1) + ' KB/s'
  return n.toFixed(0) + ' B/s'
}

function printResults(results: BenchResult[], category: string) {
  const filtered = results.filter(r => r.category === category)
  if (filtered.length === 0) return

  const frameworks: Framework[] = ['express', 'fastify', 'reactor', 'reactor-custom', 'nunjucks', 'fastify-ejs', 'fastify-mvc']

  console.log(`\n${'═'.repeat(90)}`)
  console.log(`  ${category.toUpperCase()} BENCHMARKS  (${DURATION}s × ${CONNECTIONS} connections)`)
  console.log(`${'═'.repeat(90)}`)

  for (const route of [...new Set(filtered.map(r => r.route))]) {
    console.log(`\n  ── ${route} ${'─'.repeat(Math.max(1, 70 - route.length))}`)
    console.log(`  ${'Framework'.padEnd(12)} ${'Req/s'.padEnd(12)} ${'Latency avg'.padEnd(14)} ${'Latency p99'.padEnd(14)} ${'Throughput'.padEnd(14)} ${'Errors'.padEnd(8)}`)

    const routeResults = filtered.filter(r => r.route === route)
    // Find best req/s
    let bestReq = 0
    for (const r of routeResults) {
      if (r.requestsPerSec > bestReq) bestReq = r.requestsPerSec
    }

    for (const fw of frameworks) {
      const r = routeResults.find(x => x.framework === fw)
      if (!r) continue

      const isBest = r.requestsPerSec === bestReq
      const marker = isBest ? ' ★' : '  '
      console.log(
        `${marker}${fw.padEnd(10)} ` +
        `${formatNumber(r.requestsPerSec).padEnd(12)} ` +
        `${r.latencyAvg.toFixed(2)}ms`.padEnd(14) + ' ' +
        `${r.latencyP99.toFixed(2)}ms`.padEnd(14) + ' ' +
        `${formatBytes(r.throughputBytes).padEnd(14)} ` +
        `${r.errors}`
      )
    }
  }
}

function printSummary(results: BenchResult[]) {
  const frameworks: Framework[] = ['express', 'fastify', 'reactor', 'reactor-custom', 'nunjucks', 'fastify-ejs', 'fastify-mvc']

  console.log(`\n${'═'.repeat(90)}`)
  console.log('  SUMMARY — Average requests/sec across all routes')
  console.log(`${'═'.repeat(90)}`)

  for (const fw of frameworks) {
    const fwResults = results.filter(r => r.framework === fw)
    if (fwResults.length === 0) continue

    const avgReq = fwResults.reduce((s, r) => s + r.requestsPerSec, 0) / fwResults.length
    const avgLat = fwResults.reduce((s, r) => s + r.latencyAvg, 0) / fwResults.length
    const totalErrors = fwResults.reduce((s, r) => s + r.errors, 0)

    console.log(`  ${fw.padEnd(12)} avg ${formatNumber(avgReq).padEnd(10)} req/s   avg ${avgLat.toFixed(2)}ms latency   ${totalErrors} errors`)
  }

  // Relative comparison (express = 1.0x baseline)
  const expressResults = results.filter(r => r.framework === 'express')
  const fastifyResults = results.filter(r => r.framework === 'fastify')
  const reactorResults = results.filter(r => r.framework === 'reactor')
  const reactorCustomResults = results.filter(r => r.framework === 'reactor-custom')
  const nunjucksResults = results.filter(r => r.framework === 'nunjucks')

  if (expressResults.length > 0) {
    const expressAvg = expressResults.reduce((s, r) => s + r.requestsPerSec, 0) / expressResults.length

    console.log(`\n  Relative to Express (= 1.0x):`)
    if (fastifyResults.length > 0) {
      const fAvg = fastifyResults.reduce((s, r) => s + r.requestsPerSec, 0) / fastifyResults.length
      console.log(`    Fastify:         ${(fAvg / expressAvg).toFixed(2)}x`)
    }
    if (reactorResults.length > 0) {
      const rAvg = reactorResults.reduce((s, r) => s + r.requestsPerSec, 0) / reactorResults.length
      console.log(`    Reactor:         ${(rAvg / expressAvg).toFixed(2)}x`)
    }
    if (reactorCustomResults.length > 0) {
      const rcAvg = reactorCustomResults.reduce((s, r) => s + r.requestsPerSec, 0) / reactorCustomResults.length
      console.log(`    Reactor-Custom:  ${(rcAvg / expressAvg).toFixed(2)}x`)
    }
    if (nunjucksResults.length > 0) {
      const nAvg = nunjucksResults.reduce((s, r) => s + r.requestsPerSec, 0) / nunjucksResults.length
      console.log(`    Express+Nunjucks:${(nAvg / expressAvg).toFixed(2)}x`)
    }
  }

  console.log()
}

// ── Print mixed-route results ───────────────────────────────────────────

function printMixedResults(results: BenchResult[]) {
  const mixed = results.filter(r => r.category === 'mixed')
  if (mixed.length === 0) return

  const frameworks: Framework[] = ['express', 'fastify', 'reactor', 'reactor-custom', 'nunjucks', 'fastify-ejs', 'fastify-mvc']

  console.log(`\n${'═'.repeat(90)}`)
  console.log(`  MIXED-ROUTE BENCHMARKS  (random access across many routes)`)
  console.log(`${'═'.repeat(90)}`)

  // Find best
  let bestReq = 0
  for (const r of mixed) {
    if (r.requestsPerSec > bestReq) bestReq = r.requestsPerSec
  }

  console.log(`\n  ${'Framework'.padEnd(12)} ${'Req/s'.padEnd(12)} ${'Latency avg'.padEnd(14)} ${'Latency p99'.padEnd(14)} ${'Throughput'.padEnd(14)} ${'Errors'.padEnd(8)}`)
  for (const fw of frameworks) {
    const r = mixed.find(x => x.framework === fw)
    if (!r) continue
    const isBest = r.requestsPerSec === bestReq
    const marker = isBest ? ' ★' : '  '
    console.log(
      `${marker}${fw.padEnd(10)} ` +
      `${formatNumber(r.requestsPerSec).padEnd(12)} ` +
      `${r.latencyAvg.toFixed(2)}ms`.padEnd(14) + ' ' +
      `${r.latencyP99.toFixed(2)}ms`.padEnd(14) + ' ' +
      `${formatBytes(r.throughputBytes).padEnd(14)} ` +
      `${r.errors}`
    )
  }

  // Relative comparison
  const expressR = mixed.find(r => r.framework === 'express')
  if (expressR) {
    console.log(`\n  Relative to Express (= 1.0x):`)
    for (const fw of frameworks) {
      if (fw === 'express') continue
      const r = mixed.find(x => x.framework === fw)
      if (!r) continue
      console.log(`    ${fw.padEnd(16)}${(r.requestsPerSec / expressR.requestsPerSec).toFixed(2)}x`)
    }
  }
}

// ── Main ───────────────────────────────────────────────────────────────

// Hard timeout — kill process if it takes too long
const fwArg = process.argv[3]
const TIMEOUT_MS = fwArg === 'all' ? 180_000 : 30_000
const hardTimeout = setTimeout(() => {
  console.error(`\n⏱ Benchmark timed out after ${TIMEOUT_MS / 1000}s — forcing exit`)
  process.exit(1)
}, TIMEOUT_MS)
hardTimeout.unref()

async function main() {
  const rawFilter = process.argv[2]
  const filter = (rawFilter === 'all' ? undefined : rawFilter) as 'api' | 'html' | 'complex' | 'mixed' | 'datagrid-mutation' | 'datagrid-mixed' | undefined
  const frameworks: Framework[] = fwArg === 'all'
    ? ['express', 'fastify', 'reactor', 'reactor-custom', 'nunjucks', 'fastify-ejs', 'fastify-mvc']
    : ['reactor']

  const allResults: BenchResult[] = []
  const MIXED_DURATION = 3  // longer duration for mixed-route to get stable results

  for (const fw of frameworks) {
    console.log(`\n🔧 Starting ${fw}...`)
    const server = await startServer(fw)

    // Warmup
    console.log(`  Warming up ${fw}...`)
    try {
      await autocannon({
        url: `http://localhost:${server.port}/api/ping`,
        connections: 10,
        duration: 1,
        pipelining: 1,
      })
    } catch { /* warmup may fail, that's ok */ }

    // Per-route benchmarks
    if (filter !== 'mixed') {
      const routes = ROUTES.filter(r => !filter || r.category === filter)

      for (const route of routes) {
        console.log(`  Benchmarking ${fw} ${route.name}...`)
        try {
          const result = await runBench(fw, route, server.port)
          allResults.push(result)
        } catch (err: any) {
          console.error(`  ✗ ${fw} ${route.name} failed: ${err.message}`)
        }
      }
    }

    // Mixed-route random access benchmark
    if (!filter || filter === 'mixed') {
      console.log(`  Benchmarking ${fw} mixed-route (${MIXED_ROUTE_POOL.length} routes, ${MIXED_DURATION}s)...`)
      try {
        const result = await runMixedBench(fw, server.port, MIXED_DURATION)
        allResults.push(result)
      } catch (err: any) {
        console.error(`  ✗ ${fw} mixed-route failed: ${err.message}`)
      }
    }

    console.log(`  Stopping ${fw}...`)
    await server.close()
  }

  // Print results
  if (!filter || filter === 'api') printResults(allResults, 'api')
  if (!filter || filter === 'html') printResults(allResults, 'html')
  if (!filter || filter === 'complex') printResults(allResults, 'complex')
  if (!filter || filter === 'datagrid-mutation') printResults(allResults, 'datagrid-mutation')
  if (!filter || filter === 'datagrid-mixed') printResults(allResults, 'datagrid-mixed')
  if (!filter || filter === 'mixed') printMixedResults(allResults)
  printSummary(allResults)

  // Clear hard timeout — we finished successfully
  clearTimeout(hardTimeout)
  // Force exit — server close may hang due to keep-alive connections
  process.exit(0)
}

main().catch(err => {
  console.error('Benchmark failed:', err)
  clearTimeout(hardTimeout)
  process.exit(1)
})
