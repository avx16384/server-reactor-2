/**
 * reactor-microservice-demo — full demo of server-reactor-microservice hooks.
 *
 * Showcases:
 *   1. EventBus provider/inject pattern
 *   2. useServiceHost — register services (UserService, MathService)
 *   3. useService — typed async proxy RPC calls
 *   4. useEventBus — pub/sub with custom protocols
 *   5. Multi-service architecture
 *   6. Auto-unregister on component cleanup
 *
 * Run: node --experimental-strip-types src/server.tsx
 */

import Fastify from 'fastify'
import {
  createReactorCenter,
  useRequest,
  textWriter,
  executeWriterAsync,
  type RequestUnpack,
} from 'server-reactor'
import { HtmlPage } from 'server-reactor-stdlib'
import {
  EventBus,
  useEventBus,
  useService,
  useServiceHost,
} from 'server-reactor-microservice'

// ── Service Interfaces ─────────────────────────────────────────────────────

interface IUserService {
  getUser(id: number): { id: number; name: string; email: string }
  listUsers(): Array<{ id: number; name: string }>
  createUser(name: string, email: string): { id: number; name: string; email: string }
}

interface IMathService {
  add(a: number, b: number): number
  multiply(a: number, b: number): number
}

// ── Service Descriptors ────────────────────────────────────────────────────

const USER_SVC = { id: 'com.example.userService', version: '1.0.0' }
const MATH_SVC = { id: 'com.example.mathService', version: '1.0.0' }

// ── In-memory data ─────────────────────────────────────────────────────────

let nextUserId = 3
const users = [
  { id: 1, name: 'Alice', email: 'alice@example.com' },
  { id: 2, name: 'Bob', email: 'bob@example.com' },
]

// ── Center + Bus ───────────────────────────────────────────────────────────

const center = createReactorCenter('microservice-demo')
const bus = new EventBus('demo-bus')

// ── Service Host Components ────────────────────────────────────────────────

function UserServiceHost() {
  useServiceHost<IUserService>(USER_SVC, {
    getUser(id: number) {
      return users.find(u => u.id === id) ?? { id, name: 'Unknown', email: '' }
    },
    listUsers() {
      return users
    },
    createUser(name: string, email: string) {
      const user = { id: nextUserId++, name, email }
      users.push(user)
      // Publish event via EventBus
      bus.emit('com.example.user.created', 'notify', JSON.stringify(user))
      return user
    },
  })
  return textWriter('') // invisible host
}

function MathServiceHost() {
  useServiceHost<IMathService>(MATH_SVC, {
    add(a: number, b: number) { return a + b },
    multiply(a: number, b: number) { return a * b },
  })
  return textWriter('')
}

// ── Page Components ────────────────────────────────────────────────────────

function Nav() {
  return (
    <nav className="nav">
      <ul>
        <li><a href="/">Home</a></li>
        <li><a href="/demo/users">Users API</a></li>
        <li><a href="/demo/math">Math API</a></li>
        <li><a href="/demo/pubsub">Pub/Sub</a></li>
        <li><a href="/demo/multi">Multi-Service</a></li>
      </ul>
    </nav>
  )
}

function HomePage() {
  return (
    <div className="container">
      <Nav />
      <h1>Microservice Demo</h1>
      <div className="card">
        <h2>Architecture</h2>
        <p>This demo showcases <span className="tag">server-reactor-microservice</span> hooks using the provider/inject pattern.</p>
        <pre>{`<provider class="eventbus" value={bus}>
  <UserServiceHost />   // registers com.example.userService
  <MathServiceHost />   // registers com.example.mathService
  <Page />              // uses useService<T>() to call them
</provider>`}</pre>
      </div>
      <div className="card">
        <h2>Available Demos</h2>
        <ul>
          <li><a href="/demo/users"><strong>Users API</strong></a> — CRUD via useService&lt;IUserService&gt;</li>
          <li><a href="/demo/math"><strong>Math API</strong></a> — add/multiply via useService&lt;IMathService&gt;</li>
          <li><a href="/demo/pubsub"><strong>Pub/Sub</strong></a> — custom protocol via useEventBus()</li>
          <li><a href="/demo/multi"><strong>Multi-Service</strong></a> — calling two services from one component</li>
        </ul>
      </div>
      <div className="card">
        <h2>Registered Services</h2>
        <p>Bus identity: <span className="tag">{bus.identity}</span></p>
        <p>Services: {bus.listServices().map(s => <span className="tag" key={s}>{s}</span>)}</p>
      </div>
    </div>
  )
}

function UsersPage() {
  const req = useRequest()
  const userSvc = useService<IUserService>(USER_SVC)

  // Handle create action
  if (req.method === 'POST' && req.path === '/demo/users') {
    const body = req.body as any
    const user = userSvc.createUser(body?.name ?? 'NewUser', body?.email ?? 'new@example.com')
    return (
      <div className="container">
        <Nav />
        <h1>User Created</h1>
        <div className="card">
          <p>Created: <strong>{user.name}</strong> ({user.email})</p>
          <a href="/demo/users">Back to list</a>
        </div>
      </div>
    )
  }

  const users = userSvc.listUsers()
  return (
    <div className="container">
      <Nav />
      <h1>Users API</h1>
      <div className="card">
        <h2>All Users (via useService)</h2>
        <table className="table">
          <thead><tr><th>ID</th><th>Name</th><th>Email</th></tr></thead>
          <tbody>
            {users.map((u: any) => <tr key={u.id}><td>{u.id}</td><td>{u.name}</td><td>{u.email}</td></tr>)}
          </tbody>
        </table>
      </div>
      <div className="card">
        <h2>Get User by ID (via RPC proxy)</h2>
        <p>Try: <a href="/demo/users?id=1">?id=1</a> | <a href="/demo/users?id=2">?id=2</a></p>
        {req.query.id && (() => {
          const u = userSvc.getUser(Number(req.query.id))
          return <p>Result: {JSON.stringify(u)}</p>
        })()}
      </div>
    </div>
  )
}

function MathPage() {
  const req = useRequest()
  const mathSvc = useService<IMathService>(MATH_SVC)

  const a = Number(req.query.a) || 3
  const b = Number(req.query.b) || 7
  const sum = mathSvc.add(a, b)
  const product = mathSvc.multiply(a, b)

  return (
    <div className="container">
      <Nav />
      <h1>Math API</h1>
      <div className="card">
        <h2>useService&lt;IMathService&gt;</h2>
        <p>Descriptor: <span className="tag">{MATH_SVC.id}</span> v{MATH_SVC.version}</p>
        <table className="table">
          <thead><tr><th>Method</th><th>Args</th><th>Result</th></tr></thead>
          <tbody>
            <tr><td>add({a}, {b})</td><td>a={a}, b={b}</td><td>{sum}</td></tr>
            <tr><td>multiply({a}, {b})</td><td>a={a}, b={b}</td><td>{product}</td></tr>
          </tbody>
        </table>
      </div>
      <div className="card">
        <h2>Try your own values</h2>
        <p><a href={`/demo/math?a=10&b=25`}>a=10, b=25</a> | <a href={`/demo/math?a=99&b=1`}>a=99, b=1</a></p>
      </div>
    </div>
  )
}

function PubSubPage() {
  const b = useEventBus()
  const req = useRequest()

  // Collect recent events by subscribing
  const events: string[] = []
  const subId = b.on('com.example.>', (frame) => {
    events.push(`${frame.kind} ${frame.topic}: ${frame.payload}`)
  })

  // Emit a test event if requested
  if (req.query.fire) {
    b.emit(`com.example.test.${req.query.fire}`, 'notify', JSON.stringify({ ts: Date.now() }))
  }

  // Also emit from user service activity
  b.emit('com.example.demo.visited', 'notify', JSON.stringify({ page: 'pubsub' }))

  b.off(subId)

  return (
    <div className="container">
      <Nav />
      <h1>Pub/Sub Demo</h1>
      <div className="card">
        <h2>useEventBus() — Custom Protocols</h2>
        <p>The EventBus supports any protocol, not just RPC. Use <span className="tag">emit</span> / <span className="tag">on</span> / <span className="tag">ingest</span> for pub/sub, custom frame kinds, etc.</p>
        <pre>{`const bus = useEventBus()

// Subscribe with glob pattern
bus.on('com.example.>', (frame) => { ... })

// Publish
bus.emit('com.example.test.ping', 'notify', '{"ts":1234}')

// Inbound from remote node
bus.ingest('com.example.alert.critical', 'alert', '{}')`}</pre>
      </div>
      <div className="card">
        <h2>Fire an Event</h2>
        <p>
          <a href="/demo/pubsub?fire=ping">Fire: ping</a> |
          <a href="/demo/pubsub?fire=pong">Fire: pong</a> |
          <a href="/demo/pubsub?fire=alert">Fire: alert</a>
        </p>
        {events.length > 0 && (
          <div>
            <h3>Captured Events</h3>
            <pre>{events.join('\n')}</pre>
          </div>
        )}
      </div>
      <div className="card">
        <h2>Bus Info</h2>
        <p>Identity: <span className="tag">{b.identity}</span></p>
        <p>Services: {b.listServices().map(s => <span className="tag" key={s}>{s}</span>)}</p>
      </div>
    </div>
  )
}

function MultiServicePage() {
  const userSvc = useService<IUserService>(USER_SVC)
  const mathSvc = useService<IMathService>(MATH_SVC)

  const user = userSvc.getUser(1)
  const sum = mathSvc.add(user.id, 100)
  const product = mathSvc.multiply(user.id, 50)

  return (
    <div className="container">
      <Nav />
      <h1>Multi-Service Demo</h1>
      <div className="card">
        <h2>Two services, one component</h2>
        <pre>{`function Page() {
  const userSvc = useService<IUserService>(USER_SVC)
  const mathSvc = useService<IMathService>(MATH_SVC)

  const user = userSvc.getUser(1)
  const sum = mathSvc.add(user.id, 100)
  // ...
}`}</pre>
      </div>
      <div className="card">
        <h2>Results</h2>
        <table className="table">
          <thead><tr><th>Service</th><th>Call</th><th>Result</th></tr></thead>
          <tbody>
            <tr><td>{USER_SVC.id}</td><td>getUser(1)</td><td>{JSON.stringify(user)}</td></tr>
            <tr><td>{MATH_SVC.id}</td><td>add({user.id}, 100)</td><td>{sum}</td></tr>
            <tr><td>{MATH_SVC.id}</td><td>multiply({user.id}, 50)</td><td>{product}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Layout — wraps everything with EventBus provider ────────────────────────

function AppLayout() {
  return (
    <provider class="eventbus" value={bus}>
      <UserServiceHost />
      <MathServiceHost />
      <PageRouter />
    </provider>
  )
}

function PageRouter() {
  const req = useRequest()
  const path = req.path

  switch (path) {
    case '/demo/users': return <UsersPage />
    case '/demo/math': return <MathPage />
    case '/demo/pubsub': return <PubSubPage />
    case '/demo/multi': return <MultiServicePage />
    default: return <HomePage />
  }
}

// ── CSS ─────────────────────────────────────────────────────────────────────

const CSS = `
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#1a1a2e;background:#f8f9fa}
.nav{background:#1a1a2e;padding:1rem 2rem}
.nav ul{display:flex;gap:1.5rem;list-style:none}
.nav a{color:#e0e0ff;text-decoration:none;font-weight:500}
.nav a:hover{color:#7c83ff}
.container{max-width:800px;margin:2rem auto;padding:0 1rem}
h1{font-size:2rem;margin-bottom:1rem;color:#1a1a2e}
h2{font-size:1.4rem;margin:1rem 0 .5rem}
p{line-height:1.6;margin-bottom:.75rem}
ol,ul{margin:.5rem 0 1rem 1.5rem;line-height:1.8}
.card{background:white;border-radius:8px;padding:1.5rem;margin:1rem 0;box-shadow:0 2px 8px rgba(0,0,0,.08)}
pre{background:#1a1a2e;color:#e0e0ff;padding:1rem;border-radius:6px;overflow-x:auto;font-size:.85rem;line-height:1.5}
a{color:#7c83ff}
.tag{display:inline-block;background:#7c83ff22;color:#7c83ff;padding:2px 8px;border-radius:4px;font-size:.8rem;font-family:monospace;margin:0 2px}
.table{width:100%;border-collapse:collapse;margin:.5rem 0}
.table th,.table td{padding:.5rem .75rem;text-align:left;border-bottom:1px solid #eee}
.table th{background:#f0f0ff;font-weight:600}
`

// ── Register + Server ──────────────────────────────────────────────────────

center.register(['request:http'], (evt: any) => {
  const html = HtmlPage({ title: 'Microservice Demo', css: CSS, children: AppLayout() })
  return html
})

async function main() {
  const app = Fastify()

  app.all('/*', async (req, reply) => {
    const url = new URL(req.url, `http://${req.headers.host}`)
    const event: RequestUnpack = {
      method: req.method as any,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams.entries()),
      headers: req.headers as any,
      params: {},
      body: req.body as any,
    }

    const [w] = await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: 'http',
      data: event,
    })

    if (!w) {
      reply.code(500).send('no writer')
      return
    }

    const result = await executeWriterAsync(w, {})
    reply.type('text/html').send(result.html)
  })

  const port = 3100
  await app.listen({ port })
  console.log(`🚀 Microservice Demo running at http://localhost:${port}`)
  console.log(`   Services: ${bus.listServices().join(', ')}`)
}

main().catch(console.error)
