/**
 * Fastify MVC benchmark server — Controller / Service / View architecture.
 *
 * This server implements the same routes as the other benchmark servers but
 * follows a classic MVC pattern commonly used in production Fastify apps:
 *
 *   Controller  → validates input, calls service, passes data to view
 *   Service     → business logic, state management, data computation
 *   View (EJS)  → template rendering via @fastify/view
 *
 * The goal is to compare Reactor's component architecture (hooks, $static,
 * useMemo, reconciliation) against a well-structured MVC implementation.
 */

import Fastify from 'fastify'
import view from '@fastify/view'
import ejs from 'ejs'
import path from 'path'
import { fileURLToPath } from 'url'
import { USERS, PRODUCTS, ORDERS, METRICS, GRID_ROWS, GRID_COLUMNS, GRID_COLUMN_LABELS } from '../shared.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const app = Fastify({ logger: false })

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
    let orders = ORDERS.slice(0, 50)
    if (filters.status) orders = orders.filter(o => o.status === filters.status)
    return orders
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

// Instantiate services (singleton per server)
const userService = new UserService()
const orderService = new OrderService()
const productService = new ProductService()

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

const apiUserCtrl = new ApiUserController()
const apiOrderCtrl = new ApiOrderController()
const apiProductCtrl = new ApiProductController()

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
  /** GET /html/datagrid — render simple HTML table from GRID_ROWS */
  async view(req: any, reply: any) {
    const headerCells = GRID_COLUMNS.map(c => `<th>${GRID_COLUMN_LABELS[c]}</th>`).join('')
    const rows = GRID_ROWS.map(r => {
      const badgeCls = r.status === 'active' ? 'badge-active' : r.status === 'inactive' ? 'badge-inactive' : 'badge-suspended'
      return `<tr><td>${r.id}</td><td>${r.name}</td><td>${r.email}</td><td>${r.department}</td><td>${r.role}</td><td><span class="badge ${badgeCls}">${r.status}</span></td><td>${r.score}</td><td>$${r.revenue.toFixed(2)}</td><td>${r.lastActive}</td><td>${r.region}</td></tr>`
    }).join('\n')
    reply.type('text/html')
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>ResultTable — Employee Dashboard</title><style>body{font-family:sans-serif;margin:0;background:#f8f9fa}table{width:100%;border-collapse:collapse;background:#fff;font-size:.82rem}th{background:#f5f5f5;padding:6px 10px;text-align:left;font-weight:600}td{padding:6px 10px;border-top:1px solid #eee}.badge{display:inline-block;padding:1px 6px;border-radius:10px;font-size:.7rem;font-weight:600}.badge-active{background:#e8f5e9;color:#2e7d32}.badge-inactive{background:#f5f5f5;color:#999}.badge-suspended{background:#ffebee;color:#c62828}</style></head><body><h1>Employee ResultTable</h1><table><thead><tr>${headerCells}</tr></thead><tbody>${rows}</tbody></table></body></html>`
  }
}

const htmlUserCtrl = new HtmlUserController()
const htmlDashCtrl = new HtmlDashboardController()
const htmlDataGridCtrl = new HtmlDataGridController()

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

// HTML routes
app.get('/html/users', async (req, reply) => htmlUserCtrl.userList(req, reply))
app.get('/html/users/:id', async (req, reply) => htmlUserCtrl.userDetail(req, reply))
app.get('/html/dashboard', async (req, reply) => htmlDashCtrl.dashboard(req, reply))
app.get('/html/datagrid', async (req, reply) => htmlDataGridCtrl.view(req, reply))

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

if (process.argv[1]?.includes('fastify-mvc')) {
  startFastifyMvc()
}
