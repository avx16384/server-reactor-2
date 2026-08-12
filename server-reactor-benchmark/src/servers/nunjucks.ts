/**
 * Express + Nunjucks (Jinja2-syntax) benchmark server — API + HTML routes.
 * Nunjucks is Mozilla's Jinja2 port for JS — identical template syntax.
 */

import express from 'express'
import nunjucks from 'nunjucks'
import path from 'path'
import { fileURLToPath } from 'url'
import { USERS, PRODUCTS, ORDERS, METRICS, GRID_ROWS, GRID_COLUMNS, GRID_COLUMN_LABELS } from '../shared.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Configure Nunjucks with Jinja2-compatible templates
const env = nunjucks.configure(path.join(__dirname, '../../templates'), {
  autoescape: true,
  noCache: true, // fair comparison — no template caching
})

const app = express()
app.use(express.json())

// ── API routes (same as plain Express) ──────────────────────────────────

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

// ── HTML routes (Nunjucks/Jinja2 templates) ────────────────────────────

app.get('/html/users', (req, res) => {
  res.type('html').send(env.render('users.html', { users: USERS }))
})

app.get('/html/users/:id', (req, res) => {
  const user = USERS.find(u => u.id === Number(req.params.id))
  if (!user) { res.status(404).send('Not found'); return }
  res.type('html').send(env.render('user_detail.html', { user }))
})

// ── Complex dashboard routes ───────────────────────────────────────────

let nunjucksOrderCount = 0
let nunjucksProductUpdates = 0

app.get('/html/dashboard', (req, res) => {
  const { status } = req.query as any
  let orders = ORDERS.slice(0, 50)
  if (status) orders = orders.filter(o => o.status === status)
  res.type('html').send(env.render('dashboard.html', { metrics: METRICS, orders, products: PRODUCTS.slice(0, 20) }))
})

app.get('/html/dashboard-edge', (req, res) => {
  const { status } = req.query as any
  let orders = ORDERS.slice(0, 50)
  if (status) orders = orders.filter(o => o.status === status)
  res.type('html').send(env.render('dashboard.html', { metrics: METRICS, orders, products: PRODUCTS.slice(0, 20) }))
})

app.get('/html/dashboard-themed', (req, res) => {
  const { status } = req.query as any
  let orders = ORDERS.slice(0, 50)
  if (status) orders = orders.filter(o => o.status === status)
  res.type('html').send(env.render('dashboard.html', { metrics: METRICS, orders, products: PRODUCTS.slice(0, 20) }))
})

app.post('/api/orders', (req, res) => {
  nunjucksOrderCount++
  res.json({ orderId: 1000 + nunjucksOrderCount, status: 'pending', totalOrders: nunjucksOrderCount, received: req.body, timestamp: Date.now() })
})

app.post('/api/products', (req, res) => {
  nunjucksProductUpdates++
  res.json({ updated: true, updates: nunjucksProductUpdates, received: req.body, timestamp: Date.now() })
})

// ── ResultTable — simple HTML table (no state, no mutations) ───────────────

app.get('/html/datagrid', (req, res) => {
  const headerCells = GRID_COLUMNS.map(c => `<th>${GRID_COLUMN_LABELS[c]}</th>`).join('')
  const rows = GRID_ROWS.map(r => {
    const badgeCls = r.status === 'active' ? 'badge-active' : r.status === 'inactive' ? 'badge-inactive' : 'badge-suspended'
    return `<tr><td>${r.id}</td><td>${r.name}</td><td>${r.email}</td><td>${r.department}</td><td>${r.role}</td><td><span class="badge ${badgeCls}">${r.status}</span></td><td>${r.score}</td><td>$${r.revenue.toFixed(2)}</td><td>${r.lastActive}</td><td>${r.region}</td></tr>`
  }).join('\n')
  res.type('html').send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>ResultTable — Employee Dashboard</title><style>body{font-family:sans-serif;margin:0;background:#f8f9fa}table{width:100%;border-collapse:collapse;background:#fff;font-size:.82rem}th{background:#f5f5f5;padding:6px 10px;text-align:left;font-weight:600}td{padding:6px 10px;border-top:1px solid #eee}.badge{display:inline-block;padding:1px 6px;border-radius:10px;font-size:.7rem;font-weight:600}.badge-active{background:#e8f5e9;color:#2e7d32}.badge-inactive{background:#f5f5f5;color:#999}.badge-suspended{background:#ffebee;color:#c62828}</style></head><body><h1>Employee ResultTable</h1><table><thead><tr>${headerCells}</tr></thead><tbody>${rows}</tbody></table></body></html>`)
})

const PORT = Number(process.env.PORT) || 3004
export function startNunjucks(port = PORT) {
  return new Promise<{ server: any; port: number }>((resolve) => {
    const server = app.listen(port, () => {
      console.log(`[nunjucks] listening on :${port}`)
      resolve({ server, port })
    })
  })
}

// Run directly
if (process.argv[1]?.includes('nunjucks')) {
  startNunjucks()
}
