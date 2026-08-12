/**
 * Fastify + EJS benchmark server — API + HTML routes.
 * Uses @fastify/view with EJS template engine.
 */

import fastify from 'fastify'
import view from '@fastify/view'
import ejs from 'ejs'
import path from 'path'
import { fileURLToPath } from 'url'
import { USERS, PRODUCTS, ORDERS, METRICS, GRID_COLUMN_LABELS, GridState, ComplexMemoryState, WebFormState } from '../shared.js'
import { isDirectRun } from './direct-run.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const app = fastify({ logger: false })

app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (req, body, done) => {
  done(null, Object.fromEntries(new URLSearchParams(String(body))))
})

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
const ejsMemoryState = new ComplexMemoryState('fastify-ejs')

app.get('/html/dashboard', async (req, reply) => {
  const { status } = req.query as any
  let orders = ORDERS
  if (status) orders = orders.filter(o => o.status === status)
  orders = orders.slice(0, 50)
  return reply.view('dashboard', { metrics: METRICS, orders, products: PRODUCTS.slice(0, 20) })
})

const ejsWebForm = new WebFormState('fastify-ejs')

app.get('/html/webform', async (req, reply) => {
  return reply.view('webform', { form: ejsWebForm.view() })
})

app.post('/html/webform', async (req, reply) => {
  return reply.view('webform', { form: ejsWebForm.submit(req.body) })
})

app.post('/api/orders', async (req, reply) => {
  ejsOrderCount++
  return { orderId: 1000 + ejsOrderCount, status: 'pending', totalOrders: ejsOrderCount, received: req.body, timestamp: Date.now() }
})

app.post('/api/products', async (req, reply) => {
  ejsProductUpdates++
  return { updated: true, updates: ejsProductUpdates, received: req.body, timestamp: Date.now() }
})

app.get('/api/state/summary', async (req) => {
  return ejsMemoryState.summary(String((req.query as any).region || 'NA'))
})

app.post('/api/state/transfer', async (req) => {
  return ejsMemoryState.transfer((req.body as any) || {})
})

app.post('/api/state/rebalance', async (req) => {
  return ejsMemoryState.rebalance(String((req.body as any)?.region || 'EU'))
})

app.post('/api/workflow', async (req) => {
  return ejsMemoryState.workflow((req.body as any) || {})
})

// ── DataGrid — complex HTML + mutations ────────────────────────────────────

const ejsGrid = new GridState()

function gridTemplateData(highlightRow = 0) {
  return {
    rows: ejsGrid.rows,
    columns: ejsGrid.columns,
    columnLabels: GRID_COLUMN_LABELS,
    viewCount: ejsGrid.viewCount,
    lastUpdated: ejsGrid.lastUpdated,
    highlightRow,
    summary: ejsGrid.getSummary(),
  }
}

app.get('/html/datagrid', async (req, reply) => {
  ejsGrid.touch()
  const highlightRow = Number((req.query as any).highlight) || 0
  return reply.view('datagrid', gridTemplateData(highlightRow))
})

app.post('/html/datagrid/touch', async (req, reply) => {
  ejsGrid.touch()
  return reply.view('datagrid', gridTemplateData())
})

app.post('/html/datagrid/add-row', async (req, reply) => {
  ejsGrid.addRow()
  return reply.view('datagrid', gridTemplateData())
})

app.post('/html/datagrid/remove-row', async (req, reply) => {
  ejsGrid.removeRow()
  return reply.view('datagrid', gridTemplateData())
})

app.post('/html/datagrid/change-cell', async (req, reply) => {
  const idx = Number((req.query as any).idx) || 0
  ejsGrid.changeCell(idx)
  return reply.view('datagrid', gridTemplateData(idx))
})

app.post('/html/datagrid/reorder-rows', async (req, reply) => {
  const idx = Number((req.query as any).idx) || 0
  ejsGrid.reorderRows(idx)
  return reply.view('datagrid', gridTemplateData(idx))
})

app.post('/html/datagrid/reorder-cols', async (req, reply) => {
  const idx = Number((req.query as any).idx) || 0
  ejsGrid.reorderColumns(idx)
  return reply.view('datagrid', gridTemplateData())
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

if (isDirectRun(import.meta.url)) {
  startFastifyEJS()
}
