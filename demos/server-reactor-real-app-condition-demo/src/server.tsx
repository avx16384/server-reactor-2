/** @jsxImportSource server-reactor */

import {
  client,
  createReactorCenter,
  string as streamString,
  useCallback,
  useClientState,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useReducer,
  useRequest,
  useResponse,
  useServerFunction,
  useSyncExternalStore,
  useTransition,
  type ClientStateObject,
  type WriterNode,
} from 'server-reactor'
import { getClientRuntimeScripts } from 'server-reactor-light-client'
import { readFileSync } from 'node:fs'
import { HtmlPage, Partial, ScriptVar } from 'server-reactor-stdlib'
import { createHttpServer } from 'server-reactor-stdlib/http-adapter'
import { Link, Route, Router, matchRoutes } from 'server-reactor-stdlib'
import { Badge, Button, CodeBlock, InfoBox, Page, Panel, Row, Stack, Stat, StatGrid, StdStyle } from 'server-reactor-html-stdui'

type ProjectStatus = 'ready' | 'running' | 'blocked'

type ApiProject = {
  id: string
  name: string
  status: ProjectStatus
  owner: string
  updatedAt: string
  score: number
}

type DemoMode = 'client-render' | 'server-render' | 'server-island-render' | 'spa-api'

const center = createReactorCenter('real-app-condition-demo')

const projects: ApiProject[] = [
  { id: 'p1', name: 'Client Render Console', status: 'ready', owner: 'frontend', updatedAt: '2026-05-25T19:00:00+08:00', score: 94 },
  { id: 'p2', name: 'Server Render MPA', status: 'running', owner: 'backend', updatedAt: '2026-05-25T19:10:00+08:00', score: 87 },
  { id: 'p3', name: 'Island Loading Surface', status: 'blocked', owner: 'platform', updatedAt: '2026-05-25T19:20:00+08:00', score: 62 },
]

const modeCards: Array<{ mode: DemoMode; title: string; href: string; summary: string }> = [
  { mode: 'client-render', title: 'Client Render Demo Site', href: '/client-render', summary: 'Server ships a shell, browser fetches API data and renders the effect.' },
  { mode: 'server-render', title: 'Server Render MPA Site', href: '/server-render', summary: 'Normal multi-page HTML response rendered completely by server-reactor.' },
  { mode: 'server-island-render', title: 'Server Island Render With Loading Site', href: '/server-island-render', summary: 'Server-rendered island region refreshes with loading affordance and sidecar effects.' },
  { mode: 'spa-api', title: 'SPA + API-only Site', href: '/spa-api', summary: 'React SPA consumes API-only endpoints and demonstrates hook reuse on the client.' },
]

const codeSamples: Record<DemoMode, string> = {
  'client-render': `function ClientRenderPage() {
  const filter = useClientState<ProjectStatus | 'all'>('all', { client_only: true })
  const clicks = useClientState<number>(0, { client_only: true })
  const apiRows = useClientState<number>(0, { client_only: true })
  const visibleRows = useClientState<number>(projects.length, { client_only: true })

  const showAll = client(() => filter.setValue('all'))
  const showReady = client(() => filter.setValue('ready'))
  const showRunning = client(() => filter.setValue('running'))
  const showBlocked = client(() => filter.setValue('blocked'))
  const increment = client(() => clicks.setValue(clicks.value + 1))
  const loadProjects = client(async () => {
    const payload = await fetch('/api/projects').then(response => response.json())
    apiRows.setValue((payload.data || []).length)
  })

  return (
    <Shell mode="client-render">
      <Partial>
        <ClientRenderSurface
          filter={filter}
          clicks={clicks}
          apiRows={apiRows}
          visibleRows={visibleRows}
          onAll={showAll}
          onReady={showReady}
          onRunning={showRunning}
          onBlocked={showBlocked}
          onIncrement={increment}
          onLoad={loadProjects}
        />
      </Partial>
    </Shell>
  )
}`,
  'server-render': `function ServerRenderPage() {
  const filtered = filterProjects(useRequest().query.status)
  const [count, dispatch] = useReducer((state, action) => state + action.delta, 0)
  const memoTotal = useMemo(() => filtered.reduce((sum, row) => sum + row.score, 0), [filtered])

  return (
    <Shell mode="server-render">
      <ProjectStats rows={filtered} total={memoTotal} count={count} />
    </Shell>
  )
}`,
  'server-island-render': `function ServerIslandPage() {
  return (
    <Shell mode="server-island-render">
      <Partial path="/server-island-render/board" patch loading>
        <IslandBoard />
      </Partial>
    </Shell>
  )
}`,
  'spa-api': `function App() {
  const [filter, setFilter] = React.useState('all')
  const [state, dispatch] = React.useReducer(reducer, { clicks: 0 })
  const rows = useProjectApi(filter)
  const readyRows = React.useMemo(() => rows.filter(row => row.status === 'ready'), [rows])

  return <Dashboard rows={rows} readyRows={readyRows} dispatch={dispatch} />
}`,
}

function filterProjects(status: unknown): ApiProject[] {
  if (status === 'ready' || status === 'running' || status === 'blocked') {
    return projects.filter(project => project.status === status)
  }
  return projects
}

function json(value: unknown): WriterNode {
  return (
    <ensure-response contentType="application/json; charset=utf-8">
      <stream source={streamString(JSON.stringify(value))} />
    </ensure-response>
  )
}

function textAsset(value: string, contentType: string): WriterNode {
  return (
    <ensure-response contentType={contentType}>
      <stream source={streamString(value)} />
    </ensure-response>
  )
}

function apiEnvelope(data: unknown, meta: Record<string, unknown> = {}) {
  return {
    ok: true,
    mode: 'api-only',
    data,
    meta,
  }
}

function ApiProjects(): WriterNode {
  const req = useRequest()
  const rows = filterProjects(req.query.status)
  return json(apiEnvelope(rows, {
    count: rows.length,
    filter: req.query.status || 'all',
  }))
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

function ApiEffectLog(): WriterNode {
  const req = useRequest()
  return json(apiEnvelope({
    receivedBody: req.body ?? null,
    receivedQuery: req.query,
    note: 'API-only endpoints receive explicit fetch data only.',
  }))
}

function ApiStream(): WriterNode {
  return (
    <ensure-response contentType="application/x-ndjson; charset=utf-8">
      <stream source={streamString(JSON.stringify({ event: 'open', mode: 'api-only' }) + '\n')} />
      <stream source={streamString(JSON.stringify({ event: 'row', id: 'p1' }) + '\n')} />
      <stream source={streamString(JSON.stringify({ event: 'close' }) + '\n')} />
    </ensure-response>
  )
}

function DemoIndex(): WriterNode {
  return (
    <Shell title="Server Reactor Demo Conditions" mode="server-render">
      <Page>
        <Panel title="Demo Sites">
          <div class="mode-grid">
            {modeCards.map(card => (
              <a class="mode-card" href={card.href} data-mode-card={card.mode}>
                <strong>{card.title}</strong>
                <span>{card.summary}</span>
              </a>
            ))}
          </div>
        </Panel>
        <InfoBox variant="info">
          stdui server components are used in client-render, server-render, and server-island-render modes. The SPA route stays API-only and renders with React in the browser.
        </InfoBox>
      </Page>
    </Shell>
  )
}

function Shell({ title, mode, children }: { title: string; mode: DemoMode; children?: any }): WriterNode {
  const req = useRequest()
  const response = useResponse()
  response.headers ??= {}
  response.headers['x-demo-mode'] = mode

  return (
    <HtmlPage title={title}>
      <StdStyle />
      <style>{pageCss}</style>
      <main class="shell" data-demo-mode={mode}>
        <header class="topbar">
          <div>
            <h1>{title}</h1>
            <p class="muted">Current route <code>{req.path}</code></p>
          </div>
          <nav>
            <Link to="/">Modes</Link>
            <Link to="/client-render">Client render</Link>
            <Link to="/server-render">Server MPA</Link>
            <Link to="/server-island-render">Island loading</Link>
            <Link to="/spa-api">SPA + API</Link>
            <Link to="/api/projects">API</Link>
          </nav>
        </header>
        {children}
      </main>
      <ServerClientRuntimeScripts mode={mode} />
    </HtmlPage>
  )
}

function ServerClientRuntimeScripts({ mode }: { mode: DemoMode }): WriterNode {
  if (mode === 'spa-api') return null
  return getClientRuntimeScripts(center.id)
}

function EffectAndCode({ mode, children }: { mode: DemoMode; children: any }): WriterNode {
  return (
    <div class="effect-code" data-effect-code={mode}>
      <section class="effect-pane">
        {children}
      </section>
      <CodeBlock title={`${mode}.tsx`} language="tsx" code={codeSamples[mode]} />
    </div>
  )
}

function ProjectStats({ rows, note }: { rows: ApiProject[]; note: string }): WriterNode {
  const totalScore = rows.reduce((sum, row) => sum + row.score, 0)
  const average = rows.length ? Math.round(totalScore / rows.length) : 0
  return (
    <Stack>
      <StatGrid>
        <Stat label="Rows" value={rows.length} />
        <Stat label="Average score" value={average} />
        <Stat label="Mode" value={note} />
      </StatGrid>
      <div class="project-list">
        {rows.map(project => (
          <article class="project-row" data-project-id={project.id}>
            <div>
              <strong>{project.name}</strong>
              <p>{project.owner} · {project.updatedAt}</p>
            </div>
            <Badge variant={project.status === 'blocked' ? 'danger' : project.status === 'running' ? 'warning' : 'success'}>{project.status}</Badge>
          </article>
        ))}
      </div>
    </Stack>
  )
}

function HookReuseStrip({ mode }: { mode: DemoMode }): WriterNode {
  const hookId = useId()
  const [state, dispatch] = useReducer((value: number, action: { delta: number }) => value + action.delta, 1)
  const [pending, startTransition] = useTransition()
  const deferred = useDeferredValue(state)
  const callback = useCallback(() => dispatch({ delta: 1 }), [])
  const snapshot = useSyncExternalStore(() => () => undefined, () => `snapshot:${mode}`, () => `server:${mode}`)
  useEffect(() => undefined, [mode])

  const serverFn = useServerFunction(async (args: unknown) => ({ ok: true, args, mode }))

  return (
    <Panel title="React-style Hook Reuse">
      <StatGrid>
        <Stat label="useId" value={hookId} />
        <Stat label="useReducer" value={state} />
        <Stat label="useDeferredValue" value={deferred} />
        <Stat label="useTransition pending" value={String(pending)} />
        <Stat label="useSyncExternalStore" value={snapshot} />
      </StatGrid>
      <ScriptVar name="SERVER_REACTOR_SHARED_HOOKS" value={{ mode, hookId, serverFn }} />
      <Row>
        <Button onClick={() => startTransition(callback)} tone="primary">Dispatch on server</Button>
      </Row>
    </Panel>
  )
}

function ClientRenderSurface({
  filter,
  clicks,
  apiRows,
  visibleRows,
  onAll,
  onReady,
  onRunning,
  onBlocked,
  onIncrement,
  onLoad,
}: {
  filter: ClientStateObject<ProjectStatus | 'all'>
  clicks: ClientStateObject<number>
  apiRows: ClientStateObject<number>
  visibleRows: ClientStateObject<number>
  onAll: any
  onReady: any
  onRunning: any
  onBlocked: any
  onIncrement: any
  onLoad: any
}): WriterNode {
  const visibleCount = filterProjects(filter.value).length
  const bindRow = client((node: HTMLElement) => {
    const apply = () => {
      const value = filter.value
      node.hidden = value !== 'all' && node.getAttribute('data-client-status-value') !== value
    }
    apply()
    window.addEventListener('reactor:client-value-change', (event: any) => {
      if (event.detail && event.detail.storageKey === filter.storageKey) apply()
    })
  })
  return (
    <div ref={onLoad}>
      <Panel title="Client-owned Render Surface" data-client-render-surface>
        <Row>
          <button type="button" class="client-filter" data-client-filter="all" onClick={onAll}>All</button>
          <button type="button" class="client-filter" data-client-filter="ready" onClick={onReady}>Ready</button>
          <button type="button" class="client-filter" data-client-filter="running" onClick={onRunning}>Running</button>
          <button type="button" class="client-filter" data-client-filter="blocked" onClick={onBlocked}>Blocked</button>
          <button type="button" class="client-filter" data-client-action="increment" onClick={onIncrement}>Client action</button>
        </Row>
        <StatGrid>
          <div class="client-stat"><span>Rows</span><strong data-client-count ref={visibleRows}>{visibleCount}</strong></div>
          <div class="client-stat"><span>Filter</span><strong data-client-filter-label ref={filter}>{filter.value}</strong></div>
          <div class="client-stat"><span>Client actions</span><strong data-client-clicks ref={clicks}>{clicks.value}</strong></div>
          <div class="client-stat"><span>API rows</span><strong data-client-api-rows ref={apiRows}>{apiRows.value}</strong></div>
        </StatGrid>
        <p data-client-status class="muted">client rendered <span ref={visibleRows}>{visibleCount}</span> rows</p>
        <div data-client-effect class="project-list">
          {projects.map(project => (
            <article
              class="project-row"
              data-project-id={project.id}
              data-client-row
              data-client-status-value={project.status}
              ref={bindRow}
              hidden={filter.value !== 'all' && project.status !== filter.value}
            >
              <div>
                <strong>{project.name}</strong>
                <p>{project.owner} · {project.updatedAt}</p>
              </div>
              <Badge variant={project.status === 'blocked' ? 'danger' : project.status === 'running' ? 'warning' : 'success'}>{project.status}</Badge>
            </article>
          ))}
        </div>
        <Row>
          <button type="button" class="client-filter" data-client-action="load" onClick={onLoad}>Load API data</button>
        </Row>
      </Panel>
    </div>
  )
}

function ClientRenderPage(): WriterNode {
  const filter = useClientState<ProjectStatus | 'all'>('all', { client_only: true })
  const clicks = useClientState<number>(0, { client_only: true })
  const apiRows = useClientState<number>(0, { client_only: true })
  const visibleRows = useClientState<number>(projects.length, { client_only: true })
  const onAll = client(() => {
    filter.setValue('all')
    visibleRows.setValue(3)
  })
  const onReady = client(() => {
    filter.setValue('ready')
    visibleRows.setValue(1)
  })
  const onRunning = client(() => {
    filter.setValue('running')
    visibleRows.setValue(1)
  })
  const onBlocked = client(() => {
    filter.setValue('blocked')
    visibleRows.setValue(1)
  })
  const onIncrement = client(() => clicks.setValue(clicks.value + 1))
  const onLoad = client(async () => {
    const payload = await fetch('/api/projects').then(response => response.json())
    apiRows.setValue((payload.data || []).length)
    visibleRows.setValue(filter.value === 'all' ? (payload.data || []).length : 1)
  })

  return (
    <Shell title="Client Render Demo Site" mode="client-render">
      <EffectAndCode mode="client-render">
        <Partial>
          <ClientRenderSurface
            filter={filter}
            clicks={clicks}
            apiRows={apiRows}
            visibleRows={visibleRows}
            onAll={onAll}
            onReady={onReady}
            onRunning={onRunning}
            onBlocked={onBlocked}
            onIncrement={onIncrement}
            onLoad={onLoad}
          />
        </Partial>
      </EffectAndCode>
    </Shell>
  )
}

function ServerRenderPage(): WriterNode {
  const req = useRequest()
  const rows = filterProjects(req.query.status)
  const computed = useMemo(() => rows, [rows.map(row => row.id).join(',')])

  return (
    <Shell title="Server Render Site (Normal MPA)" mode="server-render">
      <EffectAndCode mode="server-render">
        <Panel title="Full Server HTML Response">
          <Row>
            <Button href="/server-render">All</Button>
            <Button href="/server-render?status=ready">Ready</Button>
            <Button href="/server-render?status=running">Running</Button>
            <Button href="/server-render?status=blocked">Blocked</Button>
          </Row>
          <ProjectStats rows={computed} note="server MPA" />
        </Panel>
        <HookReuseStrip mode="server-render" />
      </EffectAndCode>
    </Shell>
  )
}

function IslandBoard(): WriterNode {
  const req = useRequest()
  const filter = req.query.status
  const rows = filterProjects(filter)
  const next = filter === 'ready' ? 'running' : filter === 'running' ? 'blocked' : filter === 'blocked' ? undefined : 'ready'
  return (
    <Panel title="Refresh Island">
      <p class="muted">The island is server-rendered and patched with a loading state.</p>
      <Row>
        <Button href={next ? `/server-island-render?status=${next}` : '/server-island-render'} tone="primary">
          Rotate filter
        </Button>
      </Row>
      <ProjectStats rows={rows} note={`island ${String(filter || 'all')}`} />
    </Panel>
  )
}

function ServerIslandPage(): WriterNode {
  return (
    <Shell title="Server Island Render With Loading Site" mode="server-island-render">
      <EffectAndCode mode="server-island-render">
        <Partial path="/server-island-render/board" patch>
          <IslandBoard />
        </Partial>
        <HookReuseStrip mode="server-island-render" />
      </EffectAndCode>
    </Shell>
  )
}

function SpaApiPage(): WriterNode {
  return textAsset(spaHtml, 'text/html; charset=utf-8')
}

function SpaJs(): WriterNode {
  return textAsset(spaJs, 'text/javascript; charset=utf-8')
}

function StaticReact(): WriterNode {
  return textAsset(reactUmdJs, 'text/javascript; charset=utf-8')
}

function StaticReactDom(): WriterNode {
  return textAsset(reactDomUmdJs, 'text/javascript; charset=utf-8')
}

const pageCss = `
  *{box-sizing:border-box}
  body{margin:0;font-family:Inter,ui-sans-serif,system-ui,sans-serif;background:#f4f6f9;color:#172033}
  .shell{max-width:1180px;margin:0 auto;padding:24px}
  .topbar{display:flex;justify-content:space-between;gap:18px;align-items:flex-start;margin-bottom:20px}
  h1{margin:0 0 8px;font-size:30px;letter-spacing:0}
  p{margin:0 0 10px}
  nav{display:flex;flex-wrap:wrap;gap:8px}
  nav a,.mode-card{border:1px solid #bdc8d8;background:#fff;color:#172033;border-radius:6px;padding:8px 10px;text-decoration:none}
  nav a:hover,.mode-card:hover{border-color:#1f6feb}
  .muted{color:#5f6f84}
  .mode-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}
  .mode-card{display:grid;gap:8px;min-height:120px}
  .mode-card strong{font-size:16px}
  .mode-card span{color:#5f6f84}
  .effect-code{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(320px,.95fr);gap:16px;align-items:start}
  .effect-pane,.stdui-codeblock{min-width:0}
  .project-list{display:grid;gap:10px;margin-top:12px}
  .project-row{display:flex;justify-content:space-between;gap:12px;align-items:center;border:1px solid #d7deea;border-radius:8px;background:#fff;padding:12px}
  .project-row[hidden]{display:none}
  .project-row p{margin:4px 0 0;color:#66758b;font-size:13px}
  .client-badge{border:1px solid #b9c5d8;border-radius:999px;padding:4px 8px;background:#f7fafc;font-size:12px}
  .client-stat{border:1px solid #d7deea;border-radius:8px;background:#f9fbfe;padding:10px}
  .client-stat span{display:block;color:#66758b;font-size:12px;margin-bottom:4px}
  .client-stat strong{font-size:18px}
  [data-partial][data-reactor-loading="true"]{position:relative;min-height:170px}
  [data-partial][data-reactor-loading="true"]::before{content:"Loading island...";position:absolute;inset:0;z-index:10;display:grid;place-items:center;background:rgba(244,246,249,.9);border:1px solid #9db7e8;border-radius:8px;color:#174ea6;font-weight:700}
  @media (max-width:900px){.topbar{display:block}.effect-code{grid-template-columns:1fr}nav{margin-top:12px}}
`

const spaCss = `
  *{box-sizing:border-box}
  body{margin:0;font-family:Inter,ui-sans-serif,system-ui,sans-serif;background:#f8fafc;color:#172033}
  main{max-width:1120px;margin:0 auto;padding:24px}
  header{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;margin-bottom:20px}
  h1{margin:0 0 8px;font-size:30px;letter-spacing:0}
  button,a{border:1px solid #bdc8d8;background:#fff;color:#172033;border-radius:6px;padding:8px 10px;text-decoration:none;cursor:pointer}
  .layout{display:grid;grid-template-columns:280px 1fr;gap:16px}
  .panel{background:#fff;border:1px solid #d7deea;border-radius:8px;padding:14px}
  .controls{display:grid;gap:10px}
  .stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:12px}
  .stat{border:1px solid #d7deea;border-radius:8px;padding:10px;background:#f9fbfe}
  .stat span{display:block;color:#66758b;font-size:12px}
  .row{display:flex;justify-content:space-between;gap:12px;align-items:center;border:1px solid #d7deea;border-radius:8px;padding:12px;margin-top:10px}
  pre{overflow:auto;background:#eef2f7;border-radius:8px;padding:12px}
  @media (max-width:800px){header,.layout{display:block}.controls{margin-bottom:16px}.stats{grid-template-columns:1fr}}
`

const spaHtml = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>SPA + API-only Site</title>
    <style>${spaCss}</style>
  </head>
  <body>
    <main>
      <header>
        <div>
          <h1>SPA + API-only Site</h1>
          <p>React renders this route. server-reactor only serves API endpoints and static modules.</p>
        </div>
        <nav><a href="/">Server modes</a> <a href="/api/projects">API</a></nav>
      </header>
      <div id="root">Loading React SPA...</div>
    </main>
    <script src="/assets/react.js"></script>
    <script src="/assets/react-dom-client.js"></script>
    <script src="/assets/spa-api.js"></script>
  </body>
</html>`

const spaJs = `
function reducer(state, action) {
  if (action.type === 'click') return { ...state, clicks: state.clicks + 1 }
  return state
}

function useProjectApi(filter) {
  const [rows, setRows] = React.useState([])
  React.useEffect(() => {
    const url = filter === 'all' ? '/api/projects' : '/api/projects?status=' + encodeURIComponent(filter)
    fetch(url).then(response => response.json()).then(payload => setRows(payload.data || []))
  }, [filter])
  return rows
}

function App() {
  const [filter, setFilter] = React.useState('all')
  const [state, dispatch] = React.useReducer(reducer, { clicks: 0 })
  const rows = useProjectApi(filter)
  const deferredRows = React.useDeferredValue ? React.useDeferredValue(rows) : rows
  const readyRows = React.useMemo(() => deferredRows.filter(row => row.status === 'ready'), [deferredRows])
  const id = React.useId ? React.useId() : 'react-18'
  const [pending, startTransition] = React.useTransition ? React.useTransition() : [false, fn => fn()]

  return React.createElement('section', { className: 'layout', 'data-spa-ready': 'true' },
    React.createElement('aside', { className: 'panel controls' },
      React.createElement('strong', null, 'React hook reuse'),
      React.createElement('button', { onClick: () => setFilter('all') }, 'All'),
      React.createElement('button', { onClick: () => setFilter('ready') }, 'Ready'),
      React.createElement('button', { onClick: () => setFilter('running') }, 'Running'),
      React.createElement('button', { onClick: () => setFilter('blocked') }, 'Blocked'),
      React.createElement('button', { onClick: () => startTransition(() => dispatch({ type: 'click' })) }, 'Dispatch reducer'),
      React.createElement('pre', null, JSON.stringify({ filter, clicks: state.clicks, id, pending }, null, 2))
    ),
    React.createElement('section', { className: 'panel' },
      React.createElement('div', { className: 'stats' },
        React.createElement('div', { className: 'stat' }, React.createElement('span', null, 'Rows'), deferredRows.length),
        React.createElement('div', { className: 'stat' }, React.createElement('span', null, 'Ready rows'), readyRows.length),
        React.createElement('div', { className: 'stat' }, React.createElement('span', null, 'Render'), 'React SPA')
      ),
      React.createElement('pre', null, ${JSON.stringify(codeSamples['spa-api'])}),
      deferredRows.map(row => React.createElement('article', { className: 'row', key: row.id },
        React.createElement('strong', null, row.name),
        React.createElement('span', null, row.status)
      ))
    )
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(App))
`

const reactUmdJs = readFileSync(new URL('../../../../../node_modules/react/umd/react.development.js', import.meta.url), 'utf8')
const reactDomUmdJs = readFileSync(new URL('../../../../../node_modules/react-dom/umd/react-dom.development.js', import.meta.url), 'utf8')

const PAGE_ROUTES = ['/', '/client-render', '/server-render', '/server-island-render', '/spa-api']
const API_ROUTES = ['/api/projects', '/api/projects/:id', '/api/effect-log', '/api/stream']
const ASSET_ROUTES = ['/assets/spa-api.js', '/assets/react.js', '/assets/react-dom-client.js']


function PageRoutes(): WriterNode {
  const req = useRequest()
  if (!matchRoutes(req.path, PAGE_ROUTES, true)) return null
  return (
    <Router>
      <Route path="/" exact><DemoIndex /></Route>
      <Route path="/client-render" exact><ClientRenderPage /></Route>
      <Route path="/server-render" exact><ServerRenderPage /></Route>
      <Route path="/server-island-render" exact><ServerIslandPage /></Route>
      <Route path="/spa-api" exact><SpaApiPage /></Route>
    </Router>
  )
}

function ApiRoutes(): WriterNode {
  const req = useRequest()
  if (!matchRoutes(req.path, API_ROUTES, true)) return null
  return (
    <Router>
      <Route path="/api/projects" exact><ApiProjects /></Route>
      <Route path="/api/projects/:id" exact><ApiProjectDetail /></Route>
      <Route path="/api/effect-log" exact><ApiEffectLog /></Route>
      <Route path="/api/stream" exact><ApiStream /></Route>
    </Router>
  )
}

function AssetRoutes(): WriterNode {
  const req = useRequest()
  if (!matchRoutes(req.path, ASSET_ROUTES, true)) return null
	return (
		<Router>
			<Route path="/assets/spa-api.js" exact><SpaJs /></Route>
      <Route path="/assets/react.js" exact><StaticReact /></Route>
      <Route path="/assets/react-dom-client.js" exact><StaticReactDom /></Route>
    </Router>
  )
}

center.registerSync(['request:http'], PageRoutes, { mode: 'cached' })
center.registerSync(['request:http'], ApiRoutes, { mode: 'direct' })
center.registerSync(['request:http'], AssetRoutes, { mode: 'direct' })

const { listen } = createHttpServer(center, {
  port: Number(process.env.PORT ?? 3220),
  host: process.env.HOST ?? '127.0.0.1',
})

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = await listen()
  console.log(`server-reactor real app condition demo: http://127.0.0.1:${port}`)
}

export { center }
