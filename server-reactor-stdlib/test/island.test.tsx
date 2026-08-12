/**
 * Tests for Island + Partial Refresh — dynamic responders
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  createReactorCenter, executeWriterAsync, useValue, useState,
  useEventHandler, useQueryValue, useCookieValue, SidecarRegistry, getSidecarRegistry, extractEventHandlers, client, jsx, type ResponderEntry,
} from 'server-reactor'
import {
  Island, Partial, useIsland, island, Json, HtmlPage,
} from '../src/stdlib.js'
import {
  Router, Route, Switch, Layout, Slot, Link,
  useLocation, useParams, useNavigate,
} from '../src/router.js'
import { createHttpServer } from '../src/http-adapter.js'

const mkReq = (path: string, query: Record<string, string> = {}, method = 'GET') => ({
  type: 'request:http',
  timestamp: Date.now(),
  source: 'test',
  data: { method, url: path, path, query, headers: {}, params: {} },
})

// ── SidecarRegistry Responder Tests ────────────────────────────────────

describe('SidecarRegistry responder', () => {
  it('registerResponder returns entry with id and path', () => {
    const registry = new SidecarRegistry('test-r1')
    const entry = registry.registerResponder('/chart', {
      render: () => null as any,
      ttl: 0,
    })
    expect(entry.id).toMatch(/^i_\d+$/)
    expect(entry.path).toBe('/chart')
    expect(entry.ttl).toBe(0)
  })

  it('getResponder finds by id', () => {
    const registry = new SidecarRegistry('test-r2')
    const entry = registry.registerResponder('/grid', {
      render: () => null as any,
    })
    const found = registry.getResponder(entry.id)
    expect(found).toBe(entry)
  })

  it('getResponderByPath finds by path', () => {
    const registry = new SidecarRegistry('test-r3')
    const entry = registry.registerResponder('/dashboard/chart', {
      render: () => null as any,
    })
    const found = registry.getResponderByPath('/dashboard/chart')
    expect(found).toBe(entry)
  })

  it('unregisterResponder removes entry', () => {
    const registry = new SidecarRegistry('test-r4')
    const entry = registry.registerResponder('/temp', {
      render: () => null as any,
    })
    expect(registry.responderSize).toBe(1)
    expect(registry.unregisterResponder(entry.id)).toBe(true)
    expect(registry.responderSize).toBe(0)
    expect(registry.getResponder(entry.id)).toBeUndefined()
  })

  it('heartbeat updates lastAccess', () => {
    const registry = new SidecarRegistry('test-r5')
    const entry = registry.registerResponder('/ping', {
      render: () => null as any,
      ttl: 1000,
    })
    const before = entry.lastAccess
    // Wait a tiny bit
    const after = Date.now() + 1
    registry.heartbeat(entry.id)
    expect(entry.lastAccess).toBeGreaterThanOrEqual(before)
  })

  it('renderResponder calls render and updates heartbeat', () => {
    const registry = new SidecarRegistry('test-r6')
    let renderCount = 0
    const entry = registry.registerResponder('/counter', {
      render: () => { renderCount++; return null as any },
    })
    registry.renderResponder(entry.id)
    expect(renderCount).toBe(1)
  })

  it('TTL sweep removes expired responders', () => {
    vi.useFakeTimers()
    const registry = new SidecarRegistry('test-r7')
    const entry = registry.registerResponder('/expire', {
      render: () => null as any,
      ttl: 5000, // 5s
    })
    expect(registry.responderSize).toBe(1)

    // Advance past TTL
    vi.advanceTimersByTime(61_000) // 60s sweep interval + past 5s TTL
    expect(registry.responderSize).toBe(0)
    vi.useRealTimers()
  })

  it('TTL heartbeat resets expiry', () => {
    vi.useFakeTimers()
    const registry = new SidecarRegistry('test-r8')
    const entry = registry.registerResponder('/keepalive', {
      render: () => null as any,
      ttl: 10_000, // 10s
    })

    // At 4s, heartbeat resets TTL
    vi.advanceTimersByTime(4_000)
    registry.heartbeat(entry.id)

    // At 12s total, without heartbeat it would have expired (10s TTL from start)
    // But heartbeat at 4s means expiry is now at 14s
    vi.advanceTimersByTime(8_000) // total 12s
    // Sweep runs at 60s interval, so manually sweep
    ;(registry as any)._sweep()
    expect(registry.responderSize).toBe(1) // still alive

    vi.useRealTimers()
  })
})

// ── useIsland Hook Tests ───────────────────────────────────────────────

describe('useIsland hook', () => {
  it('registers an island and returns the path', async () => {
    const center = createReactorCenter('island-1')
    let capturedUrl = ''
    const Comp = () => {
      capturedUrl = useIsland('/my-island', {
        render: () => <div>island content</div>,
      })
      return <div>parent</div>
    }
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    await executeWriterAsync(w, {})
    expect(capturedUrl).toBe('/my-island')
  })

  it('island render function produces content', async () => {
    const center = createReactorCenter('island-2')
    const registry = getSidecarRegistry('island-2')
    let islandId = ''
    const Comp = () => {
      const url = useIsland('/chart', {
        render: () => <div>chart fragment</div>,
      })
      // Get the responder ID from the registry
      const entry = registry.getResponderByPath('/chart')
      if (entry) islandId = entry.id
      return <div>page with chart</div>
    }
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    await executeWriterAsync(w, {})

    // Now render the island independently
    expect(islandId).toBeTruthy()
    const islandWriter = registry.renderResponder(islandId!)
    const result = await executeWriterAsync(islandWriter, {})
    expect(result.html).toContain('chart fragment')
  })

  it('island shares useValue state with parent', async () => {
    const center = createReactorCenter('island-3')
    const registry = getSidecarRegistry('island-3')
    const Comp = () => {
      const count = useValue(42)
      const url = useIsland('/counter', {
        render: () => <div>{`count=${count.value}`}</div>,
      })
      return <div>{`page count=${count.value}`}</div>
    }
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('page count=42')

    // Island should see the same state
    const entry = registry.getResponderByPath('/counter')
    expect(entry).toBeTruthy()
    const islandWriter = registry.renderResponder(entry!.id)
    const ir = await executeWriterAsync(islandWriter, {})
    expect(ir.html).toContain('count=42')
  })
})

// ── Island Component Tests ─────────────────────────────────────────────

describe('Island component', () => {
  it('renders children with data-island attribute', async () => {
    const center = createReactorCenter('island-comp-1')
    const Comp = () => (
      <HtmlPage title="Test">
        <Island path="/chart">
          <span>chart content</span>
        </Island>
      </HtmlPage>
    )
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('data-island="/chart"')
    expect(r.html).toContain('chart content')
  })

  it('island is independently renderable', async () => {
    const center = createReactorCenter('island-comp-2')
    const registry = getSidecarRegistry('island-comp-2')
    const Comp = () => (
      <div>
        <Island path="/widget">
          <span>widget</span>
        </Island>
      </div>
    )
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    await executeWriterAsync(w, {})

    const entry = registry.getResponderByPath('/widget')
    expect(entry).toBeTruthy()
    const iw = registry.renderResponder(entry!.id)
    const ir = await executeWriterAsync(iw, {})
    expect(ir.html).toContain('widget')
  })
})

// ── Partial Component Tests ─────────────────────────────────────────────

describe('Partial component', () => {
  it('renders children with data-partial attribute', async () => {
    const center = createReactorCenter('partial-1')
    const Comp = () => (
      <HtmlPage title="Test">
        <Partial path="/grid">
          <table><tr><td>data</td></tr></table>
        </Partial>
      </HtmlPage>
    )
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('data-partial="/grid"')
    expect(r.html).toContain('<td>data</td>')
  })

  it('renders pathless partials with generated responder paths', async () => {
    const center = createReactorCenter('partial-auto-path')
    const registry = getSidecarRegistry('partial-auto-path')
    const Comp = () => (
      <div>
        <Partial><span>auto-a</span></Partial>
        <Partial><span>auto-b</span></Partial>
      </div>
    )
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})

    expect(r.html).toContain('data-partial="/__partial/partial-auto-path/0"')
    expect(r.html).toContain('data-partial="/__partial/partial-auto-path/1"')
    expect(registry.getResponderByPath('/__partial/partial-auto-path/0')).toBeTruthy()
    expect(registry.getResponderByPath('/__partial/partial-auto-path/1')).toBeTruthy()
  })

  it('partial is independently renderable', async () => {
    const center = createReactorCenter('partial-2')
    const registry = getSidecarRegistry('partial-2')
    const Comp = () => (
      <div>
        <h1>Dashboard</h1>
        <Partial path="/dashboard/table">
          <table><tr><td>row1</td></tr></table>
        </Partial>
      </div>
    )
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    const fullResult = await executeWriterAsync(w, {})
    expect(fullResult.html).toContain('Dashboard')
    expect(fullResult.html).toContain('row1')

    // Partial should only contain the table
    const entry = registry.getResponderByPath('/dashboard/table')
    expect(entry).toBeTruthy()
    const pw = registry.renderResponder(entry!.id)
    const pr = await executeWriterAsync(pw, {})
    expect(pr.html).toContain('row1')
  })

  it('partial with useValue shares state', async () => {
    const center = createReactorCenter('partial-3')
    const registry = getSidecarRegistry('partial-3')
    const Comp = () => {
      const grid = useValue(() => ({ rows: 500, viewCount: 0 }))
      grid.value.viewCount++
      return (
        <div>
          <h1>Grid Page</h1>
          <Partial path="/grid/table">
            <div>{`rows=${grid.value.rows} views=${grid.value.viewCount}`}</div>
          </Partial>
        </div>
      )
    }
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('rows=500')

    // Partial sees same state
    const entry = registry.getResponderByPath('/grid/table')
    const pw = registry.renderResponder(entry!.id)
    const pr = await executeWriterAsync(pw, {})
    expect(pr.html).toContain('rows=500')
  })
})

// ── Multiple Islands + Partials ────────────────────────────────────────

describe('multiple islands and partials', () => {
  it('multiple islands in same page', async () => {
    const center = createReactorCenter('multi-1')
    const registry = getSidecarRegistry('multi-1')
    const Comp = () => (
      <div>
        <Island path="/chart1"><span>chart1</span></Island>
        <Island path="/chart2"><span>chart2</span></Island>
        <Island path="/chart3"><span>chart3</span></Island>
      </div>
    )
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('chart1')
    expect(r.html).toContain('chart2')
    expect(r.html).toContain('chart3')

    // Each island is independently accessible
    expect(registry.getResponderByPath('/chart1')).toBeTruthy()
    expect(registry.getResponderByPath('/chart2')).toBeTruthy()
    expect(registry.getResponderByPath('/chart3')).toBeTruthy()
    expect(registry.responderSize).toBe(3)
  })

  it('nested partials', async () => {
    const center = createReactorCenter('multi-2')
    const Comp = () => (
      <div>
        <Partial path="/outer">
          <div>outer</div>
          <Partial path="/inner">
            <span>inner</span>
          </Partial>
        </Partial>
      </div>
    )
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('outer')
    expect(r.html).toContain('inner')
    expect(r.html).toContain('data-partial="/outer"')
    expect(r.html).toContain('data-partial="/inner"')
  })

  it('island with ttl auto-expires', async () => {
    vi.useFakeTimers()
    const center = createReactorCenter('multi-3')
    const registry = getSidecarRegistry('multi-3')
    const Comp = () => (
      <div>
        <Island path="/temp-island" ttl={5000}>
          <span>temporary</span>
        </Island>
      </div>
    )
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    await executeWriterAsync(w, {})
    expect(registry.responderSize).toBe(1)

    // Advance past TTL
    vi.advanceTimersByTime(61_000)
    expect(registry.responderSize).toBe(0)
    vi.useRealTimers()
  })
})

// ── Enhanced __rc Runtime ─────────────────────────────────────────────
// NOTE: The runtime JS content test lives in server-reactor-light-client
// (test/runtime.test.ts) because the browser runtime code now belongs to
// the light-client layer. stdlib is core-only and must not depend on
// light-client.

describe('enhanced __rc runtime', () => {
  it('island patch mode is recorded on the responder', async () => {
    const center = createReactorCenter('runtime-patch-mode')
    const registry = getSidecarRegistry('runtime-patch-mode')
    const Comp = () => <Island path="/patch-target" patch><span>patch</span></Island>
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    await executeWriterAsync(w, {})
    expect(registry.getResponderByPath('/patch-target')?.mode).toBe('patch')
  })

  it('partial replace mode is recorded on the responder', async () => {
    const center = createReactorCenter('runtime-replace-mode')
    const registry = getSidecarRegistry('runtime-replace-mode')
    const Comp = () => <Partial path="/replace-target" replace><span>replace</span></Partial>
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    await executeWriterAsync(w, {})
    expect(registry.getResponderByPath('/replace-target')?.mode).toBe('replace')
  })

  it('custom island merge and replace client functions are recorded on the responder', async () => {
    const center = createReactorCenter('runtime-custom-merge')
    const registry = getSidecarRegistry('runtime-custom-merge')
    const merge = client((el: Element, html: string) => { el.innerHTML = html }, {})
    const replace = client((el: Element, html: string) => { el.innerHTML = html }, {})
    const Comp = () => (
      <Island path="/custom-merge" patch onmerge={merge} onreplace={replace}>
        <span>custom</span>
      </Island>
    )
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    await executeWriterAsync(w, {})
    const entry = registry.getResponderByPath('/custom-merge')
    expect(entry?.mode).toBe('patch')
    expect(entry?.mergeId).toMatch(/^cf_/)
    expect(entry?.replaceId).toMatch(/^cf_/)
  })

  it('custom merge is registered when a responder already exists for the path', async () => {
    const center = createReactorCenter('runtime-existing-custom-merge')
    const registry = getSidecarRegistry('runtime-existing-custom-merge')
    let custom = false
    const merge = client((el: Element, html: string) => { el.innerHTML = html }, {})
    const Comp = () => custom
      ? <Island path="/same-path" patch onmerge={merge}><span>custom</span></Island>
      : <Island path="/same-path"><span>plain</span></Island>
    center.register(['request:http'], Comp)

    const [plain] = await center.dispatch(mkReq('/'))
    await executeWriterAsync(plain, {})
    expect(registry.getResponderByPath('/same-path')?.mergeId).toBeUndefined()

    custom = true
    const [patched] = await center.dispatch(mkReq('/'))
    await executeWriterAsync(patched, {})
    const entry = registry.getResponderByPath('/same-path')
    expect(entry?.mode).toBe('patch')
    expect(entry?.mergeId).toMatch(/^cf_/)
  })

  it('updates an existing path responder render function on rerender', async () => {
    const center = createReactorCenter('runtime-existing-render-update')
    const registry = getSidecarRegistry('runtime-existing-render-update')
    let label = 'first'
    const Comp = () => (
      <Partial path="/same-render">
        <span>{label}</span>
      </Partial>
    )
    center.register(['request:http'], Comp)

    const [first] = await center.dispatch(mkReq('/'))
    await executeWriterAsync(first, {})
    const firstEntry = registry.getResponderByPath('/same-render')
    expect(firstEntry).toBeTruthy()
    expect((await executeWriterAsync(firstEntry!.render(), {})).html).toContain('first')

    label = 'second'
    const [second] = await center.dispatch(mkReq('/'))
    await executeWriterAsync(second, {})
    const secondEntry = registry.getResponderByPath('/same-render')
    expect(secondEntry?.id).toBe(firstEntry?.id)
    expect((await executeWriterAsync(secondEntry!.render(), {})).html).toContain('second')
  })
})

// ── extractEventHandlers with partial ──────────────────────────────────

describe('extractEventHandlers with partial', () => {
  it('generates inline JS with partial URL', () => {
    const registry = new SidecarRegistry('extract-1')
    const { attrs } = extractEventHandlers(
      { onClick: () => {} },
      registry,
      '/__island/i_0'
    )
    expect(attrs.onclick).toContain("'/__island/i_0'")
    expect(attrs.onclick).toMatch(/__rc\('h_\d+',null,'\/__island\/i_0'\)/)
  })

  it('generates inline JS without partial URL (default)', () => {
    const registry = new SidecarRegistry('extract-2')
    const { attrs } = extractEventHandlers(
      { onClick: () => {} },
      registry,
    )
    expect(attrs.onclick).not.toContain('__island')
    expect(attrs.onclick).toMatch(/__rc\('h_\d+'\)/)
  })

  it('onChange with partial includes value and URL', () => {
    const registry = new SidecarRegistry('extract-3')
    const { attrs } = extractEventHandlers(
      { onChange: () => {} },
      registry,
      '/__island/i_1'
    )
    expect(attrs.onchange).toContain('this.value')
    expect(attrs.onchange).toContain("'/__island/i_1'")
  })
})

// ── HTTP Integration Tests ─────────────────────────────────────────────

describe('HTTP island and sidecar routes', () => {
  it('GET /__island/:id returns island HTML fragment', async () => {
    const center = createReactorCenter('http-island-1')
    const Comp = () => {
      const grid = useValue(() => ({ count: 42 }))
      return (
        <HtmlPage title="Test">
          <Island path="/counter">
            <span>{`count=${grid.value.count}`}</span>
          </Island>
        </HtmlPage>
      )
    }
    center.register(['request:http'], Comp)

    const { listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    // First, visit the page to register the island
    const pageRes = await fetch(`http://127.0.0.1:${port}/`)
    expect(pageRes.status).toBe(200)
    const pageHtml = await pageRes.text()
    expect(pageHtml).toContain('count=42')

    // Now get the island's responder ID from the registry
    const registry = getSidecarRegistry('http-island-1')
    const entry = registry.getResponderByPath('/counter')
    expect(entry).toBeTruthy()

    // Fetch the island directly
    const islandRes = await fetch(`http://127.0.0.1:${port}/__island/${entry!.id}`)
    expect(islandRes.status).toBe(200)
    const islandHtml = await islandRes.text()
    expect(islandHtml).toContain('count=42')

    await close()
  })

  it('GET registered island path returns the responder HTML fragment', async () => {
    const center = createReactorCenter('http-island-path')
    const Comp = () => (
      <HtmlPage title="Test">
        <Island path="/counter-fragment">
          <span>fragment-count=42</span>
        </Island>
      </HtmlPage>
    )
    center.register(['request:http'], Comp)

    const { listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const pageRes = await fetch(`http://127.0.0.1:${port}/`)
    expect(pageRes.status).toBe(200)

    const fragmentRes = await fetch(`http://127.0.0.1:${port}/counter-fragment`)
    expect(fragmentRes.status).toBe(200)
    const fragmentHtml = await fragmentRes.text()
    expect(fragmentHtml).toContain('fragment-count=42')
    expect(fragmentHtml).not.toContain('data-island="/counter-fragment"')

    await close()
  })

  it('GET /__island/:id renders event handlers with the responder partial path', async () => {
    const center = createReactorCenter('http-island-fragment-handler')
    const Comp = () => (
      <HtmlPage title="Test">
        <Island path="/interactive-island">
          <button onClick={() => {}}>Click</button>
        </Island>
      </HtmlPage>
    )
    center.register(['request:http'], Comp)

    const { listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const pageRes = await fetch(`http://127.0.0.1:${port}/`)
    expect(pageRes.status).toBe(200)
    const registry = getSidecarRegistry('http-island-fragment-handler')
    const entry = registry.getResponderByPath('/interactive-island')
    expect(entry).toBeTruthy()

    const fragmentRes = await fetch(`http://127.0.0.1:${port}/__island/${entry!.id}`)
    expect(fragmentRes.status).toBe(200)
    const fragmentHtml = await fragmentRes.text()
    expect(fragmentHtml).toContain('Click')
    expect(fragmentHtml).toContain("null,&#39;/interactive-island&#39;")

    await close()
  })

  it('page render scopes direct island event handlers to the island path', async () => {
    const center = createReactorCenter('http-island-page-handler')
    const Comp = () => (
      <HtmlPage title="Test">
        <Island path="/page-interactive-island">
          <button onClick={() => {}}>Click</button>
        </Island>
      </HtmlPage>
    )
    center.register(['request:http'], Comp)

    const { listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const pageRes = await fetch(`http://127.0.0.1:${port}/`)
    expect(pageRes.status).toBe(200)
    const pageHtml = await pageRes.text()
    expect(pageHtml).toContain('Click')
    expect(pageHtml).toContain("null,&#39;/page-interactive-island&#39;")

    await close()
  })

  it('prebuilt event elements are scoped when rendered inside an island', async () => {
    const center = createReactorCenter('http-island-prebuilt-handler')
    const prebuiltButton = jsx('button', { onClick: () => {}, children: 'Click' })
    const Comp = () => (
      <HtmlPage title="Test">
        <Island path="/prebuilt-interactive-island">
          {prebuiltButton}
        </Island>
      </HtmlPage>
    )
    center.register(['request:http'], Comp)

    const { listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const pageRes = await fetch(`http://127.0.0.1:${port}/`)
    expect(pageRes.status).toBe(200)
    const pageHtml = await pageRes.text()
    expect(pageHtml).toContain('Click')
    expect(pageHtml).toContain("null,&#39;/prebuilt-interactive-island&#39;")

    await close()
  })

  it('GET /__island/:id returns 404 for unknown island', async () => {
    const center = createReactorCenter('http-island-404')
    const Comp = () => <div>page</div>
    center.register(['request:http'], Comp)

    const { listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const res = await fetch(`http://127.0.0.1:${port}/__island/i_999`)
    expect(res.status).toBe(404)

    await close()
  })

  it('POST /__rc/:handlerId executes sidecar handler', async () => {
    const center = createReactorCenter('http-sidecar-1')
    let clickCount = 0
    const Comp = () => {
      const count = useValue(0)
      return (
        <HtmlPage title="Test">
          <button onClick={() => { count.value++; clickCount++ }}>Click</button>
          <span>{`count=${count.value}`}</span>
        </HtmlPage>
      )
    }
    center.register(['request:http'], Comp)

    const { listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    // Visit the page to register the sidecar handler
    const pageRes = await fetch(`http://127.0.0.1:${port}/`)
    expect(pageRes.status).toBe(200)

    // Get the handler ID from the registry
    const registry = getSidecarRegistry('http-sidecar-1')
    // Find the first handler
    const handlerId = 'h_0'
    expect(registry.has(handlerId)).toBe(true)

    // Call the sidecar handler
    const sidecarRes = await fetch(`http://127.0.0.1:${port}/__rc/${handlerId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(null),
    })
    expect(sidecarRes.status).toBe(200)
    const body = await sidecarRes.json()
    expect(body.ok).toBe(true)
    expect(clickCount).toBe(1)

    await close()
  })

  it('POST /__rc/:handlerId inside Partial returns repeatable partial HTML', async () => {
    const center = createReactorCenter('http-sidecar-partial-repeat')
    const CounterPanel = () => {
      const count = useValue(0)
      const increment = useEventHandler(() => {
        count.value++
      }, [])
      return (
        <div>
          <button onClick={increment}>Increment</button>
          <span>{`count=${count.value}`}</span>
        </div>
      )
    }
    const Comp = () => (
      <HtmlPage title="Test">
        <Partial path="/counter-panel">
          <CounterPanel />
        </Partial>
      </HtmlPage>
    )
    center.register(['request:http'], Comp)

    const { listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const pageRes = await fetch(`http://127.0.0.1:${port}/`)
    expect(pageRes.status).toBe(200)
    const pageHtml = await pageRes.text()
    expect(pageHtml).toContain('data-partial="/counter-panel"')
    expect(pageHtml).toContain("null,&#39;/counter-panel&#39;")

    const handlerId = pageHtml.match(/__rc\(&#39;(h_\d+)&#39;,null,&#39;\/counter-panel&#39;\)/)?.[1]
    expect(handlerId).toBeTruthy()

    const firstRefresh = await fetch(`http://127.0.0.1:${port}/__rc/${handlerId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(null),
    })
    expect(firstRefresh.status).toBe(200)
    const firstBody = await firstRefresh.json() as any
    expect(firstBody.__partial).toBe('/counter-panel')
    expect(firstBody.__html).toContain('count=1')
    expect(firstBody.__html).toContain("null,&#39;/counter-panel&#39;")

    const secondRefresh = await fetch(`http://127.0.0.1:${port}/__rc/${handlerId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(null),
    })
    expect(secondRefresh.status).toBe(200)
    const secondBody = await secondRefresh.json() as any
    expect(secondBody.__partial).toBe('/counter-panel')
    expect(secondBody.__html).toContain('count=2')
    expect(secondBody.__html).toContain("null,&#39;/counter-panel&#39;")

    await close()
  })

  it('POST /__rc/:handlerId can refresh a Partial from the runtime partial header', async () => {
    const center = createReactorCenter('http-sidecar-partial-header')
    const count = { value: 0 }
    const CounterSnapshot = () => <span>{`count=${count.value}`}</span>
    const Comp = () => (
      <HtmlPage title="Test">
        <button onClick={() => { count.value++ }}>Increment</button>
        <Partial path="/counter-header">
          <CounterSnapshot />
        </Partial>
      </HtmlPage>
    )
    center.register(['request:http'], Comp)

    const { listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const pageRes = await fetch(`http://127.0.0.1:${port}/`)
    expect(pageRes.status).toBe(200)
    const pageHtml = await pageRes.text()
    const handlerId = pageHtml.match(/__rc\(&#39;(h_\d+)&#39;\)/)?.[1]
    expect(handlerId).toBeTruthy()

    const refresh = await fetch(`http://127.0.0.1:${port}/__rc/${handlerId}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Reactor-Partial': '/counter-header',
      },
      body: JSON.stringify(null),
    })
    expect(refresh.status).toBe(200)
    const body = await refresh.json() as any
    expect(body.__partial).toBe('/counter-header')
    expect(body.__html).toContain('count=1')

    await close()
  })

  it('POST /__rc/:handlerId returns query patch and refreshes partial with updated query state', async () => {
    const center = createReactorCenter('http-sidecar-query-state')
    const Pager = () => {
      const [page, setPage] = useQueryValue('page', 1, { trigger: true })
      return (
        <div>
          <button onClick={() => setPage(prev => prev + 1)}>Next</button>
          <span>{`page=${page}`}</span>
        </div>
      )
    }
    const Comp = () => (
      <HtmlPage title="Test">
        <Partial path="/pager">
          <Pager />
        </Partial>
      </HtmlPage>
    )
    center.register(['request:http'], Comp)

    const { listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const pageRes = await fetch(`http://127.0.0.1:${port}/?page=2`)
    expect(pageRes.status).toBe(200)
    const pageHtml = await pageRes.text()
    expect(pageHtml).toContain('page=2')
    const handlerId = pageHtml.match(/__rc\(&#39;(h_\d+)&#39;,null,&#39;\/pager&#39;\)/)?.[1]
    expect(handlerId).toBeTruthy()

    const refresh = await fetch(`http://127.0.0.1:${port}/__rc/${handlerId}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Reactor-Partial': '/pager',
        'X-Reactor-Query': 'page=2',
      },
      body: JSON.stringify(null),
    })
    expect(refresh.status).toBe(200)
    const body = await refresh.json() as any
    expect(body.__partial).toBe('/pager')
    expect(body.__query).toEqual({ page: '3' })
    expect(body.__html).toContain('page=3')

    await close()
  })

  it('POST /__rc/:handlerId returns Set-Cookie from cookie state setters', async () => {
    const center = createReactorCenter('http-sidecar-cookie-state')
    const Preferences = () => {
      const [density, setDensity] = useCookieValue('density', 'compact', { trigger: true, sameSite: 'Lax', maxAge: 120 })
      return (
        <div>
          <button onClick={() => setDensity(density === 'compact' ? 'comfortable' : 'compact')}>Toggle</button>
          <span>{`density=${density}`}</span>
        </div>
      )
    }
    const Comp = () => (
      <HtmlPage title="Test">
        <Partial path="/preferences">
          <Preferences />
        </Partial>
      </HtmlPage>
    )
    center.register(['request:http'], Comp)

    const { listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const pageRes = await fetch(`http://127.0.0.1:${port}/`, {
      headers: { Cookie: 'density=compact' },
    })
    expect(pageRes.status).toBe(200)
    const pageHtml = await pageRes.text()
    expect(pageHtml).toContain('density=compact')
    const handlerId = pageHtml.match(/__rc\(&#39;(h_\d+)&#39;,null,&#39;\/preferences&#39;\)/)?.[1]
    expect(handlerId).toBeTruthy()

    const refresh = await fetch(`http://127.0.0.1:${port}/__rc/${handlerId}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Reactor-Partial': '/preferences',
        Cookie: 'density=compact',
      },
      body: JSON.stringify(null),
    })
    expect(refresh.status).toBe(200)
    expect(refresh.headers.get('set-cookie')).toContain('density=comfortable')
    expect(refresh.headers.get('set-cookie')).toContain('SameSite=Lax')
    const body = await refresh.json() as any
    expect(body.__partial).toBe('/preferences')
    expect(body.__html).toContain('density=comfortable')

    await close()
  })

  it('POST /__rc/:handlerId returns 404 for unknown handler', async () => {
    const center = createReactorCenter('http-sidecar-404')
    const Comp = () => <div>page</div>
    center.register(['request:http'], Comp)

    const { listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const res = await fetch(`http://127.0.0.1:${port}/__rc/h_999`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(null),
    })
    expect(res.status).toBe(404)

    await close()
  })
})

// ── Shadow DOM Tests ──────────────────────────────────────────────────

describe('Shadow DOM island', () => {
  it('Island with shadow renders declarative shadow DOM', async () => {
    const center = createReactorCenter('shadow-1')
    const Comp = () => (
      <Island path="/chart" shadow>
        <h2>Chart</h2>
        <p>Data here</p>
      </Island>
    )
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('shadowrootmode="open"')
    expect(r.html).toContain('<h2>Chart</h2>')
    expect(r.html).toContain('data-island="/chart"')
  })

  it('Partial with shadow renders declarative shadow DOM with data-partial', async () => {
    const center = createReactorCenter('shadow-2')
    const Comp = () => (
      <Partial path="/grid" shadow>
        <table><tr><td>data</td></tr></table>
      </Partial>
    )
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('shadowrootmode="open"')
    expect(r.html).toContain('data-partial="/grid"')
    expect(r.html).toContain('<td>data</td>')
  })

  it('Island without shadow renders plain div', async () => {
    const center = createReactorCenter('shadow-3')
    const Comp = () => (
      <Island path="/plain">
        <span>Hello</span>
      </Island>
    )
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).not.toContain('shadowrootmode')
    expect(r.html).toContain('data-island="/plain"')
    expect(r.html).toContain('<span>Hello</span>')
  })
})

// ── island() HOC Tests ────────────────────────────────────────────────

describe('island() HOC', () => {
  it('wraps component as island with auto partial refresh', async () => {
    const CounterIsland = island(() => {
      const count = useValue(() => 0)
      count.value++
      return <div>{`Count: ${count.value}`}</div>
    })

    const center = createReactorCenter('hoc-1')
    const registry = getSidecarRegistry('hoc-1')
    const Comp = () => (
      <div>
        <h1>Page</h1>
        <CounterIsland path="/counter" />
      </div>
    )
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('data-island="/counter"')
    expect(r.html).toContain('Count: 1')

    // Verify responder registered
    const entry = registry.getResponderByPath('/counter')
    expect(entry).toBeDefined()
  })

  it('island() with shadow prop', async () => {
    const WidgetIsland = island(() => {
      return <div className="widget">Widget content</div>
    })

    const center = createReactorCenter('hoc-2')
    const Comp = () => <WidgetIsland path="/widget" shadow />
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('shadowrootmode="open"')
    expect(r.html).toContain('Widget content')
  })

  it('island() passes through component props', async () => {
    const GreetingIsland = island(({ name }: { name: string }) => {
      return <span>{`Hello ${name}`}</span>
    })

    const center = createReactorCenter('hoc-3')
    const Comp = () => <GreetingIsland path="/greet" name="World" />
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('Hello World')
    expect(r.html).toContain('data-island="/greet"')
  })

  it('island.current.reload() returns an island-scoped refresh handler', async () => {
    const CounterIsland = island(() => {
      const count = useValue(() => 0)
      const reload = island.current.reload()
      return <button onClick={() => {
        count.value++
        reload()
      }}>{`Count: ${count.value}`}</button>
    })

    const center = createReactorCenter('hoc-current-reload')
    const registry = getSidecarRegistry('hoc-current-reload')
    const Comp = () => <CounterIsland path="/counter-current" />
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})

    expect(r.html).toContain('data-island="/counter-current"')
    expect(r.html).toContain('Count: 0')
    expect(r.html).toContain('__rc')

    const handlerId = r.html.match(/__rc\(&#39;(h_\d+)&#39;/)?.[1]
    expect(handlerId).toBeDefined()
    await registry.execute(handlerId!)
    const entry = registry.getResponderByPath('/counter-current')
    expect(entry).toBeDefined()
    const refreshed = registry.renderResponder(entry!.id)
    const refreshedHtml = await executeWriterAsync(refreshed, {})
    expect(refreshedHtml.html).toContain('Count: 1')
  })

  it('island() preserves display name', () => {
    const MyComp = () => <div>test</div>
    ;(MyComp as any).displayName = 'MyComp'
    const Wrapped = island(MyComp)
    expect((Wrapped as any).displayName).toBe('Island(MyComp)')
  })
})
