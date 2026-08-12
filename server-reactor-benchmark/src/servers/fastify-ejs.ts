/**
 * Fastify + EJS benchmark server — API + HTML routes.
 * Uses @fastify/view with EJS template engine.
 */

import fastify from 'fastify'
import view from '@fastify/view'
import ejs from 'ejs'
import path from 'path'
import { fileURLToPath } from 'url'
import { USERS, PRODUCTS, ORDERS, METRICS, GRID_ROWS, GRID_COLUMNS, GRID_COLUMN_LABELS, renderUserListHTML, renderUserDetailHTML, renderDashboardHTML } from '../shared.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const app = fastify({ logger: false })

// Register EJS template engine
app.register(view, {
  engine: { ejs },
  root: path.join(__dirname, '../../templates'),
  viewExt: 'ejs',
  defaultContext: {},
  options: { cache: false }, // fair comparison — no template caching
})

// ── API routes (same as plain Fastify) ──────────────────────────────────

app.get('/api/ping', async (req, reply) => {
  return { pong: true }
})

app.get('/api/users', async (req, reply) => {
  const { active, role, limit } = req.query as any
  let result = USERS
  if (active === 'true') result = result.filter(u => u.active)
  if (active === 'false') result = result.filter(u => !u.active)
  if (role) result = result.filter(u => u.role === role)
  if (limit) result = result.slice(0, Number(limit))
  return { users: result, total: result.length }
})

app.get('/api/users/:id', async (req, reply) => {
  const user = USERS.find(u => u.id === Number((req.params as any).id))
  if (!user) { reply.code(404); return { error: 'Not found' } }
  return user
})

app.post('/api/echo', async (req, reply) => {
  return { echo: req.body, timestamp: Date.now() }
})

app.get('/api/compute', async (req, reply) => {
  const n = Number((req.query as any).n) || 100
  let sum = 0
  for (let i = 0; i < n; i++) sum += i
  return { n, sum, timestamp: Date.now() }
})

// ── HTML routes (EJS templates) ────────────────────────────────────────

app.get('/html/users', async (req, reply) => {
  return reply.view('users', { users: USERS })
})

app.get('/html/users/:id', async (req, reply) => {
  const user = USERS.find(u => u.id === Number((req.params as any).id))
  if (!user) { reply.code(404); return 'Not found' }
  return reply.view('user_detail', { user })
})

// ── Complex dashboard routes ───────────────────────────────────────────

let ejsOrderCount = 0
let ejsProductUpdates = 0

app.get('/html/dashboard', async (req, reply) => {
  const { status } = req.query as any
  let orders = ORDERS.slice(0, 50)
  if (status) orders = orders.filter(o => o.status === status)
  return reply.view('dashboard', { metrics: METRICS, orders, products: PRODUCTS.slice(0, 20) })
})

app.post('/api/orders', async (req, reply) => {
  ejsOrderCount++
  return { orderId: 1000 + ejsOrderCount, status: 'pending', totalOrders: ejsOrderCount, received: req.body, timestamp: Date.now() }
})

app.post('/api/products', async (req, reply) => {
  ejsProductUpdates++
  return { updated: true, updates: ejsProductUpdates, received: req.body, timestamp: Date.now() }
})

// ── ResultTable — simple HTML table (no state, no mutations) ───────────────

app.get('/html/datagrid', async (req, reply) => {
  const headerCells = GRID_COLUMNS.map(c => `<th>${GRID_COLUMN_LABELS[c]}</th>`).join('')
  const rows = GRID_ROWS.map(r => {
    const badgeCls = r.status === 'active' ? 'badge-active' : r.status === 'inactive' ? 'badge-inactive' : 'badge-suspended'
    return `<tr><td>${r.id}</td><td>${r.name}</td><td>${r.email}</td><td>${r.department}</td><td>${r.role}</td><td><span class="badge ${badgeCls}">${r.status}</span></td><td>${r.score}</td><td>$${r.revenue.toFixed(2)}</td><td>${r.lastActive}</td><td>${r.region}</td></tr>`
  }).join('\n')
  reply.type('text/html')
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>ResultTable — Employee Dashboard</title><style>body{font-family:sans-serif;margin:0;background:#f8f9fa}table{width:100%;border-collapse:collapse;background:#fff;font-size:.82rem}th{background:#f5f5f5;padding:6px 10px;text-align:left;font-weight:600}td{padding:6px 10px;border-top:1px solid #eee}.badge{display:inline-block;padding:1px 6px;border-radius:10px;font-size:.7rem;font-weight:600}.badge-active{background:#e8f5e9;color:#2e7d32}.badge-inactive{background:#f5f5f5;color:#999}.badge-suspended{background:#ffebee;color:#c62828}</style></head><body><h1>Employee ResultTable</h1><table><thead><tr>${headerCells}</tr></thead><tbody>${rows}</tbody></table></body></html>`
})

const PORT = Number(process.env.PORT) || 3006
export function startFastifyEJS(port = PORT) {
  return new Promise<{ server: any; port: number; app: any }>((resolve) => {
    app.listen({ port }, () => {
      console.log(`[fastify-ejs] listening on :${port}`)
      resolve({ server: app.server, port, app })
    })
  })
}

if (process.argv[1]?.includes('fastify-ejs')) {
  startFastifyEJS()
}
