# server-reactor-series

A pnpm monorepo for the **server-reactor** ecosystem — a TypeScript / TSX
server-side reactor framework built on a **Writer tree architecture**.

TSX is used as a template language. Components are server components that run
on request, produce a tree of *writers*, and stream bytes to the client
progressively. HTML, JSON, streams, partials, islands, and server event
handlers are all first-class writer outputs.

> This is the public **publish** branch: a clean snapshot of the monorepo source
> without internal planning documents.

---

## Why server-reactor?

- **TSX as template language** — the same JSX syntax you know, rendered server-side
- **Writer tree architecture** — every node implements `write(ctx)` / `execute(ctx)`
- **Stream-first** — `StreamSource`, `AsyncIterable`, async writers, incremental output
- **Progressive rendering** — `Partial` / `Island` refresh, patch-based UI updates
- **Server event handlers** — `onClick` on the server via auto-generated sidecar callbacks
- **Hooks** — `useState`, `useMemo`, `useEffect`, `useRequest`, `useResponse`, `useQueryValue`, `useCookieValue`, `useTrigger`, … (React-like API on the server)
- **Transport channels** — WebSocket, TCP, UDP, QUIC
- **Standard library** — router, JSON writers, CSS helpers, multipart, storage
- **UI components** — `stdui`, `html-stdui`, `html-streaming-ui` (DataGrid, Form, Dashboard, Kanban, RichEditor, Spreadsheet, …)
- **Native bindings** — napi channels, Rust (SpiderMonkey) benchmark server

---

## Getting started

### Requirements

- Node.js ≥ 20
- pnpm ≥ 9

### Install & build

```bash
pnpm install
pnpm -r build
pnpm -r test
```

### Minimal server

```tsx
// server.tsx
import { createReactorCenter } from 'server-reactor'
import { HtmlPage, Json, Router, Route } from 'server-reactor-stdlib'
import { createHttpServer } from 'server-reactor-stdlib/http-adapter'

function Home() {
  return (
    <HtmlPage title="Hello">
      <h1>Hello from server-reactor</h1>
      <p>The writer tree turned this TSX into an HTTP response.</p>
    </HtmlPage>
  )
}

function StatusApi() {
  return <Json data={{ ok: true, framework: 'server-reactor' }} />
}

function App() {
  return (
    <Router>
      <Route path="/" exact><Home /></Route>
      <Route path="/api/status" exact><StatusApi /></Route>
    </Router>
  )
}

const center = createReactorCenter('demo')
center.register(['request:http'], App)

const app = createHttpServer(center, { host: '127.0.0.1', port: 3000 })
await app.listen(3000, '127.0.0.1')
console.log('listening on http://127.0.0.1:3000')
```

Run it with `tsx`:

```bash
pnpm add -D tsx
tsx server.tsx
# open http://127.0.0.1:3000 and http://127.0.0.1:3000/api/status
```

---

## Basic API

Everything below is exported from the `server-reactor` package (core),
`server-reactor-stdlib` (stdlib), or the UI packages.

### Core

| API | Description |
| --- | --- |
| `createReactorCenter(name)` | Create a reactor center and register request/event handlers |
| `<seq>` | Sequence writer — renders children in order |
| `<stream source={...} />` | Write an async iterable / `StreamSource` into the response |
| `<ensure-response type="...">` | Force a response content type / status |
| `Json`, `JsonObject` / `Prop`, `JsonArray` / `JsonItem` | JSON writer outputs |
| `HtmlPage`, `Partial`, `Island` | HTML page shell, partial refresh region, isolated island |
| `executeToString(writer)` / `executeWriterAsync(writer)` | Render a writer tree to a string / stream |
| `StaticWriter`, `$static`, `staticCache` | Pre-rendered static fragments |
| `memo` | Memoized components |
| `fromFile`, `fromModule`, `fromComponent` | Lazy / dynamic component sources |
| `createExpressHandler(center)` / `createFastifyHandler(center)` | Mount server-reactor inside Express / Fastify |

### Hooks

| Hook | Description |
| --- | --- |
| `useRequest` / `useResponse` | Current request event and response |
| `useState` / `useReducer` / `useRef` / `useMemo` / `useCallback` | State & memoization |
| `useValue` / `useTrigger` / `useStore` / `useSessionValue` | Shared / external / session state |
| `useQueryValue` / `useCookieValue` / `useClientValue` | URL-query, cookie, client-backed state |
| `useEffect` / `useLayoutEffect` / `useInsertionEffect` | Effects |
| `useEventHandler` / `useCrossSessionEventHandler` | Server event handlers (onClick → server) |
| `useServerFunction` / `useServerEventHandler` | Register server functions while rendering |
| `useIsland` / `island` | Isolated client islands |
| `useOnce` | One-shot render work |
| `useChannel` / `useChannelMessage` / `useChannelLease` | Transport channels & leases |
| `useConditional` / `useAction` / `useTransport` / `useSimpleRequest` | Flow control helpers |
| `createContext` / `useContext` | Context API |

### stdlib

| API | Description |
| --- | --- |
| `Router` / `Route` / `Switch` / `Layout` / `Redirect` | Declarative routing |
| `useLocation` / `useParams` / `useSearchParams` / `useNavigate` | Router hooks |
| `HtmlPage` / `Partial` / `Island` / `Dispatch` | Page & streaming primitives |
| `Json` / `JsonObject` / `JsonArray` / `Template` / `File` / `Download` | Output writers |
| `useCSS` / `useCSSFile` / `useCSSClasses` / `CSSMappingProvider` | Scoped CSS |
| `useBodyParser` / `useMultipart` | Request body parsing |
| `useComplexState` / `useLocalStorageValue` / `useSessionStorageValue` / `useIndexedDBValue` | Storage |
| `createHttpServer(center, opts)` | Mount reactor on plain `http` |
| `createExpressHandler` / `createFastifyHandler` | Express / Fastify adapters |

### UI packages

- `server-reactor-stdui` — server-rendered UI: `Badge`, `Button`, `Panel`, `Drawer`, `List`, `Stat`, `StatGrid`, `Stack`, `Row`, `Page`, `CodeBlock`, `CodeHighlightScript`, `StdStyle`
- `server-reactor-html-stdui` — HTML-first UI components
- `server-reactor-html-streaming-ui` — streaming UI: `color-picker`, `dashboard`, `drag-treeview`, `kanban`, `rich-editor`, `sortable-list`, `spreadsheet`, … (each with per-route instance isolation)
- `server-reactor-html-core-ui` — core HTML UI primitives

---

## Demos

All demos live in [`demos/`](demos/) and are runnable pnpm workspaces.

| Demo | What it shows |
| --- | --- |
| `server-reactor-demo` | **Main coverage demo.** Router, JSON/stream responses, `Partial` refresh, `useTrigger` shared state, `useQueryValue`, `useCookieValue`, server event handlers, scoped CSS, server functions, stdui components. `pnpm --filter server-reactor-demo dev` |
| `server-reactor-core-tech-demo` | Deep-dive on core writer tree tech: seq/text/stream/htmlele, renderer cache, static fragments |
| `server-reactor-real-app-condition-demo` | Real-world conditional rendering, layout slots, provider composition |
| `server-reactor-di-demo` | Dependency injection with `useInjected` / providers |
| `reactor-generic-backend` | Generic backend pattern with channels |
| `reactor-hypermedia-demo` | Hypermedia-driven interactions |
| `reactor-microservice-demo` | Microservice composition |
| `reactor-mix-cms` | CMS using reactor-mix mode — DataGrid admin + public website + WeChat Mini Program API |
| `reactor-mix-weixin` | Website HTML + WeChat Mini Program API (direct-mode register for API, JSX for HTML) |

Run any demo:

```bash
cd demos/server-reactor-demo
pnpm install
pnpm dev        # tsx src/server.tsx
```

### Demo code

Real snippets taken from the demos in this repo.

**`server-reactor-demo`** — hooks + `Partial` refresh + server event handler + query/cookie state:

```tsx
// demos/server-reactor-demo/src/server.tsx
const sharedCounter = ofvalue(0)   // external value agent

function StatePanelBody() {
  const local = useValue(0)
  const [shared, setShared] = useTrigger(sharedCounter)
  const [tab, setTab] = useQueryValue<'summary' | 'events'>('tab', 'summary', { trigger: true })
  const [theme, setTheme] = useCookieValue<'light' | 'dark'>('demo_theme', 'light', {
    trigger: true, maxAge: 3600, sameSite: 'lax',
  })

  const increment = useEventHandler(() => {
    local.value += 1
    setShared(value => value + 1)
  }, [], { channel: 'http' })

  return (
    <Panel title="Hook And Event State">
      <StatGrid>
        <Stat label="useValue" value={local.value} />
        <Stat label="useTrigger shared" value={shared} />
        <Stat label="query tab" value={String(tab)} />
        <Stat label="cookie theme" value={String(theme)} />
      </StatGrid>
      <Row>
        <Button onClick={increment} tone="primary">Increment</Button>
      </Row>
    </Panel>
  )
}

// <Partial> wraps a region that refreshes in place after each server event
function StatePanel() {
  return (
    <Partial path="/state/panel">
      <StatePanelBody />
    </Partial>
  )
}
```

**`server-reactor-core-tech-demo`** — register cached-tree and direct-mode routes on one center:

```tsx
// demos/server-reactor-core-tech-demo/src/server.tsx
const center = createReactorCenter('core-tech-demo')

// Cached tree mode: deep HTML trees reuse the writer tree + patch/cache
center.registerSync(['request:http'], CachedRouteGroup, { mode: 'cached' })
center.register(['request:http'], AsyncCachedRouteGroup, { mode: 'cached' })
// Direct mode: rerun component + writer per request (lean, for JSON/stream APIs)
center.registerSync(['request:http'], DirectApiRouteGroup, { mode: 'direct' })

function StatusApi(): WriterNode {
  const renderer = useRendererInfo()
  return (
    <ensure-response code={200} contentType="application/json">
      <jsonobj>
        <jsonprop name="ok" value={true} />
        <jsonprop name="mode" value={renderer.mode} />
        <jsonprop name="features">
          <jsonarr>
            <jsonitem value="hooks" />
            <jsonitem value="jsonobj" />
            <jsonitem value="stream" />
          </jsonarr>
        </jsonprop>
      </jsonobj>
    </ensure-response>
  )
}

const { listen } = createHttpServer(center, { port: Number(process.env.PORT ?? 3210) })
await listen()
```

**`reactor-mix-weixin`** — a plain-function direct-mode API handler for a WeChat Mini Program backend:

```tsx
// demos/reactor-mix-weixin/src/server.tsx
function jsonResult(data: any, status?: number): WriterNode {
  return ensureResponseWriter(
    { status, contentType: 'application/json' },
    [streamWriter(JSON.stringify(data))],
  )
}

function handleApiDirect(ctx: RequestUnpack): WriterNode | null {
  const { path, method, query, body } = ctx

  if (path === '/wx/login' && method === 'POST') {
    const code = body?.code
    if (!code) return jsonResult({ errcode: 40029, errmsg: 'invalid code' })
    const { openid, session_key } = jscode2session(code)
    const skey = generateSkey()
    sessionStore.set(skey, { openid, sessionKey: session_key, expiresAt: Date.now() + 86400 * 1000 })
    return jsonResult({ errcode: 0, errmsg: 'ok', data: { skey, openid } })
  }

  if (path === '/wx/access-token') {
    const token = getAccessToken()
    return jsonResult({ errcode: 0, errmsg: 'ok', access_token: token })
  }

  return null // fall through to the HTML router
}

const center = createReactorCenter('weixin-server')
center.registerSync(['request:http'], handleApiDirect, { mode: 'direct' })
center.registerSync(['request:http'], HtmlRouter)
```

**`server-reactor-real-app-condition-demo`** — real-world API + NDJSON stream endpoints:

```tsx
// demos/server-reactor-real-app-condition-demo/src/server.tsx
function ApiProjects(): WriterNode {
  const req = useRequest()
  const rows = filterProjects(req.query.status)
  return json(apiEnvelope(rows, { count: rows.length, filter: req.query.status || 'all' }))
}

function ApiProjectDetail(): WriterNode {
  const req = useRequest()
  const id = req.path.split('/').filter(Boolean).at(-1) || ''
  const project = projects.find(item => item.id === id)
  const response = useResponse()
  if (!project) {
    response.status = 404
    return json({ ok: false, error: 'project not found', id })
  }
  return json(apiEnvelope(project))
}

function ApiStream(): WriterNode {
  return (
    <ensure-response contentType="application/x-ndjson; charset=utf-8">
      <stream source={streamString(JSON.stringify({ event: 'open' }) + '\n')} />
      <stream source={streamString(JSON.stringify({ event: 'row', id: 'p1' }) + '\n')} />
      <stream source={streamString(JSON.stringify({ event: 'close' }) + '\n')} />
    </ensure-response>
  )
}
```

**`reactor-mix-cms`** — CMS with DataGrid admin + public website + Mini Program API:

```tsx
// demos/reactor-mix-cms/src/server.tsx
const center = createReactorCenter('cms-server')

// API endpoints run in direct mode (no patch/cache)
center.register(['request:http'], handleApi, { mode: 'direct' })
// HTML routes run through the JSX router (sync fast path, cacheable)
center.register(['request:http'], HtmlRouter)

// createHttpServer handles /__rc/ (sidecar) + /__island/ routes automatically
const { listen } = createHttpServer(center)
await listen()
```

---

## Benchmarks

The monorepo ships an **autocannon-based benchmark suite** in
[`benchmarks/server-reactor-benchmark`](benchmarks/server-reactor-benchmark)
that compares capability-equivalent routes across frameworks.

- **Methodology**: full HTTP IO-flow benchmark — request parse, routing,
  component/template execution, writer serialization, and HTTP response.
  Measured with autocannon at **1s × 50 connections**, same route contracts.
- **API**: Express and Fastify compared to server-reactor JSX/JSON writers.
- **HTML/template**: server-reactor JSX compared to real template engines
  (Express + Nunjucks, Fastify + EJS) — plain string concatenation is excluded.
- The old committed result JSON only contains a reactor-only run; the numbers
  below were freshly measured from this checkout.

### Reproduce

```bash
cd benchmarks/server-reactor-benchmark
pnpm install

# API: Express vs Fastify vs server-reactor
npx tsx src/run.ts api express
npx tsx src/run.ts api fastify
npx tsx src/run.ts api reactor-noplugin

# HTML/template: Express+Nunjucks, Fastify+EJS, server-reactor JSX
npx tsx src/run.ts html nunjucks
npx tsx src/run.ts html fastify-ejs
npx tsx src/run.ts html reactor-noplugin

# Full report server (reactor-only committed results)
pnpm report:server
```

### Basic API benchmark (req/s — higher is better)

Measured on this machine (AMD Ryzen 7 8745H, Node v24, 1s × 50 connections).

| Route | Express | Fastify | server-reactor |
| --- | --- | --- | --- |
| `GET /api/users` (list+filter) | 3.0K | 5.2K | 1.3K |
| `GET /api/users?active&role` (filter) | 3.9K | 5.3K | 1.6K |
| `GET /api/users/42` (param lookup) | 5.3K | 7.0K | 1.2K |
| `POST /api/echo` (JSON body) | 3.9K | 4.9K | 1.6K |
| `GET /api/compute?n=1000` (compute) | 5.1K | 8.5K | 2.3K |

**What this means**: server-reactor's per-request writer-tree dispatch and hook
setup carry an overhead vs. the leanest hand-rolled Express/Fastify handlers on
simple JSON micro-routes (roughly 2.5–4× slower on trivial endpoints). For
typical API workloads the framework runs in the low thousands of req/s per
process — well within ordinary HTTP service needs, and the gap narrows as
routes do real work.

### HTML template benchmark (req/s — higher is better)

Same machine and settings, rendering real HTML pages with each framework's
native template approach (Express+Nunjucks, Fastify+EJS, server-reactor JSX).

| Route | Express+Nunjucks | Fastify+EJS | server-reactor JSX |
| --- | --- | --- | --- |
| `/html/users` (user list page) | 1.4K | 2.2K | **2.8K** |
| `/html/users/42` (user detail page) | 2.6K | 8.4K | 3.2K |
| `/html/dashboard` | 725 | 2.1K | 2.0K |
| `/html/dashboard?status=shipped` | 850 | 2.5K | 2.3K |
| `/html/webform` GET (view) | 506 | 2.1K | 1.4K |
| `/html/webform` POST (submit+re-render) | 506 | 1.6K | 1.4K |
| `/html/datagrid` (200-row grid) | 90 | 112 | 49 |
| `/html/datagrid/touch` | 49 | 172 | 9 |

**What this means**: for typical server-rendered pages (lists, dashboards,
webforms) server-reactor's JSX writer tree is **faster than Express+Nunjucks**
(2–4× on dashboards/webforms, 2× on the user list) and competitive with
Fastify+EJS. The heavy **DataGrid** routes are the current weak spot — the
binary-split patch pipeline and 2-level cache make large table renders
significantly slower than Nunjucks/EJS. DataGrid rendering is an active
optimization area.

> Run the commands above on your own hardware — absolute numbers vary, but the
> relative ordering for lists/dashboards/webforms is stable.

---

## Packages

| Package | Description |
| --- | --- |
| `server-reactor` | Core framework (Writer tree, JSX runtime, hooks, center, sidecar, channels) |
| `server-reactor-stdlib` | Standard library (router, Json, HtmlPage, Partial, Island, CSS, storage, http adapter) |
| `server-reactor-stdui` | Server-rendered UI components |
| `server-reactor-html-stdui` | HTML-first UI components |
| `server-reactor-html-core-ui` | Core HTML UI primitives |
| `server-reactor-html-streaming-ui` | Streaming UI components (per-route instance isolation) |
| `server-reactor-light-client` | Lightweight client runtime + sidecar script |
| `server-reactor-auth-stdlib` | JWT auth utilities |
| `server-reactor-db-stdlib` | Database query abstractions |
| `server-reactor-sqlite-query-provider` | SQLite query provider |
| `server-reactor-channel-ws` / `-tcp` / `-udp` / `-quic` | Transport channels |
| `server-reactor-observable` | Observable streams |
| `server-reactor-redis` | Redis integration |
| `server-reactor-microservice` | Microservice support |
| `server-reactor-di` | Dependency injection |
| `server-reactor-hypermedia` | Hypermedia helpers |
| `server-reactor-media` / `-media-native` / `-media-peer` | Media support |
| `server-reactor-native` / `server-reactor-ws-bridge-native` | Native bindings |
| `server-reactor-benchmark` | Benchmark harness (autocannon) |

---

## License

MIT
