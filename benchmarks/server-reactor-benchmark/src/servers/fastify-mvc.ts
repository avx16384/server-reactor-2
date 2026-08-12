/**
 * Fastify controller/view benchmark server (legacy internal id: fastify-mvc).
 *
 * This server implements the same routes as the other benchmark servers but
 * follows an explicit controller/service/view pattern:
 *
 *   Controller  → validates input, calls service, passes data to view
 *   Service     → business logic, state management, data computation
 *   View (EJS)  → template rendering via @fastify/view
 *
 * The goal is to compare Reactor's component architecture (hooks, $static,
 * useMemo, reconciliation) against a well-structured Fastify + EJS implementation.
 * It is not a Fastify built-in MVC framework.
 */

import Fastify from 'fastify'
import view from '@fastify/view'
import ejs from 'ejs'
import path from 'path'
import { fileURLToPath } from 'url'
import { USERS, PRODUCTS, ORDERS, METRICS, GRID_COLUMN_LABELS, GridState, ComplexMemoryState, WebFormState } from '../shared.js'
import { isDirectRun } from './direct-run.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const app = Fastify({ logger: false })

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

// ═══════════════════════════════════════════════════════════════════════════
//  SERVICES — business logic + state management
// ═══════════════════════════════════════════════════════════════════════════

class UserService {
  list(filters: { active?: string; role?: string; limit?: number }) {
    let result = USERS
    if (filters.active === 'true') result = result.filter(u => u.active)
    if (filters.active === 'false') result = result.filter(u => !u.active)
    if (filters.role) result = result.filter(u => u.role === filters.role)
    if (filters.limit) result = result.slice(0, filters.limit)
    return { users: result, total: result.length }
  }

  getById(id: number) {
    return USERS.find(u => u.id === id) || null
  }
}

class OrderService {
  private orderCount = 0

  create(body: any) {
    this.orderCount++
    return {
      orderId: 1000 + this.orderCount,
      status: 'pending',
      totalOrders: this.orderCount,
      received: body,
      timestamp: Date.now(),
    }
  }

  list(filters: { status?: string }) {
    let orders = ORDERS
    if (filters.status) orders = orders.filter(o => o.status === filters.status)
    return orders.slice(0, 50)
  }
}

class ProductService {
  private productUpdates = 0

  update(body: any) {
    this.productUpdates++
    return {
      updated: true,
      updates: this.productUpdates,
      received: body,
      timestamp: Date.now(),
    }
  }
}

class ComplexStateService {
  private state = new ComplexMemoryState('fastify-mvc')

  summary(region: string) {
    return this.state.summary(region)
  }

  transfer(body: any) {
    return this.state.transfer(body || {})
  }

  rebalance(body: any) {
    return this.state.rebalance(String(body?.region || 'EU'))
  }

  workflow(body: any) {
    return this.state.workflow(body || {})
  }
}

class DataGridService {
  private grid = new GridState()

  /** Get view data — increments view counter, returns rows + summary */
  getViewData(highlightRow: number) {
    this.grid.touch()
    return {
      rows: this.grid.rows,
      columns: this.grid.columns,
      columnLabels: GRID_COLUMN_LABELS,
      viewCount: this.grid.viewCount,
      lastUpdated: this.grid.lastUpdated,
      highlightRow,
      summary: this.grid.getSummary(),
    }
  }

  /** Touch — just increment counter */
  touch() {
    this.grid.touch()
    return {
      rows: this.grid.rows,
      columns: this.grid.columns,
      columnLabels: GRID_COLUMN_LABELS,
      viewCount: this.grid.viewCount,
      lastUpdated: this.grid.lastUpdated,
      highlightRow: 0,
      summary: this.grid.getSummary(),
    }
  }

  /** Add row */
  addRow() {
    this.grid.addRow()
    return this._getViewAfterMutation()
  }

  /** Remove row */
  removeRow() {
    this.grid.removeRow()
    return this._getViewAfterMutation()
  }

  /** Change cell */
  changeCell(idx: number) {
    this.grid.changeCell(idx)
    return this._getViewAfterMutation()
  }

  /** Reorder rows */
  reorderRows(idx: number) {
    this.grid.reorderRows(idx)
    return this._getViewAfterMutation()
  }

  /** Reorder columns */
  reorderColumns(idx: number) {
    this.grid.reorderColumns(idx)
    return this._getViewAfterMutation()
  }

  private _getViewAfterMutation() {
    return {
      rows: this.grid.rows,
      columns: this.grid.columns,
      columnLabels: GRID_COLUMN_LABELS,
      viewCount: this.grid.viewCount,
      lastUpdated: this.grid.lastUpdated,
      highlightRow: 0,
      summary: this.grid.getSummary(),
    }
  }
}

class WebFormService {
  private form = new WebFormState('fastify-mvc')

  view() {
    return this.form.view()
  }

  submit(body: any) {
    return this.form.submit(body)
  }
}

// Instantiate services (singleton per server)
const userService = new UserService()
const orderService = new OrderService()
const productService = new ProductService()
const complexStateService = new ComplexStateService()
const dataGridService = new DataGridService()
const webFormService = new WebFormService()

// ═══════════════════════════════════════════════════════════════════════════
//  CONTROLLERS — validate input, call service, return response
// ═══════════════════════════════════════════════════════════════════════════

// ── API Controllers ─────────────────────────────────────────────────────

class ApiUserController {
  ping() {
    return { pong: true }
  }

  listUsers(req: any) {
    const { active, role, limit } = req.query as any
    return userService.list({ active, role, limit: Number(limit) || undefined })
  }

  getUser(req: any) {
    const user = userService.getById(Number(req.params.id))
    if (!user) return { error: 'Not found' }
    return user
  }

  echo(req: any) {
    return { echo: req.body, timestamp: Date.now() }
  }

  compute(req: any) {
    const n = Number((req.query as any).n) || 100
    let sum = 0
    for (let i = 0; i < n; i++) sum += i
    return { n, sum, timestamp: Date.now() }
  }
}

class ApiOrderController {
  create(req: any) {
    return orderService.create(req.body)
  }
}

class ApiProductController {
  update(req: any) {
    return productService.update(req.body)
  }
}

class ApiStateController {
  summary(req: any) {
    return complexStateService.summary(String((req.query as any).region || 'NA'))
  }

  transfer(req: any) {
    return complexStateService.transfer(req.body)
  }

  rebalance(req: any) {
    return complexStateService.rebalance(req.body)
  }

  workflow(req: any) {
    return complexStateService.workflow(req.body)
  }
}

const apiUserCtrl = new ApiUserController()
const apiOrderCtrl = new ApiOrderController()
const apiProductCtrl = new ApiProductController()
const apiStateCtrl = new ApiStateController()

// ── HTML Controllers ────────────────────────────────────────────────────

class HtmlUserController {
  async userList(req: any, reply: any) {
    return reply.view('users', { users: USERS })
  }

  async userDetail(req: any, reply: any) {
    const user = userService.getById(Number((req.params as any).id))
    if (!user) { reply.code(404); return 'Not found' }
    return reply.view('user_detail', { user })
  }
}

class HtmlDashboardController {
  async dashboard(req: any, reply: any) {
    const { status } = req.query as any
    const orders = orderService.list({ status })
    return reply.view('dashboard', { metrics: METRICS, orders, products: PRODUCTS.slice(0, 20) })
  }
}

class HtmlDataGridController {
  /** GET /html/datagrid — render full datagrid with optional highlight */
  async view(req: any, reply: any) {
    const highlightRow = Number((req.query as any).highlight) || 0
    const data = dataGridService.getViewData(highlightRow)
    return reply.view('datagrid', data)
  }

  /** POST /html/datagrid/touch — increment view counter */
  async touch(req: any, reply: any) {
    const data = dataGridService.touch()
    return reply.view('datagrid', data)
  }

  /** POST /html/datagrid/add-row */
  async addRow(req: any, reply: any) {
    const data = dataGridService.addRow()
    return reply.view('datagrid', data)
  }

  /** POST /html/datagrid/remove-row */
  async removeRow(req: any, reply: any) {
    const data = dataGridService.removeRow()
    return reply.view('datagrid', data)
  }

  /** POST /html/datagrid/change-cell */
  async changeCell(req: any, reply: any) {
    const idx = Number((req.query as any).idx) || 0
    const data = dataGridService.changeCell(idx)
    data.highlightRow = idx
    return reply.view('datagrid', data)
  }

  /** POST /html/datagrid/reorder-rows */
  async reorderRows(req: any, reply: any) {
    const idx = Number((req.query as any).idx) || 0
    const data = dataGridService.reorderRows(idx)
    data.highlightRow = idx
    return reply.view('datagrid', data)
  }

  /** POST /html/datagrid/reorder-col */
  async reorderCols(req: any, reply: any) {
    const idx = Number((req.query as any).idx) || 0
    const data = dataGridService.reorderColumns(idx)
    return reply.view('datagrid', data)
  }
}

class HtmlWebFormController {
  async view(req: any, reply: any) {
    return reply.view('webform', { form: webFormService.view() })
  }

  async submit(req: any, reply: any) {
    return reply.view('webform', { form: webFormService.submit(req.body) })
  }
}

const htmlUserCtrl = new HtmlUserController()
const htmlDashCtrl = new HtmlDashboardController()
const htmlDataGridCtrl = new HtmlDataGridController()
const htmlWebFormCtrl = new HtmlWebFormController()

// ═══════════════════════════════════════════════════════════════════════════
//  ROUTES — wire controllers to HTTP endpoints
// ═══════════════════════════════════════════════════════════════════════════

// API routes
app.get('/api/ping', async () => apiUserCtrl.ping())
app.get('/api/users', async (req) => apiUserCtrl.listUsers(req))
app.get('/api/users/:id', async (req) => apiUserCtrl.getUser(req))
app.post('/api/echo', async (req) => apiUserCtrl.echo(req))
app.get('/api/compute', async (req) => apiUserCtrl.compute(req))
app.post('/api/orders', async (req) => apiOrderCtrl.create(req))
app.post('/api/products', async (req) => apiProductCtrl.update(req))
app.get('/api/state/summary', async (req) => apiStateCtrl.summary(req))
app.post('/api/state/transfer', async (req) => apiStateCtrl.transfer(req))
app.post('/api/state/rebalance', async (req) => apiStateCtrl.rebalance(req))
app.post('/api/workflow', async (req) => apiStateCtrl.workflow(req))

// HTML routes
app.get('/html/users', async (req, reply) => htmlUserCtrl.userList(req, reply))
app.get('/html/users/:id', async (req, reply) => htmlUserCtrl.userDetail(req, reply))
app.get('/html/dashboard', async (req, reply) => htmlDashCtrl.dashboard(req, reply))
app.get('/html/webform', async (req, reply) => htmlWebFormCtrl.view(req, reply))
app.post('/html/webform', async (req, reply) => htmlWebFormCtrl.submit(req, reply))
app.get('/html/datagrid', async (req, reply) => htmlDataGridCtrl.view(req, reply))
app.post('/html/datagrid/touch', async (req, reply) => htmlDataGridCtrl.touch(req, reply))
app.post('/html/datagrid/add-row', async (req, reply) => htmlDataGridCtrl.addRow(req, reply))
app.post('/html/datagrid/remove-row', async (req, reply) => htmlDataGridCtrl.removeRow(req, reply))
app.post('/html/datagrid/change-cell', async (req, reply) => htmlDataGridCtrl.changeCell(req, reply))
app.post('/html/datagrid/reorder-rows', async (req, reply) => htmlDataGridCtrl.reorderRows(req, reply))
app.post('/html/datagrid/reorder-cols', async (req, reply) => htmlDataGridCtrl.reorderCols(req, reply))

// ═══════════════════════════════════════════════════════════════════════════
//  SERVER
// ═══════════════════════════════════════════════════════════════════════════

const PORT = Number(process.env.PORT) || 3007
export function startFastifyMvc(port = PORT) {
  return new Promise<{ server: any; port: number; app: any }>((resolve) => {
    app.listen({ port }, () => {
      console.log(`[fastify-mvc] listening on :${port}`)
      resolve({ server: app.server, port, app })
    })
  })
}

if (isDirectRun(import.meta.url)) {
  startFastifyMvc()
}
