/**
 * Custom server benchmark — direct-mode register for API and HTML routes.
 * This is the "maximum performance" reactor configuration:
 *   - registerSync(..., { mode: 'direct' }) full JSX/hooks writer mode without tree patch/cache
 *   - dispatchSync fast path, no Promise overhead
 */

import http from 'http'
import {
  createReactorCenter, useRequest, useState, useValue, useMemo, useParameterizedEventHandler, StaticWriter,
  executeWriterAsync,
  type WriterContext, type WriterNode,
} from 'server-reactor'
import { Json, HtmlPage, Router, Route } from 'server-reactor-stdlib'
import { handleRequest as handleAdapterRequest } from 'server-reactor-stdlib/http-adapter'
import { USERS, PRODUCTS, ORDERS, METRICS, ComplexMemoryState, GRID_COLUMN_LABELS, GridState, type GridRow, type SelectionMode } from '../shared.js'
import { applyDataGridMutationFromRequest } from '../components/datagrid.js'
import { WebFormPage } from '../components/webform.js'
import { CoreFeatureDownloadDemo, CoreFeatureHtmlTemplateDemo, CoreFeatureJsonObjectDemo, CoreFeatureMultipartDemo } from '../components/core-feature-demo.js'
import { isDirectRun } from './direct-run.js'

// ── Direct API component: full writer runtime, no patch/cache ───────────

function DirectRoute({
  path,
  method,
  children,
}: {
  path: string
  method?: string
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
      {(route: any) => route.location.method === (method ?? 'GET') ? renderChildren(route) : null}
    </Route>
  )
}

function handleApiDirect(): WriterNode {
  const { path, query, body } = useRequest()

  // Skip non-API routes — let standard renderer handle HTML
  if (!path.startsWith('/api/')) return null
  const [memoryState] = useState(() => new ComplexMemoryState('reactor-custom'))
  const [orderCount, setOrderCount] = useState(0)
  const [productUpdates, setProductUpdates] = useState(0)

  return (
    <Router>
      <DirectRoute path="/api/ping">{() => <Json data={{ pong: true }} />}</DirectRoute>
      <DirectRoute path="/api/users">{() => {
        let result = USERS
        if (query.active === 'true') result = result.filter(u => u.active)
        if (query.active === 'false') result = result.filter(u => !u.active)
        if (query.role) result = result.filter(u => u.role === query.role)
        return <Json data={{ users: result, total: result.length }} />
      }}</DirectRoute>
      <DirectRoute path="/api/users/:id">{({ id }: { id: string }) => {
        const user = USERS.find(u => u.id === Number(id))
        return <Json data={user || { error: 'Not found' }} />
      }}</DirectRoute>
      <DirectRoute path="/api/echo" method="POST">{() => <Json data={{ echo: body, timestamp: Date.now() }} />}</DirectRoute>
      <DirectRoute path="/api/compute">{() => {
        const n = Number(query.n) || 100
        let sum = 0; for (let i = 0; i < n; i++) sum += i
        return <Json data={{ n, sum, timestamp: Date.now() }} />
      }}</DirectRoute>
      <DirectRoute path="/api/orders" method="POST">{() => {
        const nextOrderCount = orderCount + 1
        setOrderCount(nextOrderCount)
        return <Json data={{ orderId: 1000 + nextOrderCount, status: 'pending', totalOrders: nextOrderCount, received: body, timestamp: Date.now() }} />
      }}</DirectRoute>
      <DirectRoute path="/api/products" method="POST">{() => {
        const nextProductUpdates = productUpdates + 1
        setProductUpdates(nextProductUpdates)
        return <Json data={{ updated: true, updates: nextProductUpdates, received: body, timestamp: Date.now() }} />
      }}</DirectRoute>
      <DirectRoute path="/api/state/summary">{() => <Json data={memoryState.summary(String(query.region || 'NA'))} />}</DirectRoute>
      <DirectRoute path="/api/state/transfer" method="POST">{() => <Json data={memoryState.transfer(body || {})} />}</DirectRoute>
      <DirectRoute path="/api/state/rebalance" method="POST">{() => <Json data={memoryState.rebalance(String(body?.region || 'EU'))} />}</DirectRoute>
      <DirectRoute path="/api/workflow" method="POST">{() => <Json data={memoryState.workflow(body || {})} />}</DirectRoute>
      <DirectRoute path="/api/core-feature-jsonobj">{() => <CoreFeatureJsonObjectDemo />}</DirectRoute>
      <DirectRoute path="/api/core-feature-multipart" method="POST">{() => <CoreFeatureMultipartDemo />}</DirectRoute>
    </Router>
  )
}

// ── HTML components (sync direct writer output) ─────────────────────────

const USER_LIST_CSS = 'body{font-family:sans-serif;margin:2rem}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:8px 12px;text-align:left}th{background:#f5f5f5;font-weight:600}tr:nth-child(even){background:#fafafa}'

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
      <style>{USER_LIST_CSS}</style>
      <h1>User List</h1>
      <p>Total: {users.length} users</p>
      <table>
        <thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Role</th><th>Active</th></tr></thead>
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

const DASHBOARD_CSS = 'body{font-family:sans-serif;margin:0;background:#f8f9fa}.header{background:#1a1a2e;color:#fff;padding:1rem 2rem;display:flex;justify-content:space-between;align-items:center}.header h1{margin:0;font-size:1.3rem}.header .user{color:#7c83ff}.container{max-width:1200px;margin:1rem auto;padding:0 1rem}.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;margin-bottom:1.5rem}.metric{background:#fff;border-radius:8px;padding:1rem;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.06)}.metric .value{font-size:1.6rem;font-weight:700;color:#1a1a2e}.metric .label{color:#888;font-size:.8rem;margin-top:.25rem}table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.06);margin-bottom:1.5rem}th{background:#f5f5f5;padding:8px 12px;text-align:left;font-weight:600;font-size:.85rem;color:#555}td{padding:8px 12px;border-top:1px solid #eee;font-size:.9rem}.badge{display:inline-block;padding:2px 8px;border-radius:12px;font-size:.75rem;font-weight:600}.badge.pending{background:#fff3e0;color:#e65100}.badge.processing{background:#e3f2fd;color:#1565c0}.badge.shipped{background:#e8f5e9;color:#2e7d32}.badge.delivered{background:#f3e5f5;color:#7b1fa2}.badge.cancelled{background:#ffebee;color:#c62828}'

function DirectMetricCard({ value, label }: { value: string; label: string }): WriterNode {
  return <div class="metric"><div class="value">{value}</div><div class="label">{label}</div></div>
}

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
    filteredOrders.map(o =>
      `<tr><td>#${o.id}</td><td>User ${o.userId}</td><td>Product ${o.productId}</td><td>$${o.total.toFixed(2)}</td><td><span class="badge ${o.status}">${o.status}</span></td><td>${o.date}</td></tr>`
    ).join('')
  )
  const topProducts = useMemo(() => PRODUCTS.slice(0, 20), [views])
  const productRows = new StaticWriter(
    topProducts.map(p =>
      `<tr><td>${p.name}</td><td>${p.category}</td><td>$${p.price.toFixed(2)}</td><td>${p.stock}</td><td>${p.rating}</td></tr>`
    ).join('')
  )
  return (
    <HtmlPage title="Dashboard">
      <style>{DASHBOARD_CSS}</style>
      <div class="header"><h1>Dashboard</h1><div class="user">Admin</div></div>
      <div class="container">
        <div class="metrics">
          <DirectMetricCard value={`$${(METRICS.revenue / 1000).toFixed(1)}K`} label="Revenue" />
          <DirectMetricCard value={`${METRICS.orders}`} label="Orders" />
          <DirectMetricCard value={`${METRICS.customers}`} label="Customers" />
          <DirectMetricCard value={`${(METRICS.conversionRate * 100).toFixed(1)}%`} label="Conversion" />
        </div>
        <h2>Recent Orders (views: {views})</h2>
        <table><thead><tr><th>Order</th><th>Customer</th><th>Product</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>{orderRows}</table>
        <h2>Top Products</h2>
        <table><thead><tr><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th>Rating</th></tr></thead>{productRows}</table>
      </div>
    </HtmlPage>
  )
}

const DIRECT_GRID_CSS = 'body{font-family:sans-serif;margin:0;background:#f8f9fa}.header{background:#1a1a2e;color:#fff;padding:1rem 2rem;display:flex;justify-content:space-between;align-items:center}.header h1{margin:0;font-size:1.3rem}.toolbar{max-width:1400px;margin:1rem auto;padding:0 1rem;display:flex;justify-content:space-between;align-items:center}.toolbar .info{color:#666;font-size:.85rem}.toolbar .info strong{color:#1a1a2e}.toolbar .sel-modes{display:flex;gap:.5rem}.toolbar .sel-modes button{padding:2px 10px;border:1px solid #ccc;border-radius:4px;background:#fff;cursor:pointer;font-size:.78rem}.toolbar .sel-modes button.active{background:#1a1a2e;color:#fff;border-color:#1a1a2e}.container{max-width:1400px;margin:0 auto;padding:0 1rem 2rem}table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.06);font-size:.82rem}th{background:#f5f5f5;padding:6px 10px;text-align:left;font-weight:600;font-size:.78rem;color:#555;white-space:nowrap;position:sticky;top:0;cursor:pointer;user-select:none}th.sel-col{background:#bbdefb;color:#1565c0}td{padding:6px 10px;border-top:1px solid #eee;white-space:nowrap;cursor:pointer}td.sel-cell{background:#1a1a2e;color:#fff;outline:2px solid #0d47a1;outline-offset:-2px}td.sel-row{background:#e3f2fd}td.sel-col-cell{background:#e3f2fd}tr:hover{background:#f0f4ff}tr.sel-row:hover{background:#bbdefb}.badge{display:inline-block;padding:1px 6px;border-radius:10px;font-size:.7rem;font-weight:600}.badge-active{background:#e8f5e9;color:#2e7d32}.badge-inactive{background:#f5f5f5;color:#999}.badge-suspended{background:#ffebee;color:#c62828}.summary{display:grid;grid-template-columns:repeat(5,1fr);gap:.75rem;margin-bottom:1rem}.summary .card{background:#fff;border-radius:6px;padding:.75rem;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.05)}.summary .card .val{font-size:1.2rem;font-weight:700;color:#1a1a2e}.summary .card .lbl{color:#888;font-size:.75rem}.table-wrap{max-height:600px;overflow-y:auto;border-radius:8px}'

function DirectSummaryCard({ value, label }: { value: string; label: string }): WriterNode {
  return <div class="card"><div class="val">{value}</div><div class="lbl">{label}</div></div>
}

function DirectGridCell({ row, col, rowIdx, colIdx, grid }: {
  row: GridRow
  col: keyof GridRow
  rowIdx: number
  colIdx: number
  grid: GridState
}): WriterNode {
  const isHighlighted = grid.isCellHighlighted(rowIdx, colIdx)
  const isCellSel = grid.selectionMode === 'cell' && isHighlighted
  const isRowSel = grid.selectionMode === 'row' && isHighlighted
  const isColSel = grid.selectionMode === 'column' && isHighlighted
  const cls = isCellSel ? 'sel-cell' : isRowSel ? 'sel-row' : isColSel ? 'sel-col-cell' : ''

  if (col === 'status') {
    const badgeCls = row.status === 'active' ? 'badge-active' : row.status === 'inactive' ? 'badge-inactive' : 'badge-suspended'
    return <td class={cls || undefined} data-r={rowIdx} data-c={colIdx}><span class={`badge ${badgeCls}`}>{row.status}</span></td>
  }
  if (col === 'revenue') {
    return <td class={cls || undefined} data-r={rowIdx} data-c={colIdx}>{`$${row.revenue.toFixed(2)}`}</td>
  }
  return <td class={cls || undefined} data-r={rowIdx} data-c={colIdx}>{`${row[col]}`}</td>
}

function DirectGridRow({ row, cols, rowIdx, grid }: {
  row: GridRow
  cols: (keyof GridRow)[]
  rowIdx: number
  grid: GridState
}): WriterNode {
  const isRowSel = grid.isRowSelected(rowIdx)
  return (
    <tr class={isRowSel ? 'sel-row' : undefined}>
      {cols.map((col, colIdx) => <DirectGridCell row={row} col={col} rowIdx={rowIdx} colIdx={colIdx} grid={grid} />)}
    </tr>
  )
}

function DirectDataGridPage(): WriterNode {
  const req = useRequest()
  const grid = useValue(() => new GridState())
  const requestMutatedGrid = applyDataGridMutationFromRequest(grid.value, req.path, req.query)
  const selRow = Number(req.query.selRow) || -1
  const selCol = Number(req.query.selCol) || -1
  const selMode = (req.query.selMode as SelectionMode) || 'cell'
  if (selRow >= 0 && selCol >= 0) grid.value.selectCell(selRow, selCol)
  if (grid.value.selectionMode !== selMode) grid.value.setSelectionMode(selMode)
  const handleSelect = useParameterizedEventHandler((args) => {
    if (!args) return
    grid.value.selectCell(Number(args?.rowIdx) || 0, Number(args?.colIdx) || 0)
    grid.value = grid.value
  }, [], {
    argExpr: `(function(t){var e=(event&&event.target&&event.target.closest('[data-r][data-c]'))||null;return e?{rowIdx:+e.getAttribute('data-r'),colIdx:+e.getAttribute('data-c')}:null})(this)`,
  })
  const handleMode = useParameterizedEventHandler((args) => {
    if (!args) return
    grid.value.setSelectionMode((args?.mode as SelectionMode) || 'cell')
    grid.value = grid.value
  }, [], {
    argExpr: `(function(t){var e=(event&&event.target&&event.target.closest('[data-mode]'))||null;return e?{mode:e.getAttribute('data-mode')}:null})(this)`,
  })

  if (!requestMutatedGrid) grid.value.touch()
  const lastUpdated = grid.value.lastUpdated
  const summary = useMemo(() => grid.value.getSummary(), [grid.value.viewCount])
  const colHeaders = grid.value.columns.map((col, colIdx) => (
    <th class={grid.value.isColHeaderHighlighted(colIdx) ? 'sel-col' : undefined} data-r="-1" data-c={colIdx}>{GRID_COLUMN_LABELS[col]}</th>
  ))

  return (
    <HtmlPage title="DataGrid - Direct Writer">
      <style>{DIRECT_GRID_CSS}</style>
      <div class="header"><h1>Employee DataGrid</h1><div>HR Dashboard</div></div>
      <div class="toolbar">
        <div class="info">Showing <strong>{grid.value.rows.length}</strong> employees · Views: <strong>{grid.value.viewCount}</strong> · Last updated: <strong>{lastUpdated}</strong> · Mode: <strong>{grid.value.selectionMode}</strong></div>
        <div class="sel-modes" onClick={handleMode}>
          <button class={grid.value.selectionMode === 'cell' ? 'active' : undefined} data-mode="cell">Cell</button>
          <button class={grid.value.selectionMode === 'row' ? 'active' : undefined} data-mode="row">Row</button>
          <button class={grid.value.selectionMode === 'column' ? 'active' : undefined} data-mode="column">Column</button>
        </div>
      </div>
      <div class="container">
        <div class="summary">
          <DirectSummaryCard value={`${summary.activeCount}`} label="Active" />
          <DirectSummaryCard value={`${summary.inactiveCount}`} label="Inactive" />
          <DirectSummaryCard value={`${summary.suspendedCount}`} label="Suspended" />
          <DirectSummaryCard value={summary.avgScore} label="Avg Score" />
          <DirectSummaryCard value={summary.totalRevenue} label="Total Revenue" />
        </div>
        <div class="table-wrap">
          <table onClick={handleSelect}>
            <thead><tr>{colHeaders}</tr></thead>
            <tbody>
              {grid.value.rows.map((row, rowIdx) => <DirectGridRow row={row} cols={grid.value.columns} rowIdx={rowIdx} grid={grid.value} />)}
            </tbody>
          </table>
        </div>
      </div>
    </HtmlPage>
  )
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

// ── Router + Server ────────────────────────────────────────────────────

function routeSession(id: string, child: WriterNode): WriterNode {
  return <session id={`bench-custom:${id}`}>{child}</session>
}

function HtmlRoute({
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

function HtmlRouter(): WriterNode {
  return (
    <Router>
      <HtmlRoute path="/html/users" session="html-users">{() => <UserListPage />}</HtmlRoute>
      <HtmlRoute path="/html/users/:id" session="html-user-detail">{() => <UserDetailPage />}</HtmlRoute>
      <HtmlRoute path="/html/dashboard" session="html-dashboard">{() => <DashboardPage />}</HtmlRoute>
      <HtmlRoute path="/html/webform" session="html-webform">{() => <WebFormPage />}</HtmlRoute>
      <HtmlRoute path="/html/webform" method="POST" session="html-webform">{() => <WebFormPage />}</HtmlRoute>
      <HtmlRoute path="/html/datagrid" session="datagrid">{() => <DirectDataGridPage />}</HtmlRoute>
      <HtmlRoute path="/html/datagrid/touch" method="POST" session="datagrid">{() => <DirectDataGridPage />}</HtmlRoute>
      <HtmlRoute path="/html/datagrid/add-row" method="POST" session="datagrid">{() => <DirectDataGridPage />}</HtmlRoute>
      <HtmlRoute path="/html/datagrid/remove-row" method="POST" session="datagrid">{() => <DirectDataGridPage />}</HtmlRoute>
      <HtmlRoute path="/html/datagrid/change-cell" method="POST" session="datagrid">{() => <DirectDataGridPage />}</HtmlRoute>
      <HtmlRoute path="/html/datagrid/reorder-rows" method="POST" session="datagrid">{() => <DirectDataGridPage />}</HtmlRoute>
      <HtmlRoute path="/html/datagrid/reorder-cols" method="POST" session="datagrid">{() => <DirectDataGridPage />}</HtmlRoute>
      <HtmlRoute path="/html/core-feature-demo" session="core-feature-html">{() => <CoreFeatureHtmlTemplateDemo />}</HtmlRoute>
      <HtmlRoute path="/download/core-feature-binary" session="core-feature-download">{() => <CoreFeatureDownloadDemo />}</HtmlRoute>
    </Router>
  )
}

const PORT = Number(process.env.PORT) || 3005

export function startReactorCustom(port = PORT) {
  const center = createReactorCenter('bench-reactor-custom')

  // API routes — full writer runtime, direct mode skips patch/cache
  center.registerSync(['request:http'], handleApiDirect, { mode: 'direct' })

  // HTML/template routes — full writer runtime, direct mode skips patch/cache
  center.registerSync(['request:http'], HtmlRouter, { mode: 'direct' })

  const server = http.createServer((req, res) => {
    const method = req.method || 'GET'
    const url = req.url || '/'

    // Read body for POST
    let bodyData: any = undefined
    const contentType = String(req.headers['content-type'] || 'application/json')
    if (method === 'POST') {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString()
        handleRequest(method, url, parseIncomingBody(raw, contentType), contentType)
      })
    } else {
      handleRequest(method, url, undefined, contentType)
    }

    function handleRequest(method: string, url: string, body: any, contentType: string) {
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
        type: 'request:http' as const,
        timestamp: Date.now(),
        source: 'bench',
        data: { method, url, path, query, params, headers: { 'content-type': contentType }, body },
      }

      try {
        if (path.startsWith('/__rc/') || path.startsWith('/__island/')) {
          handleAdapterRequest(center, event, event.data, (status, headers, responseBody) => {
            res.writeHead(status, headers)
            res.end(responseBody)
          }).then((handled) => {
            if (!handled && !res.headersSent) {
              res.writeHead(404, { 'Content-Type': 'text/plain' })
              res.end('Not found')
            }
          }).catch((err: any) => {
            if (!res.headersSent) {
              res.writeHead(500, { 'Content-Type': 'text/plain' })
              res.end(err.message || 'Internal error')
            }
          })
          return
        }

        // Use dispatchSync — all routes are sync
        const writers = center.dispatchSync(event)
        const writer = writers.find(Boolean)

        if (!writer) {
          res.writeHead(404, { 'Content-Type': 'text/plain' })
          res.end('Not found')
          return
        }

        const writerCtx: WriterContext = {
          request: event.data,
          response: { ...((writer as any)._response || {}), headers: { ...((writer as any)._response?.headers || {}) } },
        }
        const execResult = executeWriterAsync(writer, writerCtx)
        const send = (result: { html: string; json?: any }) => {
          const status = writerCtx.response?.status ?? 200
          const headers = { ...(writerCtx.response?.headers || {}) }
          if (result.json !== undefined) {
            res.writeHead(status, { ...headers, 'Content-Type': writerCtx.response?.contentType ?? 'application/json' })
            res.end(JSON.stringify(result.json))
          } else {
            res.writeHead(status, { ...headers, 'Content-Type': writerCtx.response?.contentType ?? (path.startsWith('/api/') ? 'application/json' : 'text/html') })
            res.end(result.html)
          }
        }
        if (execResult instanceof Promise) {
          execResult.then(send).catch((err: any) => {
            res.writeHead(500, { 'Content-Type': 'text/plain' })
            res.end(err.message || 'Internal error')
          })
        } else {
          send(execResult)
        }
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
if (isDirectRun(import.meta.url)) {
  startReactorCustom()
}
