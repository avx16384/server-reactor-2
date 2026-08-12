/**
 * Express benchmark server — JSON/API routes only.
 */

import express from 'express'
import { USERS, ComplexMemoryState } from '../shared.js'
import { isDirectRun } from './direct-run.js'

const app = express()
app.use(express.json())

// ── API routes ─────────────────────────────────────────────────────────

app.get('/api/ping', (req, res) => {
  res.json({ pong: true })
})

app.get('/api/users', (req, res) => {
  const { active, role, limit } = req.query as any
  let result = USERS
  if (active === 'true') result = result.filter(u => u.active)
  if (active === 'false') result = result.filter(u => !u.active)
  if (role) result = result.filter(u => u.role === role)
  if (limit) result = result.slice(0, Number(limit))
  res.json({ users: result, total: result.length })
})

app.get('/api/users/:id', (req, res) => {
  const user = USERS.find(u => u.id === Number(req.params.id))
  if (!user) { res.status(404).json({ error: 'Not found' }); return }
  res.json(user)
})

app.post('/api/echo', (req, res) => {
  res.json({ echo: req.body, timestamp: Date.now() })
})

app.get('/api/compute', (req, res) => {
  const n = Number((req.query as any).n) || 100
  let sum = 0
  for (let i = 0; i < n; i++) sum += i
  res.json({ n, sum, timestamp: Date.now() })
})

// ── Stateful API routes ────────────────────────────────────────────────

let expressOrderCount = 0
let expressProductUpdates = 0
const expressMemoryState = new ComplexMemoryState('express')

app.post('/api/orders', (req, res) => {
  expressOrderCount++
  res.json({ orderId: 1000 + expressOrderCount, status: 'pending', totalOrders: expressOrderCount, received: req.body, timestamp: Date.now() })
})

app.post('/api/products', (req, res) => {
  expressProductUpdates++
  res.json({ updated: true, updates: expressProductUpdates, received: req.body, timestamp: Date.now() })
})

app.get('/api/state/summary', (req, res) => {
  res.json(expressMemoryState.summary(String((req.query as any).region || 'NA')))
})

app.post('/api/state/transfer', (req, res) => {
  res.json(expressMemoryState.transfer(req.body || {}))
})

app.post('/api/state/rebalance', (req, res) => {
  res.json(expressMemoryState.rebalance(String((req.body as any)?.region || 'EU')))
})

app.post('/api/workflow', (req, res) => {
  res.json(expressMemoryState.workflow(req.body || {}))
})

const PORT = Number(process.env.PORT) || 3001
export function startExpress(port = PORT) {
  return new Promise<{ server: any; port: number }>((resolve) => {
    const server = app.listen(port, () => {
      console.log(`[express] listening on :${port}`)
      resolve({ server, port })
    })
  })
}

// Run directly
if (isDirectRun(import.meta.url)) {
  startExpress()
}
