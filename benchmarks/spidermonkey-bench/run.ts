#!/usr/bin/env npx tsx
/**
 * Full Benchmark Runner — ALL server implementations.
 *
 * Node.js servers (from server-reactor-benchmark, run via tsx):
 *   express, fastify, reactor-standard (full JSX tree), reactor-mix (direct-mode API + JSX),
 *   nunjucks, fastify-ejs, fastify-mvc
 *
 * Rust servers (spawned as binaries):
 *   spidermonkey
 *
 * Usage:
 *   npx tsx run.ts
 *   npx tsx run.ts --duration 5 --connections 100 --pipelining 10
 *   npx tsx run.ts --only node          # only Node.js servers
 *   npx tsx run.ts --only rust          # only Rust servers
 */

import autocannon from 'autocannon'
import { spawn, execSync } from 'child_process'
import http from 'http'
import fs from 'fs'
import path from 'path'

// ── Config ──────────────────────────────────────────────────────────────

const DEFAULT_DURATION = 5
const DEFAULT_CONNECTIONS = 50
const DEFAULT_PIPELINING = 10

const args = process.argv.slice(2)
function getArg(name: string, def: number): number {
  const idx = args.indexOf(`--${name}`)
  return idx >= 0 && args[idx + 1] ? Number(args[idx + 1]) : def
}
function hasFlag(name: string): boolean {
  return args.includes(`--${name}`)
}

const DURATION = getArg('duration', DEFAULT_DURATION)
const CONNECTIONS = getArg('connections', DEFAULT_CONNECTIONS)
const PIPELINING = getArg('pipelining', DEFAULT_PIPELINING)
const ONLY = hasFlag('only') ? args[args.indexOf('--only') + 1] : 'all'  // node | rust | all
const SM_EXECUTION_HEADS = getArg('sm-heads', Number(process.env.REACTOR_SM_HEADS || 1))
const SM_RUNTIME_SLOTS_PER_HEAD = getArg('sm-runtime-slots', Number(process.env.REACTOR_SM_RUNTIME_SLOTS_PER_HEAD || 1))

const REACTOR_BENCH = path.resolve(__dirname, '..', '..', 'server-reactor-benchmark')

// ── All servers ────────────────────────────────────────────────────────

interface ServerDef {
  name: string
  desc: string
  port: number
  type: 'node' | 'rust'
  key?: string  // key for start-server.ts
}

const SERVERS: ServerDef[] = [
  // Node.js servers (from server-reactor-benchmark, started via tsx)
  { name: 'express',         desc: 'Express (string concat)',               port: 4080, type: 'node', key: 'express' },
  { name: 'fastify',         desc: 'Fastify (radix router)',                port: 4081, type: 'node', key: 'fastify' },
  { name: 'reactor-standard', desc: 'Reactor standard (JSX writer tree)',    port: 4082, type: 'node', key: 'reactor-standard' },
  { name: 'reactor-mix',      desc: 'Reactor mix (direct API + JSX)',        port: 4083, type: 'node', key: 'reactor-mix' },
  { name: 'nunjucks',        desc: 'Express + Nunjucks templates',          port: 4084, type: 'node', key: 'nunjucks' },
  { name: 'fastify-ejs',     desc: 'Fastify + EJS templates',              port: 4085, type: 'node', key: 'fastify-ejs' },
  { name: 'fastify-mvc',     desc: 'Fastify + MVC + EJS',                  port: 4086, type: 'node', key: 'fastify-mvc' },
  // Rust servers (spawned as binaries)
  { name: 'spidermonkey',    desc: 'Rust + SpiderMonkey (mozjs IIFE)',      port: 4091, type: 'rust' },
]

interface BenchRoute {
  name: string
  path: string
  method: 'GET' | 'POST'
  body?: string
  category: string
}

const ROUTES: BenchRoute[] = [
  // Simple API
  { name: '/api/ping',    path: '/api/ping',              method: 'GET', category: 'simple' },
  { name: '/api/users',   path: '/api/users',             method: 'GET', category: 'simple' },
  { name: '/api/users/1', path: '/api/users/1',           method: 'GET', category: 'simple' },
  { name: '/api/compute', path: '/api/compute?n=1000',    method: 'GET', category: 'simple' },
  // HTML
  { name: '/html/users',  path: '/html/users',            method: 'GET', category: 'html' },
  { name: '/html/users/1',path: '/html/users/1',          method: 'GET', category: 'html' },
  { name: '/html/dashboard', path: '/html/dashboard',     method: 'GET', category: 'html' },
  // Complex (stateful, aggregation)
  { name: '/api/echo',    path: '/api/echo',              method: 'POST', body: JSON.stringify({ hello: 'world' }), category: 'complex' },
  { name: '/api/orders',  path: '/api/orders',            method: 'POST', body: JSON.stringify({ productId: 1, quantity: 2 }), category: 'complex' },
]

// ── Helpers ──────────────────────────────────────────────────────────────

function waitReady(port: number, timeout = 10000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now()
    const check = () => {
      http.get(`http://localhost:${port}/api/ping`, (res) => {
        res.resume()
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
          resolve()
          return
        }
        if (Date.now() - start > timeout) reject(new Error(`Port ${port} returned ${res.statusCode}`))
        else setTimeout(check, 100)
      }).on('error', () => {
        if (Date.now() - start > timeout) reject(new Error(`Port ${port} not ready`))
        else setTimeout(check, 100)
      })
    }
    check()
  })
}

function killPort(port: number) {
  try { execSync(`lsof -ti:${port} | xargs kill -9 2>/dev/null`, { stdio: 'ignore' }) } catch {}
}

function formatNum(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M'
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K'
  return n.toFixed(0)
}

function formatLatency(ms: number): string {
  if (ms >= 1) return ms.toFixed(2) + 'ms'
  return (ms * 1000).toFixed(0) + 'µs'
}

// ── Benchmark runner ─────────────────────────────────────────────────────

interface BenchResult {
  server: string
  route: string
  category: string
  reqSec: number
  latencyAvg: number
  latencyP99: number
  throughput: number
  errors: number
  non2xx: number
}

async function benchRoute(server: ServerDef, route: BenchRoute): Promise<BenchResult> {
  const url = `http://localhost:${server.port}${route.path}`
  const result = await autocannon({
    url,
    method: route.method,
    body: route.body,
    connections: CONNECTIONS,
    duration: DURATION,
    pipelining: PIPELINING,
    headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
  })
  const non2xx = (result as any).non2xx ?? 0
  const errors = result.errors + result.timeouts
  if (non2xx > 0) {
    throw new Error(`non-2xx responses: ${non2xx}`)
  }
  if (errors > 0) {
    throw new Error(`transport errors/timeouts: ${errors}`)
  }
  return {
    server: server.name,
    route: route.name,
    category: route.category,
    reqSec: result.requests.average,
    latencyAvg: result.latency.average,
    latencyP99: result.latency.p99,
    throughput: result.throughput.average,
    errors,
    non2xx,
  }
}

// ── Main ─────────────────────────────────────────────────────────────────

async function main() {
  const activeServers = SERVERS.filter(s => {
    if (ONLY === 'node') return s.type === 'node'
    if (ONLY === 'rust') return s.type === 'rust'
    return true
  })

  console.log('═══════════════════════════════════════════════════════════════')
  console.log('  Full Benchmark — All Server Implementations')
  console.log('═══════════════════════════════════════════════════════════════')
  console.log(`  Duration: ${DURATION}s | Connections: ${CONNECTIONS} | Pipelining: ${PIPELINING}`)
  console.log(`  SpiderMonkey topology: execution_heads=${SM_EXECUTION_HEADS} runtime_slots_per_head=${SM_RUNTIME_SLOTS_PER_HEAD}`)
  if (SM_RUNTIME_SLOTS_PER_HEAD > 1) {
    console.log('  Note: runtime_slots_per_head>1 is accepted as M:N topology metadata; current safe engine clamps active slots to 1/head until slot threads land.')
  }
  console.log()
  console.log('  Servers:')
  for (const s of activeServers) console.log(`    ${s.name.padEnd(16)} ${s.desc}`)
  console.log()

  const results: BenchResult[] = []
  const procs: { name: string; proc: any; port: number }[] = []

  // ── Start Node.js servers (via start-server.ts + tsx) ────────────────
  const WORKSPACE_ROOT = path.resolve(__dirname, '..', '..', '..', '..')
  for (const s of activeServers.filter(s => s.type === 'node')) {
    console.log(`[start] ${s.name} on :${s.port}`)
    const env = { ...process.env, PORT: String(s.port) }
    const proc = spawn('npx', ['tsx', path.join(__dirname, 'start-server.ts'), s.key!], {
      cwd: WORKSPACE_ROOT, env, stdio: 'pipe',
    })
    proc.stdout.on('data', (d: Buffer) => process.stdout.write(`[${s.name}] ${d}`))
    proc.stderr.on('data', (d: Buffer) => process.stderr.write(`[${s.name}] ${d}`))
    procs.push({ name: s.name, proc, port: s.port })
  }

  // ── Start Rust SpiderMonkey ──────────────────────────────────────────
  const sm = activeServers.find(s => s.name === 'spidermonkey')
  if (sm) {
    const smBin = path.resolve(__dirname, '..', '..', '..', '..', 'rust', 'target', 'debug', 'server')
    try {
      fs.accessSync(smBin, fs.constants.X_OK)
      console.log(`[start] ${sm.name} on :${sm.port}`)
      const smEnv = {
        ...process.env,
        LD_LIBRARY_PATH: path.resolve(__dirname, '..', '..', '..', '..', 'cpp', 'reactor-sm', 'build'),
        RUST_LOG: 'warn',
      }
      const smProc = spawn(smBin, [
        '--port=' + sm.port,
        '--dir=' + path.join(__dirname, 'servers'),
        '--execution-heads=' + SM_EXECUTION_HEADS,
        '--runtime-slots-per-head=' + SM_RUNTIME_SLOTS_PER_HEAD,
      ], {
        cwd: __dirname, env: smEnv, stdio: 'pipe',
      })
      smProc.stdout.on('data', (d: Buffer) => process.stdout.write(`[spidermonkey] ${d}`))
      smProc.stderr.on('data', (d: Buffer) => process.stderr.write(`[spidermonkey] ${d}`))
      procs.push({ name: sm.name, proc: smProc, port: sm.port })
    } catch {
      console.log(`[skip] ${sm.name} — binary not found`)
    }
  }

  // ── Wait for all servers ─────────────────────────────────────────────
  console.log('\n[wait] Waiting for servers to be ready...')
  const startedServers = procs.map(p => p.name)
  for (const s of activeServers.filter(s => startedServers.includes(s.name))) {
    try {
      await waitReady(s.port, 15000)
      console.log(`  ✓ ${s.name} ready on :${s.port}`)
    } catch (e) {
      console.error(`  ✗ ${s.name} failed to start on :${s.port}`)
    }
  }

  // ── Run benchmarks ──────────────────────────────────────────────────
  console.log('\n[bench] Running benchmarks...\n')

  const runningServers = activeServers.filter(s => startedServers.includes(s.name))

  for (const route of ROUTES) {
    console.log(`── ${route.name} (${route.category}) ──`)
    for (const server of runningServers) {
      try {
        const r = await benchRoute(server, route)
        results.push(r)
        console.log(`  ${server.name.padEnd(16)} ${formatNum(r.reqSec).padStart(8)} req/s  avg:${formatLatency(r.latencyAvg).padStart(8)}  p99:${formatLatency(r.latencyP99).padStart(8)}  err:${r.errors}`)
      } catch (e: any) {
        console.log(`  ${server.name.padEnd(16)} FAILED: ${e.message}`)
      }
    }
    console.log()
  }

  // ── Cleanup ─────────────────────────────────────────────────────────
  console.log('[cleanup] Stopping servers...')
  for (const p of procs) {
    p.proc.kill('SIGTERM')
    killPort(p.port)
  }

  // ── Summary table ───────────────────────────────────────────────────
  console.log('\n═══════════════════════════════════════════════════════════════')
  console.log('  Summary (req/s)')
  console.log('═══════════════════════════════════════════════════════════════\n')

  const serverNames = runningServers.map(s => s.name)
  const colWidth = 14
  const nameCol = 18

  let header = 'Route'.padEnd(nameCol)
  for (const n of serverNames) header += n.padEnd(colWidth)
  console.log(header)
  console.log('─'.repeat(header.length))

  for (const route of ROUTES) {
    let row = route.name.padEnd(nameCol)
    for (const server of serverNames) {
      const r = results.find(x => x.server === server && x.route === route.name)
      row += (r ? formatNum(r.reqSec) : '—').padEnd(colWidth)
    }
    console.log(row)
  }

  // Speedup vs express
  console.log('─'.repeat(header.length))
  for (const route of ROUTES) {
    const base = results.find(x => x.server === 'express' && x.route === route.name)
    if (!base) continue
    let row = (route.name + ' vs express').padEnd(nameCol)
    for (const server of serverNames) {
      const r = results.find(x => x.server === server && x.route === route.name)
      if (r && base.reqSec > 0) {
        const speedup = (r.reqSec / base.reqSec).toFixed(1) + 'x'
        row += speedup.padEnd(colWidth)
      } else {
        row += '—'.padEnd(colWidth)
      }
    }
    console.log(row)
  }

  console.log('\n═══════════════════════════════════════════════════════════════')
  console.log(`  Config: ${CONNECTIONS}c/${PIPELINING}p/${DURATION}s`)
  console.log('═══════════════════════════════════════════════════════════════')
}

main().catch(e => {
  console.error('Benchmark failed:', e)
  process.exit(1)
})
