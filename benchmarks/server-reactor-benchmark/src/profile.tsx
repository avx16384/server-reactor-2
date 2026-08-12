/**
 * Pipeline profiler — measures time spent in each stage of the reactor dispatch pipeline.
 *
 * Stages:
 *   1. Event matching (sym lookup)
 *   2. Hook context setup
 *   3. Component execution (JSX tree construction)
 *   4. Writer resolution (resolveWriter / tryResolveSync / resolveNode)
 *   5. Cache/reconcile (_finishDispatch: reconcileWriter + buildMergedCache / rebuildDirtyCache)
 *   6. Execution (executeWriterAsync / writeHtmlTo)
 *   7. HTTP response
 *
 * Also compares:
 *   - Standard reactor (dispatch)
 *   - Sync reactor (dispatchSync)
 *   - Direct writer mode ({ mode: 'direct' })
 *   - Custom server mode (raw http + dispatchSync, no stdlib overhead)
 */

import http from 'http'
import {
  createReactorCenter, useRequest, useState, useMemo, $static, StaticWriter,
  EdgeWriter, memo, executeWriterAsync, executeToString,
  RenderMode,
  type WriterNode,
} from 'server-reactor'
import { Json, HtmlPage } from 'server-reactor-stdlib'
import { USERS, PRODUCTS, ORDERS, METRICS } from './shared.js'

// ── Profiling helpers ───────────────────────────────────────────────────

const N = 10000 // iterations per test

function timeNs(fn: () => void): number {
  const start = process.hrtime.bigint()
  fn()
  return Number(process.hrtime.bigint() - start)
}

async function timeNsAsync(fn: () => Promise<void>): Promise<number> {
  const start = process.hrtime.bigint()
  await fn()
  return Number(process.hrtime.bigint() - start)
}

function formatNs(ns: number): string {
  if (ns >= 1_000_000) return (ns / 1_000_000).toFixed(2) + 'ms'
  if (ns >= 1_000) return (ns / 1_000).toFixed(1) + 'µs'
  return ns.toFixed(0) + 'ns'
}

function printStage(name: string, totalNs: number, perCallNs: number) {
  const pct = (perCallNs / totalNs * 100).toFixed(1)
  console.log(`  ${name.padEnd(35)} ${formatNs(perCallNs).padStart(10)}/call  (${pct}%)`)
}

// ── Test components ─────────────────────────────────────────────────────

function ApiPing(): WriterNode {
  return <Json data={{ pong: true }} />
}

function ApiUsers(): WriterNode {
  const req = useRequest()
  const { active, role } = req.query
  let result = USERS
  if (active === 'true') result = result.filter(u => u.active)
  if (role) result = result.filter(u => u.role === role)
  return <Json data={{ users: result, total: result.length }} />
}

function DirectApi(): WriterNode {
  const ctx = useRequest()
  if (ctx.path === '/api/ping') return <Json data={{ pong: true }} />
  if (ctx.path === '/api/users') {
    const users = USERS.filter(u => ctx.query.active !== 'true' || u.active)
    return <Json data={{ users, total: users.length }} />
  }
  if (ctx.path.startsWith('/api/users/')) {
    const id = Number(ctx.path.split('/').pop())
    const user = USERS.find(u => u.id === id)
    return <Json data={user || { error: 'Not found' }} />
  }
  if (ctx.path === '/api/compute') {
    const n = Number(ctx.query.n) || 100
    let sum = 0; for (let i = 0; i < n; i++) sum += i
    return <Json data={{ n, sum }} />
  }
  return <Json data={{ error: 'Not found' }} />
}

function DashboardPage(): WriterNode {
  const [views, setViews] = useState(0)
  setViews(views + 1)

  const filteredOrders = useMemo(() => ORDERS.slice(0, 50), [views])
  const orderRows = new StaticWriter(
    filteredOrders.map(o =>
      `<tr><td>#${o.id}</td><td>User ${o.userId}</td><td>$${o.total.toFixed(2)}</td><td>${o.status}</td></tr>`
    ).join('')
  )

  return (
    <HtmlPage title="Dashboard">
      <h1>Dashboard (views: {views})</h1>
      <table>{orderRows}</table>
    </HtmlPage>
  )
}

// ── Event factory ───────────────────────────────────────────────────────

function makeEvent(path: string, method = 'GET', query: Record<string, string> = {}) {
  const params: Record<string, string> = {}
  const pathMatch = path.match(/\/(\d+)$/)
  if (pathMatch) params.id = pathMatch[1]
  return {
    type: 'request:http',
    timestamp: Date.now(),
    source: 'bench',
    data: { method, url: path, path, query, params, headers: { 'content-type': 'application/json' } },
  }
}

// ── Profile: Stage breakdown ────────────────────────────────────────────

async function profilePipeline() {
  console.log('\n' + '═'.repeat(80))
  console.log('  PIPELINE STAGE PROFILING  (per-call, nanosecond precision)')
  console.log('═'.repeat(80))

  // --- API Ping (simplest route) ---
  {
    const center = createReactorCenter('profile-ping')
    center.register(['request:http'], ApiPing)
    const event = makeEvent('/api/ping')

    // Warmup
    for (let i = 0; i < 100; i++) { center.dispatch(event) }

    // Stage 1+2+3+4+5: Full dispatch
    const dispatchTimes: number[] = []
    for (let i = 0; i < N; i++) {
      dispatchTimes.push(timeNs(() => { center.dispatch(event) }))
    }
    const avgDispatch = dispatchTimes.reduce((a, b) => a + b, 0) / N

    // Stage 6: executeWriterAsync
    const [writer] = center.dispatch(event) as WriterNode[]
    const execTimes: number[] = []
    for (let i = 0; i < N; i++) {
      execTimes.push(timeNs(() => { executeToString(writer) }))
    }
    const avgExec = execTimes.reduce((a, b) => a + b, 0) / N

    const totalPerCall = avgDispatch + avgExec

    console.log(`\n  ── API /ping (simplest JSON route) ── N=${N}`)
    printStage('dispatch (match+exec+resolve+cache)', totalPerCall, avgDispatch)
    printStage('executeToString (render)', totalPerCall, avgExec)
    console.log(`  ${'TOTAL'.padEnd(35)} ${formatNs(totalPerCall).padStart(10)}/call`)
  }

  // --- API Users (filtering + JSON) ---
  {
    const center = createReactorCenter('profile-users')
    center.register(['request:http'], ApiUsers)
    const event = makeEvent('/api/users', 'GET', { active: 'true' })

    for (let i = 0; i < 100; i++) { center.dispatch(event) }

    const dispatchTimes: number[] = []
    for (let i = 0; i < N; i++) {
      dispatchTimes.push(timeNs(() => { center.dispatch(event) }))
    }
    const avgDispatch = dispatchTimes.reduce((a, b) => a + b, 0) / N

    const [writer] = center.dispatch(event) as WriterNode[]
    const execTimes: number[] = []
    for (let i = 0; i < N; i++) {
      execTimes.push(timeNs(() => { executeToString(writer) }))
    }
    const avgExec = execTimes.reduce((a, b) => a + b, 0) / N

    const totalPerCall = avgDispatch + avgExec

    console.log(`\n  ── API /users?active=true (filtering + JSON) ── N=${N}`)
    printStage('dispatch (match+exec+resolve+cache)', totalPerCall, avgDispatch)
    printStage('executeToString (render)', totalPerCall, avgExec)
    console.log(`  ${'TOTAL'.padEnd(35)} ${formatNs(totalPerCall).padStart(10)}/call`)
  }

  // --- Dashboard (useState + useMemo + StaticWriter) ---
  {
    const center = createReactorCenter('profile-dash')
    center.register(['request:http'], DashboardPage)
    const event = makeEvent('/html/dashboard')

    for (let i = 0; i < 100; i++) { center.dispatch(event) }

    const dispatchTimes: number[] = []
    for (let i = 0; i < N; i++) {
      dispatchTimes.push(timeNs(() => { center.dispatch(event) }))
    }
    const avgDispatch = dispatchTimes.reduce((a, b) => a + b, 0) / N

    const [writer] = center.dispatch(event) as WriterNode[]
    const execTimes: number[] = []
    for (let i = 0; i < N; i++) {
      execTimes.push(timeNs(() => { executeToString(writer) }))
    }
    const avgExec = execTimes.reduce((a, b) => a + b, 0) / N

    const totalPerCall = avgDispatch + avgExec

    console.log(`\n  ── HTML /dashboard (useState + useMemo + $static) ── N=${N}`)
    printStage('dispatch (match+exec+resolve+cache)', totalPerCall, avgDispatch)
    printStage('executeToString (render)', totalPerCall, avgExec)
    console.log(`  ${'TOTAL'.padEnd(35)} ${formatNs(totalPerCall).padStart(10)}/call`)
  }
}

// ── Profile: Mode comparison ────────────────────────────────────────────

async function profileModes() {
  console.log('\n' + '═'.repeat(80))
  console.log("  MODE COMPARISON  (dispatch vs dispatchSync vs mode: 'direct')")
  console.log('═'.repeat(80))

  const event = makeEvent('/api/ping')
  const N2 = 10000

  // 1. Standard dispatch (async path)
  {
    const center = createReactorCenter('mode-async')
    center.register(['request:http'], ApiPing)
    for (let i = 0; i < 100; i++) { center.dispatch(event) }

    const times: number[] = []
    for (let i = 0; i < N2; i++) {
      times.push(timeNs(() => { center.dispatch(event) }))
    }
    const avg = times.reduce((a, b) => a + b, 0) / N2
    console.log(`\n  dispatch (async path):           ${formatNs(avg).padStart(10)}/call`)
  }

  // 2. dispatchSync (sync fast path)
  {
    const center = createReactorCenter('mode-sync')
    center.registerSync(['request:http'], ApiPing)
    for (let i = 0; i < 100; i++) { center.dispatchSync(event) }

    const times: number[] = []
    for (let i = 0; i < N2; i++) {
      times.push(timeNs(() => { center.dispatchSync(event) }))
    }
    const avg = times.reduce((a, b) => a + b, 0) / N2
    console.log(`  dispatchSync (sync fast path):    ${formatNs(avg).padStart(10)}/call`)
  }

  // 3. registerSync + mode direct (full writer runtime, no patch/cache)
  {
    const center = createReactorCenter('mode-direct')
    center.registerSync(['request:http'], ApiPing, { mode: 'direct' })
    for (let i = 0; i < 100; i++) { center.dispatchSync(event) }

    const times: number[] = []
    for (let i = 0; i < N2; i++) {
      times.push(timeNs(() => { center.dispatchSync(event) }))
    }
    const avg = times.reduce((a, b) => a + b, 0) / N2
    console.log(`  mode:direct + dispatchSync:      ${formatNs(avg).padStart(10)}/call`)
  }

  // 4. RenderMode.Direct (skip cache)
  {
    const center = createReactorCenter('mode-directrender')
    center.registerSync(['request:http'], ApiPing, { renderMode: RenderMode.Direct })
    for (let i = 0; i < 100; i++) { center.dispatchSync(event) }

    const times: number[] = []
    for (let i = 0; i < N2; i++) {
      times.push(timeNs(() => { center.dispatchSync(event) }))
    }
    const avg = times.reduce((a, b) => a + b, 0) / N2
    console.log(`  dispatchSync + RenderMode.Direct:${formatNs(avg).padStart(10)}/call`)
  }
}

// ── Profile: Custom server mode ──────────────────────────────────────────

async function profileCustomServer() {
  console.log('\n' + '═'.repeat(80))
  console.log('  CUSTOM SERVER MODE  (raw http + dispatchSync, no stdlib overhead)')
  console.log('═'.repeat(80))

  // Custom server: direct-mode API routes, dispatchSync for HTML
  const center = createReactorCenter('custom-server')

  center.registerSync(['request:http'], DirectApi, { mode: 'direct' })

  const event = makeEvent('/api/ping')
  const N2 = 10000

  // Warmup
  for (let i = 0; i < 100; i++) { center.dispatchSync(event) }

  // Measure dispatchSync for direct renderer
  const times: number[] = []
  for (let i = 0; i < N2; i++) {
    times.push(timeNs(() => {
      const [w] = center.dispatchSync(event)
      // Simulate HTTP response write
      const _ = executeToString(w)
    }))
  }
  const avg = times.reduce((a, b) => a + b, 0) / N2
  console.log(`\n  mode:direct + dispatchSync + body read:    ${formatNs(avg).padStart(10)}/call`)

  // Compare with standard reactor for same route
  const stdCenter = createReactorCenter('std-server')
  stdCenter.registerSync(['request:http'], ApiPing)
  for (let i = 0; i < 100; i++) { stdCenter.dispatchSync(event) }

  const stdTimes: number[] = []
  for (let i = 0; i < N2; i++) {
    stdTimes.push(timeNs(() => {
      const [w] = stdCenter.dispatchSync(event)
      const _ = executeToString(w)
    }))
  }
  const stdAvg = stdTimes.reduce((a, b) => a + b, 0) / N2
  console.log(`  standard registerSync + dispatchSync:     ${formatNs(stdAvg).padStart(10)}/call`)
  console.log(`  speedup: ${(stdAvg / avg).toFixed(2)}x`)

  // Now run HTTP benchmark with autocannon
  const autocannon = await import('autocannon')

  // Start custom server
  const port = 3099
  const server = http.createServer((req, res) => {
    const method = req.method || 'GET'
    const url = req.url || '/'
    const [path, queryStr] = url.split('?')
    const query: Record<string, string> = {}
    if (queryStr) {
      for (const pair of queryStr.split('&')) {
        const [k, v] = pair.split('=')
        query[decodeURIComponent(k)] = decodeURIComponent(v || '')
      }
    }
    const params: Record<string, string> = {}
    const pathMatch = path.match(/\/(\d+)$/)
    if (pathMatch) params.id = pathMatch[1]

    const event = {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'bench',
      data: { method, url, path, query, params, headers: { 'content-type': 'application/json' } },
    }

    try {
      const [w] = center.dispatchSync(event)
      const body = executeToString(w)
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(body)
    } catch (err: any) {
      res.writeHead(500, { 'Content-Type': 'text/plain' })
      res.end(err.message)
    }
  })

  await new Promise<void>(resolve => server.listen(port, resolve))
  console.log(`\n  Custom server listening on :${port}`)

  // Run autocannon
  for (const route of [
    { name: '/api/ping', path: '/api/ping' },
    { name: '/api/users', path: '/api/users' },
    { name: '/api/users/42', path: '/api/users/42' },
    { name: '/api/compute?n=1000', path: '/api/compute?n=1000' },
  ]) {
    const result = await autocannon.default({
      url: `http://localhost:${port}${route.path}`,
      connections: 50,
      duration: 3,
      pipelining: 1,
    })
    console.log(`  ${route.name.padEnd(25)} ${result.requests.average.toFixed(0).padStart(8)} req/s   avg ${result.latency.average.toFixed(2)}ms   p99 ${result.latency.p99.toFixed(2)}ms`)
  }

  // Also benchmark the standard reactor server on same routes
  const stdServer = http.createServer((req, res) => {
    const method = req.method || 'GET'
    const url = req.url || '/'
    const [path, queryStr] = url.split('?')
    const query: Record<string, string> = {}
    if (queryStr) {
      for (const pair of queryStr.split('&')) {
        const [k, v] = pair.split('=')
        query[decodeURIComponent(k)] = decodeURIComponent(v || '')
      }
    }
    const params: Record<string, string> = {}
    const pathMatch = path.match(/\/(\d+)$/)
    if (pathMatch) params.id = pathMatch[1]

    const event = {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'bench',
      data: { method, url, path, query, params, headers: { 'content-type': 'application/json' } },
    }

    try {
      const [w] = stdCenter.dispatchSync(event)
      const html = executeToString(w)
      const isJson = path.startsWith('/api/')
      res.writeHead(200, { 'Content-Type': isJson ? 'application/json' : 'text/html' })
      res.end(html)
    } catch (err: any) {
      res.writeHead(500, { 'Content-Type': 'text/plain' })
      res.end(err.message)
    }
  })

  const stdPort = 3098
  await new Promise<void>(resolve => stdServer.listen(stdPort, resolve))
  console.log(`\n  Standard reactor server listening on :${stdPort}`)

  for (const route of [
    { name: '/api/ping', path: '/api/ping' },
    { name: '/api/users', path: '/api/users' },
    { name: '/api/users/42', path: '/api/users/42' },
    { name: '/api/compute?n=1000', path: '/api/compute?n=1000' },
  ]) {
    const result = await autocannon.default({
      url: `http://localhost:${stdPort}${route.path}`,
      connections: 50,
      duration: 3,
      pipelining: 1,
    })
    console.log(`  ${route.name.padEnd(25)} ${result.requests.average.toFixed(0).padStart(8)} req/s   avg ${result.latency.average.toFixed(2)}ms   p99 ${result.latency.p99.toFixed(2)}ms`)
  }

  server.close()
  stdServer.close()
}

// ── Main ────────────────────────────────────────────────────────────────

async function main() {
  await profilePipeline()
  await profileModes()
  await profileCustomServer()
  process.exit(0)
}

main().catch(err => {
  console.error('Profile failed:', err)
  process.exit(1)
})
