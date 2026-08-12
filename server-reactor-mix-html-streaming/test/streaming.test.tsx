/**
 * server-reactor-mix-html-streaming tests.
 *
 * Tests for useClientFunction, useServerCallableClientFunction,
 * useClientFunctionConnection (browser-side JS serialization + reverse call
 * channel), and TreeArray/TreeBuilder (O(log N) reactive patching).
 *
 * Core primitives (ClientFunction, client(), sidecar registry, etc.) are
 * imported from 'server-reactor'; the hook layer + TreeArray come from the
 * local package source.
 */

import { describe, it, expect } from 'vitest'
import {
  createReactorCenter,
  ClientFunction,
  getSidecarRegistry,
  client,
  serverCallableClient,
  executeWriterAsync,
} from 'server-reactor'
import { getClientFnScriptHtml } from 'server-reactor-light-client'
import {
  useClientFunction,
  useServerCallableClientFunction,
  useClientFunctionConnection,
  TreeArray,
  TreeBuilder,
} from '../src/index.js'

// ── useClientFunction / useServerCallableClientFunction / useClientFunctionConnection ──

describe('useClientFunction', () => {
  it('creates a ClientFunction via hook', async () => {
    const center = createReactorCenter('cf-hook-1')
    let cfResult: ClientFunction | null = null
    const Comp = () => {
      const handleClick = useClientFunction(() => alert('hook'))
      cfResult = handleClick
      return <button onClick={handleClick}>Hook</button>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(cfResult).toBeInstanceOf(ClientFunction)
    expect(cfResult!.__clientId).toBeDefined()
  })

  it('reuses same ID when deps unchanged across renders', async () => {
    const center = createReactorCenter('cf-hook-2')
    const ids: string[] = []
    const Comp = () => {
      const handleClick = useClientFunction(() => fetch(__deps.url), { url: '/api/data' })
      ids.push(handleClick.__clientId!)
      return <button onClick={handleClick}>Hook</button>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(ids.length).toBe(2)
    expect(ids[0]).toBe(ids[1]) // same ID reused
  })

  it('generates script with __deps rewritten', async () => {
    const center = createReactorCenter('cf-hook-3')
    const Comp = () => {
      const handleClick = useClientFunction(() => {
        fetch(__deps.url).then(r => r.text()).then(t => alert(t))
      }, { url: '/api/hello' })
      return <button onClick={handleClick}>Fetch</button>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const script = getClientFnScriptHtml('cf-hook-3')
    expect(script).not.toBeNull()
    const scriptResult = await executeWriterAsync(script)
    const scriptHtml = (scriptResult as any).html ?? scriptResult
    // __deps.url should be rewritten to cf_N_deps.url
    expect(scriptHtml).toContain('cf_0_deps')
    expect(scriptHtml).toContain('/api/hello')
    expect(scriptHtml).not.toContain('__deps.')
  })

  it('returns null script when no client functions registered', () => {
    const result = getClientFnScriptHtml('cf-nonexistent')
    expect(result).toBeNull()
  })

  it('only allows explicitly server-callable client functions into the reverse call channel', async () => {
    const registry = getSidecarRegistry('cf-server-callable-only')
    const localOnly = registry.registerClientFn('{return 1}', '{}')
    const serverCallable = registry.registerClientFn('{return 2}', '{}', false, { serverCallable: true })

    expect(registry.isClientFnServerCallable(localOnly)).toBe(false)
    expect(registry.isClientFnServerCallable(serverCallable)).toBe(true)
    expect(() => registry.mountClientFunction({ componentId: 'grid:cell', clientFnId: localOnly }))
      .toThrow('Client function is not declared server-callable')

    const connection = registry.mountClientFunction({
      componentId: 'grid:cell',
      clientFnId: serverCallable,
      invoke: request => ({ ok: true, clientFnId: request.clientFnId }),
    })
    await expect(registry.callClientFunction(connection.id, { value: 1 }))
      .resolves.toEqual({ ok: true, clientFnId: serverCallable })
  })

  it('serverCallableClient opts a browser function into reverse calls without changing normal client()', () => {
    const localOnly = client(() => alert('local'))
    const callable = serverCallableClient(() => alert('callable'))

    expect(localOnly.__serverCallable).toBe(false)
    expect(callable.__serverCallable).toBe(true)
  })

  it('mounts a component client function connection for server-to-client calls and releases it on unmount', async () => {
    const center = createReactorCenter('cf-mounted-call')
    const registry = getSidecarRegistry('cf-mounted-call')
    const requests: any[] = []
    const connections: any[] = []

    const Comp = () => {
      const notifyClient = useServerCallableClientFunction((payload: any) => payload)
      const connection = useClientFunctionConnection('orders-grid:toolbar', notifyClient, {
        channel: 'ws-fallback',
        invoke: async (request) => {
          requests.push(request)
          return {
            ok: true,
            componentId: request.componentId,
            clientFnId: request.clientFnId,
            args: request.args,
          }
        },
      })
      connections.push(connection)
      return <button onClick={notifyClient}>Notify</button>
    }

    const instance = center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(registry.clientFunctionConnectionSize).toBe(1)
    expect(registry.listClientFunctionConnections('orders-grid:toolbar')).toHaveLength(1)

    await expect(registry.callClientFunctionByComponent('orders-grid:toolbar', { rowId: 'o-1' }))
      .resolves.toMatchObject({
        ok: true,
        componentId: 'orders-grid:toolbar',
        clientFnId: 'cf_0',
        args: { rowId: 'o-1' },
      })
    expect(requests[0]).toMatchObject({
      centerId: 'cf-mounted-call',
      connectionId: connections[0].id,
      componentId: 'orders-grid:toolbar',
      clientFnId: 'cf_0',
      channel: 'ws-fallback',
      args: { rowId: 'o-1' },
    })

    center.unregister(instance)

    expect(registry.clientFunctionConnectionSize).toBe(0)
    expect(connections[0].connected).toBe(false)
    await expect(registry.callClientFunction(connections[0].id, { rowId: 'o-2' }))
      .rejects.toThrow('Client function connection is not mounted')
    await expect(registry.callClientFunctionByComponent('orders-grid:toolbar', { rowId: 'o-3' }))
      .rejects.toThrow('No mounted client function connection')
  })
})

// ── TreeArray & TreeBuilder ──

// ── TreeArray & TreeBuilder ────────────────────────────────────────────

describe('TreeArray', () => {
  it('tracks dirty per leaf group', () => {
    const arr = new TreeArray([1, 2, 3, 4, 5, 6, 7, 8], { leafSize: 4 })
    expect(arr.length).toBe(8)
    expect(arr.get(0)).toBe(1)
    // Initially all dirty
    expect(arr.leafDirty.every(d => d)).toBe(true)
    arr.clearDirty()
    expect(arr.leafDirty.every(d => d)).toBe(false)
    // Set marks leaf 0 dirty
    arr.set(2, 99)
    expect(arr.leafDirty[0]).toBe(true)
    expect(arr.leafDirty[1]).toBe(false)
    expect(arr.get(2)).toBe(99)
  })

  it('push/pop/swap/move', () => {
    const arr = new TreeArray([1, 2, 3], { leafSize: 2 })
    arr.clearDirty()
    arr.push(4)
    expect(arr.length).toBe(4)
    arr.pop()
    expect(arr.length).toBe(3)
    arr.swap(0, 2)
    // [1,2,3] → swap(0,2) → [3,2,1]
    expect(arr.get(0)).toBe(3)
    expect(arr.get(2)).toBe(1)
    arr.move(0, 1)
    // [3,2,1] → move(0,1) → [2,3,1]
    expect(arr.get(0)).toBe(2)
    expect(arr.get(1)).toBe(3)
  })

  it('markAllDirty', () => {
    const arr = new TreeArray([1, 2, 3, 4], { leafSize: 2 })
    arr.clearDirty()
    arr.markAllDirty()
    expect(arr.leafDirty.every(d => d)).toBe(true)
  })
})

describe('TreeBuilder', () => {
  it('renders items with buildFn', () => {
    const builder = new TreeBuilder(
      [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
      { leafSize: 32, build: (item, i) => <div>{item.name}</div> },
    )
    const result = builder.render()
    expect(result).toBeDefined()
  })

  it('only rebuilds dirty items', () => {
    const buildCounts: number[] = []
    const builder = new TreeBuilder(
      [{ v: 1 }, { v: 2 }, { v: 3 }, { v: 4 }],
      {
        leafSize: 2,
        build: (item, i) => { buildCounts.push(i); return <span>{item.v}</span> },
      },
    )
    // First render — all dirty
    builder.render()
    expect(buildCounts).toEqual([0, 1, 2, 3])
    buildCounts.length = 0
    // Second render — nothing dirty
    builder.render()
    expect(buildCounts).toEqual([])
    // Mutate item 2 — marks leaf 1 dirty
    builder.mutate(2)
    builder.render()
    // Only items 2,3 should be rebuilt (leaf 1)
    expect(buildCounts).toEqual([2, 3])
  })

  it('proxy tracks property writes', () => {
    const builder = new TreeBuilder(
      [{ score: 10 }, { score: 20 }],
      { leafSize: 32, build: (item) => <span>{item.score}</span> },
    )
    builder.render()
    builder.array.clearDirty()
    // Property write via proxy
    builder.proxy[0].score = 99
    expect(builder.get(0).score).toBe(99)
    // Leaf 0 should be dirty
    expect(builder.array.leafDirty[0]).toBe(true)
  })

  it('batch with Proxy draft', () => {
    const builder = new TreeBuilder(
      [{ score: 10 }, { score: 20 }, { score: 30 }],
      { leafSize: 32, build: (item) => <span>{item.score}</span> },
    )
    builder.render()
    builder.array.clearDirty()
    const changed = builder.batch(draft => {
      draft[0].score = 100
      draft[2].score = 300
    })
    expect(changed).toContain(0)
    expect(changed).toContain(2)
    expect(builder.get(0).score).toBe(100)
    expect(builder.get(2).score).toBe(300)
  })

  it('setBuildFn marks all dirty', () => {
    const builder = new TreeBuilder(
      [1, 2, 3],
      { leafSize: 32, build: (item) => <span>{item}</span> },
    )
    builder.render()
    builder.array.clearDirty()
    builder.setBuildFn((item) => <b>{item}</b>)
    expect(builder.array.leafDirty.every(d => d)).toBe(true)
  })
})

