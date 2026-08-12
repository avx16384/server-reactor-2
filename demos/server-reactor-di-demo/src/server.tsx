/** @jsxImportSource server-reactor */

import {
  createReactorCenter,
  useRequest,
  useResponse,
  type WriterNode,
} from 'server-reactor'
import { getClientRuntimeScripts } from 'server-reactor-light-client'
import { createToken, classProvider, valueProvider, defineDeps } from 'di-system'
import {
  ContainerProvider,
  createServerReactorDi,
  useService,
  useOptionalService,
} from 'server-reactor-di'
import { HtmlPage, Partial, ScriptVar } from 'server-reactor-stdlib'
import { createHttpServer } from 'server-reactor-stdlib/http-adapter'
import { Link, Route, Router } from 'server-reactor-stdlib/router'
import { Badge, Button, CodeBlock, Page, Panel, Row, Stack, Stat, StatGrid, StdStyle } from 'server-reactor-html-stdui'

const center = createReactorCenter('di-demo')

interface IConfig {
  readonly appName: string
  readonly dbUrl: string
  readonly maxItems: number
}

const CONFIG_TOKEN = createToken<IConfig>('IConfig')

interface ILogger {
  log(message: string): void
  getHistory(): string[]
}

const LOGGER_TOKEN = createToken<ILogger>('ILogger')

class ConsoleLogger implements ILogger {
  private history: string[] = []
  log(message: string): void {
    this.history.push(message)
  }
  getHistory(): string[] {
    return [...this.history]
  }
}
defineDeps(ConsoleLogger, [])

class AppConfig implements IConfig {
  readonly appName = 'DI Demo App'
  readonly dbUrl = 'postgres://localhost/di_demo'
  readonly maxItems = 42
}
defineDeps(AppConfig, [])

class UserService {
  constructor(private config: IConfig, private logger: ILogger) {}
  getUsers(): Array<{ id: string; name: string }> {
    this.logger.log(`UserService.getUsers() called in ${this.config.appName}`)
    return [
      { id: 'u1', name: 'Alice' },
      { id: 'u2', name: 'Bob' },
      { id: 'u3', name: 'Charlie' },
    ]
  }
  getUser(id: string): { id: string; name: string } | undefined {
    this.logger.log(`UserService.getUser(${id})`)
    return this.getUsers().find(u => u.id === id)
  }
}
defineDeps(UserService, [CONFIG_TOKEN, LOGGER_TOKEN])

class OrderService {
  constructor(private config: IConfig, private logger: ILogger) {}
  getOrders(userId: string): Array<{ id: string; total: number }> {
    this.logger.log(`OrderService.getOrders(${userId}) called`)
    return [
      { id: 'o1', total: 100 },
      { id: 'o2', total: 250 },
    ]
  }
}
defineDeps(OrderService, [CONFIG_TOKEN, LOGGER_TOKEN])

const rootContainer = createServerReactorDi({
  providers: [
    valueProvider(CONFIG_TOKEN, new AppConfig()),
    classProvider(ConsoleLogger, { token: LOGGER_TOKEN }),
    UserService,
    OrderService,
  ],
})

const scopedContainer = rootContainer.createScope([
  valueProvider(CONFIG_TOKEN, { appName: 'Scoped App', dbUrl: 'postgres://scoped/demo', maxItems: 10 }),
])

function Shell({ title, children }: { title: string; children?: any }): WriterNode {
  const req = useRequest()
  const res = useResponse()
  res.headers ??= {}
  res.headers['x-powered-by'] = 'server-reactor-di'

  return (
    <HtmlPage title={title}>
      <StdStyle />
      <style>{pageCss}</style>
      <main class="shell" data-di-demo>
        <header class="topbar">
          <div>
            <h1>{title}</h1>
            <p class="muted">Route: <code>{req.path}</code></p>
          </div>
          <nav>
            <Link to="/">Home</Link>
            <Link to="/class-di">Class DI</Link>
            <Link to="/interface-token">Interface Token</Link>
            <Link to="/scoped">Scoped Container</Link>
            <Link to="/api/status">API</Link>
          </nav>
        </header>
        {children}
      </main>
      {getClientRuntimeScripts(center.id)}
    </HtmlPage>
  )
}

function HomePage(): WriterNode {
  return (
    <Shell title="DI Demo">
      <Page>
        <Panel title="Dependency Injection Demo">
          <p>This demo exercises the <code>reactor-di</code> and <code>server-reactor-di</code> packages end-to-end.</p>
          <div class="feature-grid">
            <Badge>Class-based DI</Badge>
            <Badge>Interface tokens (createToken)</Badge>
            <Badge>ContainerProvider</Badge>
            <Badge>useService / useOptionalService</Badge>
            <Badge>Scoped containers</Badge>
            <Badge>defineDeps</Badge>
            <Badge>classProvider / valueProvider</Badge>
          </div>
        </Panel>
        <Panel title="Demo Pages">
          <Stack>
            <a class="demo-link" href="/class-di" data-demo-link="class-di">
              <strong>Class DI</strong>
              <span>Resolve class services via useService() with defineDeps metadata.</span>
            </a>
            <a class="demo-link" href="/interface-token" data-demo-link="interface-token">
              <strong>Interface Token</strong>
              <span>Use createToken() to inject interface-backed implementations.</span>
            </a>
            <a class="demo-link" href="/scoped" data-demo-link="scoped">
              <strong>Scoped Container</strong>
              <span>Override providers in a child scope and resolve different instances.</span>
            </a>
          </Stack>
        </Panel>
      </Page>
    </Shell>
  )
}

function ClassDiPage(): WriterNode {
  return (
    <Shell title="Class DI Demo">
      <ContainerProvider container={rootContainer}>
        <ClassDiContent />
      </ContainerProvider>
    </Shell>
  )
}

function ClassDiContent(): WriterNode {
  const users = useService(UserService)
  const orders = useService(OrderService)
  const userList = users.getUsers()
  const orderList = orders.getOrders('u1')

  return (
    <Page>
      <div data-class-di-panel>
        <Panel title="Class-based Dependency Injection">
          <p>Services are resolved from the container using their class as the token.</p>
          <StatGrid>
            <Stat label="UserService" value={userList.length + ' users'} />
            <Stat label="OrderService" value={orderList.length + ' orders'} />
          </StatGrid>
          <div class="data-table" data-user-list>
            <table>
              <thead><tr><th>ID</th><th>Name</th></tr></thead>
              <tbody>
                {userList.map(u => (
                  <tr data-user-id={u.id}><td>{u.id}</td><td>{u.name}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div class="data-table" data-order-list>
            <table>
              <thead><tr><th>ID</th><th>Total</th></tr></thead>
              <tbody>
                {orderList.map(o => (
                  <tr data-order-id={o.id}><td>{o.id}</td><td>{o.total}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
      <Panel title="How It Works">
        <CodeBlock title="class-di.tsx" language="tsx" code={`class UserService {
  constructor(private config: IConfig, private logger: ILogger) {}
  getUsers() { ... }
}
defineDeps(UserService, [CONFIG_TOKEN, LOGGER_TOKEN])

const container = createServerReactorDi({
  providers: [
    valueProvider(CONFIG_TOKEN, new AppConfig()),
    classProvider(ConsoleLogger, { token: LOGGER_TOKEN }),
    UserService,
    OrderService,
  ],
})

function ClassDiPage() {
  return (
    <ContainerProvider container={container}>
      <ClassDiContent />
    </ContainerProvider>
  )
}

function ClassDiContent() {
  const users = useService(UserService)
  const orders = useService(OrderService)
}`} />
      </Panel>
    </Page>
  )
}

function InterfaceTokenPage(): WriterNode {
  return (
    <Shell title="Interface Token Demo">
      <ContainerProvider container={rootContainer}>
        <InterfaceTokenContent />
      </ContainerProvider>
    </Shell>
  )
}

function InterfaceTokenContent(): WriterNode {
  const config = useService(CONFIG_TOKEN)
  const logger = useService(LOGGER_TOKEN)
  logger.log('InterfaceTokenContent rendered')

  const maybeMissing = useOptionalService(createToken<unknown>('IMissing'))

  return (
    <Page>
      <div data-interface-token-panel>
        <Panel title="Interface Token Injection">
          <p>Interface tokens are created with <code>createToken()</code> and bound to implementations via <code>valueProvider</code> or <code>classProvider</code>.</p>
          <div data-config-name>{config.appName}</div>
          <div data-config-db>{config.dbUrl}</div>
          <div data-config-max>{String(config.maxItems)}</div>
          <div data-logger-count>{String(logger.getHistory().length)}</div>
          <div data-logger-history>
            <p>Logger messages:</p>
            <ul>
              {logger.getHistory().map(msg => <li>{msg}</li>)}
            </ul>
          </div>
          <div data-optional-missing>
            <p>Optional missing service: <code>{String(maybeMissing)}</code></p>
          </div>
        </Panel>
      </div>
      <Panel title="How It Works">
        <CodeBlock title="interface-token.tsx" language="tsx" code={`interface IConfig {
  readonly appName: string
  readonly dbUrl: string
  readonly maxItems: number
}

const CONFIG_TOKEN = createToken<IConfig>('IConfig')

class ConsoleLogger implements ILogger { ... }

const container = createServerReactorDi({
  providers: [
    valueProvider(CONFIG_TOKEN, new AppConfig()),
    classProvider(ConsoleLogger, { token: LOGGER_TOKEN }),
  ],
})

function InterfaceTokenContent() {
  const config = useService(CONFIG_TOKEN)
  const logger = useService(LOGGER_TOKEN)
  const maybeMissing = useOptionalService(createToken('IMissing'))
}`} />
      </Panel>
    </Page>
  )
}

function ScopedPage(): WriterNode {
  return (
    <Shell title="Scoped Container Demo">
      <ContainerProvider container={scopedContainer}>
        <ScopedContent />
      </ContainerProvider>
    </Shell>
  )
}

function ScopedContent(): WriterNode {
  const config = useService(CONFIG_TOKEN)
  const users = useService(UserService)
  const logger = useService(LOGGER_TOKEN)

  return (
    <Page>
      <div data-scoped-panel>
        <Panel title="Scoped Container">
          <p>A scoped container overrides providers from its parent. The config below comes from a child scope with different values.</p>
          <div data-scoped-name>{config.appName}</div>
          <div data-scoped-db>{config.dbUrl}</div>
          <div data-scoped-max>{String(config.maxItems)}</div>
          <div data-scoped-users>
            <p>Users resolved from scoped container:</p>
            <ul>
              {users.getUsers().map(u => <li data-user-id={u.id}>{u.name}</li>)}
            </ul>
          </div>
          <div data-scoped-logger>
            <p>Logger messages from scoped resolution:</p>
            <ul>
              {logger.getHistory().map(msg => <li>{msg}</li>)}
            </ul>
          </div>
        </Panel>
      </div>
      <Panel title="How It Works">
        <CodeBlock title="scoped.tsx" language="tsx" code={`const rootContainer = createServerReactorDi({
  providers: [
    valueProvider(CONFIG_TOKEN, new AppConfig()), // appName = 'DI Demo App'
    classProvider(ConsoleLogger, { token: LOGGER_TOKEN }),
    UserService,
    OrderService,
  ],
})

const scopedContainer = rootContainer.createScope([
  valueProvider(CONFIG_TOKEN, {
    appName: 'Scoped App',
    dbUrl: 'postgres://scoped/demo',
    maxItems: 10,
  }),
])

// In the scoped container, CONFIG_TOKEN resolves to the overridden value.
// UserService still resolves, but its IConfig dependency is now the scoped one.
function ScopedContent() {
  const config = useService(CONFIG_TOKEN) // 'Scoped App'
  const users = useService(UserService)   // uses scoped config
}`} />
      </Panel>
    </Page>
  )
}

function StatusApi(): WriterNode {
  return (
    <ensure-response contentType="application/json; charset=utf-8">
      <stream source={(async function*() {
        yield JSON.stringify({
          ok: true,
          framework: 'server-reactor',
          di: true,
          providers: ['IConfig', 'ILogger', 'UserService', 'OrderService'],
        })
      })()} />
    </ensure-response>
  )
}

function App(): WriterNode {
  return (
    <Router>
      <Route path="/" exact><HomePage /></Route>
      <Route path="/class-di" exact><ClassDiPage /></Route>
      <Route path="/interface-token" exact><InterfaceTokenPage /></Route>
      <Route path="/scoped" exact><ScopedPage /></Route>
      <Route path="/api/status" exact><StatusApi /></Route>
    </Router>
  )
}

center.register(['request:http'], App)

const port = Number(process.env.PORT || 3000)
const host = process.env.HOST || '127.0.0.1'
const app = createHttpServer(center, { host, port })
await app.listen(port, host)
console.log(`server-reactor-di-demo listening on http://${host}:${port}`)

const pageCss = `
  *{box-sizing:border-box}
  body{margin:0;font-family:Inter,ui-sans-serif,system-ui,sans-serif;background:#f4f6f9;color:#172033}
  .shell{max-width:1080px;margin:0 auto;padding:24px}
  .topbar{display:flex;justify-content:space-between;gap:18px;align-items:flex-start;margin-bottom:20px}
  h1{margin:0 0 8px;font-size:28px}
  p{margin:0 0 10px}
  nav{display:flex;flex-wrap:wrap;gap:8px}
  nav a,.demo-link{border:1px solid #bdc8d8;background:#fff;color:#172033;border-radius:6px;padding:8px 10px;text-decoration:none}
  nav a:hover,.demo-link:hover{border-color:#1f6feb}
  .muted{color:#5f6f84}
  .feature-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}
  .demo-link{display:grid;gap:6px}
  .demo-link strong{font-size:15px}
  .demo-link span{color:#5f6f84;font-size:13px}
  .data-table{margin-top:12px}
  .data-table table{width:100%;border-collapse:collapse}
  .data-table th,.data-table td{border:1px solid #d7deea;padding:8px 12px;text-align:left}
  .data-table th{background:#eef2f7;font-weight:600}
  ul{padding-left:20px;margin:8px 0}
  li{margin:4px 0}
  code{background:#eef2f7;border-radius:4px;padding:2px 6px;font-size:13px}
  @media (max-width:700px){.topbar{display:block}nav{margin-top:12px}}
`
