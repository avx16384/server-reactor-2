/**
 * Fastify benchmark server — JSON/API routes only.
 */

import Fastify from 'fastify'
import { USERS, ComplexMemoryState } from '../shared.js'
import { isDirectRun } from './direct-run.js'

const app = Fastify({ logger: false })

// ── API routes ─────────────────────────────────────────────────────────

app.get('/api/ping', async () => {
  return { pong: true }
})

app.get('/api/users', async (req) => {
  const { active, role, limit } = req.query as any
  let result = USERS
  if (active === 'true') result = result.filter(u => u.active)
  if (active === 'false') result = result.filter(u => !u.active)
  if (role) result = result.filter(u => u.role === role)
  if (limit) result = result.slice(0, Number(limit))
  return { users: result, total: result.length }
})

app.get<{ Params: { id: string } }>('/api/users/:id', async (req, reply) => {
  const user = USERS.find(u => u.id === Number(req.params.id))
  if (!user) { reply.code(404); return { error: 'Not found' } }
  return user
})

app.post('/api/echo', async (req) => {
  return { echo: req.body, timestamp: Date.now() }
})

app.get('/api/compute', async (req) => {
  const n = Number((req.query as any).n) || 100
  let sum = 0
  for (let i = 0; i < n; i++) sum += i
  return { n, sum, timestamp: Date.now() }
})

// ── Stateful API routes ────────────────────────────────────────────────

let fastifyOrderCount = 0
let fastifyProductUpdates = 0
const fastifyMemoryState = new ComplexMemoryState('fastify')

app.post('/api/orders', async (req) => {
  fastifyOrderCount++
  return { orderId: 1000 + fastifyOrderCount, status: 'pending', totalOrders: fastifyOrderCount, received: req.body, timestamp: Date.now() }
})

app.post('/api/products', async (req) => {
  fastifyProductUpdates++
  return { updated: true, updates: fastifyProductUpdates, received: req.body, timestamp: Date.now() }
})

app.get('/api/state/summary', async (req) => {
  return fastifyMemoryState.summary(String((req.query as any).region || 'NA'))
})

app.post('/api/state/transfer', async (req) => {
  return fastifyMemoryState.transfer((req.body as any) || {})
})

app.post('/api/state/rebalance', async (req) => {
  return fastifyMemoryState.rebalance(String((req.body as any)?.region || 'EU'))
})

app.post('/api/workflow', async (req) => {
  return fastifyMemoryState.workflow((req.body as any) || {})
})

const PORT = Number(process.env.PORT) || 3002
export async function startFastify(port = PORT) {
  try {
    await app.listen({ port })
    console.log(`[fastify] listening on :${port}`)
    return { server: app.server, port }
  } catch (err) {
    app.log.error(err)
    process.exit(1)
  }
}

// Run directly
if (isDirectRun(import.meta.url)) {
  startFastify()
}
