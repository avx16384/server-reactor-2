/**
 * Tests for server-reactor-stdlib
 * - Json, Template, File, HtmlPage, Dispatch, Route components
 * - useCacheState, useBodyParser, useMultipart hooks
 */

import { describe, it, expect, vi } from 'vitest'
import {
  createReactorCenter,
  useRequest,
  useState,
  useCache,
  setCacheProvider,
  executeWriterAsync,
  getSidecarRegistry,
  type CacheInterface,
} from 'server-reactor'
import {
  Json, Template, File, HtmlPage, Dispatch, Route,
  useCacheState, useBodyParser, useMultipart, useCSS, useCSSFile,
  CSSMappingProvider, useCSSClasses, type CSSMapping,
  useLocalStorageValue, useSessionStorageValue, useIndexedDBValue,
  useSystemState, useComplexState,
  ScriptVar,
  type MultipartField,
} from '../src/stdlib.js'

// ── Json Component ─────────────────────────────────────────────────────

describe('Json component', () => {
  it('returns raw JSON via stream (no HTML escaping)', async () => {
    const center = createReactorCenter('json-test')
    center.register(['request:http'], () => <Json data={{ ok: true, count: 5 }} />)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('{"ok":true,"count":5}')
    // No HTML escaping
    expect(result.html).not.toContain('&quot;')
  })

  it('handles nested objects', async () => {
    const center = createReactorCenter('json-test2')
    center.register(['request:http'], () => <Json data={{ nested: { a: 1 } }} />)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('{"nested":{"a":1}}')
  })

  it('supports pretty JSON when requested', async () => {
    const center = createReactorCenter('json-test-pretty')
    center.register(['request:http'], () => <Json data={{ ok: true, count: 5 }} pretty />)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('{\n  "ok": true,\n  "count": 5\n}')
  })
})

describe('ScriptVar component', () => {
  it('writes a safe global JSON value through a normal script tag', async () => {
    const result = await executeWriterAsync(<ScriptVar name="boot" value={{ text: '</script>', ok: true }} />)
    expect(result.html).toBe('<script>window["boot"]={"text":"\\u003c/script>","ok":true};</script>')
  })

  it('accepts jsonobj children as the assigned value', async () => {
    const result = await executeWriterAsync(
      <ScriptVar name="boot">
        <jsonobj>
          <jsonprop name="count" value={2} />
          <jsonprop name="label" value="ready" />
        </jsonobj>
      </ScriptVar>,
    )
    expect(result.html).toBe('<script>window["boot"]={"count":2,"label":"ready"};</script>')
  })

  it('can emit a JSON script block when no variable name is provided', async () => {
    const result = await executeWriterAsync(<ScriptVar value={{ ok: true }} />)
    expect(result.html).toBe('<script type="application/json" data-script-var>{"ok":true}</script>')
  })
})

describe('client value storage sugar', () => {
  it('reads localStorage, sessionStorage, and IndexedDB values through stdlib hooks', async () => {
    const registry = getSidecarRegistry('stdlib-client-values')
    let local = ''
    let session = ''
    let dbValue = ''

    function Comp() {
      local = useLocalStorageValue('theme', 'light')
      session = useSessionStorageValue('draft', 'none')
      dbValue = useIndexedDBValue('row-1', 'empty', { dbName: 'grid', storeName: 'cells' })
      return <div>{local}:{session}:{dbValue}</div>
    }

    const center = createReactorCenter('stdlib-client-values')
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: 's',
      data: {
        method: 'GET',
        url: '/',
        path: '/',
        query: {},
        headers: {
          'x-reactor-client-values': JSON.stringify({
            localStorage: { theme: 'dark' },
            sessionStorage: { draft: 'hello' },
            indexedDB: { 'grid:cells:row-1': 'cached' },
          }),
        },
        params: {},
      },
    })

    expect(local).toBe('dark')
    expect(session).toBe('hello')
    expect(dbValue).toBe('cached')
    const script = registry.getClientValueScript()
    expect(script).toContain('__rc_register_client_value_source("localStorage"')
    expect(script).toContain('__rc_register_client_value_source("sessionStorage"')
    expect(script).toContain('__rc_register_client_value_source("indexedDB"')
    expect(script).toContain('"meta":{"dbName":"grid","storeName":"cells"}')
  })

  it('queues trigger patches with storage source and storageKey mapping', async () => {
    const registry = getSidecarRegistry('stdlib-client-values-trigger')

    function Comp() {
      const [theme, setTheme] = useLocalStorageValue('theme', 'light', { trigger: true, storageKey: 'ui.theme' })
      const [draft, setDraft] = useSessionStorageValue('draft', 'none', { trigger: true, storageKey: 'editor.draft' })
      const [cell, setCell] = useIndexedDBValue('cell-a1', 'empty', { trigger: true, dbName: 'grid', storeName: 'cells', storageKey: 'grid.cells.a1' })
      return (
        <div>
          <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>theme={theme}</button>
          <button onClick={() => setDraft(null)}>draft={draft}</button>
          <button onClick={() => setCell('saved')}>cell={cell}</button>
        </div>
      )
    }

    const center = createReactorCenter('stdlib-client-values-trigger')
    center.register(['request:http'], Comp)
    const [writer] = await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: 's',
      data: {
        method: 'GET',
        url: '/',
        path: '/',
        query: {},
        headers: {
          'x-reactor-client-values': JSON.stringify({
            localStorage: { 'ui.theme': 'dark' },
            sessionStorage: { 'editor.draft': 'hello' },
            indexedDB: { 'grid.cells.a1': 'cached' },
          }),
        },
        params: {},
      },
    })
    const result = await executeWriterAsync(writer)

    expect(result.html).toContain('theme=dark')
    expect(result.html).toContain('draft=hello')
    expect(result.html).toContain('cell=cached')
    await registry.execute('h_0')
    expect(registry.consumeClientValuePatch()).toEqual({ localStorage: { 'ui.theme': 'light' } })
    await registry.execute('h_1')
    expect(registry.consumeClientValuePatch()).toEqual({ sessionStorage: { 'editor.draft': null } })
    await registry.execute('h_2')
    expect(registry.consumeClientValuePatch()).toEqual({ indexedDB: { 'grid.cells.a1': 'saved' } })

    const script = registry.getClientValueScript()
    expect(script).toContain('localStorage.getItem(k.storageKey)')
    expect(script).toContain('sessionStorage.getItem(k.storageKey)')
    expect(script).toContain('.get(k.storageKey)')
    expect(script).toContain('st.put(String(v),k.storageKey)')
    expect(script).toContain('"storageKey":"ui.theme"')
    expect(script).toContain('"storageKey":"editor.draft"')
    expect(script).toContain('"storageKey":"grid.cells.a1"')
  })
})

describe('useSystemState hook', () => {
  it('reads flow state from the current request without adding a core hook', async () => {
    let flow: any
    function Comp() {
      flow = useSystemState({ estimatedHourlyAccess: 12 }).flow
      return <Json data={{ ok: true }} />
    }

    const center = createReactorCenter('stdlib-system-state')
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: 's',
      data: {
        method: 'POST',
        url: '/state?tab=summary',
        path: '/state',
        query: { tab: 'summary' },
        headers: { 'x-reactor-flow-id': 'flow-1' },
        params: {},
      },
    })

    expect(flow).toEqual({
      id: 'flow-1',
      path: '/state',
      method: 'POST',
      transport: 'http',
    })
  })
})

describe('useComplexState hook', () => {
  it('returns a handle and keeps memory-tier data zero-copy', async () => {
    const payload = { user: 'alice', tags: ['hot'] }
    let readBack: any
    let afterSet: any
    let info: any
    let hasDirectValue = true

    function Comp() {
      const state = useComplexState('zero-copy-profile', payload, {
        level: 'memory',
        autoOptimize: false,
        estimatedHourlyAccess: 500,
      })
      readBack = state.get()
      afterSet = state.set(prev => prev)
      info = state.info()
      hasDirectValue = Object.prototype.hasOwnProperty.call(state, 'value')
      return <Json data={{ ok: true }} />
    }

    const center = createReactorCenter('stdlib-complex-zero-copy')
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(readBack).toBe(payload)
    expect(afterSet).toBe(payload)
    expect(hasDirectValue).toBe(false)
    expect(info.currentLevel).toBe('memory')
    expect(info.requestedLevel).toBe('memory')
    expect(info.autoOptimize).toBe(false)
  })

  it('uses fixed storage level when auto optimization is disabled', async () => {
    let info: any

    function Comp() {
      const state = useComplexState('fixed-cold-state', { ok: true }, {
        level: 'cold',
        autoOptimize: false,
        estimatedHourlyAccess: 1000,
      })
      state.get()
      info = state.info()
      return <Json data={{ ok: true }} />
    }

    const center = createReactorCenter('stdlib-complex-fixed')
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(info.currentLevel).toBe('cold')
    expect(info.requestedLevel).toBe('cold')
  })

  it('warms and cools auto level from estimated access', async () => {
    let hotInfo: any
    let coldInfo: any

    function Comp() {
      const hot = useComplexState('auto-hot-state', { n: 1 }, {
        level: 'auto',
        autoOptimize: true,
        estimatedHourlyAccess: 500,
      })
      const cold = useComplexState('auto-cold-state', { n: 2 }, {
        level: 'auto',
        autoOptimize: true,
        estimatedHourlyAccess: 0,
      })
      hotInfo = hot.info()
      coldInfo = cold.info()
      return <Json data={{ ok: true }} />
    }

    const center = createReactorCenter('stdlib-complex-auto')
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(hotInfo.currentLevel).toBe('memory')
    expect(coldInfo.currentLevel).toBe('cold')
  })
})

// ── Template Component ─────────────────────────────────────────────────

describe('Template component', () => {
  it('renders template placeholder comment', async () => {
    const center = createReactorCenter('tpl-test')
    center.register(['request:http'], () => <Template src="views/index.html" data={{ title: 'Hi' }} />)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})
    // <text> HTML-escapes content, so quotes become &quot;
    expect(result.html).toContain('template:views/index.html')
    expect(result.html).toContain('&quot;title&quot;')
  })
})

// ── HtmlPage Component ─────────────────────────────────────────────────

describe('HtmlPage component', () => {
  it('renders full HTML shell with title and children', async () => {
    const center = createReactorCenter('htmlpage-test')
    center.register(['request:http'], () => (
      <HtmlPage title="Test Page" lang="en">
        <h1>Hello</h1>
      </HtmlPage>
    ))
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toContain('<html lang="en">')
    expect(result.html).toContain('<title>Test Page</title>')
    expect(result.html).toContain('<h1>Hello</h1>')
    expect(result.html).toContain('<meta charset="utf-8" />')
  })
})

// ── useBodyParser Hook ─────────────────────────────────────────────────

describe('useBodyParser hook', () => {
  it('returns the request body', async () => {
    let captured: any
    function Comp() {
      captured = useBodyParser()
      return <Json data={{ ok: true }} />
    }
    const center = createReactorCenter('body-test')
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'POST', url: '/', path: '/', query: {}, headers: {}, params: {}, body: { name: 'Alice' } },
    })
    expect(captured).toEqual({ name: 'Alice' })
  })

  it('returns undefined when no body', async () => {
    let captured: any
    function Comp() {
      captured = useBodyParser()
      return <Json data={{ ok: true }} />
    }
    const center = createReactorCenter('body-test2')
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(captured).toBeUndefined()
  })
})

// ── useMultipart Hook ──────────────────────────────────────────────────

describe('useMultipart hook', () => {
  it('parses plain object multipart fields', async () => {
    let captured: any
    function Comp() {
      captured = useMultipart()
      return <Json data={{ ok: true }} />
    }
    const center = createReactorCenter('multipart-test')
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: {
        method: 'POST', url: '/', path: '/', query: {}, headers: {}, params: {},
        body: {
          username: { fieldname: 'username', value: 'alice', isFile: false },
          avatar: { fieldname: 'avatar', filename: 'pic.png', mimetype: 'image/png', data: Buffer.from('png'), isFile: true },
        },
      },
    })
    expect(captured.values.username).toBe('alice')
    expect(captured.files.length).toBe(1)
    expect(captured.files[0].filename).toBe('pic.png')
    expect(captured.fields.username).toBeDefined()
    expect(captured.fields.avatar).toBeDefined()
  })

  it('parses Map-based multipart fields', async () => {
    let captured: any
    function Comp() {
      captured = useMultipart()
      return <Json data={{ ok: true }} />
    }
    const center = createReactorCenter('multipart-test2')
    center.register(['request:http'], Comp)
    const fieldsMap = new Map<string, any>()
    fieldsMap.set('email', { fieldname: 'email', value: 'test@test.com', isFile: false })
    fieldsMap.set('doc', { fieldname: 'doc', filename: 'doc.pdf', mimetype: 'application/pdf', data: Buffer.from('pdf'), isFile: true })
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: {
        method: 'POST', url: '/', path: '/', query: {}, headers: {}, params: {},
        body: { fields: fieldsMap },
      },
    })
    expect(captured.values.email).toBe('test@test.com')
    expect(captured.files.length).toBe(1)
    expect(captured.files[0].filename).toBe('doc.pdf')
  })

  it('handles empty body', async () => {
    let captured: any
    function Comp() {
      captured = useMultipart()
      return <Json data={{ ok: true }} />
    }
    const center = createReactorCenter('multipart-test3')
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(captured.fields).toEqual({})
    expect(captured.files).toEqual([])
    expect(captured.values).toEqual({})
  })
})

// ── useCacheState Hook ─────────────────────────────────────────────────

describe('useCacheState hook', () => {
  it('returns initial value and setter', async () => {
    // Set up a simple in-memory cache
    const store = new Map<string, string>()
    const memCache: CacheInterface = {
      get: async (k) => store.get(k),
      set: async (k, v, ttl?) => { store.set(k, v) },
      del: async (k) => { store.delete(k) },
      has: async (k) => store.has(k),
      getJson: async (k) => { const v = store.get(k); return v ? JSON.parse(v) : undefined },
      setJson: async (k, v, ttl?) => { store.set(k, JSON.stringify(v)) },
    }
    setCacheProvider(memCache)

    let value: any
    function Comp() {
      const [v, setV] = useCacheState('test-key', 42)
      value = v
      return <Json data={{ v }} />
    }
    const center = createReactorCenter('cache-state-test')
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(value).toBe(42)
  })
})

// ── useCSS Hook ────────────────────────────────────────────────────────

describe('useCSS hook', () => {
  it('scopes class names with unique prefix', async () => {
    let captured: any
    function Comp() {
      const { classes, style } = useCSS(`
        .btn { padding: 0.5rem; }
        .btn-primary { background: blue; }
      `)
      captured = { classes, style }
      return <div class={classes.btn}>{style}Click</div>
    }
    const center = createReactorCenter('css-test1')
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})

    // Classes should be scoped
    expect(captured.classes.btn).toMatch(/^c\d+-btn$/)
    expect(captured.classes['btn-primary']).toMatch(/^c\d+-btn-primary$/)

    // HTML should use scoped class
    expect(result.html).toContain(captured.classes.btn)

    // Style tag should contain scoped selectors
    expect(result.html).toContain(`.${captured.classes.btn}`)
    expect(result.html).toContain(`.${captured.classes['btn-primary']}`)
  })

  it('different components get different scopes', async () => {
    let classes1: any, classes2: any

    function Comp1() {
      const { classes, style } = useCSS(`.box { color: red; }`)
      classes1 = classes
      return <div class={classes.box}>{style}A</div>
    }
    function Comp2() {
      const { classes, style } = useCSS(`.box { color: blue; }`)
      classes2 = classes
      return <div class={classes.box}>{style}B</div>
    }

    const c1 = createReactorCenter('css-scope1')
    c1.register(['request:http'], Comp1)
    const [w1] = await c1.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const r1 = await executeWriterAsync(w1, {})

    const c2 = createReactorCenter('css-scope2')
    c2.register(['request:http'], Comp2)
    const [w2] = await c2.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const r2 = await executeWriterAsync(w2, {})

    // Same original class name, different scoped names
    expect(classes1.box).not.toBe(classes2.box)
    expect(r1.html).toContain(classes1.box)
    expect(r2.html).toContain(classes2.box)
  })

  it('handles pseudo-selectors like :hover', async () => {
    let captured: any
    function Comp() {
      const { classes, style } = useCSS(`.link { color: blue; } .link:hover { color: red; }`)
      captured = classes
      return <a class={classes.link}>{style}Link</a>
    }
    const center = createReactorCenter('css-hover')
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})

    expect(captured.link).toMatch(/^c\d+-link$/)
    expect(result.html).toContain(`.${captured.link}:hover`)
  })

  it('handles nested selectors (.parent .child)', async () => {
    let captured: any
    function Comp() {
      const { classes, style } = useCSS(`.card { border: 1px; } .card .title { font-weight: bold; }`)
      captured = classes
      return <div class={classes.card}>{style}<span class={classes.title}>Hi</span></div>
    }
    const center = createReactorCenter('css-nested')
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})

    expect(captured.card).toMatch(/^c\d+-card$/)
    expect(captured.title).toMatch(/^c\d+-title$/)
    expect(result.html).toContain(`.${captured.card} .${captured.title}`)
  })

  it('handles media queries', async () => {
    let captured: any
    function Comp() {
      const { classes, style } = useCSS(`.responsive { width: 100%; } @media (max-width: 600px) { .responsive { width: 50%; } }`)
      captured = classes
      return <div class={classes.responsive}>{style}Content</div>
    }
    const center = createReactorCenter('css-media')
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})

    expect(captured.responsive).toMatch(/^c\d+-responsive$/)
    expect(result.html).toContain(`.${captured.responsive}`)
    expect(result.html).toContain('@media')
  })

  it('returns empty classes for empty CSS', async () => {
    let captured: any
    function Comp() {
      const { classes, style } = useCSS('')
      captured = classes
      return <div>{style}Empty</div>
    }
    const center = createReactorCenter('css-empty')
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(Object.keys(captured)).toHaveLength(0)
  })

  it('same component same scope across renders', async () => {
    let classes1: any, classes2: any
    let renderCount = 0

    function Comp() {
      const { classes } = useCSS(`.item { margin: 1rem; }`)
      if (renderCount === 0) classes1 = classes
      else classes2 = classes
      renderCount++
      return <div class={classes.item}>Item</div>
    }

    const center = createReactorCenter('css-same')
    center.register(['request:http'], Comp)

    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(classes1.item).toBe(classes2.item)
  })

  it('global mode keeps class names as-is', async () => {
    let captured: any
    function Comp() {
      const { classes, style } = useCSS(`.global-alert { color: red; } .global-info { color: blue; }`, { global: true })
      captured = classes
      return <div>{style}<span class={classes['global-alert']}>Alert</span></div>
    }

    const center = createReactorCenter('css-global')
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})

    // Identity mapping — class names unchanged
    expect(captured['global-alert']).toBe('global-alert')
    expect(captured['global-info']).toBe('global-info')

    // HTML uses original class names
    expect(result.html).toContain('class="global-alert"')

    // Style tag contains original selectors
    expect(result.html).toContain('.global-alert')
    expect(result.html).toContain('.global-info')
  })

  it('global mode does not add scope prefix to CSS', async () => {
    function Comp() {
      const { classes, style } = useCSS(`.btn { padding: 1rem; }`, { global: true })
      return <div>{style}<button class={classes.btn}>OK</button></div>
    }

    const center = createReactorCenter('css-global-no-prefix')
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})

    // No cN- prefix in the output
    expect(result.html).not.toMatch(/c\d+-btn/)
    expect(result.html).toContain('.btn { padding: 1rem; }')
  })
})

// ── useCSSFile Hook ────────────────────────────────────────────────────

describe('useCSSFile hook', () => {
  it('loads CSS from file and scopes it', async () => {
    // Create a temp CSS file
    const fs = await import('node:fs/promises')
    const path = await import('node:path')
    const tmpDir = '/tmp/stdui-test-css'
    const cssFile = path.join(tmpDir, 'test.css')
    await fs.mkdir(tmpDir, { recursive: true })
    await fs.writeFile(cssFile, '.panel { background: #fff; } .panel-header { font-size: 1.2rem; }')

    let captured: any
    function Comp() {
      const { classes, style } = useCSSFile(cssFile)
      captured = classes
      return <div class={classes.panel}>{style}<div class={classes['panel-header']}>Header</div></div>
    }

    const center = createReactorCenter('css-file-test')
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})

    expect(captured.panel).toMatch(/^c\d+-panel$/)
    expect(captured['panel-header']).toMatch(/^c\d+-panel-header$/)
    expect(result.html).toContain(`.${captured.panel}`)
    expect(result.html).toContain(`.${captured['panel-header']}`)

    // Cleanup
    await fs.rm(tmpDir, { recursive: true })
  })

  it('handles missing file gracefully', async () => {
    let captured: any
    function Comp() {
      const { classes, style } = useCSSFile('/nonexistent/path/style.css')
      captured = classes
      return <div>{style}Content</div>
    }

    const center = createReactorCenter('css-file-missing')
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(Object.keys(captured)).toHaveLength(0)
  })
})

// ── CSSMappingProvider / scoped CSS ────────────────────────────────────

describe('CSSMappingProvider + scoped CSS', () => {
  it('useCSSClasses returns parent mapping', async () => {
    let capturedClasses: Record<string, string> | undefined

    function Parent() {
      const { classes, style, scopeId } = useCSS(`.btn { color: blue; } .panel { border: 1px; }`)
      return (
        <div>
          {style}
          <CSSMappingProvider mapping={{ scopeId, classes }}>
            <Child />
          </CSSMappingProvider>
        </div>
      )
    }

    function Child() {
      capturedClasses = useCSSClasses()
      return <span>child</span>
    }

    const center = createReactorCenter('css-mapping-basic')
    center.register(['request:http'], Parent)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    await executeWriterAsync(w, {})

    expect(capturedClasses).toBeDefined()
    expect(capturedClasses!['btn']).toMatch(/^c\d+-btn$/)
    expect(capturedClasses!['panel']).toMatch(/^c\d+-panel$/)
  })

  it('useCSS scoped mode inherits parent scope prefix', async () => {
    let childScopeId = ''
    let childClasses: Record<string, string> = {}

    function Parent() {
      const { classes, style, scopeId } = useCSS(`.btn { color: blue; }`)
      return (
        <div>
          {style}
          <CSSMappingProvider mapping={{ scopeId, classes }}>
            <Child />
          </CSSMappingProvider>
        </div>
      )
    }

    function Child() {
      const { classes, style, scopeId } = useCSS(`.label { font-size: 12px; }`, { scoped: true })
      childScopeId = scopeId
      childClasses = classes
      return <div>{style}<span class={classes.label}>child</span></div>
    }

    const center = createReactorCenter('css-scoped-inherit')
    center.register(['request:http'], Parent)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    await executeWriterAsync(w, {})

    // Child should inherit parent's scope prefix
    expect(childScopeId).toMatch(/^c\d+$/)
    expect(childClasses['label']).toBe(`${childScopeId}-label`)
  })

  it('useCSS scoped mode falls back to random when no provider', async () => {
    let scopeId = ''

    function Comp() {
      const { classes, style, scopeId: sid } = useCSS(`.item { margin: 4px; }`, { scoped: true })
      scopeId = sid
      return <div>{style}test</div>
    }

    const center = createReactorCenter('css-scoped-noprovider')
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(scopeId).toMatch(/^c\d+$/)
  })

  it('useCSSClasses returns undefined without provider', async () => {
    let result: Record<string, string> | undefined = 'not-undefined' as any

    function Comp() {
      result = useCSSClasses()
      return <span>test</span>
    }

    const center = createReactorCenter('css-classes-noprovider')
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(result).toBeUndefined()
  })

  it('CSSMappingProvider with custom mapping object', async () => {
    let capturedClasses: Record<string, string> | undefined

    const customMapping: CSSMapping = {
      scopeId: 'myapp',
      classes: { btn: 'myapp-btn', panel: 'myapp-panel' },
    }

    function Comp() {
      capturedClasses = useCSSClasses()
      return <span>test</span>
    }

    function Page() {
      return (
        <CSSMappingProvider mapping={customMapping}>
          <Comp />
        </CSSMappingProvider>
      )
    }

    const center = createReactorCenter('css-mapping-custom')
    center.register(['request:http'], Page)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    await executeWriterAsync(w, {})

    expect(capturedClasses).toEqual({ btn: 'myapp-btn', panel: 'myapp-panel' })
  })

  it('useCSS returns scopeId', async () => {
    let scopeId = ''

    function Comp() {
      const { classes, style, scopeId: sid } = useCSS(`.box { padding: 8px; }`)
      scopeId = sid
      return <div>{style}test</div>
    }

    const center = createReactorCenter('css-scopeid')
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(scopeId).toMatch(/^c\d+$/)
  })
})
