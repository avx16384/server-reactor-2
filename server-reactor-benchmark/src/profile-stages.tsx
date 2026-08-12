/**
 * Fine-grained dispatch pipeline profiler.
 * Instruments each sub-stage of dispatch to find the real bottleneck.
 *
 * Stages inside dispatch:
 *   1. Event sym matching (sym() + EventSymSet.has())
 *   2. Hook context setup (setCurrentContext)
 *   3. Props construction (_requestProps)
 *   4. Component execution (instance.component(props))
 *   5. Writer resolution (resolveWriter → tryResolveSync / resolveNode)
 *   6. Effect flush (flushEffects)
 *   7. Cache/reconcile (_finishDispatch: reconcileWriter + buildMergedCache)
 */

import {
  createReactorCenter, useRequest, useState, useMemo, $static, StaticWriter,
  executeToString, sym, EventSymSet, RenderMode,
  type WriterNode, type Writer, type WriterContext,
  type ReactorInstance, type HookContext, type AnyServerEvent, type RequestEvent,
  SeqWriter, HtmlEleWriter, ComponentWriter, TextWriter,
  isCacheable, buildMergedCache, reconcileWriter, rebuildDirtyCache, invalidateCache,
} from 'server-reactor'
import { Json, HtmlPage } from 'server-reactor-stdlib'
import { USERS, PRODUCTS, ORDERS, METRICS } from './shared.js'

// ── Profiling helpers ───────────────────────────────────────────────────

const N = 10000

function timeNs(fn: () => void): number {
  const start = process.hrtime.bigint()
  fn()
  return Number(process.hrtime.bigint() - start)
}

function formatNs(ns: number): string {
  if (ns >= 1_000_000) return (ns / 1_000_000).toFixed(2) + 'ms'
  if (ns >= 1_000) return (ns / 1_000).toFixed(1) + 'µs'
  return ns.toFixed(0) + 'ns'
}

function printStage(name: string, totalNs: number, perCallNs: number) {
  const pct = totalNs > 0 ? (perCallNs / totalNs * 100).toFixed(1) : '-'
  console.log(`  ${name.padEnd(40)} ${formatNs(perCallNs).padStart(10)}/call  (${pct}%)`)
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

// ── Manual dispatch stage measurement ────────────────────────────────────

async function profileDispatchStages() {
  console.log('\n' + '═'.repeat(90))
  console.log('  FINE-GRAINED DISPATCH STAGE PROFILING')
  console.log('═'.repeat(90))

  for (const [label, component, eventPath, eventQuery] of [
    ['API /ping (simple)', ApiPing, '/api/ping', {}],
    ['API /users?active=true (filtering)', ApiUsers, '/api/users', { active: 'true' }],
    ['HTML /dashboard (useState+useMemo)', DashboardPage, '/html/dashboard', {}],
  ] as const) {
    const center = createReactorCenter(`profile-${label}`)
    const inst = center.register(['request:http'], component)
    const event = makeEvent(eventPath, 'GET', eventQuery as any)
    const eventSym = sym(event.type)

    // Warmup
    for (let i = 0; i < 200; i++) { center.dispatch(event) }

    console.log(`\n  ── ${label} ── N=${N}`)

    // Stage 1: Event sym matching
    const symSet = inst._eventSymSet!
    const matchTimes: number[] = []
    for (let i = 0; i < N; i++) {
      matchTimes.push(timeNs(() => {
        symSet.has(eventSym) || symSet.hasWildcard()
      }))
    }
    const avgMatch = matchTimes.reduce((a, b) => a + b, 0) / N

    // Stage 2: Props construction
    const req = (event as any).data
    const propsTimes: number[] = []
    for (let i = 0; i < N; i++) {
      propsTimes.push(timeNs(() => {
        const props: Record<string, any> = Object.create(req)
        props.request = req
      }))
    }
    const avgProps = propsTimes.reduce((a, b) => a + b, 0) / N

    // Stage 3: Component execution (just the function call, inside proper context)
    // We measure this by running dispatch and subtracting other known stages
    // For now, we measure the full dispatch and break down what we can

    // Stage 4: Full dispatch (for total reference)
    const dispatchTimes: number[] = []
    for (let i = 0; i < N; i++) {
      dispatchTimes.push(timeNs(() => { center.dispatch(event) }))
    }
    const avgDispatch = dispatchTimes.reduce((a, b) => a + b, 0) / N

    // Stage 5: executeToString
    const [writer] = center.dispatch(event) as WriterNode[]
    const execTimes: number[] = []
    for (let i = 0; i < N; i++) {
      execTimes.push(timeNs(() => { executeToString(writer) }))
    }
    const avgExec = execTimes.reduce((a, b) => a + b, 0) / N

    // The "unaccounted" time is component exec + resolve + flush + cache
    const accounted = avgMatch + avgProps
    const unaccounted = avgDispatch - accounted

    const totalPerCall = avgDispatch + avgExec

    printStage('1. Event sym matching', totalPerCall, avgMatch)
    printStage('2. Props construction', totalPerCall, avgProps)
    printStage('3. comp exec + resolve + flush + cache', totalPerCall, Math.max(0, unaccounted))
    printStage('4. executeToString (render)', totalPerCall, avgExec)
    console.log(`  ${'TOTAL (dispatch+exec)'.padEnd(40)} ${formatNs(totalPerCall).padStart(10)}/call`)
    console.log(`  ${'dispatch only'.padEnd(40)} ${formatNs(avgDispatch).padStart(10)}/call`)
  }

  // ── Cache behavior: first hit vs subsequent hits ──────────────────────
  console.log('\n' + '═'.repeat(90))
  console.log('  CACHE BEHAVIOR: First dispatch vs Subsequent (warm cache)')
  console.log('═'.repeat(90))

  for (const [label, component, eventPath] of [
    ['API /ping', ApiPing, '/api/ping'],
    ['HTML /dashboard', DashboardPage, '/html/dashboard'],
  ] as const) {
    const center = createReactorCenter(`cache-${label}`)
    center.register(['request:http'], component)
    const event = makeEvent(eventPath)

    // First dispatch (cold cache)
    const firstTimes: number[] = []
    for (let i = 0; i < 100; i++) {
      const freshCenter = createReactorCenter(`cache-fresh-${i}`)
      freshCenter.register(['request:http'], component)
      firstTimes.push(timeNs(() => { freshCenter.dispatch(event) }))
    }
    const avgFirst = firstTimes.reduce((a, b) => a + b, 0) / firstTimes.length

    // Warmup
    for (let i = 0; i < 200; i++) { center.dispatch(event) }

    // Subsequent dispatches (warm cache)
    const warmTimes: number[] = []
    for (let i = 0; i < N; i++) {
      warmTimes.push(timeNs(() => { center.dispatch(event) }))
    }
    const avgWarm = warmTimes.reduce((a, b) => a + b, 0) / N

    console.log(`\n  ── ${label} ──`)
    console.log(`  First dispatch (cold cache):        ${formatNs(avgFirst).padStart(10)}/call`)
    console.log(`  Subsequent dispatch (warm cache):    ${formatNs(avgWarm).padStart(10)}/call`)
    console.log(`  Cache speedup:                      ${(avgFirst / avgWarm).toFixed(2)}x`)
  }
}

// ── Main ────────────────────────────────────────────────────────────────

async function main() {
  await profileDispatchStages()
  process.exit(0)
}

main().catch(err => {
  console.error('Profile failed:', err)
  process.exit(1)
})
