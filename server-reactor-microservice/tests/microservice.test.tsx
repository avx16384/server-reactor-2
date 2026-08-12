import { describe, it, expect } from 'vitest'
import {
  createReactorCenter,
  textWriter,
  executeWriterAsync,
  jsx,
} from 'server-reactor'
import {
  useEventBus,
  useService,
  useServiceHost,
  EventBus,
  encodeFrame,
  decodeFrame,
  decodeAuto,
  globMatch,
  makeRpcReqFrame,
  makeRpcResFrame,
} from '../src/index.js'
import type { ServiceDescriptor } from 'microservice-agent'

// ─── Test service interfaces ───────────────────────────────────────────────

interface IUserService {
  getUser(id: number): { id: number; name: string }
  addUser(name: string): { id: number; name: string }
}

interface IMathService {
  add(a: number, b: number): number
  multiply(a: number, b: number): number
}

interface IAsyncService {
  fetchData(key: string): Promise<string>
}

const userDesc: ServiceDescriptor = { id: 'com.example.userService', version: '1.0.0' }
const mathDesc: ServiceDescriptor = { id: 'com.example.mathService' }
const asyncDesc: ServiceDescriptor = { id: 'com.example.asyncService' }

const testEvent = {
  type: 'request:http' as const,
  timestamp: Date.now(),
  source: 'test',
  data: { method: 'GET', path: '/', query: {}, headers: {}, params: {}, body: undefined },
}

// ─── useEventBus ────────────────────────────────────────────────────────────

describe('useEventBus', () => {
  it('throws when no provider ancestor', () => {
    const center = createReactorCenter()
    const BadComponent = () => {
      useEventBus()
      return textWriter('no')
    }
    center.register(['request:http'], BadComponent)
    const results = center.dispatchSync({ ...testEvent })
    expect(results).toContain(null)
  })

  it('returns EventBus from ancestor provider', async () => {
    const bus = new EventBus('injected-bus')
    let capturedBus: EventBus | null = null

    function Child() {
      capturedBus = useEventBus()
      return textWriter('ok')
    }

    function Layout() {
      return (
        <provider class="eventbus" value={bus}>
          <Child />
        </provider>
      )
    }

    const center = createReactorCenter()
    center.register(['request:http'], Layout)
    const [w] = await center.dispatch({ ...testEvent })
    await executeWriterAsync(w, {})

    expect(capturedBus).toBe(bus)
    expect(capturedBus!.identity).toBe('injected-bus')
  })

  it('returns same bus instance across multiple dispatches', async () => {
    const bus = new EventBus('stable-bus')
    const captured: EventBus[] = []

    function Child() {
      captured.push(useEventBus())
      return textWriter('ok')
    }

    function Layout() {
      return (
        <provider class="eventbus" value={bus}>
          <Child />
        </provider>
      )
    }

    const center = createReactorCenter()
    center.register(['request:http'], Layout)

    for (let i = 0; i < 3; i++) {
      const [w] = await center.dispatch({ ...testEvent })
      await executeWriterAsync(w, {})
    }

    expect(captured.length).toBe(3)
    expect(captured.every(b => b === bus)).toBe(true)
  })
})

// ─── useServiceHost ─────────────────────────────────────────────────────────

describe('useServiceHost', () => {
  it('registers service on the bus', async () => {
    const bus = new EventBus('svc-test')
    let hostResult: any = null

    function HostComponent() {
      hostResult = useServiceHost<IUserService>(userDesc, {
        getUser(id: number) { return { id, name: `user-${id}` } },
        addUser(name: string) { return { id: 1, name } },
      })
      return textWriter('host')
    }

    function Layout() {
      return (
        <provider class="eventbus" value={bus}>
          <HostComponent />
        </provider>
      )
    }

    const center = createReactorCenter()
    center.register(['request:http'], Layout)
    const [w] = await center.dispatch({ ...testEvent })
    await executeWriterAsync(w, {})

    expect(hostResult).not.toBeNull()
    expect(hostResult.unregister).toBeTypeOf('function')
    expect(bus.listServices()).toContain('com.example.userService')
  })

  it('auto-unregisters on cleanup', async () => {
    const bus = new EventBus('cleanup-test')

    function HostComponent() {
      useServiceHost<IUserService>(userDesc, {
        getUser(id: number) { return { id, name: `user-${id}` } },
        addUser(name: string) { return { id: 1, name } },
      })
      return textWriter('host')
    }

    function Layout() {
      return (
        <provider class="eventbus" value={bus}>
          <HostComponent />
        </provider>
      )
    }

    const center = createReactorCenter()
    const instance = center.register(['request:http'], Layout)
    const [w] = await center.dispatch({ ...testEvent })
    await executeWriterAsync(w, {})

    expect(bus.listServices()).toContain('com.example.userService')

    center.unregister(instance)
    expect(bus.listServices()).not.toContain('com.example.userService')
  })

  it('can register multiple different services', async () => {
    const bus = new EventBus('multi-host')

    function UserHost() {
      useServiceHost<IUserService>(userDesc, {
        getUser(id: number) { return { id, name: `user-${id}` } },
        addUser(name: string) { return { id: 1, name } },
      })
      return textWriter('user-host')
    }

    function MathHost() {
      useServiceHost<IMathService>(mathDesc, {
        add(a: number, b: number) { return a + b },
        multiply(a: number, b: number) { return a * b },
      })
      return textWriter('math-host')
    }

    function Layout() {
      return (
        <provider class="eventbus" value={bus}>
          <UserHost />
          <MathHost />
        </provider>
      )
    }

    const center = createReactorCenter()
    center.register(['request:http'], Layout)
    const [w] = await center.dispatch({ ...testEvent })
    await executeWriterAsync(w, {})

    expect(bus.listServices()).toContain('com.example.userService')
    expect(bus.listServices()).toContain('com.example.mathService')
  })

  it('descriptor without version works', async () => {
    const bus = new EventBus('no-version')
    const descNoVer: ServiceDescriptor = { id: 'com.example.plainService' }

    function Host() {
      useServiceHost(descNoVer, {
        ping() { return 'pong' },
      })
      return textWriter('host')
    }

    function Layout() {
      return (
        <provider class="eventbus" value={bus}>
          <Host />
        </provider>
      )
    }

    const center = createReactorCenter()
    center.register(['request:http'], Layout)
    const [w] = await center.dispatch({ ...testEvent })
    await executeWriterAsync(w, {})

    expect(bus.listServices()).toContain('com.example.plainService')
  })
})

// ─── useService ─────────────────────────────────────────────────────────────

describe('useService', () => {
  it('returns typed proxy that routes RPC calls', async () => {
    const bus = new EventBus('rpc-test')
    let proxyRef: any = null

    function Combined() {
      useServiceHost<IUserService>(userDesc, {
        getUser(id: number) { return { id, name: `user-${id}` } },
        addUser(name: string) { return { id: 1, name } },
      })
      proxyRef = useService<IUserService>(userDesc)
      return textWriter('combined')
    }

    function Layout() {
      return (
        <provider class="eventbus" value={bus}>
          <Combined />
        </provider>
      )
    }

    const center = createReactorCenter()
    center.register(['request:http'], Layout)
    const [w] = await center.dispatch({ ...testEvent })
    await executeWriterAsync(w, {})

    expect(proxyRef).toBeDefined()
    expect(typeof proxyRef.getUser).toBe('function')
    expect(typeof proxyRef.addUser).toBe('function')

    const user = await proxyRef.getUser(42)
    expect(user).toEqual({ id: 42, name: 'user-42' })

    const added = await proxyRef.addUser('Charlie')
    expect(added).toEqual({ id: 1, name: 'Charlie' })
  })

  it('proxy handles async methods', async () => {
    const bus = new EventBus('async-test')
    let proxyRef: any = null

    function Combined() {
      useServiceHost<IAsyncService>(asyncDesc, {
        fetchData(key: string) { return Promise.resolve(`data:${key}`) },
      })
      proxyRef = useService<IAsyncService>(asyncDesc)
      return textWriter('combined')
    }

    function Layout() {
      return (
        <provider class="eventbus" value={bus}>
          <Combined />
        </provider>
      )
    }

    const center = createReactorCenter()
    center.register(['request:http'], Layout)
    const [w] = await center.dispatch({ ...testEvent })
    await executeWriterAsync(w, {})

    const result = await proxyRef.fetchData('abc')
    expect(result).toBe('data:abc')
  })

  it('proxy throws RpcError for unknown method on existing service', async () => {
    const bus = new EventBus('missing-method')
    let proxyRef: any = null

    function Combined() {
      useServiceHost<IUserService>(userDesc, {
        getUser(id: number) { return { id, name: `user-${id}` } },
        addUser(name: string) { return { id: 1, name } },
      })
      proxyRef = useService<IUserService>(userDesc)
      return textWriter('combined')
    }

    function Layout() {
      return (
        <provider class="eventbus" value={bus}>
          <Combined />
        </provider>
      )
    }

    const center = createReactorCenter()
    center.register(['request:http'], Layout)
    const [w] = await center.dispatch({ ...testEvent })
    await executeWriterAsync(w, {})

    await expect(proxyRef.nonExistentMethod()).rejects.toMatchObject({
      code: 'RPC_ERROR',
    })
  })

  it('proxy throws RpcError for unknown service', async () => {
    const bus = new EventBus('unknown-svc')
    let proxyRef: any = null

    function Client() {
      proxyRef = useService({ id: 'com.example.nonExistent' })
      return textWriter('client')
    }

    function Layout() {
      return (
        <provider class="eventbus" value={bus}>
          <Client />
        </provider>
      )
    }

    const center = createReactorCenter()
    center.register(['request:http'], Layout)
    const [w] = await center.dispatch({ ...testEvent })
    await executeWriterAsync(w, {})

    await expect(proxyRef.anyMethod()).rejects.toMatchObject({
      code: 'RPC_ERROR',
    })
  })

  it('can call two different services from one component', async () => {
    const bus = new EventBus('multi-call')
    let userProxy: any = null
    let mathProxy: any = null

    function AllInOne() {
      useServiceHost<IUserService>(userDesc, {
        getUser(id: number) { return { id, name: `user-${id}` } },
        addUser(name: string) { return { id: 1, name } },
      })
      useServiceHost<IMathService>(mathDesc, {
        add(a: number, b: number) { return a + b },
        multiply(a: number, b: number) { return a * b },
      })
      userProxy = useService<IUserService>(userDesc)
      mathProxy = useService<IMathService>(mathDesc)
      return textWriter('all')
    }

    function Layout() {
      return (
        <provider class="eventbus" value={bus}>
          <AllInOne />
        </provider>
      )
    }

    const center = createReactorCenter()
    center.register(['request:http'], Layout)
    const [w] = await center.dispatch({ ...testEvent })
    await executeWriterAsync(w, {})

    const user = await userProxy.getUser(5)
    expect(user).toEqual({ id: 5, name: 'user-5' })

    const sum = await mathProxy.add(10, 20)
    expect(sum).toBe(30)

    const product = await mathProxy.multiply(3, 7)
    expect(product).toBe(21)
  })
})

// ─── EventBus standalone ───────────────────────────────────────────────────

describe('EventBus standalone', () => {
  it('emit delivers to subscribers via globMatch', () => {
    const bus = new EventBus('standalone')
    const received: string[] = []
    bus.on('app.*.ready', (frame) => received.push(frame.topic))
    bus.emit('app.window.ready', 'notify', '{"ok":true}')
    expect(received).toEqual(['app.window.ready'])
  })

  it('off removes subscription', () => {
    const bus = new EventBus('standalone')
    const received: string[] = []
    const subId = bus.on('test.off', (frame) => received.push(frame.topic))
    bus.emit('test.off')
    expect(received.length).toBe(1)
    bus.off(subId)
    bus.emit('test.off')
    expect(received.length).toBe(1)
  })

  it('ingest delivers inbound frames', () => {
    const bus = new EventBus('standalone')
    const received: string[] = []
    bus.on('test.ingest', (frame) => received.push(frame.kind))
    bus.ingest('test.ingest', 'notify', '{"data":1}')
    expect(received).toEqual(['notify'])
  })

  it('rpcCall invokes registered service', async () => {
    const bus = new EventBus('rpc-standalone')
    bus.registerService('math', new Map<string, (...args: unknown[]) => unknown>([
      ['add', (a, b) => (a as number) + (b as number)],
    ]))
    const result = await bus.rpcCall('math', 'add', [3, 4])
    expect(result).toBe(7)
  })

  it('rpcCall throws for unknown service', async () => {
    const bus = new EventBus('rpc-standalone')
    await expect(bus.rpcCall('nope', 'method', [])).rejects.toMatchObject({
      code: 'RPC_ERROR',
    })
  })

  it('registerService / unregisterService / listServices', () => {
    const bus = new EventBus('svc-registry')
    expect(bus.listServices()).toEqual([])
    bus.registerService('svc1', new Map())
    bus.registerService('svc2', new Map())
    expect(bus.listServices()).toEqual(['svc1', 'svc2'])
    bus.unregisterService('svc1')
    expect(bus.listServices()).toEqual(['svc2'])
  })

  it('pub/sub with custom protocols via useEventBus', async () => {
    const bus = new EventBus('pubsub-test')
    const received: Array<{ topic: string; kind: string }> = []

    function Subscriber() {
      const b = useEventBus()
      b.on('chat.*.message', (frame) => received.push({ topic: frame.topic, kind: frame.kind }))
      return textWriter('sub')
    }

    function Publisher() {
      const b = useEventBus()
      b.emit('chat.room1.message', 'notify', '{"text":"hello"}')
      return textWriter('pub')
    }

    function Layout() {
      return (
        <provider class="eventbus" value={bus}>
          <Subscriber />
          <Publisher />
        </provider>
      )
    }

    const center = createReactorCenter()
    center.register(['request:http'], Layout)
    const [w] = await center.dispatch({ ...testEvent })
    await executeWriterAsync(w, {})

    expect(received.length).toBeGreaterThan(0)
    expect(received[0].topic).toBe('chat.room1.message')
    expect(received[0].kind).toBe('notify')
  })

  it('glob wildcard > matches all remaining layers', () => {
    const bus = new EventBus('glob-test')
    const received: string[] = []
    bus.on('app.>', (frame) => received.push(frame.topic))
    bus.emit('app.a', 'notify')
    bus.emit('app.a.b', 'notify')
    bus.emit('app.a.b.c', 'notify')
    expect(received).toEqual(['app.a', 'app.a.b', 'app.a.b.c'])
  })

  it('multiple subscribers receive same event', () => {
    const bus = new EventBus('multi-sub')
    const r1: string[] = []
    const r2: string[] = []
    bus.on('test.multi', (frame) => r1.push(frame.topic))
    bus.on('test.multi', (frame) => r2.push(frame.topic))
    bus.emit('test.multi', 'notify')
    expect(r1).toEqual(['test.multi'])
    expect(r2).toEqual(['test.multi'])
  })

  it('emit with from/target/callId fields', () => {
    const bus = new EventBus('fields-test')
    let captured: any = null
    bus.on('test.fields', (frame) => { captured = frame })
    bus.emit('test.fields', 'notify', '{"x":1}', 'sender1', 'target1', 42, true)
    expect(captured.from).toBe('sender1')
    expect(captured.target).toBe('target1')
    expect(captured.callId).toBe(42)
    expect(captured.broadcast).toBe(true)
  })

  it('ingest defaults from to empty string', () => {
    const bus = new EventBus('ingest-from')
    let captured: any = null
    bus.on('test.ingest', (frame) => { captured = frame })
    bus.ingest('test.ingest', 'notify', '{}')
    expect(captured.from).toBe('')
  })

  it('emit defaults from to bus identity', () => {
    const bus = new EventBus('emit-from')
    let captured: any = null
    bus.on('test.emit', (frame) => { captured = frame })
    bus.emit('test.emit', 'notify', '{}')
    expect(captured.from).toBe('emit-from')
  })
})

// ─── Codec (re-exported from eventbus-native) ──────────────────────────────

describe('codec (eventbus-native re-exports)', () => {
  it('encodeFrame → decodeFrame round-trip', () => {
    const buf = encodeFrame('test.topic', 'notify', 'me', null, null, null, '{"ok":true}')
    expect(buf).not.toBeNull()
    const frame = decodeFrame(buf!)
    expect(frame).not.toBeNull()
    expect(frame!.topic).toBe('test.topic')
    expect(frame!.kind).toBe('notify')
    expect(frame!.from).toBe('me')
    expect(frame!.payload).toBe('{"ok":true}')
  })

  it('decodeAuto detects 0xEB binary', () => {
    const buf = encodeFrame('auto.test', 'notify', 'x')
    const frame = decodeAuto(buf!)
    expect(frame).not.toBeNull()
    expect(frame!.topic).toBe('auto.test')
  })

  it('globMatch patterns', () => {
    expect(globMatch('app.user.login', 'app.user.login')).toBe(true)
    expect(globMatch('app.*.login', 'app.user.login')).toBe(true)
    expect(globMatch('app.>', 'app.user.login')).toBe(true)
    expect(globMatch('app.*.login', 'app.user.logout')).toBe(false)
    expect(globMatch('app.>', 'other.topic')).toBe(false)
  })

  it('makeRpcReqFrame → decode round-trip', () => {
    const buf = makeRpcReqFrame('com.example.svc', 'method', '[1,2]', 7)
    expect(buf).not.toBeNull()
    const frame = decodeFrame(buf!)
    expect(frame!.topic).toBe('system.rpc')
    expect(frame!.kind).toBe('rpc.req')
    expect(frame!.callId).toBe(7)
  })

  it('makeRpcResFrame → decode round-trip', () => {
    const buf = makeRpcResFrame(7, true, '{"result":42}')
    expect(buf).not.toBeNull()
    const frame = decodeFrame(buf!)
    expect(frame!.kind).toBe('rpc.res')
    expect(frame!.callId).toBe(7)
  })
})
