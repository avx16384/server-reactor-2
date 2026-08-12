/**
 * Custom server benchmark — registerInterceptor for API routes, dispatchSync for HTML.
 * This is the "maximum performance" reactor configuration:
 *   - API routes: registerInterceptor (returns <Json>, no hooks for API)
 *   - HTML routes: registerSync + dispatchSync (sync fast path, no Promise overhead)
 */

import http from 'http'
import {
  createReactorCenter, useRequest, useState, useMemo, $static, StaticWriter,
  executeToString, RenderMode,
  type WriterNode,
} from 'server-reactor'
import { Json, HtmlPage } from 'server-reactor-stdlib'
import { USERS, PRODUCTS, ORDERS, METRICS } from '../shared.js'
import { ResultTablePage } from '../components/datagrid.js'

// ── API interceptor (core registerInterceptor — no mix-streaming) ───────

function apiInterceptor(event: any): WriterNode | null {
  const data = event.data || {}
  const path = data.path || ''
  const method = data.method || 'GET'
  const query = data.query || {}
  const body = data.body ? JSON.parse(data.body) : undefined

  // Skip non-API routes — let standard renderer handle HTML
  if (!path.startsWith('/api/')) return null

  if (path === '/api/ping') {
    return <Json data={{ pong: true }} />
  }

  if (path === '/api/users') {
    let result = USERS
    if (query.active === 'true') result = result.filter(u => u.active)
    if (query.active === 'false') result = result.filter(u => !u.active)
    if (query.role) result = result.filter(u => u.role === query.role)
    return <Json data={{ users: result, total: result.length }} />
  }

  if (path.startsWith('/api/users/')) {
    const id = Number(path.split('/').pop())
    const user = USERS.find(u => u.id === id)
    return <Json data={user || { error: 'Not found' }} />
  }

  if (path === '/api/echo' && method === 'POST') {
    return <Json data={{ echo: body, timestamp: Date.now() }} />
  }

  if (path === '/api/compute') {
    const n = Number(query.n) || 100
    let sum = 0; for (let i = 0; i < n; i++) sum += i
    return <Json data={{ n, sum, timestamp: Date.now() }} />
  }

  // Stateful API routes
  if (path === '/api/orders' && method === 'POST') {
    return <Json data={{ orderId: 1001, status: 'pending', received: body, timestamp: Date.now() }} />
  }
  if (path === '/api/products' && method === 'POST') {
    return <Json data={{ updated: true, received: body, timestamp: Date.now() }} />
  }

  return <Json data={{ error: 'Not found' }} />
}

// ── HTML components (sync, with cache) ──────────────────────────────────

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

function UserDetailPage(): WriterNode {
  const req = useRequest()
  const user = USERS.find(u => u.id === Number(req.params.id))
  if (!user) return <HtmlPage title="Not Found"><h1>Not Found</h1></HtmlPage>
  return (
    <HtmlPage title={`User ${user.id}`}>
      <h1>User Detail</h1>
      <div class="field"><span class="label">ID:</span> {user.id}</div>
      <div class="field"><span class="label">Name:</span> {user.name}</div>
      <div class="field"><span class="label">Email:</span> {user.email}</div>
      <div class="field"><span class="label">Role:</span> {user.role}</div>
      <div class="field"><span class="label">Active:</span> {user.active ? 'Yes' : 'No'}</div>
    </HtmlPage>
  )
}

const DashCSS = $static('dash-css', () => <style>{`body{font-family:sans-serif;margin:0;background:#f8f9fa}.header{background:#1a1a2e;color:#fff;padding:1rem 2rem}.container{max-width:1200px;margin:1rem auto;padding:0 1rem}table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.06)}th{background:#f5f5f5;padding:8px 12px;text-align:left;font-weight:600}td{padding:8px 12px;border-top:1px solid #eee}`}</style>)
const DashHeader = $static('dash-header', () => <div class="header"><h1>Dashboard</h1></div>)

function DashboardPage(): WriterNode {
  const [views, setViews] = useState(0)
  setViews(views + 1)
  const filteredOrders = useMemo(() => {
    const req = useRequest()
    const status = req.query.status
    let result = ORDERS
    if (status) result = result.filter(o => o.status === status)
    return result.slice(0, 50)
  }, [views])
  const orderRows = new StaticWriter(
    filteredOrders.map(o => `<tr><td>#${o.id}</td><td>User ${o.userId}</td><td>$${o.total.toFixed(2)}</td><td>${o.status}</td><td>${o.date}</td></tr>`).join('')
  )
  return (
    <HtmlPage title="Dashboard">
      {DashCSS}{DashHeader}
      <div class="container">
        <h2>Recent Orders (views: {views})</h2>
        <table><thead><tr><th>Order</th><th>Customer</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>{orderRows}</table>
      </div>
    </HtmlPage>
  )
}

// ── Router + Server ────────────────────────────────────────────────────

function HtmlRouter(): WriterNode {
  const req = useRequest()
  const path = req.path as string
  // API routes handled by DirectRenderer — skip here
  if (path.startsWith('/api/')) return <Json data={{ error: 'Not found' }} />
  if (path === '/html/users') return UserListPage()
  if (path.startsWith('/html/users/')) return UserDetailPage()
  if (path === '/html/dashboard') return DashboardPage()
  // ResultTable — pure HTML table, no mutations
  if (path === '/html/datagrid') return ResultTablePage()
  return <Json data={{ error: 'Not found' }} />
}

const PORT = Number(process.env.PORT) || 3005

export function startReactorCustom(port = PORT) {
  const center = createReactorCenter('bench-reactor-custom')

  // API routes — core registerInterceptor
  center.registerInterceptor(['request:http'], apiInterceptor)

  // HTML routes — sync component with cache
  center.registerSync(['request:http'], HtmlRouter)

  const server = http.createServer((req, res) => {
    const method = req.method || 'GET'
    const url = req.url || '/'

    // Read body for POST
    let bodyData: any = undefined
    if (method === 'POST') {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString()
        try { bodyData = JSON.parse(raw) } catch { bodyData = raw }
        handleRequest(method, url, bodyData)
      })
    } else {
      handleRequest(method, url, undefined)
    }

    function handleRequest(method: string, url: string, body: any) {
      const [path, queryStr] = url.split('?')
      const query: Record<string, string> = {}
      if (queryStr) {
        for (const pair of queryStr.split('&')) {
          const [k, v] = pair.split('=')
          query[decodeURIComponent(k)] = decodeURIComponent(v || '')
        }
      }
      const params: Record<string, string> = {}
      const pathMatch = path.match(/\/(\d+)$/)
      if (pathMatch) params.id = pathMatch[1]

      const event = {
        type: 'request:http',
        timestamp: Date.now(),
        source: 'bench',
        data: { method, url, path, query, params, headers: { 'content-type': 'application/json' }, body: bodyData ? JSON.stringify(bodyData) : undefined },
      }

      try {
        // Use dispatchSync — all routes are sync
        const writers = center.dispatchSync(event)
        const writer = writers[0]

        if (!writer) {
          res.writeHead(404, { 'Content-Type': 'text/plain' })
          res.end('Not found')
          return
        }

        // Standard writer for all routes (API returns Json, HTML returns HtmlPage)
        const html = executeToString(writer)
        const isApi = path.startsWith('/api/')
        res.writeHead(200, { 'Content-Type': isApi ? 'application/json' : 'text/html' })
        res.end(html)
      } catch (err: any) {
        res.writeHead(500, { 'Content-Type': 'text/plain' })
        res.end(err.message || 'Internal error')
      }
    }
  })

  return new Promise<{ server: any; port: number }>((resolve) => {
    server.listen(port, () => {
      console.log(`[reactor-custom] listening on :${port}`)
      resolve({ server, port })
    })
  })
}

// Run directly
if (process.argv[1]?.includes('reactor-custom')) {
  startReactorCustom()
}
