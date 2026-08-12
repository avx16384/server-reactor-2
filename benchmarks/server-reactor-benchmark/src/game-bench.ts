/**
 * Game API Benchmark Runner.
 * Tests a realistic multiplayer game API across frameworks.
 * Compares: performance (req/s, latency) + code complexity (lines of code).
 * 
 * Usage:
 *   npx tsx src/game-bench.ts          # run all game benchmarks
 *   npx tsx src/game-bench.ts reactor  # only reactor variants
 */

import autocannon from 'autocannon'

const fire = (autocannon as any).default || autocannon
import { startGameExpress } from './servers/game-express.js'
import { startGameFastify } from './servers/game-fastify.js'
import { startGameReactor } from './servers/game-reactor.js'
import { startGameReactorCustom } from './servers/game-reactor-custom.js'
import fs from 'fs'
import path from 'path'

type GameFramework = 'express' | 'fastify' | 'reactor' | 'reactor-custom'

const DURATION = 3
const CONNECTIONS = 50

interface GameBenchResult {
  framework: GameFramework
  route: string
  method: string
  requestsPerSec: number
  latencyAvg: number
  latencyP99: number
  errors: number
}

const RESULTS: GameBenchResult[] = []

// ── Server lifecycle ────────────────────────────────────────────────────

async function startServer(fw: GameFramework) {
  const basePort = { express: 4011, fastify: 4012, reactor: 4010, 'reactor-custom': 4013 }[fw]
  const port = basePort + Math.floor(Math.random() * 100)

  let handle: any
  switch (fw) {
    case 'express': handle = await startGameExpress(port); break
    case 'fastify': handle = await startGameFastify(port); break
    case 'reactor': handle = await startGameReactor(port); break
    case 'reactor-custom': handle = await startGameReactorCustom(port); break
  }

  return {
    server: handle.server,
    port: handle.port,
    close: () => new Promise<void>((resolve) => {
      if (fw === 'fastify') {
        handle.server.close(() => resolve())
      } else {
        handle.server.close(() => resolve())
      }
    }),
  }
}

// ── Game API load scenarios ──────────────────────────────────────────────

interface GameScenario {
  name: string
  method: 'GET' | 'POST'
  path: string
  body?: string
  setup?: (port: number) => Promise<string | void> // returns game/player ID if needed
}

const SCENARIOS: GameScenario[] = [
  // Simple reads
  { name: 'shop-items', method: 'GET', path: '/shop/items' },
  { name: 'shop-items-weapons', method: 'GET', path: '/shop/items?type=weapon' },
  { name: 'game-list', method: 'GET', path: '/game/list' },
  { name: 'leaderboard', method: 'GET', path: '/game/leaderboard' },

  // State mutations (simple)
  { name: 'player-create', method: 'POST', path: '/player/create', body: '{"name":"TestPlayer"}' },
  { name: 'game-create', method: 'POST', path: '/game/create', body: '{"name":"Host","maxPlayers":4}' },

  // Complex state mutations
  { name: 'game-join', method: 'POST', path: '/game/join', body: '{"name":"Joiner"}' },
  { name: 'game-start', method: 'POST', path: '/game/start', body: '{}' },
  { name: 'game-move-attack', method: 'POST', path: '/game/move', body: '{"playerId":"p1","action":"attack","targetId":"p2"}' },
  { name: 'game-move-heal', method: 'POST', path: '/game/move', body: '{"playerId":"p1","action":"heal","targetId":"p2"}' },
  { name: 'game-move-defend', method: 'POST', path: '/game/move', body: '{"playerId":"p1","action":"defend"}' },
  { name: 'shop-buy', method: 'POST', path: '/shop/buy', body: '{"playerId":"p1","itemId":"potion-1"}' },

  // Read with state
  { name: 'game-state', method: 'GET', path: '/game/state' },
  { name: 'game-players', method: 'GET', path: '/game/players' },
  { name: 'game-log', method: 'GET', path: '/game/log' },
  { name: 'player-stats', method: 'GET', path: '/player/stats' },
  { name: 'meta-stats', method: 'GET', path: '/stats' },
]

// ── Realistic game session simulation ────────────────────────────────────

async function runGameSession(port: number): Promise<void> {
  const http = await import('http')

  function post(path: string, body: any): Promise<any> {
    return new Promise((resolve, reject) => {
      const data = JSON.stringify(body)
      const req = http.request(`http://localhost:${port}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': String(data.length) },
      }, (res) => {
        let chunks = ''
        res.on('data', (c: Buffer) => { chunks += c.toString() })
        res.on('end', () => {
          try { resolve(JSON.parse(chunks)) } catch { resolve({}) }
        })
      })
      req.on('error', () => resolve({}))
      req.end(data)
    })
  }

  function get(path: string): Promise<any> {
    return new Promise((resolve) => {
      http.get(`http://localhost:${port}${path}`, (res) => {
        let chunks = ''
        res.on('data', (c: Buffer) => { chunks += c.toString() })
        res.on('end', () => {
          try { resolve(JSON.parse(chunks)) } catch { resolve({}) }
        })
      }).on('error', () => resolve({}))
    })
  }

  // Simulate a full game session
  const host = await post('/game/create', { name: 'Host', maxPlayers: 4, maxRounds: 10 })
  const gameId = host?.game?.id
  if (!gameId) return

  const hostPlayerId = host?.game?.hostId

  // Join players
  const p2 = await post(`/game/${gameId}/join`, { name: 'Player2' })
  const p3 = await post(`/game/${gameId}/join`, { name: 'Player3' })
  const p2Id = p2?.playerId
  const p3Id = p3?.playerId

  // Start game
  await post(`/game/${gameId}/start`, {})

  // Play rounds
  for (let round = 0; round < 5; round++) {
    if (hostPlayerId) await post(`/game/${gameId}/move`, { playerId: hostPlayerId, action: 'attack', targetId: p2Id })
    if (p2Id) await post(`/game/${gameId}/move`, { playerId: p2Id, action: 'heal', targetId: p2Id })
    if (p3Id) await post(`/game/${gameId}/move`, { playerId: p3Id, action: 'defend' })

    // Check state mid-game
    await get(`/game/${gameId}`)
    await get(`/game/${gameId}/log`)
  }

  // Buy items
  if (hostPlayerId) await post('/shop/buy', { playerId: hostPlayerId, itemId: 'potion-1' })
  if (p2Id) await post('/shop/buy', { playerId: p2Id, itemId: 'sword-1' })

  // Trade
  if (hostPlayerId && p2Id) await post(`/game/${gameId}/trade`, { senderId: hostPlayerId, receiverId: p2Id, itemId: 'potion-1' })

  // End game
  await post(`/game/${gameId}/end`, {})

  // Check leaderboard and stats
  await get('/game/leaderboard')
  await get('/stats')
}

// ── Benchmark runner ────────────────────────────────────────────────────

async function benchmarkFramework(fw: GameFramework) {
  console.log(`\n🔧 Starting ${fw}...`)
  const server = await startServer(fw)

  // Warmup: run 10 full game sessions
  console.log(`  Warming up (10 game sessions)...`)
  for (let i = 0; i < 10; i++) {
    await runGameSession(server.port)
  }

  // Benchmark individual routes
  const routes = [
    { name: 'GET /shop/items', path: '/shop/items', method: 'GET' },
    { name: 'GET /game/list', path: '/game/list', method: 'GET' },
    { name: 'GET /game/leaderboard', path: '/game/leaderboard', method: 'GET' },
    { name: 'GET /stats', path: '/stats', method: 'GET' },
    { name: 'POST /game/create', path: '/game/create', method: 'POST', body: '{"name":"BenchHost","maxPlayers":4}' },
    { name: 'POST /player/create', path: '/player/create', method: 'POST', body: '{"name":"BenchPlayer"}' },
  ]

  for (const route of routes) {
    const result = await fire({
      url: `http://localhost:${server.port}${route.path}`,
      connections: CONNECTIONS,
      duration: DURATION,
      method: route.method as any,
      body: route.body,
      headers: route.method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
    })

    RESULTS.push({
      framework: fw,
      route: route.name,
      method: route.method,
      requestsPerSec: result.requests.average,
      latencyAvg: result.latency.average,
      latencyP99: result.latency.p99,
      errors: result.errors,
    })

    console.log(`  ${route.name.padEnd(30)} ${result.requests.average.toFixed(0).padStart(8)} req/s   avg ${result.latency.average.toFixed(2)}ms`)
  }

  // Benchmark full game session throughput
  console.log(`  Running game session throughput test...`)
  const sessionStart = Date.now()
  const SESSIONS = 200
  const batchSize = 20
  for (let i = 0; i < SESSIONS; i += batchSize) {
    const batch = []
    for (let j = 0; j < batchSize && i + j < SESSIONS; j++) {
      batch.push(runGameSession(server.port))
    }
    await Promise.all(batch)
  }
  const sessionTime = Date.now() - sessionStart
  const sessionsPerSec = SESSIONS / (sessionTime / 1000)

  RESULTS.push({
    framework: fw,
    route: 'full-game-session',
    method: 'MIXED',
    requestsPerSec: sessionsPerSec,
    latencyAvg: sessionTime / SESSIONS,
    latencyP99: 0,
    errors: 0,
  })

  console.log(`  Full game session:              ${sessionsPerSec.toFixed(1).padStart(8)} sessions/s   (${sessionTime}ms for ${SESSIONS} sessions)`)

  // Stop server
  await server.close()
  console.log(`  Stopped ${fw}`)
}

// ── Code line count ──────────────────────────────────────────────────────

function countLines(fw: GameFramework) {
  const fileMap: Record<GameFramework, string> = {
    'express': 'servers/game-express.ts',
    'fastify': 'servers/game-fastify.ts',
    'reactor': 'servers/game-reactor.tsx',
    'reactor-custom': 'servers/game-reactor-custom.tsx',
  }
  const filePath = path.resolve(import.meta.dirname, fileMap[fw])
  try {
    const content = fs.readFileSync(filePath, 'utf-8')
    const lines = content.split('\n').length
    const codeLines = content.split('\n').filter(l => l.trim() && !l.trim().startsWith('//') && !l.trim().startsWith('*') && !l.trim().startsWith('/*')).length
    return { total: lines, code: codeLines }
  } catch {
    return { total: 0, code: 0 }
  }
}

// ── Print results ───────────────────────────────────────────────────────

function printResults() {
  const frameworks: GameFramework[] = ['express', 'fastify', 'reactor', 'reactor-custom']

  console.log(`\n${'═'.repeat(100)}`)
  console.log('  GAME API BENCHMARK RESULTS')
  console.log(`${'═'.repeat(100)}`)

  // Per-route results
  const routes = [...new Set(RESULTS.map(r => r.route))]
  for (const route of routes) {
    console.log(`\n  ── ${route} ${'─'.repeat(Math.max(1, 80 - route.length))}`)
    console.log(`  ${'Framework'.padEnd(16)} ${'Req/s'.padEnd(12)} ${'Latency avg'.padEnd(14)} ${'Latency p99'.padEnd(14)} ${'Errors'.padEnd(8)}`)

    let bestReq = 0
    const routeResults = RESULTS.filter(r => r.route === route)
    for (const r of routeResults) if (r.requestsPerSec > bestReq) bestReq = r.requestsPerSec

    for (const fw of frameworks) {
      const r = routeResults.find(r => r.framework === fw)
      if (!r) continue
      const star = r.requestsPerSec >= bestReq * 0.99 ? '★' : ' '
      console.log(
        `${star}${fw.padEnd(15)} ${r.requestsPerSec.toFixed(0).padStart(8)} /s   ` +
        `${r.latencyAvg.toFixed(2)}ms`.padEnd(14) + ' ' +
        `${r.latencyP99.toFixed(2)}ms`.padEnd(14) + ' ' +
        `${r.errors}`
      )
    }
  }

  // Summary
  console.log(`\n${'═'.repeat(100)}`)
  console.log('  SUMMARY — Average requests/sec (simple routes)')
  console.log(`${'═'.repeat(100)}`)

  const simpleRoutes = RESULTS.filter(r => r.route !== 'full-game-session')
  for (const fw of frameworks) {
    const fwResults = simpleRoutes.filter(r => r.framework === fw)
    if (fwResults.length === 0) continue
    const avgReq = fwResults.reduce((s, r) => s + r.requestsPerSec, 0) / fwResults.length
    const avgLat = fwResults.reduce((s, r) => s + r.latencyAvg, 0) / fwResults.length
    console.log(`  ${fw.padEnd(16)} avg ${avgReq.toFixed(0).padStart(8)} req/s   avg ${avgLat.toFixed(2)}ms latency`)
  }

  // Game session throughput
  console.log(`\n${'═'.repeat(100)}`)
  console.log('  FULL GAME SESSION THROUGHPUT (create→join→start→5 rounds→trade→end)')
  console.log(`${'═'.repeat(100)}`)

  const sessionResults = RESULTS.filter(r => r.route === 'full-game-session')
  for (const fw of frameworks) {
    const r = sessionResults.find(r => r.framework === fw)
    if (!r) continue
    console.log(`  ${fw.padEnd(16)} ${r.requestsPerSec.toFixed(1).padStart(8)} sessions/s   avg ${r.latencyAvg.toFixed(1)}ms/session`)
  }

  // Code complexity
  console.log(`\n${'═'.repeat(100)}`)
  console.log('  CODE COMPLEXITY COMPARISON')
  console.log(`${'═'.repeat(100)}`)

  console.log(`  ${'Framework'.padEnd(16)} ${'Total lines'.padEnd(14)} ${'Code lines'.padEnd(14)} ${'Routes'.padEnd(10)}`)
  for (const fw of frameworks) {
    const lines = countLines(fw)
    console.log(`  ${fw.padEnd(16)} ${String(lines.total).padEnd(14)} ${String(lines.code).padEnd(14)} 18 endpoints`)
  }

  // Relative comparison
  const expressResults = simpleRoutes.filter(r => r.framework === 'express')
  if (expressResults.length > 0) {
    const expressAvg = expressResults.reduce((s, r) => s + r.requestsPerSec, 0) / expressResults.length
    console.log(`\n  Relative to Express (= 1.0x):`)
    for (const fw of frameworks) {
      const fwResults = simpleRoutes.filter(r => r.framework === fw)
      if (fwResults.length === 0) continue
      const fwAvg = fwResults.reduce((s, r) => s + r.requestsPerSec, 0) / fwResults.length
      console.log(`    ${fw.padEnd(16)} ${(fwAvg / expressAvg).toFixed(2)}x`)
    }
  }

  console.log()
}

// ── Main ────────────────────────────────────────────────────────────────

const fwArg = process.argv[2] || 'all'
const frameworks: GameFramework[] = fwArg === 'all'
  ? ['express', 'fastify', 'reactor', 'reactor-custom']
  : fwArg === 'reactor'
    ? ['reactor', 'reactor-custom']
    : [fwArg as GameFramework]

const TIMEOUT_MS = 300_000
const hardTimeout = setTimeout(() => {
  console.error(`\n⏱ Benchmark timed out after ${TIMEOUT_MS / 1000}s — forcing exit`)
  process.exit(1)
}, TIMEOUT_MS)
hardTimeout.unref()

async function main() {
  console.log(`${'═'.repeat(100)}`)
  console.log('  MULTIPLAYER GAME API BENCHMARK')
  console.log('  18 endpoints × 4 frameworks × complex state management')
  console.log(`${'═'.repeat(100)}`)

  for (const fw of frameworks) {
    await benchmarkFramework(fw)
  }

  printResults()
  process.exit(0)
}

main().catch(err => {
  console.error('Game benchmark failed:', err)
  process.exit(1)
})
