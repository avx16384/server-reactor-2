import assert from 'node:assert/strict'
import autocannon from 'autocannon'
import { spawn } from 'node:child_process'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { createServer as createHttpServer, type Server as HttpServer } from 'node:http'
import { createServer } from 'node:net'
import os from 'node:os'
import path from 'node:path'

type Method = 'GET' | 'POST'

interface HotRoute {
  name: string
  path: string
  method: Method
  body?: string
  minTargetRatio?: number
  asyncRoute?: boolean
  connections?: number
  pipelining?: number
  duration?: number
}

interface RouteResult {
  route: string
  reqSec: number
  latencyAvg: number
  latencyP50: number
  latencyP975: number
  latencyP99: number
  throughput: number
  errors: number
  non2xx: number
}

interface TopologyResult {
  heads: number
  runtimeSlotsPerHead: number
  routes: RouteResult[]
}

interface ServerHandle {
  baseUrl: string
  stop: () => void
}

interface RoutePairResult {
  route: HotRoute
  baseline: RouteResult
  target: RouteResult
  baselineSamples: RouteResult[]
  targetSamples: RouteResult[]
}

const args = process.argv.slice(2)

function getStringArg(name: string): string | undefined {
  const idx = args.indexOf(`--${name}`)
  if (idx < 0 || !args[idx + 1]) return undefined
  return args[idx + 1]
}

function getArg(name: string, fallback: number): number {
  const idx = args.indexOf(`--${name}`)
  if (idx < 0 || !args[idx + 1]) return fallback
  const parsed = Number(args[idx + 1])
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function getDefault(name: string, fallback: number): number {
  const parsed = Number(process.env[name])
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

const cpuCount = os.availableParallelism?.() ?? os.cpus().length
const defaultHeads = Math.max(2, Math.min(4, cpuCount || 2))

const DURATION = getArg('duration', getDefault('REACTOR_SM_HOTPATH_DURATION', 3))
const CONNECTIONS = getArg('connections', getDefault('REACTOR_SM_HOTPATH_CONNECTIONS', 64))
const PIPELINING = getArg('pipelining', getDefault('REACTOR_SM_HOTPATH_PIPELINING', 10))
const TARGET_EXECUTION_HEADS = getArg('execution-heads', getDefault('REACTOR_SM_HEADS', defaultHeads))
const BASELINE_EXECUTION_HEADS = getArg('baseline-heads', getDefault('REACTOR_SM_BASELINE_HEADS', TARGET_EXECUTION_HEADS > 1 ? 1 : 0))
const RUNTIME_SLOTS_PER_HEAD = getArg('runtime-slots-per-head', getDefault('REACTOR_SM_RUNTIME_SLOTS_PER_HEAD', 1))
const MIN_TARGET_RATIO = getArg('min-target-ratio', getDefault('REACTOR_SM_HOTPATH_MIN_TARGET_RATIO', 0.50))
const WARMUP_REQUESTS = getArg('warmup-requests', getDefault('REACTOR_SM_HOTPATH_WARMUP_REQUESTS', 16))
const SAMPLES = getArg('samples', getDefault('REACTOR_SM_HOTPATH_SAMPLES', 1))
const MAX_SAMPLE_SPREAD = getArg('max-sample-spread', getDefault('REACTOR_SM_HOTPATH_MAX_SAMPLE_SPREAD', 0))
const JSON_REPORT = getStringArg('json') || process.env.REACTOR_SM_HOTPATH_JSON
const REPORT_SCHEMA_VERSION = 1

const ROUTES: HotRoute[] = [
  { name: 'GET /api/ping', path: '/api/ping', method: 'GET' },
  { name: 'GET /api/compute', path: '/api/compute?n=25000', method: 'GET', minTargetRatio: 2.0 },
  { name: 'CPU hard', path: '/api/stress/cpu?n=120000', method: 'GET', minTargetRatio: 2.0 },
  { name: 'Memory hard', path: '/api/stress/memory?count=8192&width=48', method: 'GET', minTargetRatio: 1.2 },
  {
    name: 'Body hard',
    path: '/api/stress/body',
    method: 'POST',
    body: JSON.stringify({ payload: 'x'.repeat(4096) }),
    minTargetRatio: 1.0,
    connections: 16,
    pipelining: 2,
  },
  {
    name: 'Body amplify',
    path: '/api/stress/body-amplify?repeat=4',
    method: 'POST',
    body: JSON.stringify({ payload: 'x'.repeat(1024) }),
    minTargetRatio: 0.75,
  },
  {
    name: 'File IO hard',
    path: '/api/stress/file-io?repeat=2',
    method: 'POST',
    body: JSON.stringify({ payload: 'x'.repeat(4096) }),
    minTargetRatio: 0.75,
    asyncRoute: true,
  },
  {
    name: 'Network IO hard',
    path: '/api/stress/network-io?repeat=2',
    method: 'GET',
    minTargetRatio: 0.75,
    asyncRoute: true,
  },
  {
    name: 'POST /api/echo',
    path: '/api/echo',
    method: 'POST',
    body: JSON.stringify({ hot: true, payload: 'zero-copy-post-body' }),
  },
]

async function freePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close(() => resolve(port))
    })
  })
}

async function startHelperServer(): Promise<{ server: HttpServer; url: string }> {
  const port = await freePort()
  const server = createHttpServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', chunk => chunks.push(chunk))
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8')
      const payload = JSON.stringify({
        method: req.method,
        url: req.url,
        bodyLength: body.length,
        data: 'x'.repeat(2048),
      })
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
      })
      res.end(payload)
    })
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => resolve())
  })
  return { server, url: `http://127.0.0.1:${port}` }
}

async function waitForServer(url: string): Promise<void> {
  const deadline = Date.now() + 15_000
  let lastError: unknown
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url)
      if (res.ok) return
      lastError = new Error(`server returned ${res.status}`)
    } catch (error) {
      lastError = error
    }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw lastError || new Error(`Timed out waiting for ${url}`)
}

function formatNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return n.toFixed(0)
}

function formatLatency(ms: number): string {
  if (!Number.isFinite(ms)) return 'n/a'
  if (ms >= 1) return `${ms.toFixed(2)}ms`
  return `${(ms * 1000).toFixed(0)}us`
}

function latencyAt(latency: any, percentile: string): number {
  const value = latency?.[percentile] ?? latency?.percentiles?.[percentile]
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : NaN
}

function routeLoad(route: HotRoute): { connections: number; pipelining: number; duration: number } {
  return {
    connections: route.connections ?? CONNECTIONS,
    pipelining: route.pipelining ?? PIPELINING,
    duration: route.duration ?? DURATION,
  }
}

function routeLoadLabel(route: HotRoute): string {
  const load = routeLoad(route)
  return load.connections === CONNECTIONS && load.pipelining === PIPELINING && load.duration === DURATION
    ? ''
    : `  load:${load.connections}c/${load.pipelining}p/${load.duration}s`
}

function formatRouteResult(route: HotRoute, result: RouteResult): string {
  return `${route.name.padEnd(16)} ${formatNum(result.reqSec).padStart(8)} ops/s  avg:${formatLatency(result.latencyAvg).padStart(8)}  p50:${formatLatency(result.latencyP50).padStart(8)}  p97:${formatLatency(result.latencyP975).padStart(8)}  p99:${formatLatency(result.latencyP99).padStart(8)}  err:${result.errors} non2xx:${result.non2xx}${routeLoadLabel(route)}`
}

function medianNumber(values: number[]): number {
  const finite = values.filter(Number.isFinite).sort((a, b) => a - b)
  if (finite.length === 0) return NaN
  const mid = Math.floor(finite.length / 2)
  return finite.length % 2 === 1 ? finite[mid] : (finite[mid - 1] + finite[mid]) / 2
}

function medianSample(samples: RouteResult[]): RouteResult {
  const first = samples[0]
  return {
    route: first.route,
    reqSec: medianNumber(samples.map(sample => sample.reqSec)),
    latencyAvg: medianNumber(samples.map(sample => sample.latencyAvg)),
    latencyP50: medianNumber(samples.map(sample => sample.latencyP50)),
    latencyP975: medianNumber(samples.map(sample => sample.latencyP975)),
    latencyP99: medianNumber(samples.map(sample => sample.latencyP99)),
    throughput: medianNumber(samples.map(sample => sample.throughput)),
    errors: samples.reduce((sum, sample) => sum + sample.errors, 0),
    non2xx: samples.reduce((sum, sample) => sum + sample.non2xx, 0),
  }
}

function sampleSpread(samples: RouteResult[]): string {
  if (samples.length <= 1) return ''
  const values = samples.map(sample => sample.reqSec).sort((a, b) => a - b)
  const median = medianNumber(values)
  const relativeSpread = median > 0 ? (values[values.length - 1] - values[0]) / median : 0
  return ` samples:${formatNum(values[0])}/${formatNum(median)}/${formatNum(values[values.length - 1])} spread:${(relativeSpread * 100).toFixed(1)}%`
}

function sampleSpreadRatio(samples: RouteResult[]): number {
  if (samples.length <= 1) return 0
  const values = samples.map(sample => sample.reqSec).sort((a, b) => a - b)
  const median = medianNumber(values)
  return median > 0 ? (values[values.length - 1] - values[0]) / median : 0
}

function assertSampleStability(route: HotRoute, heads: number, samples: RouteResult[]): void {
  if (MAX_SAMPLE_SPREAD <= 0 || samples.length <= 1) return
  const relativeSpread = sampleSpreadRatio(samples)
  assert.ok(
    relativeSpread <= MAX_SAMPLE_SPREAD,
    `${route.name} ${heads}h sample spread ${(relativeSpread * 100).toFixed(1)}% exceeded ${(MAX_SAMPLE_SPREAD * 100).toFixed(1)}%`
  )
}

function routeConfig(route: HotRoute) {
  const load = routeLoad(route)
  return {
    name: route.name,
    path: route.path,
    method: route.method,
    asyncRoute: !!route.asyncRoute,
    minTargetRatio: route.minTargetRatio ?? MIN_TARGET_RATIO,
    load,
  }
}

function machineInfo() {
  return {
    platform: process.platform,
    arch: process.arch,
    node: process.version,
    pid: process.pid,
    cwd: process.cwd(),
    cpuCount,
    loadAverage: os.loadavg(),
    totalMemory: os.totalmem(),
    freeMemory: os.freemem(),
  }
}

function pairedReport(pairs: RoutePairResult[], baselineHeads: number, targetHeads: number) {
  return {
    kind: 'spidermonkey-hotpath-multithread',
    schemaVersion: REPORT_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    machine: machineInfo(),
    config: {
      baselineHeads,
      targetHeads,
      runtimeSlotsPerHead: RUNTIME_SLOTS_PER_HEAD,
      defaultLoad: {
        connections: CONNECTIONS,
        pipelining: PIPELINING,
        duration: DURATION,
      },
      warmupRequests: WARMUP_REQUESTS,
      samples: SAMPLES,
      maxSampleSpread: MAX_SAMPLE_SPREAD,
    },
    routes: pairs.map(pair => {
      const ratio = pair.baseline.reqSec > 0 ? pair.target.reqSec / pair.baseline.reqSec : 0
      return {
        route: routeConfig(pair.route),
        ratio,
        passed: ratio >= (pair.route.minTargetRatio ?? MIN_TARGET_RATIO),
        baseline: {
          heads: baselineHeads,
          median: pair.baseline,
          samples: pair.baselineSamples,
          spread: sampleSpreadRatio(pair.baselineSamples),
        },
        target: {
          heads: targetHeads,
          median: pair.target,
          samples: pair.targetSamples,
          spread: sampleSpreadRatio(pair.targetSamples),
        },
      }
    }),
  }
}

function topologyReport(result: TopologyResult) {
  return {
    kind: 'spidermonkey-hotpath-multithread',
    schemaVersion: REPORT_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    machine: machineInfo(),
    config: {
      targetHeads: result.heads,
      runtimeSlotsPerHead: RUNTIME_SLOTS_PER_HEAD,
      defaultLoad: {
        connections: CONNECTIONS,
        pipelining: PIPELINING,
        duration: DURATION,
      },
      warmupRequests: WARMUP_REQUESTS,
      samples: SAMPLES,
      maxSampleSpread: MAX_SAMPLE_SPREAD,
    },
    routes: result.routes.map(routeResult => ({
      route: routeResult.route,
      result: routeResult,
    })),
  }
}

async function writeJsonReport(data: unknown): Promise<void> {
  if (!JSON_REPORT) return
  const dir = path.dirname(JSON_REPORT)
  await mkdir(dir, { recursive: true })
  const tmp = path.join(dir, `.${path.basename(JSON_REPORT)}.${process.pid}.tmp`)
  await writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`)
  await rename(tmp, JSON_REPORT)
  console.log(`json report: ${JSON_REPORT}`)
}

function routePathWithHelper(route: HotRoute, helperUrl: string): string {
  const separator = route.path.includes('?') ? '&' : '?'
  return route.path.includes('fetchBase=')
    ? route.path
    : route.asyncRoute && route.path.includes('network-io')
      ? `${route.path}${separator}fetchBase=${encodeURIComponent(helperUrl)}`
      : route.path
}

async function warmupRoute(baseUrl: string, route: HotRoute, routePath: string): Promise<void> {
  if (WARMUP_REQUESTS <= 0) return
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  }
  const count = Math.min(WARMUP_REQUESTS, routeLoad(route).connections)
  for (let i = 0; i < count; i++) {
    const res = await fetch(`${baseUrl}${routePath}`, {
      method: route.method,
      body: route.method === 'POST' ? route.body : undefined,
      headers,
    })
    assert.ok(res.ok, `${route.name} warmup returned ${res.status}`)
    await res.arrayBuffer()
  }
}

async function benchRoute(baseUrl: string, route: HotRoute, helperUrl: string): Promise<RouteResult> {
  const routePath = routePathWithHelper(route, helperUrl)
  const load = routeLoad(route)
  await warmupRoute(baseUrl, route, routePath)
  const result = await autocannon({
    url: `${baseUrl}${routePath}`,
    method: route.method,
    body: route.body,
    connections: load.connections,
    duration: load.duration,
    pipelining: load.pipelining,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
  })

  const non2xx = (result as any).non2xx ?? 0
  const errors = result.errors + result.timeouts
  assert.equal(non2xx, 0, `${route.name} returned ${non2xx} non-2xx responses`)
  assert.equal(errors, 0, `${route.name} had ${errors} transport errors/timeouts`)

  return {
    route: route.name,
    reqSec: result.requests.average,
    latencyAvg: result.latency.average,
    latencyP50: latencyAt(result.latency, 'p50'),
    latencyP975: latencyAt(result.latency, 'p97_5'),
    latencyP99: latencyAt(result.latency, 'p99'),
    throughput: result.throughput.average,
    errors,
    non2xx,
  }
}

async function startReactorServer(benchDir: string, root: string, heads: number): Promise<ServerHandle> {
  const port = await freePort()
  const serverBin = path.join(root, 'rust', 'target', 'debug', 'server')
  const moduleDir = path.join(benchDir, 'servers')
  const libDir = path.join(root, 'cpp', 'reactor-sm', 'build')
  const baseUrl = `http://127.0.0.1:${port}`

  const child = spawn(serverBin, [
    `--port=${port}`,
    `--dir=${moduleDir}`,
    `--execution-heads=${heads}`,
    `--runtime-slots-per-head=${RUNTIME_SLOTS_PER_HEAD}`,
  ], {
    cwd: benchDir,
    env: {
      ...process.env,
      LD_LIBRARY_PATH: `${libDir}${process.env.LD_LIBRARY_PATH ? `:${process.env.LD_LIBRARY_PATH}` : ''}`,
      RUST_LOG: process.env.RUST_LOG || 'warn',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  let logs = ''
  child.stdout.on('data', chunk => { logs += String(chunk) })
  child.stderr.on('data', chunk => { logs += String(chunk) })

  try {
    await waitForServer(`${baseUrl}/api/ping`)
  } catch (error) {
    console.error(logs)
    child.kill('SIGTERM')
    throw error
  }

  return {
    baseUrl,
    stop: () => {
      child.kill('SIGTERM')
      setTimeout(() => {
        if (!child.killed) child.kill('SIGKILL')
      }, 500).unref()
    },
  }
}

async function runTopology(benchDir: string, root: string, heads: number): Promise<TopologyResult> {
  const helper = await startHelperServer()

  try {
    const results: RouteResult[] = []
    console.log(`topology: execution_heads=${heads} runtime_slots_per_head=${RUNTIME_SLOTS_PER_HEAD}`)
    for (const route of ROUTES) {
      const server = await startReactorServer(benchDir, root, heads)
      try {
        const r = await benchRoute(server.baseUrl, route, helper.url)
        results.push(r)
        console.log(formatRouteResult(route, r))
      } finally {
        server.stop()
      }
    }
    console.log()
    return { heads, runtimeSlotsPerHead: RUNTIME_SLOTS_PER_HEAD, routes: results }
  } catch (error) {
    throw error
  } finally {
    helper.server.close()
  }
}

async function measureRoute(benchDir: string, root: string, route: HotRoute, heads: number, helperUrl: string): Promise<RouteResult> {
  const server = await startReactorServer(benchDir, root, heads)
  try {
    return await benchRoute(server.baseUrl, route, helperUrl)
  } finally {
    server.stop()
  }
}

async function measureRouteSamples(benchDir: string, root: string, route: HotRoute, heads: number, helperUrl: string): Promise<RouteResult[]> {
  const samples: RouteResult[] = []
  for (let i = 0; i < SAMPLES; i++) {
    samples.push(await measureRoute(benchDir, root, route, heads, helperUrl))
  }
  assert.ok(samples.length > 0, `${route.name} produced no benchmark samples`)
  return samples
}

async function runPairedScaling(benchDir: string, root: string, baselineHeads: number, targetHeads: number): Promise<RoutePairResult[]> {
  const helper = await startHelperServer()
  const pairs: RoutePairResult[] = []

  try {
    console.log(`paired scaling: baseline_heads=${baselineHeads} target_heads=${targetHeads} runtime_slots_per_head=${RUNTIME_SLOTS_PER_HEAD}`)
    for (const route of ROUTES) {
      const baselineSamples = await measureRouteSamples(benchDir, root, route, baselineHeads, helper.url)
      assertSampleStability(route, baselineHeads, baselineSamples)
      const baseline = medianSample(baselineSamples)
      console.log(`  ${baselineHeads}h ${formatRouteResult(route, baseline)}${sampleSpread(baselineSamples)}`)
      const targetSamples = await measureRouteSamples(benchDir, root, route, targetHeads, helper.url)
      assertSampleStability(route, targetHeads, targetSamples)
      const target = medianSample(targetSamples)
      console.log(`  ${targetHeads}h ${formatRouteResult(route, target)}${sampleSpread(targetSamples)}`)
      const ratio = baseline.reqSec > 0 ? target.reqSec / baseline.reqSec : 0
      console.log(`  => ${route.name.padEnd(16)} ${ratio.toFixed(2).padStart(8)}x  ${formatNum(baseline.reqSec).padStart(8)} -> ${formatNum(target.reqSec).padStart(8)} ops/s`)
      pairs.push({ route, baseline, target, baselineSamples, targetSamples })
    }
    console.log()
    return pairs
  } finally {
    helper.server.close()
  }
}

function printScaling(baseline: TopologyResult, target: TopologyResult) {
  console.log('scaling vs baseline')
  for (const base of baseline.routes) {
    const next = target.routes.find(r => r.route === base.route)
    const route = ROUTES.find(r => r.name === base.route)
    if (!next) continue
    const ratio = base.reqSec > 0 ? next.reqSec / base.reqSec : 0
    const minRatio = route?.minTargetRatio ?? MIN_TARGET_RATIO
    assert.ok(
      ratio >= minRatio,
      `${next.route} target ${target.heads} heads fell below ${minRatio.toFixed(2)}x of ${baseline.heads}-head baseline`
    )
    const delta = `${ratio.toFixed(2)}x`
    console.log(`${next.route.padEnd(16)} ${delta.padStart(8)}  ${formatNum(base.reqSec).padStart(8)} -> ${formatNum(next.reqSec).padStart(8)} ops/s`)
  }
}

function printPairedScaling(pairs: RoutePairResult[], baselineHeads: number, targetHeads: number) {
  console.log('scaling vs baseline')
  for (const pair of pairs) {
    const ratio = pair.baseline.reqSec > 0 ? pair.target.reqSec / pair.baseline.reqSec : 0
    const minRatio = pair.route.minTargetRatio ?? MIN_TARGET_RATIO
    assert.ok(
      ratio >= minRatio,
      `${pair.route.name} target ${targetHeads} heads fell below ${minRatio.toFixed(2)}x of ${baselineHeads}-head baseline`
    )
    console.log(`${pair.route.name.padEnd(16)} ${`${ratio.toFixed(2)}x`.padStart(8)}  ${formatNum(pair.baseline.reqSec).padStart(8)} -> ${formatNum(pair.target.reqSec).padStart(8)} ops/s`)
  }
}

async function main() {
  const benchDir = process.cwd()
  const root = path.resolve(benchDir, '..', '..', '..', '..')

  console.log('SpiderMonkey hot-path multi-thread probe')
  console.log(`load: ${CONNECTIONS} connections, ${PIPELINING} pipelining, ${DURATION}s per route`)
  console.log(`target: execution_heads=${TARGET_EXECUTION_HEADS} runtime_slots_per_head=${RUNTIME_SLOTS_PER_HEAD}`)
  if (BASELINE_EXECUTION_HEADS > 0 && BASELINE_EXECUTION_HEADS !== TARGET_EXECUTION_HEADS) {
    console.log(`baseline: execution_heads=${BASELINE_EXECUTION_HEADS}`)
  }
  if (RUNTIME_SLOTS_PER_HEAD > 1) {
    console.log('note: current safe runtime clamps active JSRuntime slots to 1/head until slot-owned OS threads land')
  }
  console.log()

  if (BASELINE_EXECUTION_HEADS > 0 && BASELINE_EXECUTION_HEADS !== TARGET_EXECUTION_HEADS) {
    const pairs = await runPairedScaling(benchDir, root, BASELINE_EXECUTION_HEADS, TARGET_EXECUTION_HEADS)
    printPairedScaling(pairs, BASELINE_EXECUTION_HEADS, TARGET_EXECUTION_HEADS)
    await writeJsonReport(pairedReport(pairs, BASELINE_EXECUTION_HEADS, TARGET_EXECUTION_HEADS))
    return
  }
  const target = await runTopology(benchDir, root, TARGET_EXECUTION_HEADS)
  await writeJsonReport(topologyReport(target))
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
