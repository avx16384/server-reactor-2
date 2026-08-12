/**
 * server-reactor-light-client-benchmark — Light client benchmark / demo site.
 *
 * Demonstrates the LIGHT CLIENT framework layer of server-reactor:
 *   - server-side event handlers (sidecar) registered via useEventHandler /
 *     useParameterizedEventHandler
 *   - partial refresh via <Partial> islands (useIsland)
 *   - auto-generated __rc() / __rc.patch() call code emitted by the framework
 *     from onClick / onSubmit handlers — no hand-written fetch, no full POST
 *
 * UI: server-reactor-html-stdui (light-ui components with sidecar/partial
 * refresh). No streaming-ui, no useClientFunction, no TreeBuilder.
 *
 * Run:  pnpm dev   (then open http://localhost:4183)
 */
import { createServer } from 'http'
import {
  createReactorCenter,
  useRequest,
  useParameterizedEventHandler,
  useIsland,
  executeWriterAsync,
  type WriterNode,
} from 'server-reactor'
import { getClientRuntimeScripts } from 'server-reactor-light-client'
import { HtmlPage, Json, Partial } from 'server-reactor-stdlib'
import { buildRequestEvent, handleRequest } from 'server-reactor-stdlib/http-adapter'
import {
  DataGrid,
  Form,
  TextInput,
  Tabs,
  Button,
  Panel,
  StduiStyle,
  ToastContainer,
  Toast,
  DatePicker,
  TimePicker,
  SearchInput,
  RatingStars,
  Comment,
  DescriptionList,
  EmptyState,
  Timeline,
  NavBar,
  Footer,
  BackToTop,
  type ColumnDef,
} from 'server-reactor-html-stdui'
import {
  DataGridPage as ComplexDataGridPage,
  DataGridSelectionMode,
  DataGridSelectCell,
  DataGridAddRow,
  DataGridRemoveRow,
  DataGridChangeCell,
  DataGridReorderRows,
  DataGridReorderCols,
} from './components/complex-datagrid.js'

// ── Sample data ──────────────────────────────────────────────────────────

interface User {
  id: number
  name: string
  email: string
  role: string
  active: boolean
}

const USERS: User[] = [
  { id: 1, name: 'Alice', email: 'alice@example.com', role: 'admin', active: true },
  { id: 2, name: 'Bob', email: 'bob@example.com', role: 'user', active: true },
  { id: 3, name: 'Carol', email: 'carol@example.com', role: 'user', active: false },
  { id: 4, name: 'Dave', email: 'dave@example.com', role: 'editor', active: true },
  { id: 5, name: 'Eve', email: 'eve@example.com', role: 'admin', active: true },
  { id: 6, name: 'Frank', email: 'frank@example.com', role: 'user', active: false },
  { id: 7, name: 'Grace', email: 'grace@example.com', role: 'editor', active: true },
  { id: 8, name: 'Henry', email: 'henry@example.com', role: 'user', active: true },
  { id: 9, name: 'Ivy', email: 'ivy@example.com', role: 'admin', active: false },
  { id: 10, name: 'Jack', email: 'jack@example.com', role: 'user', active: true },
  { id: 11, name: 'Karen', email: 'karen@example.com', role: 'editor', active: true },
  { id: 12, name: 'Leo', email: 'leo@example.com', role: 'user', active: false },
]

// ── Shared server-side state (in-memory, per-process) ────────────────────

let counterValue = 0
let formSubmitCount = 0
let lastSubmission: { username: string; email: string } | null = null

// ── Reactor center ────────────────────────────────────────────────────────

const CENTER_ID = 'light-bench'
const center = createReactorCenter(CENTER_ID)

// ── Page shell ────────────────────────────────────────────────────────────

const PAGE_CSS = `
*{box-sizing:border-box}
body{margin:0;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#142033;background:#f4f6f9;line-height:1.5}
a{color:#174ea6;text-decoration:none}
a:hover{text-decoration:underline}
code{background:#eef2f7;border-radius:4px;padding:1px 5px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.86em}
pre{background:#0f172a;color:#e2e8f0;border-radius:8px;padding:14px;overflow:auto}
.bench-main{max-width:1080px;margin:0 auto;padding:28px 20px 56px}
.bench-header{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;flex-wrap:wrap;margin-bottom:22px}
.bench-header h1{margin:0 0 4px;font-size:26px}
.bench-subtitle{margin:0;color:#5d6b7d;font-size:.85rem}
.bench-nav{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.bench-nav a{padding:.32rem .6rem;border-radius:6px;background:#fff;border:1px solid #d4dde8;color:#174ea6;font-size:.82rem}
.bench-nav a:hover{background:#eef4fb;text-decoration:none}
.bench-lede{margin:0 0 16px;color:#334155;font-size:.95rem}
.bench-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:14px;margin-top:8px}
.bench-form-actions{display:flex;gap:.5rem;margin-top:.5rem}
.bench-form-result{margin-top:.75rem;padding:.5rem .7rem;background:#e8f5e9;border:1px solid #b6dec7;border-radius:6px;color:#1b5e20}
.bench-form-hint{margin-top:.75rem;color:#5d6b7d;font-size:.85rem}
.bench-back{margin-top:18px}
.counter-box{padding:.5rem 0}
.counter-value{font-size:1.05rem;margin:0 0 .65rem}
.counter-value strong{display:inline-block;min-width:2.5ch;text-align:center;font-size:1.6rem;color:#174ea6}
.counter-actions{display:flex;gap:.5rem;flex-wrap:wrap}
.bench-yes{color:#1b7a3d;font-weight:700}
.bench-no{color:#9a6a00;font-weight:700}
.bench-section{margin-top:18px}
[data-partial][data-reactor-loading="true"]{position:relative;min-height:72px}
[data-partial][data-reactor-loading="true"]::before{content:"Loading...";position:absolute;inset:0;z-index:5;display:grid;place-items:center;background:rgba(244,246,249,.88);color:#174ea6;font-weight:700;border:1px solid #b8c8e8;border-radius:8px}
[data-reactor-loading="true"]{cursor:wait}
`

function Page({ title, children }: { title: string; children: any }): WriterNode {
  return (
    <HtmlPage title={title}>
      <StduiStyle />
      <style>{PAGE_CSS}</style>
      <main class="bench-main">
        <header class="bench-header">
          <div>
            <h1>{title}</h1>
            <p class="bench-subtitle">Light Client Benchmark — server functions · partial refresh · auto-generated __rc() calls</p>
          </div>
          <nav class="bench-nav">
            <a href="/">Home</a>
            <a href="/datagrid">DataGrid</a>
            <a href="/complex-grid">Complex Grid</a>
            <a href="/form">Form</a>
            <a href="/tabs">Tabs</a>
            <a href="/counter">Counter</a>
            <a href="/components">Components</a>
            <a href="/api/status">API</a>
          </nav>
        </header>
        {children}
      </main>
      <script dangerouslySetInnerHTML={{ __html: "window.__REACTOR_SIDECAR_TRANSPORT='http'" }} />
      {getClientRuntimeScripts(CENTER_ID, { sidecar: true })}
    </HtmlPage>
  )
}

// ── Pages ─────────────────────────────────────────────────────────────────

function HomePage(): WriterNode {
  return (
    <Page title="Light Client Benchmark">
      <p class="bench-lede">
        Demonstrates the LIGHT CLIENT framework layer: server-side event handlers
        (sidecar), partial refresh via <code>&lt;Partial&gt;</code> islands, and
        auto-generated <code>__rc()</code> / <code>__rc.patch()</code> call code
        emitted by the framework from <code>onClick</code> / <code>onSubmit</code>
        props — no hand-written fetch, no full-page POST.
      </p>
      <div class="bench-cards">
        <Panel title="DataGrid — Partial Refresh">
          <p>Sorting, filtering, and pagination via auto-generated <code>__rc.patch()</code> calls — only the grid island refreshes.</p>
          <Button href="/datagrid" variant="primary">Open DataGrid</Button>
        </Panel>
        <Panel title="Complex Grid — Selection & Mutations">
          <p>Hand-written <code>__rc()</code> calls for cell selection, mode switching, and row/column mutations. <code>GridState</code> with <code>useValue</code> mutable state.</p>
          <Button href="/complex-grid" variant="primary">Open Complex Grid</Button>
        </Panel>
        <Panel title="Form — Server-side Submit">
          <p>Submit fires a server-side <code>__rc()</code> sidecar call — no full POST, no page reload.</p>
          <Button href="/form" variant="primary">Open Form</Button>
        </Panel>
        <Panel title="Tabs — Partial Refresh">
          <p>Tab clicks use a server event handler — only the tab island refreshes.</p>
          <Button href="/tabs" variant="primary">Open Tabs</Button>
        </Panel>
        <Panel title="Counter — Partial Refresh">
          <p><code>useParameterizedEventHandler</code> wires one handler to many buttons with <code>data-sidecar-args</code>.</p>
          <Button href="/counter" variant="primary">Open Counter</Button>
        </Panel>
        <Panel title="JSON API">
          <p>Served via <code>center.registerInterceptor</code> at <code>/api/status</code>.</p>
          <Button href="/api/status" variant="primary">GET /api/status</Button>
        </Panel>
      </div>
    </Page>
  )
}

function DataGridPage(): WriterNode {
  const columns: ColumnDef<User>[] = [
    { key: 'id', label: 'ID', sortable: true, width: '60px', align: 'right' },
    { key: 'name', label: 'Name', sortable: true, filterable: true },
    { key: 'email', label: 'Email', filterable: true },
    { key: 'role', label: 'Role', sortable: true, filterable: true },
    {
      key: 'active',
      label: 'Active',
      sortable: true,
      align: 'center',
      render: (v: boolean) => <span class={v ? 'bench-yes' : 'bench-no'}>{v ? 'Yes' : 'No'}</span>,
    },
  ]

  return (
    <Page title="DataGrid — Light Client">
      <p class="bench-lede">
        Sorting, filtering, and pagination use auto-generated <code>__rc.patch()</code>
        calls. The DataGrid is its own <code>&lt;Partial&gt;</code> island, so only the
        grid refreshes — not the full page.
      </p>
      <DataGrid
        columns={columns}
        data={USERS}
        pageSize={5}
        pageSizeOptions={[5, 10, 20]}
        title="Users"
        queryKey="users"
        selectable
        selectionModes={['row', 'cell']}
        striped
        bordered
      />
      <p class="bench-back"><a href="/">← Back to home</a></p>
    </Page>
  )
}

/**
 * FormFields is rendered as a child of <Form>. Because it is a function
 * component, the JSX runtime re-invokes it every time the form island
 * re-renders, so it reads fresh server state (lastSubmission / formSubmitCount)
 * and reflects the latest submit result without a full page reload.
 */
function FormFields(): WriterNode {
  return (
    <div class="bench-form-fields">
      <TextInput name="username" label="Username" required placeholder="Enter username" />
      <TextInput name="email" label="Email" type="email" required placeholder="user@example.com" />
      <div class="bench-form-actions">
        <Button variant="primary">Submit</Button>
        <Button variant="ghost" type="reset">Reset</Button>
      </div>
      {lastSubmission ? (
        <p class="bench-form-result">
          Submitted #{formSubmitCount}: <strong>{lastSubmission.username}</strong> ({lastSubmission.email})
        </p>
      ) : (
        <p class="bench-form-hint">No submissions yet — clicking Submit fires a server-side __rc() call.</p>
      )}
    </div>
  )
}

function FormPage(): WriterNode {
  const submit = async (data: Record<string, any>) => {
    formSubmitCount += 1
    lastSubmission = {
      username: String(data.username ?? ''),
      email: String(data.email ?? ''),
    }
  }
  return (
    <Page title="Form — Light Client">
      <p class="bench-lede">
        The submit button is <code>type="submit"</code> inside a <code>&lt;Form&gt;</code>
        with an <code>onSubmit</code> sidecar handler. The framework generates an
        <code> __rc('h_N', &lt;formData&gt;, '/bench/form') </code>call — no full POST,
        no page reload. The form island refreshes to show the result.
      </p>
      <Panel title="Create User">
        <Form onSubmit={submit} islandPath="/bench/form">
          <FormFields />
        </Form>
      </Panel>
      <p class="bench-back"><a href="/">← Back to home</a></p>
    </Page>
  )
}

function TabsPage(): WriterNode {
  return (
    <Page title="Tabs — Light Client">
      <p class="bench-lede">
        Tab buttons use a server event handler (<code>useTabsModel.activate</code>).
        The framework emits an <code>__rc()</code> call per click — only the tab
        island refreshes, and the active tab is stored in the query string.
      </p>
      <Tabs
        queryParam="tab"
        islandPath="/bench/tabs"
        items={[
          { label: 'Overview', content: <Panel title="Overview"><p>Overview content: this tab demonstrates partial refresh. Only this panel refreshed.</p></Panel> },
          { label: 'Details', content: <Panel title="Details"><p>Details content: the active tab is tracked via the <code>tab</code> query parameter.</p></Panel> },
          { label: 'Settings', content: <Panel title="Settings"><p>Settings content: switching tabs did not reload the full page.</p></Panel> },
        ]}
      />
      <p class="bench-back"><a href="/">← Back to home</a></p>
    </Page>
  )
}

function CounterBody(): WriterNode {
  // One parameterized handler serves all three buttons. The framework reads
  // args from each button's `data-sidecar-args` attribute and emits
  // __rc('h_0', <args>, '/counter/island') automatically.
  const increment = useParameterizedEventHandler((args?: any) => {
    const amount = Number(args?.amount ?? 1)
    counterValue += amount
  })

  return (
    <div class="counter-box">
      <p class="counter-value">Current value: <strong>{counterValue}</strong></p>
      <div class="counter-actions">
        <button type="button" class="stdui-btn stdui-btn-primary stdui-btn-md" data-sidecar-args={JSON.stringify({ amount: 1 })} onClick={increment}>+1</button>
        <button type="button" class="stdui-btn stdui-btn-md" data-sidecar-args={JSON.stringify({ amount: 5 })} onClick={increment}>+5</button>
        <button type="button" class="stdui-btn stdui-btn-md" data-sidecar-args={JSON.stringify({ amount: -1 })} onClick={increment}>-1</button>
      </div>
    </div>
  )
}

function CounterIsland(): WriterNode {
  const partialPath = '/counter/island'
  // Register the partial-refresh responder. On a __rc() callback the framework
  // re-renders this island and swaps only this region of the DOM.
  useIsland(partialPath, { render: () => <CounterBody /> })
  return (
    <Partial path={partialPath}>
      <CounterBody />
    </Partial>
  )
}

function CounterPage(): WriterNode {
  return (
    <Page title="Counter — Light Client">
      <p class="bench-lede">
        Each button is wired with <code>useParameterizedEventHandler</code>; the
        framework auto-generates <code>__rc('h_0', &lt;amount&gt;, '/counter/island')</code>.
        The handler mutates server state and only the counter island re-renders.
      </p>
      <Panel title="Counter Island">
        <CounterIsland />
      </Panel>
      <Panel title="How it works">
        <p>
          A single sidecar handler is registered with <code>useParameterizedEventHandler</code>.
          Each button carries its own <code>data-sidecar-args</code> payload. The JSX
          runtime emits <code>onclick="__rc('h_0', JSON.parse(this.getAttribute('data-sidecar-args')), '/counter/island')"</code>
          — no hand-written fetch, no full page reload.
        </p>
      </Panel>
      <p class="bench-back"><a href="/">← Back to home</a></p>
    </Page>
  )
}

function ComponentsPage(): WriterNode {
  const toastMessage = 'Server-side toast via sidecar'
  const toastTitle = 'Info'
  return (
    <Page title="Components — Light Client">
      <p class="bench-lede">
        Showcase of the <code>server-reactor-html-stdui</code> light-UI components:
        every mutation uses the sidecar mechanism with partial refresh — no full
        page reload, no hand-written fetch.
      </p>

      <Panel title="Toast & ToastContainer">
        <ToastContainer
          toasts={[
            {
              message: toastMessage,
              title: toastTitle,
              variant: 'info',
              autoDismiss: 6000,
              queryParam: 'demo_toast',
              onDismiss: async () => { console.log('toast dismissed') },
            },
          ]}
        />
        <p class="bench-form-hint">
          The toast above is server-rendered; its dismiss state is tracked via the
          <code> demo_toast </code> query param and the <code>onDismiss</code> sidecar handler.
        </p>
      </Panel>

      <Panel title="DatePicker & TimePicker">
        <div style="display:flex;gap:1.5rem;flex-wrap:wrap">
          <DatePicker name="startDate" label="Start date" value="2026-08-03" onChange={async (v) => console.log('date', v)} />
          <TimePicker name="startTime" label="Start time" value="09:30" onChange={async (v) => console.log('time', v)} />
        </div>
      </Panel>

      <Panel title="SearchInput & RatingStars & FileUpload">
        <div style="display:flex;gap:1.5rem;flex-wrap:wrap;align-items:flex-start">
          <div>
            <SearchInput name="q" placeholder="Search…" onSearch={async (q) => console.log('search', q)} />
            <p class="bench-form-hint">Debounced sidecar search — only the island refreshes.</p>
          </div>
          <div>
            <RatingStars name="product" value={4} max={5} onChange={async (v) => console.log('rating', v)} />
            <p class="bench-form-hint">Star rating persisted via query param.</p>
          </div>
        </div>
      </Panel>

      <Panel title="Comment & DescriptionList">
        <Comment
          author="Alice Chen"
          initials="AC"
          timestamp="2026-08-03 10:00"
          content={<span>Great dashboard — the partial refresh is instant.</span>}
          onLike={async () => console.log('liked')}
          onReply={async () => console.log('reply')}
        />
        <div style="margin-top:1rem">
          <DescriptionList
            items={[
              { term: 'Framework', description: 'server-reactor-html-stdui' },
              { term: 'Refresh mode', description: 'partial island via __rc.patch()' },
              { term: 'License', description: 'MIT' },
            ]}
          />
        </div>
      </Panel>

      <Panel title="EmptyState & Timeline">
        <EmptyState icon="🗂️" title="No data yet" description={<span>Create a record to see content here.</span>} actionLabel="Create" onAction={async () => console.log('create')} />
        <div style="margin-top:1rem">
          <Timeline
            items={[
              { time: '10:00', title: 'Island registered', content: <span>useIsland mounts the partial responder.</span>, icon: '✓' },
              { time: '10:01', title: 'Sidecar handler wired', content: <span>onClick auto-generates __rc() call code.</span>, icon: '⚙' },
              { time: '10:02', title: 'Partial refresh fired', content: <span>Only the island DOM is patched.</span>, icon: '⚡' },
            ]}
          />
        </div>
      </Panel>

      <Panel title="NavBar & Footer & BackToTop">
        <NavBar brand="LightUI" links={[{ label: 'Overview', href: '/' }, { label: 'DataGrid', href: '/datagrid' }, { label: 'Components', href: '/components', active: true }]} />
        <div style="margin-top:1rem">
          <Footer
            sections={[
              { title: 'Docs', links: [{ label: 'Architecture', href: '/' }, { label: 'Principles', href: '/' }] },
              { title: 'Packages', links: [{ label: 'server-reactor', href: '/' }, { label: 'html-stdui', href: '/' }] },
            ]}
            copyright="© 2026 server-reactor"
          />
        </div>
        <div style="margin-top:1rem">
          <BackToTop label="↑ Top" />
        </div>
      </Panel>

      <p class="bench-back"><a href="/">← Back to home</a></p>
    </Page>
  )
}

function NotFoundPage(): WriterNode {
  const req = useRequest()
  return (
    <Page title="Not Found">
      <p class="bench-lede">Path <code>{req.path}</code> was not found.</p>
      <Button href="/" variant="primary">Back to home</Button>
    </Page>
  )
}

// ── Routing ───────────────────────────────────────────────────────────────

function App(): WriterNode {
  const req = useRequest()
  const path = req.path
  // /api/* is served by the interceptor below; skip HTML rendering for it.
  if (path.startsWith('/api/')) return null
  if (path === '/') return <HomePage />
  if (path === '/datagrid') return <DataGridPage />
  if (path === '/complex-grid') return <ComplexDataGridPage centerId={CENTER_ID} />
  // Complex DataGrid mutation routes — the HTTP server intercepts /__rc/<name>
  // POSTs before handleRequest and dispatches them here with args mapped to
  // query params so the mutation components can read them via useRequest().
  if (path === '/__rc/mode') return <DataGridSelectionMode />
  if (path === '/__rc/sel') return <DataGridSelectCell />
  if (path === '/__rc/addRow') return <DataGridAddRow />
  if (path === '/__rc/removeRow') return <DataGridRemoveRow />
  if (path === '/__rc/changeCell') return <DataGridChangeCell />
  if (path === '/__rc/reorderRows') return <DataGridReorderRows />
  if (path === '/__rc/reorderCols') return <DataGridReorderCols />
  if (path === '/form') return <FormPage />
  if (path === '/tabs') return <TabsPage />
  if (path === '/counter') return <CounterPage />
  if (path === '/components') return <ComponentsPage />
  return <NotFoundPage />
}

// JSON API endpoint via registerInterceptor — returns a Json writer for
// /api/status and null (fall through to App) for everything else.
center.registerInterceptor(['request:http'], (event: any) => {
  const path = event?.data?.path
  if (path === '/api/status') {
    return (
      <Json
        data={{
          status: 'ok',
          framework: 'server-reactor-light-client',
          counter: counterValue,
          users: USERS.length,
          submissions: formSubmitCount,
          timestamp: Date.now(),
        }}
      />
    )
  }
  return null
})

center.register(['request:http'], App)

// ── Complex DataGrid __rc() handler mapping ───────────────────────────────
//
// The complex DataGrid emits hand-written __rc() calls (e.g.
// __rc('sel',[row,col]) or __rc('mode','cell')). The light-client runtime
// POSTs these to /__rc/<name> with the args as the JSON body. handleRequest
// would look them up in the sidecar registry and 404 (these are custom
// names, not auto-generated h_N ids), so we intercept them here, map the
// positional args to query params, and dispatch through the center where App
// routes to the matching mutation component.

const COMPLEX_GRID_RC_HANDLERS: Record<string, (args: any) => Record<string, string>> = {
  mode: (args) => ({ mode: typeof args === 'string' ? args : String(Array.isArray(args) ? args[0] : 'cell') }),
  sel: (args) => {
    const a = Array.isArray(args) ? args : [args]
    return { row: String(a[0] ?? 0), col: String(a[1] ?? 0) }
  },
  addRow: () => ({}),
  removeRow: () => ({}),
  changeCell: (args) => ({ idx: String(Array.isArray(args) ? args[0] : args) }),
  reorderRows: (args) => ({ idx: String(Array.isArray(args) ? args[0] : args) }),
  reorderCols: (args) => ({ idx: String(Array.isArray(args) ? args[0] : args) }),
}

// ── HTTP server ───────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT) || 4183

const server = createServer(async (req, res) => {
  try {
    const method = req.method || 'GET'
    const url = req.url || '/'

    const headers: Record<string, string> = {}
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === 'string') headers[k] = v
      else if (Array.isArray(v)) headers[k] = v.join(', ')
    }

    let body: any
    if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk as Buffer)
      const raw = Buffer.concat(chunks).toString()
      try {
        body = JSON.parse(raw)
      } catch {
        body = raw
      }
    }

    const event = buildRequestEvent(method, url, body, headers)
    const requestData = event.data

    // Complex DataGrid __rc() calls — intercept before handleRequest (which
    // would try the sidecar registry and 404 on custom handler names like
    // 'sel' or 'mode'). Map positional args to query params and dispatch.
    const rcName = requestData.path.startsWith('/__rc/') ? requestData.path.slice('/__rc/'.length) : null
    if (method === 'POST' && rcName && rcName in COMPLEX_GRID_RC_HANDLERS) {
      const queryPatch = COMPLEX_GRID_RC_HANDLERS[rcName](body)
      requestData.query = { ...(requestData.query || {}), ...queryPatch }
      try {
        const dispatchResult = center.dispatch(event)
        const writers = dispatchResult instanceof Promise ? await dispatchResult : dispatchResult
        const writer = writers.find(Boolean)
        if (writer) {
          const result = await executeWriterAsync(writer, { request: requestData })
          if (result.json !== undefined) {
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify(result.json))
            return
          }
          res.writeHead(200, { 'Content-Type': 'text/html' })
          res.end(result.html)
          return
        }
      } catch (err) {
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
        }
        return
      }
    }

    // handleRequest manages __rc() sidecar callbacks, island/partial refresh,
    // and normal reactor dispatch (which runs the interceptor + App).
    const handled = await handleRequest(center, event, requestData, (status, hdrs, bodyStr) => {
      res.writeHead(status, hdrs)
      res.end(bodyStr)
    })

    if (!handled && !res.headersSent) {
      res.writeHead(404, { 'Content-Type': 'text/plain' })
      res.end('Not found')
    }
  } catch (e) {
    console.error('Server error:', e)
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain' })
      res.end(`Server error: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
})

server.listen(PORT, () => {
  console.log(`Light Client Benchmark running at http://localhost:${PORT}`)
})
