/**
 * server-reactor benchmark server — API + HTML routes.
 * Uses JSX components for template rendering (the framework's native approach).
 */

import http from 'http'
import { createReactorCenter, useRequest, useState, useValue, useMemo, useOnce, useEventHandler, $static, StaticWriter, EdgeWriter, memo, providerWriter, ProviderWriter, executeWriterAsync, type WriterNode } from 'server-reactor'
import { Json, HtmlPage, useBodyParser, Island, Partial, island } from 'server-reactor-stdlib'
import { USERS, PRODUCTS, ORDERS, METRICS, type User, type Order, type Product } from '../shared.js'
import { ResultTablePage } from '../components/datagrid.js'

// ── JSX Components for HTML rendering ──────────────────────────────────

const StaticStyle = $static(() => <style>{`body{font-family:sans-serif;margin:2rem}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:8px 12px;text-align:left}th{background:#f5f5f5;font-weight:600}tr:nth-child(even){background:#fafafa}`}</style>)
const StaticHead = $static(() => <thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Role</th><th>Active</th></tr></thead>)

function UserListPage(): WriterNode {
  const req = useRequest()
  const users = useMemo(() => {
    const { active, role, limit } = req.query
    let result = USERS
    if (active === 'true') result = result.filter(u => u.active)
    if (active === 'false') result = result.filter(u => !u.active)
    if (role) result = result.filter(u => u.role === role)
    if (limit) result = result.slice(0, Number(limit))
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

  if (!user) {
    return <HtmlPage title="Not Found"><h1>Not Found</h1></HtmlPage>
  }

  return (
    <HtmlPage title={`User ${user.id}`}>
      <h1>User Detail</h1>
      <div class="field"><span class="label">ID:</span> {user.id}</div>
      <div class="field"><span class="label">Name:</span> {user.name}</div>
      <div class="field"><span class="label">Email:</span> {user.email}</div>
      <div class="field"><span class="label">Role:</span> {user.role}</div>
      <div class="field"><span class="label">Active:</span> {user.active ? 'Yes' : 'No'}</div>
      <a href="/html/users">Back to list</a>
      <style>{`
        body { font-family: sans-serif; margin: 2rem; }
        .field { margin: 0.5rem 0; }
        .label { font-weight: 600; display: inline-block; width: 80px; }
      `}</style>
    </HtmlPage>
  )
}

// ── API handler components ─────────────────────────────────────────────

function ApiPing(): WriterNode {
  return <Json data={{ pong: true }} />
}

function ApiUsers(): WriterNode {
  const req = useRequest()
  const { active, role, limit } = req.query
  let result = USERS
  if (active === 'true') result = result.filter(u => u.active)
  if (active === 'false') result = result.filter(u => !u.active)
  if (role) result = result.filter(u => u.role === role)
  if (limit) result = result.slice(0, Number(limit))
  return <Json data={{ users: result, total: result.length }} />
}

function ApiUserById(): WriterNode {
  const req = useRequest()
  const user = USERS.find(u => u.id === Number(req.params.id))
  if (!user) return <Json data={{ error: 'Not found' }} />
  return <Json data={user} />
}

function ApiEcho(): WriterNode {
  const { fields } = useBodyParser()
  return <Json data={{ echo: fields, timestamp: Date.now() }} />
}

function ApiCompute(): WriterNode {
  const req = useRequest()
  const n = Number(req.query.n) || 100
  let sum = 0
  for (let i = 0; i < n; i++) sum += i
  return <Json data={{ n, sum, timestamp: Date.now() }} />
}

// ── Complex Dashboard (useState + edge + memo + provider) ───────────────

const DashCSS = $static('dash-css', () => <style>{`body{font-family:sans-serif;margin:0;background:#f8f9fa}.header{background:#1a1a2e;color:#fff;padding:1rem 2rem;display:flex;justify-content:space-between;align-items:center}.header h1{margin:0;font-size:1.3rem}.header .user{color:#7c83ff}.container{max-width:1200px;margin:1rem auto;padding:0 1rem}.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;margin-bottom:1.5rem}.metric{background:#fff;border-radius:8px;padding:1rem;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.06)}.metric .value{font-size:1.6rem;font-weight:700;color:#1a1a2e}.metric .label{color:#888;font-size:.8rem;margin-top:.25rem}table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.06);margin-bottom:1.5rem}th{background:#f5f5f5;padding:8px 12px;text-align:left;font-weight:600;font-size:.85rem;color:#555}td{padding:8px 12px;border-top:1px solid #eee;font-size:.9rem}.badge{display:inline-block;padding:2px 8px;border-radius:12px;font-size:.75rem;font-weight:600}.badge.pending{background:#fff3e0;color:#e65100}.badge.processing{background:#e3f2fd;color:#1565c0}.badge.shipped{background:#e8f5e9;color:#2e7d32}.badge.delivered{background:#f3e5f5;color:#7b1fa2}.badge.cancelled{background:#ffebee;color:#c62828}`}</style>)

const DashHeader = $static('dash-header', () => <div class="header"><h1>Dashboard</h1><div class="user">Admin</div></div>)

const MetricCard = memo(({ value, label }: { value: string; label: string }) => (
  <div class="metric"><div class="value">{value}</div><div class="label">{label}</div></div>
))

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

  const topProducts = useMemo(() =>
    PRODUCTS.slice(0, 20),
  [views])

  // Binary blocks for large tables — zero writer objects
  const orderRows = new StaticWriter(
    filteredOrders.map(o =>
      `<tr><td>#${o.id}</td><td>User ${o.userId}</td><td>Product ${o.productId}</td><td>$${o.total.toFixed(2)}</td><td><span class="badge ${o.status}">${o.status}</span></td><td>${o.date}</td></tr>`
    ).join('')
  )

  const productRows = new StaticWriter(
    topProducts.map(p =>
      `<tr><td>${p.name}</td><td>${p.category}</td><td>$${p.price.toFixed(2)}</td><td>${p.stock}</td><td>${p.rating}</td></tr>`
    ).join('')
  )

  return (
    <HtmlPage title="Dashboard">
      {DashCSS}
      {DashHeader}
      <div class="container">
        <div class="metrics">
          <MetricCard value={`$${(METRICS.revenue / 1000).toFixed(1)}K`} label="Revenue" />
          <MetricCard value={`${METRICS.orders}`} label="Orders" />
          <MetricCard value={`${METRICS.customers}`} label="Customers" />
          <MetricCard value={`${(METRICS.conversionRate * 100).toFixed(1)}%`} label="Conversion" />
        </div>
        <h2>Recent Orders (views: {views})</h2>
        <table>
          <thead><tr><th>Order</th><th>Customer</th><th>Product</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
          {orderRows}
        </table>
        <h2>Top Products</h2>
        <table>
          <thead><tr><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th>Rating</th></tr></thead>
          {productRows}
        </table>
      </div>
    </HtmlPage>
  )
}

// ── Dashboard with Edge boundaries ────────────────────────────────────

function EdgeDashboardPage(): WriterNode {
  const [views, setViews] = useState(0)
  setViews(views + 1)

  const filteredOrders = useMemo(() => {
    const req = useRequest()
    const status = req.query.status
    let result = ORDERS
    if (status) result = result.filter(o => o.status === status)
    return result.slice(0, 50)
  }, [views])

  const topProducts = useMemo(() =>
    PRODUCTS.slice(0, 20),
  [views])

  // Edge boundaries for independent reconciliation
  const orderEdge = new EdgeWriter(
    new StaticWriter(
      filteredOrders.map(o =>
        `<tr><td>#${o.id}</td><td>User ${o.userId}</td><td>Product ${o.productId}</td><td>$${o.total.toFixed(2)}</td><td><span class="badge ${o.status}">${o.status}</span></td><td>${o.date}</td></tr>`
      ).join('')
    ),
    'orders-edge'
  )

  const productEdge = new EdgeWriter(
    new StaticWriter(
      topProducts.map(p =>
        `<tr><td>${p.name}</td><td>${p.category}</td><td>$${p.price.toFixed(2)}</td><td>${p.stock}</td><td>${p.rating}</td></tr>`
      ).join('')
    ),
    'products-edge'
  )

  return (
    <HtmlPage title="Edge Dashboard">
      {DashCSS}
      {DashHeader}
      <div class="container">
        <div class="metrics">
          <MetricCard value={`$${(METRICS.revenue / 1000).toFixed(1)}K`} label="Revenue" />
          <MetricCard value={`${METRICS.orders}`} label="Orders" />
          <MetricCard value={`${METRICS.customers}`} label="Customers" />
          <MetricCard value={`${(METRICS.conversionRate * 100).toFixed(1)}%`} label="Conversion" />
        </div>
        <h2>Recent Orders (views: {views})</h2>
        <table>
          <thead><tr><th>Order</th><th>Customer</th><th>Product</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
          {orderEdge}
        </table>
        <h2>Top Products</h2>
        <table>
          <thead><tr><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th>Rating</th></tr></thead>
          {productEdge}
        </table>
      </div>
    </HtmlPage>
  )
}

// ── Dashboard with Provider + Autowire ─────────────────────────────────

function ThemeProvider({ children }: { children: any }) {
  const theme = { color: '#7c83ff', mode: 'dark', bg: '#1a1a2e' }
  return new ProviderWriter({ class: 'theme', value: theme }, children as any)
}

function ThemedDashboardPage(): WriterNode {
  const [views, setViews] = useState(0)
  setViews(views + 1)

  const filteredOrders = useMemo(() => ORDERS.slice(0, 50), [views])
  const topProducts = useMemo(() => PRODUCTS.slice(0, 20), [views])

  const orderRows = new StaticWriter(
    filteredOrders.map(o =>
      `<tr><td>#${o.id}</td><td>User ${o.userId}</td><td>Product ${o.productId}</td><td>$${o.total.toFixed(2)}</td><td><span class="badge ${o.status}">${o.status}</span></td><td>${o.date}</td></tr>`
    ).join('')
  )

  const productRows = new StaticWriter(
    topProducts.map(p =>
      `<tr><td>${p.name}</td><td>${p.category}</td><td>$${p.price.toFixed(2)}</td><td>${p.stock}</td><td>${p.rating}</td></tr>`
    ).join('')
  )

  return (
    <ThemeProvider>
      <HtmlPage title="Themed Dashboard">
        {DashCSS}
        {DashHeader}
        <div class="container">
          <div class="metrics">
            <MetricCard value={`$${(METRICS.revenue / 1000).toFixed(1)}K`} label="Revenue" />
            <MetricCard value={`${METRICS.orders}`} label="Orders" />
            <MetricCard value={`${METRICS.customers}`} label="Customers" />
            <MetricCard value={`${(METRICS.conversionRate * 100).toFixed(1)}%`} label="Conversion" />
          </div>
          <h2>Recent Orders (views: {views})</h2>
          <table>
            <thead><tr><th>Order</th><th>Customer</th><th>Product</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
            {orderRows}
          </table>
          <h2>Top Products</h2>
          <table>
            <thead><tr><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th>Rating</th></tr></thead>
            {productRows}
          </table>
        </div>
      </HtmlPage>
    </ThemeProvider>
  )
}

// ── Form processing with state mutation ────────────────────────────────

function ApiCreateOrder(): WriterNode {
  const { fields } = useBodyParser()
  const [totalOrders, setTotalOrders] = useState(0)
  setTotalOrders(totalOrders + 1)
  const orderId = 1000 + totalOrders
  return <Json data={{ orderId, status: 'pending', totalOrders, received: fields, timestamp: Date.now() }} />
}

function ApiUpdateProduct(): WriterNode {
  const { fields } = useBodyParser()
  const [updates, setUpdates] = useState(0)
  setUpdates(updates + 1)
  return <Json data={{ updated: true, updates, received: fields, timestamp: Date.now() }} />
}

// ── Island / Partial Refresh Benchmarks ──────────────────────────────────

/** Dashboard with multiple islands — each section is independently refreshable */
function IslandDashboardPage(): WriterNode {
  const [views, setViews] = useState(0)
  setViews(views + 1)

  const filteredOrders = useMemo(() => ORDERS.slice(0, 50), [views])
  const topProducts = useMemo(() => PRODUCTS.slice(0, 20), [views])

  const orderRows = new StaticWriter(
    filteredOrders.map(o =>
      `<tr><td>#${o.id}</td><td>User ${o.userId}</td><td>$${o.total.toFixed(2)}</td><td><span class="badge ${o.status}">${o.status}</span></td><td>${o.date}</td></tr>`
    ).join('')
  )

  const productRows = new StaticWriter(
    topProducts.map(p =>
      `<tr><td>${p.name}</td><td>${p.category}</td><td>$${p.price.toFixed(2)}</td><td>${p.stock}</td><td>${p.rating}</td></tr>`
    ).join('')
  )

  return (
    <HtmlPage title="Island Dashboard">
      {DashCSS}
      {DashHeader}
      <div class="container">
        <div class="metrics">
          <Island path="/bench/island/metrics">
            <MetricCard value={`$${(METRICS.revenue / 1000).toFixed(1)}K`} label="Revenue" />
            <MetricCard value={`${METRICS.orders}`} label="Orders" />
            <MetricCard value={`${METRICS.customers}`} label="Customers" />
            <MetricCard value={`${(METRICS.conversionRate * 100).toFixed(1)}%`} label="Conversion" />
          </Island>
        </div>
        <Island path="/bench/island/orders">
          <h2>Recent Orders (views: {views})</h2>
          <table>
            <thead><tr><th>Order</th><th>Customer</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
            {orderRows}
          </table>
        </Island>
        <Island path="/bench/island/products">
          <h2>Top Products</h2>
          <table>
            <thead><tr><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th>Rating</th></tr></thead>
            {productRows}
          </table>
        </Island>
      </div>
    </HtmlPage>
  )
}

/** Dashboard with shadow DOM islands — encapsulated partial refresh */
function ShadowIslandDashboardPage(): WriterNode {
  const [views, setViews] = useState(0)
  setViews(views + 1)

  const filteredOrders = useMemo(() => ORDERS.slice(0, 50), [views])
  const topProducts = useMemo(() => PRODUCTS.slice(0, 20), [views])

  const orderRows = new StaticWriter(
    filteredOrders.map(o =>
      `<tr><td>#${o.id}</td><td>User ${o.userId}</td><td>$${o.total.toFixed(2)}</td><td><span class="badge ${o.status}">${o.status}</span></td><td>${o.date}</td></tr>`
    ).join('')
  )

  const productRows = new StaticWriter(
    topProducts.map(p =>
      `<tr><td>${p.name}</td><td>${p.category}</td><td>$${p.price.toFixed(2)}</td><td>${p.stock}</td><td>${p.rating}</td></tr>`
    ).join('')
  )

  return (
    <HtmlPage title="Shadow Island Dashboard">
      {DashCSS}
      {DashHeader}
      <div class="container">
        <div class="metrics">
          <Island path="/bench/shadow/metrics" shadow>
            <MetricCard value={`$${(METRICS.revenue / 1000).toFixed(1)}K`} label="Revenue" />
            <MetricCard value={`${METRICS.orders}`} label="Orders" />
            <MetricCard value={`${METRICS.customers}`} label="Customers" />
            <MetricCard value={`${(METRICS.conversionRate * 100).toFixed(1)}%`} label="Conversion" />
          </Island>
        </div>
        <Island path="/bench/shadow/orders" shadow>
          <h2>Recent Orders (views: {views})</h2>
          <table>
            <thead><tr><th>Order</th><th>Customer</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
            {orderRows}
          </table>
        </Island>
        <Island path="/bench/shadow/products" shadow>
          <h2>Top Products</h2>
          <table>
            <thead><tr><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th>Rating</th></tr></thead>
            {productRows}
          </table>
        </Island>
      </div>
    </HtmlPage>
  )
}

/** Page with Partial boundaries — innerHTML swap targets */
function PartialDashboardPage(): WriterNode {
  const [views, setViews] = useState(0)
  setViews(views + 1)

  const filteredOrders = useMemo(() => ORDERS.slice(0, 50), [views])
  const topProducts = useMemo(() => PRODUCTS.slice(0, 20), [views])

  const orderRows = new StaticWriter(
    filteredOrders.map(o =>
      `<tr><td>#${o.id}</td><td>User ${o.userId}</td><td>$${o.total.toFixed(2)}</td><td><span class="badge ${o.status}">${o.status}</span></td><td>${o.date}</td></tr>`
    ).join('')
  )

  const productRows = new StaticWriter(
    topProducts.map(p =>
      `<tr><td>${p.name}</td><td>${p.category}</td><td>$${p.price.toFixed(2)}</td><td>${p.stock}</td><td>${p.rating}</td></tr>`
    ).join('')
  )

  return (
    <HtmlPage title="Partial Dashboard">
      {DashCSS}
      {DashHeader}
      <div class="container">
        <Partial path="/bench/partial/orders">
          <h2>Recent Orders (views: {views})</h2>
          <table>
            <thead><tr><th>Order</th><th>Customer</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
            {orderRows}
          </table>
        </Partial>
        <Partial path="/bench/partial/products">
          <h2>Top Products</h2>
          <table>
            <thead><tr><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th>Rating</th></tr></thead>
            {productRows}
          </table>
        </Partial>
      </div>
    </HtmlPage>
  )
}

// ── useOnce Benchmark ──────────────────────────────────────────────────

/** Page that uses useOnce for one-time initialization */
function UseOncePage(): WriterNode {
  const config = useOnce(() => ({
    initialized: Date.now(),
    version: '1.0',
    features: ['islands', 'shadow-dom', 'partial-refresh'],
  }))

  const [views, setViews] = useState(0)
  setViews(views + 1)

  return (
    <HtmlPage title="useOnce Benchmark">
      <h1>useOnce Test</h1>
      <p>Views: {views}</p>
      <p>Initialized: {config.initialized}</p>
      <p>Version: {config.version}</p>
      <p>Features: {config.features.join(', ')}</p>
      <table>
        <thead><tr><th>Key</th><th>Value</th></tr></thead>
        <tbody>
          {USERS.slice(0, 20).map(u => <tr><td>{u.name}</td><td>{u.email}</td></tr>)}
        </tbody>
      </table>
    </HtmlPage>
  )
}

// ── useEventHandler Benchmark ──────────────────────────────────────────

/** Row component — each row gets its own stable handler */
function UserRow({ u, onAction }: { u: User; onAction: () => void }): WriterNode {
  return <tr><td>{u.id}</td><td>{u.name}</td><td><button onClick={onAction}>Select</button></td></tr>
}

/** Page with many event handlers — tests handler pool stability */
function EventHandlerPage(): WriterNode {
  const count = useValue(() => 0)
  count.value++

  // Stable handler via useEventHandler — same ID across re-renders
  const handleClick = useEventHandler(() => { count.value++ }, [count.value])
  const handleReset = useEventHandler(() => { count.value = 0 }, [])

  return (
    <HtmlPage title="useEventHandler Benchmark">
      <h1>Event Handler Test</h1>
      <p>Count: {count.value}</p>
      <table>
        <thead><tr><th>ID</th><th>Name</th><th>Action</th></tr></thead>
        <tbody>
          {USERS.slice(0, 50).map(u => <UserRow u={u} onAction={handleClick} />)}
        </tbody>
      </table>
      <button onClick={handleClick}>Increment</button>
      <button onClick={handleReset}>Reset</button>
    </HtmlPage>
  )
}

// ── island() HOC Benchmark ─────────────────────────────────────────────

/** Component wrapped as island via island() HOC */
const IslandCounter = island(() => {
  const count = useValue(() => 0)
  count.value++
  return <div class="metric"><div class="value">{count.value}</div><div class="label">Counter</div></div>
})

/** Dashboard using island() HOC components */
function IslandHocDashboardPage(): WriterNode {
  const [views, setViews] = useState(0)
  setViews(views + 1)

  const filteredOrders = useMemo(() => ORDERS.slice(0, 50), [views])

  const orderRows = new StaticWriter(
    filteredOrders.map(o =>
      `<tr><td>#${o.id}</td><td>User ${o.userId}</td><td>$${o.total.toFixed(2)}</td><td><span class="badge ${o.status}">${o.status}</span></td><td>${o.date}</td></tr>`
    ).join('')
  )

  return (
    <HtmlPage title="island() HOC Dashboard">
      {DashCSS}
      {DashHeader}
      <div class="container">
        <div class="metrics">
          <IslandCounter path="/bench/hoc/counter1" />
          <IslandCounter path="/bench/hoc/counter2" />
          <MetricCard value={`${METRICS.orders}`} label="Orders" />
          <MetricCard value={`${(METRICS.conversionRate * 100).toFixed(1)}%`} label="Conversion" />
        </div>
        <Island path="/bench/hoc/orders">
          <h2>Recent Orders (views: {views})</h2>
          <table>
            <thead><tr><th>Order</th><th>Customer</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
            {orderRows}
          </table>
        </Island>
      </div>
    </HtmlPage>
  )
}

// ── Router + Server ────────────────────────────────────────────────────

function BenchRouter(): WriterNode {
  const req = useRequest()
  const path = req.path as string
  const method = req.method as string

  // API routes
  if (path === '/api/ping') return ApiPing()
  if (path === '/api/users') return ApiUsers()
  if (path === '/api/echo' && method === 'POST') return ApiEcho()
  if (path === '/api/compute') return ApiCompute()
  if (path.startsWith('/api/users/')) return ApiUserById()

  // HTML routes
  if (path === '/html/users') return UserListPage()
  if (path.startsWith('/html/users/')) return UserDetailPage()

  // Complex dashboard routes
  if (path === '/html/dashboard') return DashboardPage()
  if (path === '/html/dashboard-edge') return EdgeDashboardPage()
  if (path === '/html/dashboard-themed') return ThemedDashboardPage()

  // Stateful API routes
  if (path === '/api/orders' && method === 'POST') return ApiCreateOrder()
  if (path === '/api/products' && method === 'POST') return ApiUpdateProduct()

  // ResultTable — pure HTML table, no mutations
  if (path === '/html/datagrid') return ResultTablePage()

  // Island / Partial Refresh benchmarks
  if (path === '/html/island-dashboard') return IslandDashboardPage()
  if (path === '/html/shadow-island-dashboard') return ShadowIslandDashboardPage()
  if (path === '/html/partial-dashboard') return PartialDashboardPage()
  if (path === '/html/useonce') return UseOncePage()
  if (path === '/html/event-handler') return EventHandlerPage()
  if (path === '/html/island-hoc-dashboard') return IslandHocDashboardPage()

  return <Json data={{ error: 'Not found' }} />
}

function createRouterCenter(name: string) {
  const center = createReactorCenter(name)
  // Single reactor handles all request:http events, routes internally
  center.register(['request:http'], BenchRouter)
  return center
}

function makeEventData(method: string, url: string, body?: any) {
  const [path, queryStr] = url.split('?')
  const query: Record<string, string> = {}
  if (queryStr) {
    for (const pair of queryStr.split('&')) {
      const [k, v] = pair.split('=')
      query[decodeURIComponent(k)] = decodeURIComponent(v || '')
    }
  }
  const params: Record<string, string> = {}
  // Extract :id style params from path
  const pathMatch = path.match(/\/(\d+)$/)
  if (pathMatch) params.id = pathMatch[1]

  return {
    type: 'request:http',
    timestamp: Date.now(),
    source: 'bench',
    data: {
      method,
      url,
      path,
      query,
      params,
      headers: { 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    },
  }
}

const PORT = Number(process.env.PORT) || 3003

export function startReactor(port = PORT) {
  const center = createRouterCenter('bench-reactor')

  const server = http.createServer(async (req, res) => {
    const method = req.method || 'GET'
    const url = req.url || '/'

    // Read body for POST
    let body: any = undefined
    if (method === 'POST') {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk)
      const raw = Buffer.concat(chunks).toString()
      try { body = JSON.parse(raw) } catch { body = raw }
    }

    const event = makeEventData(method, url, body)

    try {
      const dispatchResult = center.dispatch(event)
      const writers = dispatchResult instanceof Promise ? await dispatchResult : dispatchResult
      const writer = writers[0]
      if (!writer) {
        res.writeHead(404, { 'Content-Type': 'text/plain' })
        res.end('Not found')
        return
      }

      // Execute writer tree to get HTML/JSON output
      const execResult = executeWriterAsync(writer, event.data)
      const result = execResult instanceof Promise ? await execResult : execResult
      const isJson = url.startsWith('/api/')

      if (result.json !== undefined) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(result.json))
      } else {
        res.writeHead(200, { 'Content-Type': isJson ? 'application/json' : 'text/html' })
        res.end(result.html)
      }
    } catch (err: any) {
      res.writeHead(500, { 'Content-Type': 'text/plain' })
      res.end(err.message || 'Internal error')
    }
  })

  return new Promise<{ server: any; port: number }>((resolve) => {
    server.listen(port, () => {
      console.log(`[reactor] listening on :${port}`)
      resolve({ server, port })
    })
  })
}

// Run directly
if (process.argv[1]?.includes('reactor')) {
  startReactor()
}
