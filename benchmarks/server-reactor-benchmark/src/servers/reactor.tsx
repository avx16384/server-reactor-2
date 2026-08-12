/**
 * server-reactor benchmark server — API + HTML routes.
 * Uses JSX components for template rendering (the framework's native approach).
 */

import http from 'http'
import { createReactorCenter, useRequest, useState, useValue, useMemo, useOnce, useEventHandler, $static, StaticWriter, EdgeWriter, memo, providerWriter, ProviderWriter, executeWriterAsync, type WriterContext, type WriterNode } from 'server-reactor'
import { Json, HtmlPage, Router, Route, useBodyParser, Island, Partial, island } from 'server-reactor-stdlib'
import { handleRequest as handleAdapterRequest } from 'server-reactor-stdlib/http-adapter'
import { USERS, PRODUCTS, ORDERS, METRICS, ComplexMemoryState, type User, type Order, type Product } from '../shared.js'
import { DataGridPage } from '../components/datagrid.js'
import { WebFormPage } from '../components/webform.js'
import { CoreFeatureDownloadDemo, CoreFeatureHtmlTemplateDemo, CoreFeatureJsonObjectDemo, CoreFeatureMultipartDemo } from '../components/core-feature-demo.js'
import { isDirectRun } from './direct-run.js'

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
  const fields = useBodyParser() || {}
  return <Json data={{ echo: fields, timestamp: Date.now() }} />
}

function ApiCompute(): WriterNode {
  const req = useRequest()
  const n = Number(req.query.n) || 100
  let sum = 0
  for (let i = 0; i < n; i++) sum += i
  return <Json data={{ n, sum, timestamp: Date.now() }} />
}

function parseJsonBody(body: any): any {
  if (!body || typeof body !== 'string') return body || {}
  try { return JSON.parse(body) } catch { return {} }
}

function parseIncomingBody(raw: string, contentType: string): any {
  if (!raw) return undefined
  if (contentType.includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(raw))
  }
  if (contentType.includes('application/json')) {
    try { return JSON.parse(raw) } catch { return raw }
  }
  return raw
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
  const req = useRequest()
  const received = parseJsonBody(req.body)
  const [totalOrders, setTotalOrders] = useState(0)
  const nextTotalOrders = totalOrders + 1
  setTotalOrders(nextTotalOrders)
  return <Json data={{ orderId: 1000 + nextTotalOrders, status: 'pending', totalOrders: nextTotalOrders, received, timestamp: Date.now() }} />
}

function ApiUpdateProduct(): WriterNode {
  const req = useRequest()
  const received = parseJsonBody(req.body)
  const [updates, setUpdates] = useState(0)
  const nextUpdates = updates + 1
  setUpdates(nextUpdates)
  return <Json data={{ updated: true, updates: nextUpdates, received, timestamp: Date.now() }} />
}

function useComplexMemoryState(): ComplexMemoryState {
  const [state] = useState(() => new ComplexMemoryState('reactor'))
  return state
}

function ApiStateSummary(): WriterNode {
  const req = useRequest()
  const state = useComplexMemoryState()
  return <Json data={state.summary(String(req.query.region || 'NA'))} />
}

function ApiStateTransfer(): WriterNode {
  const req = useRequest()
  const state = useComplexMemoryState()
  return <Json data={state.transfer(parseJsonBody(req.body))} />
}

function ApiStateRebalance(): WriterNode {
  const req = useRequest()
  const state = useComplexMemoryState()
  const body = parseJsonBody(req.body)
  return <Json data={state.rebalance(String(body.region || 'EU'))} />
}

function ApiWorkflow(): WriterNode {
  const req = useRequest()
  const state = useComplexMemoryState()
  return <Json data={state.workflow(parseJsonBody(req.body))} />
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

/** Page with Partial boundaries — server-scoped replace/patch refresh targets */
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

function routeSession(id: string, child: WriterNode): WriterNode {
  return <session id={`bench:${id}`}>{child}</session>
}

function RequestRoute({
  path,
  method,
  session,
  children,
}: {
  path: string
  method?: string
  session: string
  children: any
}): WriterNode {
  const renderChildren = (route: any) => {
    if (typeof children === 'function') return children(route)
    if (Array.isArray(children) && children.length === 1 && typeof children[0] === 'function') return children[0](route)
    if (Array.isArray(children) && children.length === 1) return children[0]
    if (Array.isArray(children)) return <seq>{children}</seq>
    return children
  }
  return (
    <Route path={path} exact>
      {(route: any) => route.location.method === (method ?? 'GET')
        ? routeSession(session, renderChildren(route))
        : null}
    </Route>
  )
}

function BenchRouter(): WriterNode {
  return (
    <Router>
      <RequestRoute path="/api/ping" session="api-ping"><ApiPing /></RequestRoute>
      <RequestRoute path="/api/users" session="api-users"><ApiUsers /></RequestRoute>
      <RequestRoute path="/api/users/:id" session="api-user-by-id"><ApiUserById /></RequestRoute>
      <RequestRoute path="/api/echo" method="POST" session="api-echo"><ApiEcho /></RequestRoute>
      <RequestRoute path="/api/compute" session="api-compute"><ApiCompute /></RequestRoute>
      <RequestRoute path="/api/orders" method="POST" session="api-orders"><ApiCreateOrder /></RequestRoute>
      <RequestRoute path="/api/products" method="POST" session="api-products"><ApiUpdateProduct /></RequestRoute>
      <RequestRoute path="/api/state/summary" session="api-complex-state"><ApiStateSummary /></RequestRoute>
      <RequestRoute path="/api/state/transfer" method="POST" session="api-complex-state"><ApiStateTransfer /></RequestRoute>
      <RequestRoute path="/api/state/rebalance" method="POST" session="api-complex-state"><ApiStateRebalance /></RequestRoute>
      <RequestRoute path="/api/workflow" method="POST" session="api-complex-workflow"><ApiWorkflow /></RequestRoute>

      <RequestRoute path="/html/users" session="html-users"><UserListPage /></RequestRoute>
      <RequestRoute path="/html/users/:id" session="html-user-detail"><UserDetailPage /></RequestRoute>
      <RequestRoute path="/html/dashboard" session="html-dashboard"><DashboardPage /></RequestRoute>
      <RequestRoute path="/html/webform" session="html-webform"><WebFormPage /></RequestRoute>
      <RequestRoute path="/html/webform" method="POST" session="html-webform"><WebFormPage /></RequestRoute>
      <RequestRoute path="/html/dashboard-edge" session="html-dashboard-edge"><EdgeDashboardPage /></RequestRoute>
      <RequestRoute path="/html/dashboard-themed" session="html-dashboard-themed"><ThemedDashboardPage /></RequestRoute>

      <RequestRoute path="/html/datagrid" session="datagrid"><DataGridPage /></RequestRoute>
      <RequestRoute path="/html/datagrid/touch" method="POST" session="datagrid"><DataGridPage /></RequestRoute>
      <RequestRoute path="/html/datagrid/add-row" method="POST" session="datagrid"><DataGridPage /></RequestRoute>
      <RequestRoute path="/html/datagrid/remove-row" method="POST" session="datagrid"><DataGridPage /></RequestRoute>
      <RequestRoute path="/html/datagrid/change-cell" method="POST" session="datagrid"><DataGridPage /></RequestRoute>
      <RequestRoute path="/html/datagrid/reorder-rows" method="POST" session="datagrid"><DataGridPage /></RequestRoute>
      <RequestRoute path="/html/datagrid/reorder-cols" method="POST" session="datagrid"><DataGridPage /></RequestRoute>

      <RequestRoute path="/html/island-dashboard" session="html-island-dashboard"><IslandDashboardPage /></RequestRoute>
      <RequestRoute path="/html/shadow-island-dashboard" session="html-shadow-island-dashboard"><ShadowIslandDashboardPage /></RequestRoute>
      <RequestRoute path="/html/partial-dashboard" session="html-partial-dashboard"><PartialDashboardPage /></RequestRoute>
      <RequestRoute path="/html/island-hoc-dashboard" session="html-island-hoc-dashboard"><IslandHocDashboardPage /></RequestRoute>
      <RequestRoute path="/html/useonce" session="html-useonce"><UseOncePage /></RequestRoute>
      <RequestRoute path="/html/event-handler" session="html-event-handler"><EventHandlerPage /></RequestRoute>
      <RequestRoute path="/html/core-feature-demo" session="core-feature-html"><CoreFeatureHtmlTemplateDemo /></RequestRoute>
      <RequestRoute path="/api/core-feature-jsonobj" session="core-feature-json"><CoreFeatureJsonObjectDemo /></RequestRoute>
      <RequestRoute path="/api/core-feature-multipart" method="POST" session="core-feature-multipart"><CoreFeatureMultipartDemo /></RequestRoute>
      <RequestRoute path="/download/core-feature-binary" session="core-feature-download"><CoreFeatureDownloadDemo /></RequestRoute>
    </Router>
  )
}

function createRouterCenter(name: string) {
  const center = createReactorCenter(name)
  // Single reactor handles all request:http events, routes internally
  center.register(['request:http'], BenchRouter)
  return center
}

function makeEventData(method: string, url: string, body?: any, contentType = 'application/json') {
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
      headers: { 'content-type': contentType },
      body,
    },
  }
}

const PORT = Number(process.env.PORT) || 3003

export function startReactor(port = PORT) {
  const center = createRouterCenter('bench-reactor')

  const server = http.createServer(async (req, res) => {
    const method = req.method || 'GET'
    const url = req.url || '/'
    const contentType = String(req.headers['content-type'] || 'application/json')

    // Read body for POST
    let body: any = undefined
    if (method === 'POST') {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk)
      const raw = Buffer.concat(chunks).toString()
      body = parseIncomingBody(raw, contentType)
    }

    const event = makeEventData(method, url, body, contentType)

    try {
      if (event.data.path.startsWith('/__rc/') || event.data.path.startsWith('/__island/')) {
        const handled = await handleAdapterRequest(center, event as any, event.data, (status, headers, responseBody) => {
          res.writeHead(status, headers)
          res.end(responseBody)
        })
        if (handled) return
      }

      const dispatchResult = center.dispatch(event)
      const writers = dispatchResult instanceof Promise ? await dispatchResult : dispatchResult
      const writer = writers[0]
      if (!writer) {
        res.writeHead(404, { 'Content-Type': 'text/plain' })
        res.end('Not found')
        return
      }

      // Execute writer tree to get HTML/JSON output
      const writerCtx: WriterContext = {
        request: event.data,
        response: { ...((writer as any)._response || {}), headers: { ...((writer as any)._response?.headers || {}) } },
      }
      const execResult = executeWriterAsync(writer, writerCtx)
      const result = execResult instanceof Promise ? await execResult : execResult
      const isJson = url.startsWith('/api/')
      const status = writerCtx.response?.status ?? 200
      const headers = { ...(writerCtx.response?.headers || {}) }

      if (result.json !== undefined) {
        res.writeHead(status, { ...headers, 'Content-Type': writerCtx.response?.contentType ?? 'application/json' })
        res.end(JSON.stringify(result.json))
      } else {
        res.writeHead(status, { ...headers, 'Content-Type': writerCtx.response?.contentType ?? (isJson ? 'application/json' : 'text/html') })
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
if (isDirectRun(import.meta.url)) {
  startReactor()
}
