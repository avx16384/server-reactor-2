import {
  createReactorCenter,
  ofvalue,
  useCookieValue,
  useEventHandler,
  useRequest,
  useResponse,
  useServerFunction,
  useSimpleRequest,
  useTrigger,
  useValue,
  type WriterNode,
} from 'server-reactor'
import { getSidecarScript } from 'server-reactor-light-client'
import {
  HtmlPage,
  Json,
  JsonArray,
  JsonItem,
  JsonObject,
  Partial,
  Prop,
  ScriptVar,
  useCSS,
  useCSSClasses,
  useQueryValue,
} from 'server-reactor-stdlib'
import { createHttpServer } from 'server-reactor-stdlib/http-adapter'
import { Link, Route, Router, useLocation, useParams } from 'server-reactor-stdlib/router'
import { Badge, Button, CodeBlock, CodeHighlightScript, Drawer, List, Page, Panel, Row, Stack, Stat, StatGrid, StdStyle } from 'server-reactor-html-stdui'

const center = createReactorCenter('demo-site')
const sharedCounter = ofvalue(0)

const features = [
  'ReactorCenter request dispatch',
  'TSX writer tree to byte stream',
  'request and response hooks',
  'server hook state',
  'trigger-backed shared state',
  'query and cookie state',
  'server event handlers',
  'Partial island refresh',
  'JSON response writers',
  'JSON builder nodes',
  'script data writer',
  'scoped CSS helpers',
  'router params and links',
  'stream response',
  'server function registration',
  'simple request helper',
  'HTML stdui shadow component library',
]

const demoCode: Record<string, { title: string; code: string }> = {
  architecture: {
    title: 'ArchitectureGraphPage',
    code: `function ArchitectureGraphPage() {
  return (
    <Shell title="Architecture Graph" codeKey="architecture">
      <ArchitectureGraph />
      <Panel title="Default Runtime">
        <p>
          The public demo uses the standard Server Reactor runtime by default.
          Runtime comparison and benchmark report pages are internal surfaces.
        </p>
      </Panel>
    </Shell>
  )
}`,
  },
  overview: {
    title: 'OverviewPage',
    code: `function OverviewPage() {
  const req = useRequest()
  const serverFn = useServerFunction(async (args) => ({ ok: true, args }))
  const simpleRequest = useSimpleRequest()

  return (
    <Shell title="Server Reactor Core Demo">
      <ScriptVar name="SERVER_REACTOR_BOOT" value={{ path: req.path, serverFn }} />
      <Page>
        <Panel title="Coverage">
          <div class="feature-grid">
            {features.map(item => <Badge>{item}</Badge>)}
          </div>
        </Panel>
        <Panel title="Writer Outputs">
          <StatGrid>
            <Stat label="HTML route" value="/" />
            <Stat label="JSON route" value="/api/status" />
            <Stat label="Stream route" value="/stream" />
            <Stat label="Partial route" value="/state" />
          </StatGrid>
        </Panel>
      </Page>
    </Shell>
  )
}`,
  },
  state: {
    title: 'StatePanel',
    code: `function StatePanel() {
  const local = useValue(0)
  const [shared, setShared] = useTrigger(sharedCounter)
  const [tab, setTab] = useQueryValue<'summary' | 'events'>('tab', 'summary', { trigger: true })
  const [theme, setTheme] = useCookieValue<'light' | 'dark'>('demo_theme', 'light', {
    trigger: true,
    maxAge: 3600,
    sameSite: 'lax',
  })

  const increment = useEventHandler(() => {
    local.value += 1
    setShared(value => value + 1)
  }, [], { channel: 'http' })

  return (
    <Partial path="/state/panel">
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
    </Partial>
  )
}`,
  },
  routes: {
    title: 'RouteParamPage',
    code: `function RouteParamPage() {
  const params = useParams()
  const location = useLocation()

  return (
    <Shell title="Router Demo">
      <Panel title="Current Match">
        <pre>{JSON.stringify({ params, location }, null, 2)}</pre>
      </Panel>
    </Shell>
  )
}`,
  },
  style: {
    title: 'StylePage',
    code: `function StylePage() {
  const css = useCSS(\`
    .box { border: 1px solid #b5c3d6; border-radius: 8px; padding: 14px; background: #f9fbfe; }
    .accent { color: #174ea6; font-weight: 700; }
  \`)

  return (
    <Shell title="CSS Demo">
      <Panel title="Scoped CSS">
        {css.style}
        <div class={css.classes.box}>
          <span class={css.classes.accent}>Scoped class output</span>
        </div>
      </Panel>
    </Shell>
  )
}`,
  },
  effects: {
    title: 'DemoEffectsPage',
    code: `function DemoEffectsPage() {
  return (
    <Shell title="Demo Effects" codeKey="effects">
      <DemoCase
        title="Partial state refresh"
        effect={<StatePanel />}
        code={demoCode.state.code}
      />
      <DemoCase
        title="Scoped CSS and provider reuse"
        effect={<StyleEffect />}
        code={demoCode.style.code}
      />
    </Shell>
  )
}`,
  },
}

async function * streamDemo() {
  yield 'server-reactor\n'
  yield 'stream response\n'
  yield `features=${features.length}\n`
}

function CodeDrawerBody({ codeKey }: {
  codeKey?: string
}) {
  const [activeCode, setActiveCode] = useQueryValue<string>('code', '', { trigger: true })
  const active = String(activeCode || '')
  const entry = demoCode[active]
  const openCode = useEventHandler(() => {
    if (codeKey) setActiveCode(codeKey)
  }, [codeKey], { channel: 'http' })
  const closeCode = useEventHandler(() => {
    setActiveCode(null)
  }, [active], { channel: 'http' })

  return (
    <seq>
      {codeKey ? <Button onClick={openCode}>Code</Button> : null}
      <Drawer open={!!entry} title={entry?.title || 'Demo code'} onClose={closeCode}>
        {entry ? <CodeBlock title={entry.title} language="tsx" code={entry.code} /> : null}
      </Drawer>
    </seq>
  )
}

function CodeDrawer({ codeKey }: {
  codeKey?: string
}) {
  return (
    <Partial path="/demo/code-drawer">
      <CodeDrawerBody codeKey={codeKey} />
    </Partial>
  )
}

function Shell({ title, codeKey, children }: { title: string; codeKey?: string; children?: any }) {
  const req = useRequest()
  const res = useResponse()
  res.headers ??= {}
  res.headers['x-powered-by'] = 'server-reactor'

  return (
    <HtmlPage title={title}>
      <StdStyle />
      <CodeHighlightScript />
      <style>{`
        body { margin: 0; font-family: ui-sans-serif, system-ui, sans-serif; color: #142033; background: #f4f6f9; }
        main { max-width: 1080px; margin: 0 auto; padding: 32px 20px 48px; }
        header { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; margin-bottom: 22px; }
        h1 { margin: 0 0 8px; font-size: 32px; }
        h2 { font-size: 20px; }
        nav { display: flex; flex-wrap: wrap; gap: 10px; }
        nav a { color: #174ea6; text-decoration: none; }
        .shell-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
        code, pre { background: #eef2f7; border-radius: 6px; }
        code { padding: 2px 6px; }
        pre { overflow: auto; padding: 14px; }
        .muted { color: #5d6b7d; }
        .feature-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
        .arch-graph { display: grid; gap: 14px; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: stretch; }
        .arch-node { border: 1px solid #c7d2e2; border-radius: 8px; background: #fff; padding: 14px; min-height: 104px; }
        .arch-node strong { display: block; margin-bottom: 8px; color: #174ea6; }
        .arch-node p { margin: 0; color: #5d6b7d; }
        .arch-flow { display: contents; }
        .arch-arrow { display: grid; place-items: center; color: #174ea6; font-weight: 700; }
        .demo-case { display: grid; gap: 14px; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start; }
        .demo-effect { min-width: 0; }
        .demo-code { min-width: 0; }
        @media (max-width: 820px) {
          .arch-graph, .demo-case { grid-template-columns: 1fr; }
          .arch-arrow { display: none; }
        }
        [data-partial][data-reactor-loading="true"] { position: relative; min-height: 96px; }
        [data-partial][data-reactor-loading="true"]::before {
          content: "Loading...";
          position: absolute;
          inset: 0;
          z-index: 5;
          display: grid;
          place-items: center;
          background: rgba(244, 246, 249, .88);
          color: #174ea6;
          font-weight: 700;
          border: 1px solid #b8c8e8;
          border-radius: 8px;
        }
        [data-reactor-loading="true"] { cursor: wait; }
      `}</style>
      <main>
        <header>
          <div>
            <h1>{title}</h1>
            <p class="muted">Current path: <code>{req.path}</code></p>
          </div>
          <div class="shell-actions">
            <nav>
              <Link to="/">Overview</Link>
              <Link to="/architecture">Architecture</Link>
              <Link to="/effects">Demo Effects</Link>
              <Link to="/state">State</Link>
              <Link to="/routes/core">Route Params</Link>
              <Link to="/style">CSS</Link>
              <Link to="/api/status">Status API</Link>
            </nav>
          </div>
        </header>
        {children}
        <div class="shell-actions">
          <CodeDrawer codeKey={codeKey} />
        </div>
      </main>
      {getSidecarScript()}
    </HtmlPage>
  )
}

function ArchitectureGraph(): WriterNode {
  return (
    <Panel title="Architecture Graph">
      <div class="arch-graph" aria-label="Server Reactor architecture graph">
        <div class="arch-node">
          <strong>Request / Event</strong>
          <p>HTTP, sidecar callback, stream, or another transport event enters the center.</p>
        </div>
        <div class="arch-arrow">→</div>
        <div class="arch-node">
          <strong>ReactorCenter</strong>
          <p>Dispatch picks the matching component and prepares the hook/session context.</p>
        </div>
        <div class="arch-node">
          <strong>Hooks</strong>
          <p>State, request, response, query, cookie, callback, and server function APIs run here.</p>
        </div>
        <div class="arch-arrow">→</div>
        <div class="arch-node">
          <strong>Writer Tree</strong>
          <p>TSX returns writer nodes for JSON, HTML, stream, custom tags, and partials.</p>
        </div>
        <div class="arch-node">
          <strong>Stdlib / HTML Subsystem</strong>
          <p>Router, Json, HtmlPage, Partial, CSS helpers, and stdui components are optional layers.</p>
        </div>
        <div class="arch-arrow">→</div>
        <div class="arch-node">
          <strong>Response</strong>
          <p>The standard runtime executes the writer tree into bytes for the client.</p>
        </div>
      </div>
    </Panel>
  )
}

function OverviewPage() {
  const req = useRequest()
  const serverFn = useServerFunction(async (args) => ({ ok: true, args }))
  const simpleRequest = useSimpleRequest()

  return (
    <Shell title="Server Reactor Core Demo" codeKey="overview">
      <ScriptVar name="SERVER_REACTOR_BOOT" value={{ path: req.path, serverFn }} />
      <Page>
        <ArchitectureGraph />
        <Panel title="Coverage">
          <p>
            This demo is a public coverage surface for the open core, standard
            library, and the small HTML subsystem stdui component package.
          </p>
          <div class="feature-grid">
            {features.map(item => <Badge>{item}</Badge>)}
          </div>
        </Panel>
        <Panel title="Writer Outputs">
          <StatGrid>
            <Stat label="HTML route" value="/" />
            <Stat label="JSON route" value="/api/status" />
            <Stat label="Stream route" value="/stream" />
            <Stat label="Partial route" value="/state" />
          </StatGrid>
        </Panel>
        <Panel title="Server Function Descriptor">
          <p>
            Server functions are registered while rendering as session-scoped
            dynamic handlers. The runtime exposes a generated handle, not a
            user-defined global function name.
          </p>
          <pre>{JSON.stringify({ handler: serverFn, request: simpleRequest.path }, null, 2)}</pre>
        </Panel>
        <Panel title="HTML stdui Components">
          <Row>
            <Button href="/state" tone="primary">Open state demo</Button>
            <Button href="/api/features">Feature JSON</Button>
            <Button href="/stream" tone="success">Stream response</Button>
          </Row>
        </Panel>
      </Page>
    </Shell>
  )
}

function ArchitectureGraphPage() {
  return (
    <Shell title="Architecture Graph" codeKey="architecture">
      <Page>
        <ArchitectureGraph />
        <Panel title="Public Demo Runtime">
          <p>
            This public demo uses the standard Server Reactor runtime by default.
            Internal benchmark and alternate-runtime report pages are not part of
            the external website surface.
          </p>
        </Panel>
      </Page>
    </Shell>
  )
}

function StatePanelBody() {
  const local = useValue(0)
  const [shared, setShared] = useTrigger(sharedCounter)
  const [tab, setTab] = useQueryValue<'summary' | 'events'>('tab', 'summary', { trigger: true })
  const [theme, setTheme] = useCookieValue<'light' | 'dark'>('demo_theme', 'light', { trigger: true, maxAge: 3600, sameSite: 'lax' })

  const increment = useEventHandler(() => {
    local.value += 1
    setShared(value => value + 1)
  }, [], { channel: 'http' })
  const toggleTab = useEventHandler(() => {
    setTab(tab === 'summary' ? 'events' : 'summary')
  }, [tab], { channel: 'http' })
  const toggleTheme = useEventHandler(() => {
    setTheme(theme === 'light' ? 'dark' : 'light')
  }, [theme], { channel: 'http' })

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
        <Button onClick={toggleTab}>Toggle query</Button>
        <Button onClick={toggleTheme}>Toggle cookie</Button>
      </Row>
    </Panel>
  )
}

function StatePanel() {
  return (
    <Partial path="/state/panel">
      <StatePanelBody />
    </Partial>
  )
}

function StatePage() {
  return (
    <Shell title="State And Partial Demo" codeKey="state">
      <Stack>
        <StatePanel />
        <Panel title="What This Covers">
          <List items={[
            'useValue keeps hook-local state',
            'useTrigger writes through an external value agent',
            'useQueryValue updates URL-backed state',
            'useCookieValue updates cookie-backed state',
            'useEventHandler runs server-side and refreshes the Partial region',
          ]} />
        </Panel>
      </Stack>
    </Shell>
  )
}

function RouteParamPage() {
  const params = useParams()
  const location = useLocation()

  return (
    <Shell title="Router Demo" codeKey="routes">
      <Panel title="Current Match">
        <pre>{JSON.stringify({ params, location }, null, 2)}</pre>
      </Panel>
    </Shell>
  )
}

function ChildStyledBox() {
  const classes = useCSSClasses()
  return <div class={classes?.box || 'box'}>Child component consumed parent CSS mapping.</div>
}

function StylePage() {
  const css = useCSS(`
    .box { border: 1px solid #b5c3d6; border-radius: 8px; padding: 14px; background: #f9fbfe; }
    .accent { color: #174ea6; font-weight: 700; }
  `)

  return (
    <Shell title="CSS Demo" codeKey="style">
      <Panel title="Scoped CSS">
        {css.style}
        <div class={css.classes.box}>
          <span class={css.classes.accent}>Scoped class output</span>
        </div>
        <provider class="css-mapping" value={{ scopeId: css.scopeId, classes: css.classes }}>
          <ChildStyledBox />
        </provider>
      </Panel>
    </Shell>
  )
}

function StyleEffect() {
  const css = useCSS(`
    .box { border: 1px solid #b5c3d6; border-radius: 8px; padding: 14px; background: #f9fbfe; }
    .accent { color: #174ea6; font-weight: 700; }
  `)

  return (
    <Panel title="Scoped CSS">
      {css.style}
      <div class={css.classes.box}>
        <span class={css.classes.accent}>Scoped class output</span>
      </div>
      <provider class="css-mapping" value={{ scopeId: css.scopeId, classes: css.classes }}>
        <ChildStyledBox />
      </provider>
    </Panel>
  )
}

function DemoCase({ title, effect, code }: { title: string; effect: WriterNode; code: string }): WriterNode {
  return (
    <Panel title={title}>
      <div class="demo-case">
        <div class="demo-effect">{effect}</div>
        <div class="demo-code"><CodeBlock title={`${title} code`} language="tsx" code={code} /></div>
      </div>
    </Panel>
  )
}

function DemoEffectsPage() {
  return (
    <Shell title="Demo Effects" codeKey="effects">
      <Page>
        <DemoCase title="Partial state refresh" effect={<StatePanel />} code={demoCode.state.code} />
        <DemoCase title="Scoped CSS and provider reuse" effect={<StyleEffect />} code={demoCode.style.code} />
      </Page>
    </Shell>
  )
}

function StatusApi() {
  const req = useRequest()
  return <Json data={{ ok: true, framework: 'server-reactor', path: req.path, features: features.length }} />
}

function FeaturesApi() {
  return (
    <JsonObject>
      <Prop name="ok" value={true} />
      <Prop name="features">
        <JsonArray>
          {features.map(item => <JsonItem value={item} />)}
        </JsonArray>
      </Prop>
    </JsonObject>
  )
}

function CounterApi() {
  const [shared, setShared] = useTrigger(sharedCounter)
  setShared(value => value + 1)
  return <Json data={{ shared: shared + 1 }} />
}

function StreamRoute() {
  return (
    <ensure-response type="text/plain; charset=utf-8">
      <stream async source={streamDemo()} />
    </ensure-response>
  )
}

function App() {
  return (
    <Router>
      <Route path="/" exact><OverviewPage /></Route>
      <Route path="/architecture" exact><ArchitectureGraphPage /></Route>
      <Route path="/effects" exact><DemoEffectsPage /></Route>
      <Route path="/state" exact><StatePage /></Route>
      <Route path="/state/panel" exact><StatePanel /></Route>
      <Route path="/routes/:name" exact><RouteParamPage /></Route>
      <Route path="/style" exact><StylePage /></Route>
      <Route path="/api/status" exact><StatusApi /></Route>
      <Route path="/api/features" exact><FeaturesApi /></Route>
      <Route path="/api/counter" exact><CounterApi /></Route>
      <Route path="/stream" exact><StreamRoute /></Route>
    </Router>
  )
}

center.register(['request:http'], App)

const port = Number(process.env.PORT || 4196)
const host = process.env.HOST || '127.0.0.1'
const app = createHttpServer(center, { host, port })
await app.listen(port, host)
console.log(`server-reactor demo listening on http://${host}:${port}`)
