/**
 * Benchmark runner — starts each server, runs autocannon, reports results.
 *
 * Usage:
 *   npx tsx src/run.ts              # run reactor-only benchmarks
 *   npx tsx src/run.ts api-micro    # run only hello-world/micro benchmarks
 *   npx tsx src/run.ts api          # run only API benchmarks
 *   npx tsx src/run.ts html         # run only HTML benchmarks
 *   npx tsx src/run.ts core         # run all configured Node benchmark rows, no Rust
 *   npx tsx src/run.ts all core     # run all configured Node benchmark rows, no Rust
 *   npx tsx src/run.ts api all      # run all frameworks (Node.js + Rust)
 *   npx tsx src/run.ts api rust     # run only Rust servers (spidermonkey)
 */

import autocannon from 'autocannon'
import { spawn, execSync } from 'child_process'
import { createHash } from 'crypto'
import http from 'http'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
import { startExpress } from './servers/express.js'
import { startFastify } from './servers/fastify.js'
import { startReactor } from './servers/reactor.js'
import { startReactorCustom } from './servers/reactor-custom.js'
import { startNunjucks } from './servers/nunjucks.js'
import { startFastifyEJS } from './servers/fastify-ejs.js'
import { startFastifyMvc } from './servers/fastify-mvc.js'
import { writeBenchmarkReport } from './report.js'

// ── Configuration ──────────────────────────────────────────────────────

const DURATION = 1           // seconds per benchmark
const CONNECTIONS = 50       // concurrent connections
const PIPELINING = 1         // pipelining factor
const SLOW_ROW_RETRY_DURATIONS = [2, 5, 10]

type Framework = 'express' | 'fastify' | 'reactor-noplugin' | 'reactor-withplugin' | 'reactor-custom-noplugin' | 'reactor-custom-withplugin' | 'nunjucks' | 'fastify-ejs' | 'fastify-mvc' | 'spidermonkey'

const CORE_FRAMEWORKS: Framework[] = ['express', 'fastify', 'reactor-noplugin', 'reactor-withplugin', 'reactor-custom-noplugin', 'reactor-custom-withplugin', 'nunjucks', 'fastify-ejs', 'fastify-mvc']
const ALL_FRAMEWORKS: Framework[] = [...CORE_FRAMEWORKS, 'spidermonkey']
const DEFAULT_FRAMEWORKS: Framework[] = ['reactor-noplugin']
const RESULT_CATEGORIES: BenchRoute['category'][] = [
  'api-micro',
  'api',
  'api-state',
  'api-complex-endpoint',
  'template-html',
  'template-dashboard',
  'template-webform',
  'template-datagrid',
  'datagrid-mutation',
  'datagrid-mixed',
  'reactor-feature',
]

const API_FRAMEWORKS: Framework[] = ['express', 'fastify', 'reactor-noplugin', 'reactor-withplugin', 'reactor-custom-noplugin', 'reactor-custom-withplugin']
const TEMPLATE_FRAMEWORKS: Framework[] = ['reactor-noplugin', 'reactor-withplugin', 'reactor-custom-noplugin', 'reactor-custom-withplugin', 'nunjucks', 'fastify-ejs', 'fastify-mvc']
const REACTOR_FEATURE_FRAMEWORKS: Framework[] = ['reactor-noplugin', 'reactor-withplugin']
const REACTOR_CORE_FEATURE_FRAMEWORKS: Framework[] = ['reactor-noplugin', 'reactor-withplugin', 'reactor-custom-noplugin', 'reactor-custom-withplugin']
const CORE_FEATURE_ROUTES = new Set(['core-feature-html-template', 'core-feature-jsonobj', 'core-feature-multipart', 'core-feature-download'])
const SPIDERMONKEY_ROUTES = new Set([
  'ping',
  'users-list',
  'users-filter',
  'user-by-id',
  'echo',
  'compute',
  'create-order',
  'update-product',
  'state-summary',
  'state-transfer',
  'state-rebalance',
  'workflow-same-endpoint',
  'html-user-list',
  'html-user-detail',
  'html-dashboard',
  'html-dashboard-filter',
  'webform-view',
  'webform-submit',
  'html-datagrid',
  'html-datagrid-touch',
  'html-datagrid-add-row',
  'html-datagrid-remove-row',
  'html-datagrid-change-cell',
  'html-datagrid-reorder-rows',
  'html-datagrid-reorder-cols',
  'datagrid-mix-view',
  'datagrid-mix-touch',
  'datagrid-mix-change',
  'datagrid-mix-reorder-rows',
  'datagrid-mix-reorder-cols',
])

const FRAMEWORK_DESC: Record<Framework, string> = {
  'express':         'Express.js — minimal Node.js web framework',
  'fastify':         'Fastify — fast Node.js web framework with JSON schema validation',
  'reactor-noplugin':         'server-reactor cached tree mode — runtime JSX, no Farm plugin',
  'reactor-withplugin':       'server-reactor cached tree mode — Farm plugin compile-time optimized TSX',
  'reactor-custom-noplugin':  "server-reactor direct mode — runtime JSX, no patch/cache, no Farm plugin",
  'reactor-custom-withplugin':"server-reactor direct mode — Farm plugin optimized TSX, no patch/cache",
  'nunjucks':        'Express + Nunjucks — template engine rendering',
  'fastify-ejs':     'Fastify + EJS — template engine rendering',
  'fastify-mvc':     'Fastify controller/view — hand-written controllers/services plus @fastify/view with EJS templates',
  'spidermonkey':    'reactor-libreactor-sm — Rust HTTP server + embedded SpiderMonkey/libreactor-sm JS engine, pre-compiled IIFE bundles',
}

interface BenchRoute {
  name: string
  path: string
  method: 'GET' | 'POST'
  body?: string
  headers?: Record<string, string>
  requests?: Array<{ method: 'GET' | 'POST'; path: string; body?: string; headers?: Record<string, string> }>
  category: 'api-micro' | 'api' | 'api-state' | 'api-complex-endpoint' | 'template-html' | 'template-dashboard' | 'template-webform' | 'template-datagrid' | 'datagrid-mutation' | 'datagrid-mixed' | 'reactor-feature' | 'mixed'
}

type BenchRequest = Pick<BenchRoute, 'method' | 'path' | 'body' | 'headers'>

type BenchCategory = BenchRoute['category']
type BenchFilter = BenchCategory | 'html' | 'template' | 'complex' | 'island' | 'hooks'

const ROUTES: BenchRoute[] = [
  // Micro benchmarks are isolated from real API summaries. They show minimum
  // HTTP/framework overhead only and should not be treated as real workloads.
  { name: 'ping', path: '/api/ping', method: 'GET', category: 'api-micro' },
  // API benchmarks
  { name: 'users-list', path: '/api/users', method: 'GET', category: 'api' },
  { name: 'users-filter', path: '/api/users?active=true&role=admin', method: 'GET', category: 'api' },
  { name: 'user-by-id', path: '/api/users/42', method: 'GET', category: 'api' },
  { name: 'echo', path: '/api/echo', method: 'POST', body: JSON.stringify({ hello: 'world' }), category: 'api' },
  { name: 'compute', path: '/api/compute?n=1000', method: 'GET', category: 'api' },
  // HTML template benchmarks: JSX writer/component render vs real template engines.
  // Plain Express/Fastify string concatenation is intentionally excluded here.
  { name: 'html-user-list', path: '/html/users', method: 'GET', category: 'template-html' },
  { name: 'html-user-detail', path: '/html/users/42', method: 'GET', category: 'template-html' },
  { name: 'html-dashboard', path: '/html/dashboard', method: 'GET', category: 'template-dashboard' },
  { name: 'html-dashboard-filter', path: '/html/dashboard?status=shipped', method: 'GET', category: 'template-dashboard' },
  // Single-endpoint form workflow: GET renders the form, POST mutates state and returns the full HTML form.
  { name: 'webform-view', path: '/html/webform', method: 'GET', category: 'template-webform' },
  {
    name: 'webform-submit',
    path: '/html/webform',
    method: 'POST',
    body: 'value=bench-form-update&priority=high',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    category: 'template-webform',
  },
  // Stateful API benchmarks.
  { name: 'create-order', path: '/api/orders', method: 'POST', body: JSON.stringify({ productId: 1, quantity: 2 }), category: 'api-state' },
  { name: 'update-product', path: '/api/products', method: 'POST', body: JSON.stringify({ price: 19.99, stock: 50 }), category: 'api-state' },
  { name: 'state-summary', path: '/api/state/summary?region=NA', method: 'GET', category: 'api-state' },
  { name: 'state-transfer', path: '/api/state/transfer', method: 'POST', body: JSON.stringify({ from: 'acct-1', to: 'acct-38', amount: 17.5, region: 'NA' }), category: 'api-state' },
  { name: 'state-rebalance', path: '/api/state/rebalance', method: 'POST', body: JSON.stringify({ region: 'EU' }), category: 'api-state' },
  {
    name: 'workflow-same-endpoint',
    path: '/api/workflow',
    method: 'POST',
    category: 'api-complex-endpoint',
    requests: Array.from({ length: 24 }, (_, i) => ({
      method: 'POST' as const,
      path: '/api/workflow',
      body: JSON.stringify({
        action: i % 3 === 0 ? 'rebalance' : 'transfer',
        from: `acct-${(i % 80) + 1}`,
        to: `acct-${((i + 37) % 80) + 1}`,
        amount: 3.25 + (i % 11),
        region: ['NA', 'EU', 'APAC', 'LATAM'][i % 4],
      }),
      headers: { 'Content-Type': 'application/json' },
    })),
  },
  // DataGrid template view: server-reactor JSX vs real Nunjucks/EJS templates.
  { name: 'html-datagrid', path: '/html/datagrid', method: 'GET', category: 'template-datagrid' },
  { name: 'html-datagrid-touch', path: '/html/datagrid/touch', method: 'POST', body: JSON.stringify({ touch: true }), category: 'template-datagrid' },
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
  // server-reactor-only feature probes. These are not compared to Fastify/Express.
  { name: 'html-dashboard-edge', path: '/html/dashboard-edge', method: 'GET', category: 'reactor-feature' },
  { name: 'html-dashboard-themed', path: '/html/dashboard-themed', method: 'GET', category: 'reactor-feature' },
  { name: 'island-dashboard', path: '/html/island-dashboard', method: 'GET', category: 'reactor-feature' },
  { name: 'shadow-island-dashboard', path: '/html/shadow-island-dashboard', method: 'GET', category: 'reactor-feature' },
  { name: 'partial-dashboard', path: '/html/partial-dashboard', method: 'GET', category: 'reactor-feature' },
  { name: 'island-hoc-dashboard', path: '/html/island-hoc-dashboard', method: 'GET', category: 'reactor-feature' },
  { name: 'useonce', path: '/html/useonce', method: 'GET', category: 'reactor-feature' },
  { name: 'event-handler', path: '/html/event-handler', method: 'GET', category: 'reactor-feature' },
  { name: 'core-feature-html-template', path: '/html/core-feature-demo', method: 'GET', category: 'reactor-feature' },
  { name: 'core-feature-jsonobj', path: '/api/core-feature-jsonobj?scope=multi&format=jsonobj', method: 'GET', category: 'reactor-feature' },
  {
    name: 'core-feature-multipart',
    path: '/api/core-feature-multipart',
    method: 'POST',
    body: JSON.stringify({
      _multipartFields: {
        title: { fieldname: 'title', value: 'benchmark-report', isFile: false },
        upload: { fieldname: 'upload', filename: 'report.txt', mimetype: 'text/plain', data: 'ok', isFile: true },
      },
    }),
    headers: { 'Content-Type': 'application/json' },
    category: 'reactor-feature',
  },
  { name: 'core-feature-download', path: '/download/core-feature-binary', method: 'GET', category: 'reactor-feature' },
]

// ── Mixed-route pool for realistic random-access benchmarks ────────────

// Generate many unique routes to simulate real-world traffic diversity
// This tests routing performance, cache behavior under route thrashing,
// and framework overhead when different endpoints are hit randomly.

const MIXED_ROUTE_POOL: BenchRoute[] = [
  // API routes (lightweight, high-freq, but not hello-world/ping)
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
  // POST API routes (stateful mutations)
  { name: 'mixed-create-order', path: '/api/orders', method: 'POST', body: JSON.stringify({ productId: 1, quantity: 2 }), category: 'mixed' },
  { name: 'mixed-update-product', path: '/api/products', method: 'POST', body: JSON.stringify({ price: 19.99, stock: 50 }), category: 'mixed' },
  { name: 'mixed-state-summary', path: '/api/state/summary?region=NA', method: 'GET', category: 'mixed' },
  { name: 'mixed-state-transfer', path: '/api/state/transfer', method: 'POST', body: JSON.stringify({ from: 'acct-1', to: 'acct-38', amount: 17.5, region: 'NA' }), category: 'mixed' },
  { name: 'mixed-state-rebalance', path: '/api/state/rebalance', method: 'POST', body: JSON.stringify({ region: 'EU' }), category: 'mixed' },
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
  ioBytesPerRequest: number
  errors: number
  timeouts: number
  responses2xx: number
  non2xx: number
  statusCodeStats: Record<string, { count: number }>
  responseProbe?: ResponseProbe
  requestProbe?: RequestVariantProbeSummary
  mixedProbe?: MixedRouteProbeSummary
}

interface RuntimeResourceMetric {
  framework: Framework
  pid: number
  scope: 'process' | 'child-process'
  processCount?: number
  cpuPercent: number
  cpuSeconds: number
  elapsedSeconds: number
  threads: number
  rssBytes: number
  note?: string
}

interface ResponseProbe {
  statusCode: number
  contentType: string
  bodyBytes: number
  bodyHash: string
  contract: string
  contractHash: string
  semanticContract: string
  semanticContractHash: string
  expectedKind: 'json' | 'html' | 'binary'
  validation: string[]
}

interface MixedRouteProbe {
  name: string
  path: string
  method: 'GET' | 'POST'
  statusCode: number
  contentType: string
  bodyBytes: number
  bodyHash: string
  contract: string
  contractHash: string
  semanticContract: string
  semanticContractHash: string
  expectedKind: ResponseProbe['expectedKind']
  validation: string[]
}

interface MixedRouteProbeSummary {
  routeCount: number
  probedRoutes: number
  expectedKinds: Record<ResponseProbe['expectedKind'], number>
  bodyBytesTotal: number
  bodyHash: string
  contractHash: string
  semanticContractHash: string
  probes: MixedRouteProbe[]
}

interface RequestVariantProbe extends MixedRouteProbe {
  index: number
}

interface RequestVariantProbeSummary {
  requestCount: number
  probedRequests: number
  expectedKinds: Record<ResponseProbe['expectedKind'], number>
  bodyBytesTotal: number
  bodyHash: string
  contractHash: string
  semanticContractHash: string
  probes: RequestVariantProbe[]
}

// ── Server lifecycle ───────────────────────────────────────────────────

type ServerHandle = { server: any; port: number; close: () => Promise<void>; pid?: number; resourceScope?: RuntimeResourceMetric['scope'] }

// ── Rust server lifecycle (spawn binary, wait for ready, kill on close) ──

const WORKSPACE_ROOT = path.resolve(__dirname, '..', '..', '..', '..')
const WITH_PLUGIN_BENCHMARK_ROOT = path.join(WORKSPACE_ROOT, 'packages', 'server-reactor-packages', 'benchmarks', 'server-reactor-benchmark-withplugin')

function waitReady(port: number, timeout = 10000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now()
    const check = () => {
      http.get(`http://localhost:${port}/api/ping`, (res) => {
        res.resume()
        resolve()
      }).on('error', () => {
        if (Date.now() - start > timeout) reject(new Error(`Port ${port} not ready`))
        else setTimeout(check, 100)
      })
    }
    check()
  })
}

function killPort(port: number) {
  try { execSync(`lsof -tiTCP:${port} -sTCP:LISTEN | xargs -r kill -9 2>/dev/null`, { stdio: 'ignore' }) } catch {}
}

type ProcSample = {
  pid: number
  at: number
  cpuTicks: number
  threads: number
  rssBytes: number
  processCount?: number
}

const CLK_TCK = 100

function readProcSample(pid: number): ProcSample | null {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8')
    const closeParen = stat.lastIndexOf(')')
    const parts = stat.slice(closeParen + 2).trim().split(/\s+/)
    const utime = Number(parts[11] || 0)
    const stime = Number(parts[12] || 0)
    const status = fs.readFileSync(`/proc/${pid}/status`, 'utf8')
    const threads = Number(status.match(/^Threads:\s+(\d+)/m)?.[1] || 0)
    const rssKb = Number(status.match(/^VmRSS:\s+(\d+)\s+kB/m)?.[1] || 0)
    return {
      pid,
      at: Date.now(),
      cpuTicks: utime + stime,
      threads,
      rssBytes: rssKb * 1024,
    }
  } catch {
    return null
  }
}

function readChildPidMap(): Map<number, number[]> {
  const children = new Map<number, number[]>()
  try {
    for (const name of fs.readdirSync('/proc')) {
      if (!/^\d+$/.test(name)) continue
      const pid = Number(name)
      const status = fs.readFileSync(`/proc/${pid}/status`, 'utf8')
      const ppid = Number(status.match(/^PPid:\s+(\d+)/m)?.[1] || 0)
      if (!ppid) continue
      const list = children.get(ppid) || []
      list.push(pid)
      children.set(ppid, list)
    }
  } catch {
    return children
  }
  return children
}

function readProcTreeSample(rootPid: number): ProcSample | null {
  const children = readChildPidMap()
  const pids: number[] = []
  const queue = [rootPid]
  const seen = new Set<number>()
  while (queue.length) {
    const pid = queue.shift()!
    if (seen.has(pid)) continue
    seen.add(pid)
    pids.push(pid)
    for (const child of children.get(pid) || []) queue.push(child)
  }

  const samples = pids
    .map(pid => readProcSample(pid))
    .filter((sample): sample is ProcSample => Boolean(sample))
  if (samples.length === 0) return null
  return {
    pid: rootPid,
    at: Date.now(),
    cpuTicks: samples.reduce((sum, sample) => sum + sample.cpuTicks, 0),
    threads: samples.reduce((sum, sample) => sum + sample.threads, 0),
    rssBytes: samples.reduce((sum, sample) => sum + sample.rssBytes, 0),
    processCount: samples.length,
  }
}

function diffProcSample(fw: Framework, scope: RuntimeResourceMetric['scope'], start: ProcSample | null, end: ProcSample | null): RuntimeResourceMetric | null {
  if (!start || !end) return null
  const elapsedSeconds = Math.max(0.001, (end.at - start.at) / 1000)
  const cpuSeconds = Math.max(0, (end.cpuTicks - start.cpuTicks) / CLK_TCK)
  return {
    framework: fw,
    pid: start.pid,
    scope,
    processCount: end.processCount,
    cpuPercent: (cpuSeconds / elapsedSeconds) * 100,
    cpuSeconds,
    elapsedSeconds,
    threads: end.threads,
    rssBytes: end.rssBytes,
    note: scope === 'process'
      ? 'in-process Node server measurement includes the benchmark runner process'
      : end.processCount && end.processCount > 1
        ? `child process tree measurement includes ${end.processCount} processes`
      : undefined,
  }
}

async function startRustServer(fw: 'spidermonkey', port: number): Promise<ServerHandle> {
  const binPath = path.join(WORKSPACE_ROOT, 'rust', 'target', 'debug', 'server')
  const smDir = path.join(WORKSPACE_ROOT, 'packages', 'server-reactor-packages', 'benchmarks', 'spidermonkey-bench', 'servers')
  const args = [`--port=${port}`, `--dir=${smDir}`, '--workers=1']
  const env = {
    ...process.env as Record<string, string | undefined>,
    LD_LIBRARY_PATH: path.join(WORKSPACE_ROOT, 'cpp', 'reactor-sm', 'build'),
    RUST_LOG: 'warn',
  }

  // Check binary exists
  try {
    fs.accessSync(binPath, fs.constants.X_OK)
  } catch {
    throw new Error(`${fw} binary not found: ${binPath}`)
  }

  const proc = spawn(binPath, args, { cwd: WORKSPACE_ROOT, env, stdio: 'pipe' })
  proc.stdout.on('data', (d: Buffer) => process.stdout.write(`[${fw}] ${d}`))
  proc.stderr.on('data', (d: Buffer) => process.stderr.write(`[${fw}] ${d}`))

  // Wait for server to be ready
  await waitReady(port, 15000)

  return {
    server: proc,
    port,
    pid: proc.pid,
    resourceScope: 'child-process',
    close: () => {
      proc.kill('SIGTERM')
      killPort(port)
      return Promise.resolve()
    },
  }
}

async function startWithPluginServer(kind: 'reactor' | 'reactor-custom', port: number): Promise<ServerHandle> {
  const label = kind === 'reactor' ? 'reactor-withplugin' : 'reactor-custom-withplugin'
  const generatedRoot = path.join(WITH_PLUGIN_BENCHMARK_ROOT, 'generated', `${label}-${port}`)
  const proc = spawn('tsx', ['src/server.ts', kind], {
    cwd: WITH_PLUGIN_BENCHMARK_ROOT,
    env: {
      ...(process.env as Record<string, string | undefined>),
      PORT: String(port),
      SERVER_REACTOR_WITHPLUGIN_GENERATED_DIR: generatedRoot,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  let ready = false
  let exited = false
  proc.stdout.on('data', (d: Buffer) => process.stdout.write(`[${label}] ${d}`))
  proc.stderr.on('data', (d: Buffer) => process.stderr.write(`[${label}] ${d}`))

  const exitBeforeReady = new Promise<never>((_, reject) => {
    proc.once('exit', (code, signal) => {
      exited = true
      if (!ready) reject(new Error(`${label} exited before ready: code=${code ?? 'null'} signal=${signal ?? 'null'}`))
    })
  })

  await Promise.race([waitReady(port, 20000), exitBeforeReady])
  ready = true

  return {
    server: proc,
    port,
    pid: proc.pid,
    resourceScope: 'child-process',
    close: () => new Promise<void>((resolve) => {
      if (exited) {
        resolve()
        return
      }

      const timer = setTimeout(() => {
        proc.kill('SIGKILL')
        killPort(port)
        resolve()
      }, 3000)
      timer.unref()

      proc.once('exit', () => {
        clearTimeout(timer)
        killPort(port)
        resolve()
      })
      proc.kill('SIGTERM')
    }),
  }
}

async function startServer(fw: Framework): Promise<ServerHandle> {
  const basePort = {
    express: 3001,
    fastify: 3002,
    'reactor-noplugin': 3003,
    'reactor-withplugin': 3013,
    'reactor-custom-noplugin': 3005,
    'reactor-custom-withplugin': 3015,
    nunjucks: 3004,
    'fastify-ejs': 3006,
    'fastify-mvc': 3007,
    spidermonkey: 3091,
  }[fw]
  const port = basePort + Math.floor(Math.random() * 100) // avoid port conflicts

  // Rust servers — spawn as child processes
  if (fw === 'spidermonkey') {
    return startRustServer(fw, port)
  }
  if (fw === 'reactor-withplugin') return startWithPluginServer('reactor', port)
  if (fw === 'reactor-custom-withplugin') return startWithPluginServer('reactor-custom', port)

  let handle: any
  switch (fw) {
    case 'express': handle = await startExpress(port); break
    case 'fastify': handle = await startFastify(port); break
    case 'reactor-noplugin': handle = await startReactor(port); break
    case 'reactor-custom-noplugin': handle = await startReactorCustom(port); break
    case 'nunjucks': handle = await startNunjucks(port); break
    case 'fastify-ejs': handle = await startFastifyEJS(port); break
    case 'fastify-mvc': handle = await startFastifyMvc(port); break
  }

  return {
    server: handle.server,
    port: handle.port,
    pid: process.pid,
    resourceScope: 'process',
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

function frameworkSupportsRoute(fw: Framework, route: BenchRoute): boolean {
  if (fw === 'spidermonkey') return SPIDERMONKEY_ROUTES.has(route.name)
  if (route.category === 'mixed') return API_FRAMEWORKS.includes(fw)
  if (route.category === 'api-micro' || route.category === 'api' || route.category === 'api-state' || route.category === 'api-complex-endpoint') {
    return API_FRAMEWORKS.includes(fw)
  }
  if (route.category === 'datagrid-mutation') return TEMPLATE_FRAMEWORKS.includes(fw)
  if (route.category === 'template-html' || route.category === 'template-dashboard' || route.category === 'template-webform' || route.category === 'template-datagrid' || route.category === 'datagrid-mixed') {
    return TEMPLATE_FRAMEWORKS.includes(fw)
  }
  if (route.category === 'reactor-feature') {
    if (CORE_FEATURE_ROUTES.has(route.name)) return REACTOR_CORE_FEATURE_FRAMEWORKS.includes(fw)
    return REACTOR_FEATURE_FRAMEWORKS.includes(fw)
  }
  return false
}

function frameworkSupportsMixedRoutePool(fw: Framework): boolean {
  return API_FRAMEWORKS.includes(fw) || fw === 'spidermonkey'
}

function routeMatchesFilter(route: BenchRoute, filter: BenchFilter | undefined): boolean {
  if (!filter) return true
  if (filter === 'html' || filter === 'template') {
    return route.category === 'template-html'
      || route.category === 'template-dashboard'
      || route.category === 'template-webform'
      || route.category === 'template-datagrid'
  }
  if (filter === 'complex') {
    return route.category === 'template-dashboard'
      || route.category === 'template-webform'
      || route.category === 'template-datagrid'
      || route.category === 'datagrid-mutation'
      || route.category === 'datagrid-mixed'
      || route.category === 'api-state'
      || route.category === 'api-complex-endpoint'
  }
  if (filter === 'island' || filter === 'hooks') {
    return route.category === 'reactor-feature'
  }
  return route.category === filter
}

function assertOnly2xx(fw: Framework, routeName: string, result: any) {
  const non2xx = Number(result.non2xx || 0)
  if (non2xx > 0) {
    throw new Error(`${fw} ${routeName} returned ${non2xx} non-2xx responses: ${JSON.stringify(result.statusCodeStats || {})}`)
  }
}

function representativeRequest(route: BenchRoute): BenchRequest {
  return route.requests?.[0] ?? route
}

function expectedResponseKind(route: BenchRoute, request = representativeRequest(route)): ResponseProbe['expectedKind'] {
  if (route.name === 'core-feature-download' || request.path.startsWith('/download/')) return 'binary'
  if (request.path.startsWith('/api/')) return 'json'
  return 'html'
}

function contentTypeMatches(contentType: string, expected: ResponseProbe['expectedKind']): boolean {
  if (expected === 'json') return contentType.includes('application/json')
  if (expected === 'html') return contentType.includes('text/html')
  return contentType.includes('application/octet-stream')
}

function shortHash(input: Buffer | string): string {
  return createHash('sha256').update(input).digest('hex').slice(0, 16)
}

function compactText(value: string, maxLength = 80): string {
  const normalized = value.replace(/\s+/g, ' ').trim()
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 1)}…` : normalized
}

function jsonShape(value: unknown, depth = 0): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) {
    if (value.length === 0) return 'array(len=0)'
    return `array(len=${value.length};item=${jsonShape(value[0], depth + 1)})`
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    const keys = Object.keys(record).sort()
    const shownKeys = keys.slice(0, 12)
    if (depth >= 2) {
      return `object(keys=${shownKeys.join(',')}${keys.length > shownKeys.length ? ',...' : ''})`
    }
    const fields = shownKeys
      .map(key => `${key}:${jsonShape(record[key], depth + 1)}`)
      .join('|')
    return `object(keys=${shownKeys.join(',')}${keys.length > shownKeys.length ? ',...' : ''};${fields})`
  }
  return typeof value
}

function countHtmlTag(html: string, tag: string): number {
  return html.match(new RegExp(`<${tag}(?:\\s|>|/)`, 'gi'))?.length ?? 0
}

function firstHtmlText(html: string, tag: string): string | null {
  const match = html.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))
  return match ? compactText(match[1].replace(/<[^>]+>/g, ' '), 70) : null
}

function visibleHtmlText(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

function htmlHasText(visibleText: string, marker: string): boolean {
  return visibleText.includes(marker.toLowerCase())
}

function semanticResponseContract(route: BenchRoute, request: BenchRequest, body: Buffer, expected: ResponseProbe['expectedKind'], bodyHash: string): string {
  if (expected !== 'html') return responseContract(body, expected, bodyHash)

  const routeName = route.name.replace(/#\d+$/, '')
  const html = body.toString('utf8')
  const text = visibleHtmlText(html)
  const tableCount = countHtmlTag(html, 'table')
  const rowCount = countHtmlTag(html, 'tr')
  const headerCount = countHtmlTag(html, 'th')
  const fieldCount = countHtmlTag(html, 'input') + countHtmlTag(html, 'select') + countHtmlTag(html, 'textarea')
  const formCount = countHtmlTag(html, 'form')
  const h1 = firstHtmlText(html, 'h1') ?? '-'

  const markers: string[] = [`route=${routeName}`, `h1=${h1}`, `tables=${tableCount}`, `rows=${rowCount}`, `headers=${headerCount}`, `forms=${formCount}`, `fields=${fieldCount}`]
  const mark = (name: string, present: boolean) => markers.push(`${name}=${present ? 1 : 0}`)

  if (routeName === 'html-user-list') {
    markers.push(`users=${Math.max(0, rowCount - 1)}`)
    mark('user1', htmlHasText(text, 'User 1') && htmlHasText(text, 'user1@example.com'))
    mark('user100', htmlHasText(text, 'User 100') && htmlHasText(text, 'user100@example.com'))
  } else if (routeName === 'html-user-detail') {
    mark('user42', htmlHasText(text, 'User 42') && htmlHasText(text, 'user42@example.com'))
    mark('role', htmlHasText(text, 'admin') || htmlHasText(text, 'editor') || htmlHasText(text, 'viewer'))
  } else if (routeName.startsWith('html-dashboard')) {
    mark('metrics', htmlHasText(text, 'Revenue') && htmlHasText(text, 'Orders') && htmlHasText(text, 'Customers') && htmlHasText(text, 'Conversion'))
    mark('orders-table', htmlHasText(text, 'Recent Orders') && htmlHasText(text, '#1000'))
    mark('products-table', htmlHasText(text, 'Top Products') && htmlHasText(text, 'Product 1'))
    mark('filtered', request.path.includes('status=shipped') ? htmlHasText(text, 'shipped') : true)
  } else if (routeName.startsWith('webform')) {
    mark('account-form', htmlHasText(text, 'Account WebForm'))
    mark('sections', htmlHasText(text, 'Account') && htmlHasText(text, 'Contact') && htmlHasText(text, 'Billing') && htmlHasText(text, 'Compliance'))
    mark('submit', htmlHasText(text, 'Submit'))
  } else if (routeName.startsWith('html-datagrid') || routeName.startsWith('datagrid-mix')) {
    markers.push(`employees=${Math.max(0, rowCount - 1)}`)
    mark('employee-grid', htmlHasText(text, 'Employee DataGrid') && htmlHasText(text, 'HR Dashboard'))
    mark('summary', htmlHasText(text, 'Active') && htmlHasText(text, 'Avg Score') && htmlHasText(text, 'Total Revenue'))
  }

  return `html-semantic:${markers.join(';')}`
}

function responseContract(body: Buffer, expected: ResponseProbe['expectedKind'], bodyHash: string): string {
  if (expected === 'json') {
    const parsed = JSON.parse(body.toString('utf8')) as unknown
    return `json:${jsonShape(parsed)}`
  }
  if (expected === 'html') {
    const html = body.toString('utf8')
    const tags = ['html', 'head', 'body', 'main', 'section', 'form', 'table', 'thead', 'tbody', 'tr', 'input', 'button', 'script', 'style']
    const counts = tags.map(tag => `${tag}=${countHtmlTag(html, tag)}`).join(';')
    const doctype = /<!doctype\s+html/i.test(html) ? 1 : 0
    const title = firstHtmlText(html, 'title')
    const h1 = firstHtmlText(html, 'h1')
    return `html:doctype=${doctype};${counts};title=${title ?? '-'};h1=${h1 ?? '-'}`
  }
  return `binary:bytes=${body.length};sha256=${bodyHash}`
}

function validateProbeBody(body: Buffer, expected: ResponseProbe['expectedKind']): string[] {
  const validation = ['2xx', 'non-empty-body']
  if (expected === 'json') {
    JSON.parse(body.toString('utf8'))
    validation.push('json-parse-ok')
    return validation
  }
  if (expected === 'html') {
    const html = body.toString('utf8')
    if (!/<(?:!doctype\s+html|html|body|table|form|main|section)\b/i.test(html)) {
      throw new Error('HTML response body does not contain expected document/template markers')
    }
    validation.push('html-marker-ok')
    return validation
  }
  validation.push('binary-body-ok')
  return validation
}

function probeRouteResponse(fw: Framework, route: BenchRoute, port: number): Promise<ResponseProbe> {
  const request = representativeRequest(route)
  const expectedKind = expectedResponseKind(route, request)
  const url = new URL(request.path, `http://localhost:${port}`)

  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: url.hostname,
      port: Number(url.port),
      path: `${url.pathname}${url.search}`,
      method: request.method,
      headers: request.headers || route.headers || { 'Content-Type': 'application/json' },
    }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', chunk => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
      res.on('end', () => {
        try {
          const body = Buffer.concat(chunks)
          const statusCode = res.statusCode ?? 0
          const contentType = String(res.headers['content-type'] || '').toLowerCase()
          if (statusCode < 200 || statusCode >= 300) {
            throw new Error(`preflight returned HTTP ${statusCode}`)
          }
          if (body.length === 0) {
            throw new Error('preflight returned an empty body')
          }
          if (!contentTypeMatches(contentType, expectedKind)) {
            throw new Error(`preflight content-type mismatch: expected ${expectedKind}, got "${contentType || 'none'}"`)
          }
          const validation = validateProbeBody(body, expectedKind)
          const bodyHash = shortHash(body)
          const contract = responseContract(body, expectedKind, bodyHash)
          const semanticContract = semanticResponseContract(route, request, body, expectedKind, bodyHash)
          resolve({
            statusCode,
            contentType,
            bodyBytes: body.length,
            bodyHash,
            contract,
            contractHash: shortHash(contract),
            semanticContract,
            semanticContractHash: shortHash(semanticContract),
            expectedKind,
            validation,
          })
        } catch (error: any) {
          reject(new Error(`${fw} ${route.name} preflight failed: ${error.message || error}`))
        }
      })
    })
    req.on('error', error => reject(new Error(`${fw} ${route.name} preflight failed: ${error.message}`)))
    if (request.body) req.write(request.body)
    req.end()
  })
}

async function probeMixedRoutePool(fw: Framework, port: number): Promise<MixedRouteProbeSummary> {
  const probes: MixedRouteProbe[] = []
  const expectedKinds: Record<ResponseProbe['expectedKind'], number> = {
    json: 0,
    html: 0,
    binary: 0,
  }

  for (const route of MIXED_ROUTE_POOL) {
    const probe = await probeRouteResponse(fw, route, port)
    expectedKinds[probe.expectedKind]++
    probes.push({
      name: route.name,
      path: route.path,
      method: route.method,
      statusCode: probe.statusCode,
      contentType: probe.contentType,
      bodyBytes: probe.bodyBytes,
      bodyHash: probe.bodyHash,
      contract: probe.contract,
      contractHash: probe.contractHash,
      semanticContract: probe.semanticContract,
      semanticContractHash: probe.semanticContractHash,
      expectedKind: probe.expectedKind,
      validation: probe.validation,
    })
  }

  const contractSignature = probes
    .map(probe => `${probe.method} ${probe.path} ${probe.statusCode} ${probe.expectedKind} ${probe.contractHash}`)
    .join('\n')
  const semanticContractSignature = probes
    .map(probe => `${probe.method} ${probe.path} ${probe.statusCode} ${probe.expectedKind} ${probe.semanticContractHash}`)
    .join('\n')
  const bodySignature = probes
    .map(probe => `${probe.method} ${probe.path} ${probe.statusCode} ${probe.expectedKind} ${probe.bodyBytes} ${probe.bodyHash}`)
    .join('\n')

  return {
    routeCount: MIXED_ROUTE_POOL.length,
    probedRoutes: probes.length,
    expectedKinds,
    bodyBytesTotal: probes.reduce((sum, probe) => sum + probe.bodyBytes, 0),
    bodyHash: shortHash(bodySignature),
    contractHash: shortHash(contractSignature),
    semanticContractHash: shortHash(semanticContractSignature),
    probes,
  }
}

async function probeRequestVariants(fw: Framework, route: BenchRoute, port: number): Promise<RequestVariantProbeSummary | undefined> {
  if (!route.requests || route.requests.length === 0) return undefined

  const probes: RequestVariantProbe[] = []
  const expectedKinds: Record<ResponseProbe['expectedKind'], number> = {
    json: 0,
    html: 0,
    binary: 0,
  }

  for (let index = 0; index < route.requests.length; index++) {
    const request = route.requests[index]
    const variantRoute: BenchRoute = {
      ...route,
      name: `${route.name}#${index + 1}`,
      path: request.path,
      method: request.method,
      body: request.body,
      headers: request.headers,
      requests: undefined,
    }
    const probe = await probeRouteResponse(fw, variantRoute, port)
    expectedKinds[probe.expectedKind]++
    probes.push({
      index,
      name: route.name,
      path: request.path,
      method: request.method,
      statusCode: probe.statusCode,
      contentType: probe.contentType,
      bodyBytes: probe.bodyBytes,
      bodyHash: probe.bodyHash,
      contract: probe.contract,
      contractHash: probe.contractHash,
      semanticContract: probe.semanticContract,
      semanticContractHash: probe.semanticContractHash,
      expectedKind: probe.expectedKind,
      validation: probe.validation,
    })
  }

  const contractSignature = probes
    .map(probe => `${probe.index} ${probe.method} ${probe.path} ${probe.statusCode} ${probe.expectedKind} ${probe.contractHash}`)
    .join('\n')
  const semanticContractSignature = probes
    .map(probe => `${probe.index} ${probe.method} ${probe.path} ${probe.statusCode} ${probe.expectedKind} ${probe.semanticContractHash}`)
    .join('\n')
  const bodySignature = probes
    .map(probe => `${probe.index} ${probe.method} ${probe.path} ${probe.statusCode} ${probe.expectedKind} ${probe.bodyBytes} ${probe.bodyHash}`)
    .join('\n')

  return {
    requestCount: route.requests.length,
    probedRequests: probes.length,
    expectedKinds,
    bodyBytesTotal: probes.reduce((sum, probe) => sum + probe.bodyBytes, 0),
    bodyHash: shortHash(bodySignature),
    contractHash: shortHash(contractSignature),
    semanticContractHash: shortHash(semanticContractSignature),
    probes,
  }
}

async function runBench(
  fw: Framework,
  route: BenchRoute,
  port: number,
): Promise<BenchResult> {
  const url = `http://localhost:${port}${route.path}`
  const responseProbe = await probeRouteResponse(fw, route, port)
  const requestProbe = await probeRequestVariants(fw, route, port)

  const run = (duration: number) => autocannon({
    url: route.requests ? `http://localhost:${port}` : url,
    method: route.method,
    body: route.body,
    connections: CONNECTIONS,
    duration,
    pipelining: PIPELINING,
    headers: route.headers || { 'Content-Type': 'application/json' },
    requests: route.requests,
  })
  let result = await run(DURATION)
  const hasNoCompletedResponses = () =>
    Number((result as any)['2xx'] || 0) === 0
    && Number((result as any).non2xx || 0) === 0
    && Number(result.errors || 0) === 0
    && Number(result.timeouts || 0) === 0
  if (hasNoCompletedResponses()) {
    for (const retryDuration of SLOW_ROW_RETRY_DURATIONS) {
      console.warn(`  ! ${fw} ${route.name} produced no completed samples; retrying with ${retryDuration}s duration`)
      result = await run(Math.max(retryDuration, DURATION))
      if (!hasNoCompletedResponses()) break
    }
  }
  if (hasNoCompletedResponses()) {
    throw new Error(`${fw} ${route.name} produced no completed responses`)
  }
  assertOnly2xx(fw, route.name, result)

  return {
    framework: fw,
    route: route.name,
    category: route.category,
    requestsPerSec: result.requests.average,
    latencyAvg: result.latency.average,
    latencyP99: result.latency.p99,
    throughputBytes: result.throughput.average,
    ioBytesPerRequest: result.requests.average > 0 ? result.throughput.average / result.requests.average : 0,
    errors: result.errors,
    timeouts: result.timeouts,
    responses2xx: Number((result as any)['2xx'] || 0),
    non2xx: Number((result as any).non2xx || 0),
    statusCodeStats: (result as any).statusCodeStats || {},
    responseProbe,
    requestProbe,
  }
}

// ── Run mixed-route benchmark (random access across many routes) ────────

async function runMixedBench(
  fw: Framework,
  port: number,
  duration: number,
): Promise<BenchResult> {
  const baseUrl = `http://localhost:${port}`
  const mixedProbe = await probeMixedRoutePool(fw, port)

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
  assertOnly2xx(fw, `mixed-${MIXED_ROUTE_POOL.length}-routes`, result)

  return {
    framework: fw,
    route: `mixed-${MIXED_ROUTE_POOL.length}-routes`,
    category: 'mixed',
    requestsPerSec: result.requests.average,
    latencyAvg: result.latency.average,
    latencyP99: result.latency.p99,
    throughputBytes: result.throughput.average,
    ioBytesPerRequest: result.requests.average > 0 ? result.throughput.average / result.requests.average : 0,
    errors: result.errors,
    timeouts: result.timeouts,
    responses2xx: Number((result as any)['2xx'] || 0),
    non2xx: Number((result as any).non2xx || 0),
    statusCodeStats: (result as any).statusCodeStats || {},
    mixedProbe,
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

  const frameworks = ALL_FRAMEWORKS

  console.log(`\n${'═'.repeat(90)}`)
  console.log(`  ${category.toUpperCase()} BENCHMARKS  (${DURATION}s × ${CONNECTIONS} connections)`)
  console.log(`${'═'.repeat(90)}`)

  // Print framework legend for frameworks present in this category
  const presentFws = [...new Set(filtered.map(r => r.framework))]
  if (presentFws.length > 0) {
    console.log(`  Frameworks:`)
    for (const fw of presentFws) {
      console.log(`    ${fw.padEnd(16)} ${FRAMEWORK_DESC[fw]}`)
    }
  }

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
  const frameworks = ALL_FRAMEWORKS

  console.log(`\n${'═'.repeat(90)}`)
  console.log('  SUMMARY — Coverage and validation')
  console.log(`${'═'.repeat(90)}`)
  console.log('  Performance comparisons are category-local; overall averages would mix unlike capabilities.')

  // Print framework legend
  const presentFws = frameworks.filter(fw => results.some(r => r.framework === fw))
  if (presentFws.length > 0) {
    console.log(`  Frameworks:`)
    for (const fw of presentFws) {
      console.log(`    ${fw.padEnd(16)} ${FRAMEWORK_DESC[fw]}`)
    }
  }

  for (const fw of frameworks) {
    const fwResults = results.filter(r => r.framework === fw)
    if (fwResults.length === 0) continue

    const categories = [...new Set(fwResults.map(r => r.category))]
    const totalErrors = fwResults.reduce((s, r) => s + r.errors, 0)
    const totalTimeouts = fwResults.reduce((s, r) => s + r.timeouts, 0)
    const totalNon2xx = fwResults.reduce((s, r) => s + r.non2xx, 0)

    console.log(
      `  ${fw.padEnd(16)} ` +
      `${String(fwResults.length).padStart(3)} rows   ` +
      `${String(categories.length).padStart(2)} categories   ` +
      `${totalErrors} errors   ${totalTimeouts} timeouts   ${totalNon2xx} non-2xx`
    )
  }

  console.log()
}

// ── Print mixed-route results ───────────────────────────────────────────

function printMixedResults(results: BenchResult[]) {
  const mixed = results.filter(r => r.category === 'mixed')
  if (mixed.length === 0) return

  const frameworks = ALL_FRAMEWORKS

  console.log(`\n${'═'.repeat(90)}`)
  console.log(`  MIXED-ROUTE BENCHMARKS  (random access across many routes)`)
  console.log(`${'═'.repeat(90)}`)

  // Print framework legend
  const presentFws = frameworks.filter(fw => mixed.some(r => r.framework === fw))
  if (presentFws.length > 0) {
    console.log(`  Frameworks:`)
    for (const fw of presentFws) {
      console.log(`    ${fw.padEnd(16)} ${FRAMEWORK_DESC[fw]}`)
    }
  }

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

interface CliOptions {
  filter: BenchFilter | undefined
  frameworkTarget: string | undefined
  frameworks: Framework[]
  jsonPath: string | undefined
}

function parseCliArgs(argv: string[]): CliOptions {
  const positional: string[] = []
  let jsonPath: string | undefined

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--json') {
      jsonPath = argv[++i]
    } else if (arg.startsWith('--json=')) {
      jsonPath = arg.slice('--json='.length)
    } else {
      positional.push(arg)
    }
  }

  const first = positional[0]
  const firstIsFrameworkTarget = positional.length === 1 && first !== 'all' && isFrameworkTarget(first)
  const rawFilter = firstIsFrameworkTarget ? undefined : first
  const rawFramework = firstIsFrameworkTarget ? first : positional[1]
  const filter = rawFilter && rawFilter !== 'all'
    ? parseFilter(rawFilter)
    : undefined

  return {
    filter,
    frameworkTarget: rawFramework,
    frameworks: resolveFrameworks(rawFramework),
    jsonPath: jsonPath ? path.resolve(process.cwd(), jsonPath) : undefined,
  }
}

function isFrameworkTarget(value: string | undefined): boolean {
  if (!value) return false
  return value === 'core'
    || value === 'node'
    || value === 'js'
    || value === 'all-core'
    || value === 'all'
    || value === 'rust'
    || value === 'reactor'
    || value === 'reactor-custom'
    || (ALL_FRAMEWORKS as string[]).includes(value)
}

function parseFilter(value: string): BenchFilter {
  if ((RESULT_CATEGORIES as string[]).includes(value) || value === 'mixed') {
    return value as BenchCategory
  }
  if (value === 'html' || value === 'template' || value === 'complex' || value === 'island' || value === 'hooks') {
    return value
  }
  throw new Error(`Unknown benchmark category "${value}". Use all, ${RESULT_CATEGORIES.join(', ')}, html, template, island, hooks, or mixed.`)
}

function resolveFrameworks(value: string | undefined): Framework[] {
  if (!value || value === 'reactor' || value === 'reactor-noplugin') return DEFAULT_FRAMEWORKS
  if (value === 'reactor-custom') return ['reactor-custom-noplugin']
  if (value === 'core' || value === 'node' || value === 'js' || value === 'all-core') return CORE_FRAMEWORKS
  if (value === 'all') return ALL_FRAMEWORKS
  if (value === 'rust') return ['spidermonkey']
  if ((ALL_FRAMEWORKS as string[]).includes(value)) return [value as Framework]
  throw new Error(`Unknown framework target "${value}". Use reactor, core, all, rust, or a framework name.`)
}

const cli = parseCliArgs(process.argv.slice(2))

// Hard timeout — kill process if it takes too long
const TIMEOUT_MS = cli.frameworkTarget === 'all' || cli.frameworkTarget === 'core' || cli.frameworkTarget === 'node' || cli.frameworkTarget === 'js' || cli.frameworkTarget === 'all-core'
  ? 420_000
  : 60_000
const hardTimeout = setTimeout(() => {
  console.error(`\n⏱ Benchmark timed out after ${TIMEOUT_MS / 1000}s — forcing exit`)
  process.exit(1)
}, TIMEOUT_MS)
hardTimeout.unref()

async function main() {
  const filter = cli.filter
  const frameworks = cli.frameworks
  const allResults: BenchResult[] = []
  const resourceMetrics: RuntimeResourceMetric[] = []
  const MIXED_DURATION = 3  // longer duration for mixed-route to get stable results
  const startedAt = new Date().toISOString()
  const selectedRoutes = filter === 'mixed'
    ? []
    : ROUTES.filter(route => routeMatchesFilter(route, filter))

  for (const fw of frameworks) {
    const routesForFramework = filter === 'mixed'
      ? []
      : selectedRoutes.filter(route => frameworkSupportsRoute(fw, route))
    const shouldRunMixed = (!filter || filter === 'mixed') && frameworkSupportsMixedRoutePool(fw)

    if (routesForFramework.length === 0 && !shouldRunMixed) {
      console.log(`\n- Skipping ${fw}: no routes in selected equivalent category`)
      continue
    }

    console.log(`\n🔧 Starting ${fw}...`)
    const server = await startServer(fw)
    const resourcePid = server.pid || process.pid
    const resourceScope = server.resourceScope || 'process'
    const readResourceSample = resourceScope === 'child-process' ? readProcTreeSample : readProcSample
    const resourceStart = readResourceSample(resourcePid)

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
      for (const route of routesForFramework) {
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
    if (shouldRunMixed) {
      console.log(`  Benchmarking ${fw} mixed-route (${MIXED_ROUTE_POOL.length} routes, ${MIXED_DURATION}s)...`)
      try {
        const result = await runMixedBench(fw, server.port, MIXED_DURATION)
        allResults.push(result)
      } catch (err: any) {
        console.error(`  ✗ ${fw} mixed-route failed: ${err.message}`)
      }
    }

    const resourceEnd = readResourceSample(resourcePid)
    const resourceMetric = diffProcSample(fw, resourceScope, resourceStart, resourceEnd)
    if (resourceMetric) resourceMetrics.push(resourceMetric)

    console.log(`  Stopping ${fw}...`)
    await server.close()
  }

  // Print results
  for (const category of RESULT_CATEGORIES) {
    if (!filter || routeMatchesFilter({ name: category, path: '', method: 'GET', category }, filter)) printResults(allResults, category)
  }
  if (!filter || filter === 'mixed') printMixedResults(allResults)
  printSummary(allResults)

  const written = writeBenchmarkReport({
    jsonPath: cli.jsonPath,
    command: process.argv,
    startedAt,
    endedAt: new Date().toISOString(),
    durationSeconds: DURATION,
    mixedDurationSeconds: MIXED_DURATION,
    connections: CONNECTIONS,
    pipelining: PIPELINING,
    frameworks,
    frameworkDescriptions: FRAMEWORK_DESC,
    routes: selectedRoutes,
    mixedRouteCount: MIXED_ROUTE_POOL.length,
    results: allResults,
    resourceMetrics,
  })

  if (written.jsonPath) console.log(`  JSON report: ${written.jsonPath}`)
  if (written.jsonPath) console.log('  View report: pnpm --filter server-reactor-benchmark report:server')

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
