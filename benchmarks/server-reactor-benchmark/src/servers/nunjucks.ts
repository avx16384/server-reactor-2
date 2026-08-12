/**
 * Express + Nunjucks (Jinja2-syntax) benchmark server — API + HTML routes.
 * Nunjucks is Mozilla's Jinja2 port for JS — identical template syntax.
 */

import express from 'express'
import nunjucks from 'nunjucks'
import path from 'path'
import { fileURLToPath } from 'url'
import { USERS, PRODUCTS, ORDERS, METRICS, GRID_COLUMN_LABELS, GridState, ComplexMemoryState, WebFormState } from '../shared.js'
import { isDirectRun } from './direct-run.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Configure Nunjucks with Jinja2-compatible templates
const env = nunjucks.configure(path.join(__dirname, '../../templates'), {
  autoescape: true,
  noCache: true, // fair comparison — no template caching
})
env.addFilter('format', (pattern: string, value: number) => {
  const match = String(pattern).match(/%\.([0-9]+)f/)
  const digits = match ? Number(match[1]) : 0
  return String(pattern).replace(/%\.([0-9]+)f/, Number(value).toFixed(digits))
})

const app = express()
app.use(express.json())
app.use(express.urlencoded({ extended: false }))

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
const nunjucksMemoryState = new ComplexMemoryState('nunjucks')

app.get('/html/dashboard', (req, res) => {
  const { status } = req.query as any
  let orders = ORDERS
  if (status) orders = orders.filter(o => o.status === status)
  orders = orders.slice(0, 50)
  res.type('html').send(env.render('dashboard.html', { metrics: METRICS, orders, products: PRODUCTS.slice(0, 20) }))
})

const nunjucksWebForm = new WebFormState('nunjucks')

app.get('/html/webform', (req, res) => {
  res.type('html').send(env.render('webform.html', { form: nunjucksWebForm.view() }))
})

app.post('/html/webform', (req, res) => {
  const form = nunjucksWebForm.submit(req.body)
  res.type('html').send(env.render('webform.html', { form }))
})

app.get('/html/dashboard-edge', (req, res) => {
  const { status } = req.query as any
  let orders = ORDERS
  if (status) orders = orders.filter(o => o.status === status)
  orders = orders.slice(0, 50)
  res.type('html').send(env.render('dashboard.html', { metrics: METRICS, orders, products: PRODUCTS.slice(0, 20) }))
})

app.get('/html/dashboard-themed', (req, res) => {
  const { status } = req.query as any
  let orders = ORDERS
  if (status) orders = orders.filter(o => o.status === status)
  orders = orders.slice(0, 50)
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

app.get('/api/state/summary', (req, res) => {
  res.json(nunjucksMemoryState.summary(String((req.query as any).region || 'NA')))
})

app.post('/api/state/transfer', (req, res) => {
  res.json(nunjucksMemoryState.transfer(req.body || {}))
})

app.post('/api/state/rebalance', (req, res) => {
  res.json(nunjucksMemoryState.rebalance(String((req.body as any)?.region || 'EU')))
})

app.post('/api/workflow', (req, res) => {
  res.json(nunjucksMemoryState.workflow(req.body || {}))
})

// ── DataGrid — complex HTML + mutations ────────────────────────────────────

const nunjucksGrid = new GridState()

function gridTemplateData(highlightRow = 0) {
  return {
    rows: nunjucksGrid.rows,
    columns: nunjucksGrid.columns,
    columnLabels: GRID_COLUMN_LABELS,
    viewCount: nunjucksGrid.viewCount,
    lastUpdated: nunjucksGrid.lastUpdated,
    highlightRow,
    summary: nunjucksGrid.getSummary(),
  }
}

app.get('/html/datagrid', (req, res) => {
  nunjucksGrid.touch()
  const highlightRow = Number((req.query as any).highlight) || 0
  res.type('html').send(env.render('datagrid.html', gridTemplateData(highlightRow)))
})

app.post('/html/datagrid/touch', (req, res) => {
  nunjucksGrid.touch()
  res.type('html').send(env.render('datagrid.html', gridTemplateData()))
})

app.post('/html/datagrid/add-row', (req, res) => {
  nunjucksGrid.addRow()
  res.type('html').send(env.render('datagrid.html', gridTemplateData()))
})

app.post('/html/datagrid/remove-row', (req, res) => {
  nunjucksGrid.removeRow()
  res.type('html').send(env.render('datagrid.html', gridTemplateData()))
})

app.post('/html/datagrid/change-cell', (req, res) => {
  const idx = Number((req.query as any).idx) || 0
  nunjucksGrid.changeCell(idx)
  res.type('html').send(env.render('datagrid.html', gridTemplateData(idx)))
})

app.post('/html/datagrid/reorder-rows', (req, res) => {
  const idx = Number((req.query as any).idx) || 0
  nunjucksGrid.reorderRows(idx)
  res.type('html').send(env.render('datagrid.html', gridTemplateData(idx)))
})

app.post('/html/datagrid/reorder-cols', (req, res) => {
  const idx = Number((req.query as any).idx) || 0
  nunjucksGrid.reorderColumns(idx)
  res.type('html').send(env.render('datagrid.html', gridTemplateData()))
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
if (isDirectRun(import.meta.url)) {
  startNunjucks()
}
