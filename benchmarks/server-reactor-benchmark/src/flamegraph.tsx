/**
 * Flame graph profiler using node --prof + inspector CPU profile.
 * 
 * Usage:
 *   npx tsx src/flamegraph.ts              # profile standard reactor
 *   npx tsx src/flamegraph.ts custom       # profile reactor-custom  
 *   npx tsx src/flamegraph.ts both         # profile both
 */

import { Session } from 'inspector'
import fs from 'fs'
import path from 'path'
import http from 'http'
import {
  createReactorCenter, useRequest, useState, useMemo, $static, StaticWriter,
  EdgeWriter, memo, executeToString, RenderMode,
  type WriterNode,
} from 'server-reactor'
import { Json, HtmlPage, useBodyParser } from 'server-reactor-stdlib'
import { USERS, PRODUCTS, ORDERS, METRICS } from './shared.js'

const OUT_DIR = path.resolve(import.meta.dirname, '..', 'flamegraphs')
const N_PING = 10000
const N_DASHBOARD = 3000
const BATCH = 50

// ── Components (same as reactor.tsx) ───────────────────────────────────

const StaticStyle = $static(() => <style>{`body{font-family:sans-serif;margin:2rem}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:8px 12px;text-align:left}th{background:#f5f5f5;font-weight:600}tr:nth-child(even){background:#fafafa}`}</style>)
const StaticHead = $static(() => <thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Role</th><th>Active</th></tr></thead>)

function UserListPage(): WriterNode {
  const req = useRequest()
  const users = useMemo(() => {
    const { active, role } = req.query
    let result = USERS
    if (active === 'true') result = result.filter(u => u.active)
    if (role) result = result.filter(u => u.role === role)
    return result
  }, [req.query])
  return (
    <HtmlPage title="User List">
      {StaticStyle}
      <h1>User List</h1>
      <p>Total: {users.length} users</p>
      <table>
        {StaticHead}
        {new StaticWriter(users.map(u =>
          `<tr><td>${u.id}</td><td>${u.name}</td><td>${u.email}</td><td>${u.role}</td><td>${u.active ? 'Yes' : 'No'}</td></tr>`
        ).join(''))}
      </table>
    </HtmlPage>
  )
}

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

function BenchRouter(): WriterNode {
  const req = useRequest()
  const path = req.path as string
  if (path === '/api/ping') return ApiPing()
  if (path === '/api/users') return ApiUsers()
  if (path === '/html/users') return UserListPage()
  return <Json data={{ error: 'Not found' }} />
}

// ── Direct-mode API component ───────────────────────────────────────────

function handleApiDirect(): WriterNode {
  const { path, query } = useRequest()
  if (path === '/api/ping') return <Json data={{ pong: true }} />
  if (path === '/api/users') {
    let result = USERS
    if (query.active === 'true') result = result.filter(u => u.active)
    return <Json data={{ users: result, total: result.length }} />
  }
  return <Json data={{ error: 'Not found' }} />
}

// ── HTTP helpers ────────────────────────────────────────────────────────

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

function httpGet(port: number, reqPath: string): Promise<void> {
  return new Promise((resolve) => {
    http.get(`http://localhost:${port}${reqPath}`, (res) => {
      res.resume()
      res.on('end', () => resolve())
    }).on('error', () => resolve())
  })
}

async function loadBatch(port: number, reqPath: string, total: number, batchSize: number) {
  for (let i = 0; i < total; i += batchSize) {
    const batch = []
    for (let j = 0; j < batchSize && i + j < total; j++) {
      batch.push(httpGet(port, reqPath))
    }
    await Promise.all(batch)
  }
}

// ── Profile with inspector ──────────────────────────────────────────────

async function profileInProcess(label: string, port: number, useDirect: boolean) {
  const outDir = path.join(OUT_DIR, label)
  fs.mkdirSync(outDir, { recursive: true })
  const cpuProfilePath = path.join(outDir, 'profile.cpuprofile')

  console.log(`\n🔥 Profiling ${label} with V8 Inspector (port :${port})...`)

  const center = createReactorCenter(`flame-${label}`)
  if (useDirect) {
    center.registerSync(['request:http'], handleApiDirect, { mode: 'direct' })
    center.registerSync(['request:http'], BenchRouter)
  } else {
    center.register(['request:http'], BenchRouter)
  }

  // Start HTTP server
  const server = http.createServer((req, res) => {
    const url = req.url || '/'
    const [reqPath, queryStr] = url.split('?')
    const query: Record<string, string> = {}
    if (queryStr) {
      for (const pair of queryStr.split('&')) {
        const [k, v] = pair.split('=')
        query[decodeURIComponent(k)] = decodeURIComponent(v || '')
      }
    }
    const event = makeEvent(reqPath, req.method || 'GET', query)

    try {
      const writers = center.dispatchSync(event)
      const writer = writers[0]
      if (!writer) { res.writeHead(404); res.end('Not found'); return }

      const html = executeToString(writer)
      res.writeHead(200, { 'Content-Type': reqPath.startsWith('/api/') ? 'application/json' : 'text/html' })
      res.end(html)
    } catch (err: any) {
      res.writeHead(500); res.end(err.message)
    }
  })

  await new Promise<void>(resolve => server.listen(port, resolve))
  console.log(`  Server started on :${port}`)

  // Start V8 CPU profiling
  const session = new Session()
  session.connect()

  await new Promise<void>((resolve, reject) => {
    session.post('Profiler.enable', (err) => err ? reject(err) : resolve())
  })
  await new Promise<void>((resolve, reject) => {
    session.post('Profiler.start', (err) => err ? reject(err) : resolve())
  })

  // Warmup
  console.log(`  Warming up...`)
  await loadBatch(port, '/api/ping', 500, BATCH)

  // Profile /api/ping
  console.log(`  Profiling /api/ping (${N_PING} requests)...`)
  await loadBatch(port, '/api/ping', N_PING, BATCH)

  // Profile /html/users
  console.log(`  Profiling /html/users (${N_DASHBOARD} requests)...`)
  await loadBatch(port, '/html/users', N_DASHBOARD, BATCH)

  // Stop profiling
  const profile = await new Promise<any>((resolve, reject) => {
    session.post('Profiler.stop', (err, params) => err ? reject(err) : resolve(params.profile))
  })

  // Save profile
  fs.writeFileSync(cpuProfilePath, JSON.stringify(profile))
  console.log(`  ✅ Saved ${cpuProfilePath} (${(fs.statSync(cpuProfilePath).size / 1024).toFixed(1)} KB)`)

  // Print top functions by self time
  const nodes = profile.nodes || []
  const totalTicks = nodes.reduce((s: number, n: any) => s + (n.hitCount || 0), 0)
  
  const topSelf = [...nodes]
    .sort((a: any, b: any) => (b.hitCount || 0) - (a.hitCount || 0))
    .slice(0, 40)

  console.log(`\n  Top 40 functions by hit count (total ticks: ${totalTicks}):`)
  console.log(`  ${'Function'.padEnd(65)} ${'Hits'.padStart(8)} ${'Self%'.padStart(8)}`)
  for (const node of topSelf) {
    const hits = node.hitCount || 0
    const selfPct = totalTicks > 0 ? (hits / totalTicks * 100).toFixed(2) : '0'
    const fn = node.callFrame?.functionName || '(anonymous)'
    const url = node.callFrame?.url?.split('/').pop() || ''
    const line = node.callFrame?.lineNumber ?? ''
    const name = `${fn} (${url}:${line})`.slice(0, 63)
    console.log(`  ${name.padEnd(65)} ${String(hits).padStart(8)} ${selfPct.padStart(8)}%`)
  }

  server.close()
  return cpuProfilePath
}

// ── Main ────────────────────────────────────────────────────────────────

async function main() {
  const mode = process.argv[2] || 'both'
  fs.mkdirSync(OUT_DIR, { recursive: true })

  const profiles: string[] = []

  if (mode === 'standard' || mode === 'both') {
    const p = await profileInProcess('reactor', 3101, false)
    if (p) profiles.push(p)
  }

  if (mode === 'custom' || mode === 'both') {
    const p = await profileInProcess('reactor-custom', 3102, true)
    if (p) profiles.push(p)
  }

  console.log(`\n${'═'.repeat(80)}`)
  console.log(`  FLAME GRAPH RESULTS`)
  console.log(`${'═'.repeat(80)}`)
  console.log(`\n  CPU profiles saved:`)
  for (const p of profiles) {
    console.log(`    ${p}`)
  }
  console.log(`\n  To view flame graphs:`)
  console.log(`    1. Open Chrome DevTools → Performance tab → Load profile`)
  console.log(`    2. Or use speedscope:  npx speedscope ${profiles[0] || 'profile.cpuprofile'}`)
  console.log(`    3. Or use 0x:          npx 0x --visualize-only ${profiles[0] || 'profile.cpuprofile'}`)
  console.log()

  process.exit(0)
}

main().catch(err => {
  console.error('Flamegraph profiling failed:', err)
  process.exit(1)
})
