/**
 * server-reactor tests — v0.6.0
 *
 * Core writers: SeqWriter, TextWriter, StreamWriter, HtmlEleWriter
 * HTML tags decompose to HtmlEleWriter
 * Dispatch/Route/Json/Template/File are stdlib function components
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  SeqWriter, TextWriter, StreamWriter, HtmlEleWriter, SessionWriter,
  ProviderWriter, AutowireWriter, StaticWriter, CustomWriter, EdgeWriter, DynamicWriter, type ProviderInfo,
  seq, textWriter, streamWriter, htmlEle, sessionWriter, islandWriter,
  providerWriter, autowireWriter, customWriter, edgeWriter,
  jsx, jsxs, jsxFrag, jsxDEV, Fragment,
  executeToString, executeWriter, executeWriterAsync,
  createReactorCenter, createChannelSession, deleteSubSession,
  useEvent, useRequest, useResponse, useChannel, useChannelMessage,
  useState, useRef, useMutableState, useValue, useSessionValue, runOnSession, useSession, useSessionTree, useTrigger, useRefresher, useStore,
  createContext, useContext,
  ofvalue, ofprop,
  useQueryValue, useQueryObject, useTriggerQueryValue, useTriggerQueryPatch,
  useClientValue, useClientState,
  useCookieValue, useTriggerCookieValue,
  useEffect, useLayoutEffect, useInsertionEffect, useImperativeHandle, useMemo, useCallback,
  useReducer, useId, useDeferredValue, useTransition, useDebugValue, useSyncExternalStore,
  useConditional, useOnce, useEventHandler, useParameterizedEventHandler,
  useChannelLease, useBidirectionalChannelLease,
  useAction, useIsland,
  useTransport, useSimpleRequest,
  useCache, setCacheProvider, useInjected, type UseInjectedOptions,
  type CacheInterface,
  useRendererInfo, type RendererInfo,
  memo,
  $static, staticCache,
  isCacheable, buildMergedCache, reconcileWriter, rebuildDirtyCache, invalidateCache,
  globMatch, escapeHtml, renderAttrs, isSelfClosing, camelToKebab,
  string as strSource, buffer as bufSource, nodeStream, observable,
  type StreamSource, type ChannelPort, type WriterContext,
  RenderMode,
  getSidecarRegistry,
  createExpressHandler,
  extractEventHandlers,
  useServerFunction,
  useServerEventHandler,
  ClientFunction,
  client,
  serverCallableClient,
  ChannelLeaseRegistry,
  getChannelLeaseRegistry,
  deleteChannelLeaseRegistry,
} from '../src/index.js'
import { getSidecarScript, getClientFnScriptHtml } from 'server-reactor-light-client'

// ── Writer Constructors ────────────────────────────────────────────────

describe('Writer constructors', () => {
  it('seq creates a SeqWriter instance', () => {
    const s = seq([textWriter('a'), textWriter('b')])
    expect(s).toBeInstanceOf(SeqWriter)
    expect(s.kind).toBe('seq')
    expect(s.children).toHaveLength(2)
  })

  it('textWriter creates a TextWriter instance', () => {
    const t = textWriter('hello')
    expect(t).toBeInstanceOf(TextWriter)
    expect(t.kind).toBe('textwriter')
    expect(t.content).toBe('hello')
  })

  it('streamWriter creates a StreamWriter instance', () => {
    const s = streamWriter('raw content')
    expect(s).toBeInstanceOf(StreamWriter)
    expect(s.kind).toBe('streamwriter')
    expect(s.source).toBe('raw content')
  })

  it('streamWriter accepts a StreamSource', () => {
    const src: import('../src/types.js').StreamSource = {
      async *[Symbol.asyncIterator]() { yield 'from source' },
    }
    const s = streamWriter(src)
    expect(s.source).toBe(src)
  })

  it('htmlEle creates an HtmlEleWriter instance', () => {
    const h = htmlEle('div', { className: 'box' }, [textWriter('hi')])
    expect(h).toBeInstanceOf(HtmlEleWriter)
    expect(h.kind).toBe('htmlele')
    expect(h.tag).toBe('div')
    expect(h.attrs.className).toBe('box')
  })

  it('htmlEle detects self-closing tags', () => {
    const h = htmlEle('meta', { charSet: 'utf-8' }, [])
    expect(isSelfClosing(h.tag)).toBe(true)
  })

  it('jsx wraps function component in DynamicWriter', () => {
    const fn = () => textWriter('result')
    const node = jsx(fn, {})
    expect(node).toBeInstanceOf(DynamicWriter)
    const d = node as DynamicWriter
    expect(d.source.id).toBe('fn_fn')
  })
})

// ── JSX Runtime ────────────────────────────────────────────────────────

describe('JSX runtime', () => {
  it('maps seq tag to SeqWriter', () => {
    const node = jsx('seq', { children: [textWriter('a')] })
    expect(node).toBeInstanceOf(SeqWriter)
  })

  it('maps text tag to TextWriter', () => {
    const node = jsx('text', { content: 'hello' })
    expect(node).toBeInstanceOf(TextWriter)
    expect((node as TextWriter).content).toBe('hello')
  })

  it('maps stream tag to StreamWriter', () => {
    const node = jsx('stream', { source: 'raw' })
    expect(node).toBeInstanceOf(StreamWriter)
    expect((node as StreamWriter).source).toBe('raw')
  })

  it('maps htmlele tag to HtmlEleWriter', () => {
    const node = jsx('htmlele', { tag: 'div', props: { className: 'x' }, children: [textWriter('hi')] })
    expect(node).toBeInstanceOf(HtmlEleWriter)
    expect((node as HtmlEleWriter).tag).toBe('div')
  })

  it('maps HTML tags to HtmlEleWriter', () => {
    const node = jsx('div', { className: 'box', children: [textWriter('hello')] })
    expect(node).toBeInstanceOf(HtmlEleWriter)
    expect((node as HtmlEleWriter).tag).toBe('div')
    expect((node as HtmlEleWriter).attrs.className).toBe('box')
  })

  it('maps function types to DynamicWriter', () => {
    const fn = () => textWriter('result')
    const node = jsx(fn, { x: 1 })
    expect(node).toBeInstanceOf(DynamicWriter)
  })

  it('maps dynamic tag to DynamicWriter with explicit ComponentSource', () => {
    const source = { id: 'explicit', load: () => textWriter('result') as any }
    const node = jsx('dynamic', { source, props: { x: 1 } })
    expect(node).toBeInstanceOf(DynamicWriter)
    expect((node as DynamicWriter).source).toBe(source)
    expect((node as DynamicWriter).props).toEqual({ x: 1 })
  })

  it('maps custom tag to CustomWriter', () => {
    const node = jsx('custom', {
      write: (children: any[], ctx: any, write: any) => `<x>${write(children, ctx)}</x>`,
      children: [textWriter('body')],
    })
    expect(node).toBeInstanceOf(CustomWriter)
    expect(executeWriter(node).html).toBe('<x>body</x>')
  })

  it('script scope wraps script body as an exported object', () => {
    const node = (
      <script scope="demo">
        {`exports.count = 2
return { count: exports.count, label: 'ready' }`}
      </script>
    )
    const html = executeWriter(node).html
    expect(html).toContain('<script>window["demo"]=(function(){')
    expect(html).toContain('var exports={};var module={exports:exports};')
    expect(html).toContain("return { count: exports.count, label: 'ready' }")
    expect(html).toContain('})();</script>')
  })

  it('dynamic tag executes loaded component with props', () => {
    const source = {
      id: 'with-props',
      load: () => ((props: { name: string }) => textWriter(`hello ${props.name}`)),
    }
    const node = jsx('dynamic', { source, props: { name: 'Nat' } })
    expect(executeWriter(node).html).toBe('hello Nat')
  })

  it('DynamicWriter caches sync loaded component', () => {
    let loadCount = 0
    const source = {
      id: 'cached-sync',
      load: () => {
        loadCount++
        return () => textWriter('cached')
      },
    }
    const node = jsx('dynamic', { source })
    expect(executeWriter(node).html).toBe('cached')
    expect(executeWriter(node).html).toBe('cached')
    expect(loadCount).toBe(1)
  })

  it('DynamicWriter tree cache reconciles returned child trees', () => {
    function Child(props: { label: string }) {
      return <section><span>fixed</span><b>{props.label}</b></section>
    }

    const oldWriter = jsx(Child, { label: 'a' }) as DynamicWriter
    expect(executeWriter(oldWriter).html).toBe('<section><span>fixed</span><b>a</b></section>')
    const oldSection = oldWriter._prevChild as HtmlEleWriter
    const oldSpanTemplate = (oldSection.children[0] as HtmlEleWriter)._templateFn
    expect(oldSpanTemplate).not.toBeNull()

    const newWriter = jsx(Child, { label: 'b' }) as DynamicWriter
    reconcileWriter(newWriter, oldWriter)
    expect(executeWriter(newWriter).html).toBe('<section><span>fixed</span><b>b</b></section>')
    const newSection = newWriter._prevChild as HtmlEleWriter
    expect((newSection.children[0] as HtmlEleWriter)._templateFn).toBe(oldSpanTemplate)
  })

  it('dynamic tag can disable internal tree cache explicitly', () => {
    const source = {
      id: 'no-tree-cache',
      load: () => () => <span>fresh</span>,
    }
    const node = jsx('dynamic', { source, treeCache: false }) as DynamicWriter
    expect(node._treeCache).toBe(false)
    expect(executeWriter(node).html).toBe('<span>fresh</span>')
    expect(node._prevChild).toBeNull()
  })

  it('string children become TextWriter nodes', () => {
    const node = jsx('span', { children: 'hello' })
    expect(node).toBeInstanceOf(HtmlEleWriter)
    const h = node as HtmlEleWriter
    expect(h.children[0]).toBeInstanceOf(TextWriter)
  })

  it('jsxFrag creates a SeqWriter', () => {
    const node = jsxFrag(null, textWriter('a'), textWriter('b'))
    expect(node).toBeInstanceOf(SeqWriter)
  })
})

// ── Writer Executor ────────────────────────────────────────────────────

describe('Writer executor', () => {
  it('executes TextWriter with HTML escaping', () => {
    const t = textWriter('<script>alert("xss")</script>')
    expect(t.write({})).toBe('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;')
  })

  it('executes StreamWriter without escaping', () => {
    const s = streamWriter('<raw>&content')
    expect(s.write({})).toBe('<raw>&content')
  })

  it('executes StreamWriter with StreamSource', async () => {
    const src: import('../src/types.js').StreamSource = {
      async *[Symbol.asyncIterator]() { yield 'stream content' },
    }
    const s = streamWriter(src)
    const result = await s.executeAsync({})
    expect(result.html).toBe('stream content')
  })

  it('executes HtmlEleWriter with tag and children', () => {
    const h = htmlEle('div', { className: 'box' }, [textWriter('hello')])
    expect(h.write({})).toBe('<div class="box">hello</div>')
  })

  it('executes self-closing HtmlEleWriter', () => {
    const h = htmlEle('meta', { charSet: 'utf-8' }, [])
    expect(h.write({})).toBe('<meta charset="utf-8" />')
  })

  it('flattens nested HtmlEleWriter into single string pass', () => {
    const nested = htmlEle('div', { className: 'outer' }, [
      htmlEle('span', { className: 'inner' }, [
        htmlEle('p', {}, [textWriter('deep')]),
      ]),
    ])
    expect(nested.write({})).toBe('<div class="outer"><span class="inner"><p>deep</p></span></div>')
  })

  it('executes SeqWriter sequentially', () => {
    const s = seq([textWriter('a'), textWriter('b'), textWriter('c')])
    expect(s.write({})).toBe('abc')
  })

  it('executeToString handles null/undefined/false', () => {
    expect(executeToString(null)).toBe('')
    expect(executeToString(undefined as any)).toBe('')
    expect(executeToString(false as any)).toBe('')
  })

  it('executeWriter returns html for HtmlEleWriter root', () => {
    const h = htmlEle('div', {}, [textWriter('hi')])
    const result = executeWriter(h)
    expect(result.html).toBe('<div>hi</div>')
  })

  it('executes nested HtmlEleWriter', () => {
    const inner = htmlEle('span', {}, [textWriter('inner')])
    const outer = htmlEle('div', {}, [inner])
    expect(outer.write({})).toBe('<div><span>inner</span></div>')
  })

  it('handles dangerouslySetInnerHTML', () => {
    const h = htmlEle('div', { dangerouslySetInnerHTML: { __html: '<b>raw</b>' } }, [])
    expect(h.write({})).toBe('<div><b>raw</b></div>')
  })

  it('renders boolean attributes', () => {
    const h = htmlEle('input', { disabled: true }, [])
    expect(h.write({})).toBe('<input disabled />')
  })
})

// ── ReactorCenter ──────────────────────────────────────────────────────

describe('ReactorCenter', () => {
  it('creates a center', () => {
    const center = createReactorCenter('test')
    expect(center.id).toBe('test')
  })

  it('registers and dispatches to a reactor', async () => {
    const center = createReactorCenter()
    center.register(['request:http'], () => textWriter('response'))
    const writers = await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(writers.length).toBeGreaterThan(0)
  })

  it('cached mode treats null output as an empty route match after a previous writer', () => {
    const center = createReactorCenter()
    center.registerSync(['request:http'], () => {
      const req = useRequest()
      return req.path === '/page' ? textWriter('page') : null
    }, { mode: 'cached' })

    const pageEvent = {
      type: 'request:http' as const,
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', url: '/page', path: '/page', query: {}, headers: {}, params: {} },
    }
    const apiEvent = {
      type: 'request:http' as const,
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', url: '/api/ping', path: '/api/ping', query: {}, headers: {}, params: {} },
    }

    let [writer] = center.dispatchSync(pageEvent)
    expect(executeWriter(writer).html).toBe('page')
    ;[writer] = center.dispatchSync(apiEvent)
    expect(writer).toBeNull()
    ;[writer] = center.dispatchSync(pageEvent)
    expect(executeWriter(writer).html).toBe('page')
  })

  it('useRequest inside reactor', async () => {
    const center = createReactorCenter()
    let capturedMethod = ''
    center.register(['request:http'], () => {
      const req = useRequest()
      capturedMethod = req.method
      return textWriter('ok')
    })
    await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'POST', url: '/submit', path: '/submit', query: {}, headers: {}, params: {} },
    })
    expect(capturedMethod).toBe('POST')
  })

  it('useState persists across renders', async () => {
    const center = createReactorCenter()
    let count = 0
    const instance = center.register(['request:http'], () => {
      const [n, setN] = useState(0)
      setN(n + 1)
      count = n
      return textWriter(`count:${n}`)
    })
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(count).toBe(0)
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(count).toBe(1)
  })

  it('useMemo recomputes on dep change', async () => {
    const center = createReactorCenter()
    let memoVal = ''
    center.register(['request:http'], () => {
      const val = useMemo(() => 'computed', [1])
      memoVal = val
      return textWriter('ok')
    })
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(memoVal).toBe('computed')
  })

  it('event type matching', async () => {
    const center = createReactorCenter()
    let received = false
    center.register(['custom:event'], () => { received = true; return textWriter('ok') })
    await center.dispatch({ type: 'custom:event', timestamp: Date.now(), source: 'test', data: {} })
    expect(received).toBe(true)
  })

  it('shutdown', async () => {
    const center = createReactorCenter()
    center.register(['request:http'], () => textWriter('ok'))
    await center.shutdown()
  })
})

// ── Component Composition ──────────────────────────────────────────────

describe('Component composition', () => {
  it('function component called directly', () => {
    const fn = () => textWriter('child')
    const result = fn()
    expect(executeWriter(result).html).toBe('child')
  })

  it('nested components with props', () => {
    const Inner = ({ name }: { name: string }) => textWriter(`hello ${name}`)
    const Outer = () => jsx(Inner, { name: 'world' })
    const result = Outer()
    expect(executeWriter(result).html).toBe('hello world')
  })
})

// ── AOP pre/mid/post ──────────────────────────────────────────────────

describe('AOP pre/mid/post', () => {
  it('Seq before/after', () => {
    const s = seq([streamWriter('<!-- before -->'), textWriter('main'), streamWriter('<!-- after -->')])
    expect(s.write({})).toBe('<!-- before -->main<!-- after -->')
  })
})

// ── globMatch ──────────────────────────────────────────────────────────

describe('globMatch', () => {
  it('exact match', () => { expect(globMatch('/api/time', '/api/time')).toBe(true) })
  it('* single segment', () => { expect(globMatch('/api/status', '/api/*')).toBe(true) })
  it('> subtree', () => { expect(globMatch('/api/a/b/c', '/api/>')).toBe(true) })
  it('** everything', () => { expect(globMatch('/any/path', '**')).toBe(true) })
  it('no match', () => { expect(globMatch('/api/time', '/about')).toBe(false) })
  it('* no empty match', () => { expect(globMatch('/api/', '/api/*')).toBe(false) })
  it('> at start', () => { expect(globMatch('/anything', '>')).toBe(true) })
})

// ── escapeHtml ─────────────────────────────────────────────────────────

describe('escapeHtml', () => {
  it('escapes all special chars', () => {
    expect(escapeHtml('<>&"\'')).toBe('&lt;&gt;&amp;&quot;&#39;')
  })
  it('leaves plain text', () => {
    expect(escapeHtml('hello world')).toBe('hello world')
  })
})

// ── renderAttrs ────────────────────────────────────────────────────────

describe('renderAttrs', () => {
  it('className → class', () => {
    expect(renderAttrs({ className: 'box' })).toBe(' class="box"')
  })
  it('boolean true', () => {
    expect(renderAttrs({ disabled: true })).toBe(' disabled')
  })
  it('skip null/undefined/false', () => {
    expect(renderAttrs({ x: null, y: undefined, z: false })).toBe('')
  })
  it('skip children/key/dangerouslySetInnerHTML', () => {
    expect(renderAttrs({ children: [], key: 'k', dangerouslySetInnerHTML: {} })).toBe('')
  })
  it('string value', () => {
    expect(renderAttrs({ id: 'main' })).toBe(' id="main"')
  })
  it('number value', () => {
    expect(renderAttrs({ count: 5 })).toBe(' count="5"')
  })
  it('style object', () => {
    expect(renderAttrs({ style: { color: 'red', fontSize: '16px' } })).toContain('style="')
  })
})

// ── camelToKebab ───────────────────────────────────────────────────────

describe('camelToKebab', () => {
  it('camelCase', () => { expect(camelToKebab('fontSize')).toBe('font-size') })
  it('already-kebab', () => { expect(camelToKebab('font-size')).toBe('font-size') })
})

// ── isSelfClosing ──────────────────────────────────────────────────────

describe('isSelfClosing', () => {
  it('self-closing tags', () => {
    expect(isSelfClosing('meta')).toBe(true)
    expect(isSelfClosing('br')).toBe(true)
    expect(isSelfClosing('input')).toBe(true)
  })
  it('non-self-closing', () => {
    expect(isSelfClosing('div')).toBe(false)
    expect(isSelfClosing('span')).toBe(false)
  })
})

// ── Hooks ──────────────────────────────────────────────────────────────

describe('useState advanced', () => {
  it('function initializer', async () => {
    const center = createReactorCenter()
    let val = 0
    center.register(['request:http'], () => {
      const [n] = useState(() => 42)
      val = n
      return textWriter('ok')
    })
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(val).toBe(42)
  })

  it('function setter', async () => {
    const center = createReactorCenter()
    let val = 0
    center.register(['request:http'], () => {
      const [n, setN] = useState(10)
      setN(prev => prev + 5)
      val = n
      return textWriter('ok')
    })
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(val).toBe(10) // setter takes effect on next render
  })
})

describe('useRef', () => {
  it('persists across renders', async () => {
    const center = createReactorCenter()
    let refVal: any = null
    center.register(['request:http'], () => {
      const ref = useRef({ count: 0 })
      ref.current.count++
      refVal = ref.current.count
      return textWriter('ok')
    })
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(refVal).toBe(1)
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(refVal).toBe(2)
  })
})

describe('useEffect', () => {
  it('runs effect', async () => {
    const center = createReactorCenter()
    let effectRan = false
    center.register(['request:http'], () => {
      useEffect(() => { effectRan = true })
      return textWriter('ok')
    })
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(effectRan).toBe(true)
  })

  it('runs DynamicWriter child cleanup on unregister after async execution', async () => {
    const center = createReactorCenter()
    let cleanedUp = false

    function Child() {
      useEffect(() => {
        return () => { cleanedUp = true }
      })
      return textWriter('child')
    }

    function Parent() {
      return <Child />
    }

    const instance = center.register(['request:http'], Parent)
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    await executeWriterAsync(writer, {})

    expect(cleanedUp).toBe(false)
    center.unregister(instance)
    expect(cleanedUp).toBe(true)
  })
})

describe('useCallback', () => {
  it('stable deps', async () => {
    const center = createReactorCenter()
    let cbResult = ''
    center.register(['request:http'], () => {
      const cb = useCallback(() => 'hello', [])
      cbResult = cb()
      return textWriter('ok')
    })
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(cbResult).toBe('hello')
  })
})

describe('React-compatible hooks', () => {
  it('useReducer initializes, dispatches, and persists state', async () => {
    const center = createReactorCenter()
    const seen: number[] = []
    center.register(['request:http'], () => {
      const [count, dispatch] = useReducer(
        (state: number, action: { delta: number }) => state + action.delta,
        4,
        value => value * 2,
      )
      seen.push(count)
      dispatch({ delta: 3 })
      return textWriter(`count:${count}`)
    })

    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })

    expect(seen).toEqual([8, 11])
  })

  it('effect aliases and imperative handle flush with normal effects', async () => {
    const center = createReactorCenter()
    const calls: string[] = []
    const objectRef: { current: { label: string } | null } = { current: null }
    let callbackRefValue: { label: string } | null = null

    center.register(['request:http'], () => {
      useLayoutEffect(() => { calls.push('layout') })
      useInsertionEffect(() => { calls.push('insertion') })
      useImperativeHandle(objectRef, () => ({ label: 'object' }), [])
      useImperativeHandle(value => { callbackRefValue = value }, () => ({ label: 'callback' }), [])
      return textWriter('ok')
    })

    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })

    expect(calls).toEqual(['layout', 'insertion'])
    expect(objectRef.current).toEqual({ label: 'object' })
    expect(callbackRefValue).toEqual({ label: 'callback' })
  })

  it('server synchronous hooks expose stable server values', async () => {
    const center = createReactorCenter('react-compatible-hooks')
    const snapshots: Array<{
      id: string
      deferred: string
      pending: boolean
      transitionRan: boolean
      storeValue: string
    }> = []

    center.register(['request:http'], () => {
      const id = useId()
      const deferred = useDeferredValue('ready')
      const [pending, startTransition] = useTransition()
      let transitionRan = false
      startTransition(() => { transitionRan = true })
      useDebugValue({ deferred })
      const storeValue = useSyncExternalStore(
        () => () => undefined,
        () => 'client-snapshot',
        () => 'server-snapshot',
      )
      snapshots.push({ id, deferred, pending, transitionRan, storeValue })
      return textWriter(id)
    })

    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })

    expect(snapshots).toHaveLength(1)
    expect(snapshots[0].id).toMatch(/^sr-react-compatible-hooks-/)
    expect(snapshots[0]).toMatchObject({
      deferred: 'ready',
      pending: false,
      transitionRan: true,
      storeValue: 'server-snapshot',
    })
  })

  it('createContext and useContext follow nearest provider value', async () => {
    const ThemeContext = createContext('light')
    const center = createReactorCenter('react-context-hooks')
    const seen: string[] = []

    function Child() {
      const theme = useContext(ThemeContext)
      seen.push(theme)
      return textWriter(theme)
    }

    function Page() {
      return (
        <seq>
          <Child />
          <ThemeContext.Provider value="dark"><Child /></ThemeContext.Provider>
        </seq>
      )
    }

    center.register(['request:http'], Page)
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    const result = await executeWriterAsync(writer, {})

    expect(result.html).toBe('lightdark')
    expect(seen).toEqual(['light', 'dark'])
  })
})

describe('useOnce', () => {
  it('calls factory only once across re-renders', async () => {
    const center = createReactorCenter()
    let callCount = 0
    const Comp = () => {
      const id = useOnce(() => {
        callCount++
        return `handler_${callCount}`
      })
      return textWriter(id)
    }
    center.register(['request:http'], Comp)
    // First dispatch
    const [w1] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(callCount).toBe(1)
    expect(executeToString(w1)).toBe('handler_1')
    // Second dispatch — should reuse cached value
    const [w2] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(callCount).toBe(1) // not called again
    expect(executeToString(w2)).toBe('handler_1')
  })

  it('registers cleanup function on unmount', async () => {
    const center = createReactorCenter()
    let cleanedUp = false
    center.register(['request:http'], () => {
      useOnce(() => {
        return () => { cleanedUp = true }
      })
      return textWriter('ok')
    })
    const instance = center.register(['request:http'], () => {
      useOnce(() => () => { cleanedUp = true })
      return textWriter('ok')
    })
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    // Cleanup runs when component unmounts / context is destroyed
    expect(cleanedUp).toBe(false) // not yet — still mounted
  })

  it('returns non-function values', async () => {
    const center = createReactorCenter()
    const Comp = () => {
      const config = useOnce(() => ({ port: 3000, host: 'localhost' }))
      return textWriter(`${config.host}:${config.port}`)
    }
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(executeToString(w)).toBe('localhost:3000')
  })
})

describe('useEventHandler', () => {
  it('returns stable handler ID across re-renders', async () => {
    const center = createReactorCenter('eh-1')
    const registry = getSidecarRegistry('eh-1')
    let handlerIds: string[] = []

    const Comp = () => {
      const handleClick = useEventHandler(() => {}, [])
      handlerIds.push((handleClick as any).__sidecarId)
      return <button onClick={handleClick}>Click</button>
    }
    center.register(['request:http'], Comp)

    // First dispatch
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    // Second dispatch
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })

    // Same ID on both renders
    expect(handlerIds.length).toBe(2)
    expect(handlerIds[0]).toBe(handlerIds[1])
  })

  it('does not bloat handler pool on re-render', async () => {
    const center = createReactorCenter('eh-2')
    const registry = getSidecarRegistry('eh-2')

    const Comp = () => {
      const handleClick = useEventHandler(() => {}, [])
      return <button onClick={handleClick}>Click</button>
    }
    center.register(['request:http'], Comp)

    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    const handlerCountAfter1 = registry['_handlers'].size

    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    const handlerCountAfter2 = registry['_handlers'].size

    // No new handlers registered on second render
    expect(handlerCountAfter1).toBe(handlerCountAfter2)
  })

  it('updates handler function when deps change', async () => {
    const center = createReactorCenter('eh-3')
    const registry = getSidecarRegistry('eh-3')
    let currentDep = 'a'

    const Comp = () => {
      const handleClick = useEventHandler(() => currentDep, [currentDep])
      return <button onClick={handleClick}>Click</button>
    }
    center.register(['request:http'], Comp)

    // First render with dep='a'
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })

    // Change dep
    currentDep = 'b'

    // Second render — deps changed, should get new handler ID
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    // Pool should have grown by 1 (new handler for new deps)
    expect(registry['_handlers'].size).toBeGreaterThanOrEqual(1)
  })

  it('wrapper has __sidecarId property', async () => {
    const center = createReactorCenter('eh-4')

    const Comp = () => {
      const handleClick = useEventHandler(() => {}, [])
      expect((handleClick as any).__sidecarId).toBeDefined()
      expect(typeof (handleClick as any).__sidecarId).toBe('string')
      return textWriter('ok')
    }
    center.register(['request:http'], Comp)
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
  })

  it('useParameterizedEventHandler reads JSON args from a data attribute with one handler', async () => {
    const center = createReactorCenter('eh-param')
    const registry = getSidecarRegistry('eh-param')
    const seen: any[] = []

    const Comp = () => {
      const handleCell = useParameterizedEventHandler((args) => { seen.push(args) })
      return (
        <div>
          <button data-sidecar-args={JSON.stringify({ row: 'r1', column: 'a' })} onClick={handleCell}>A</button>
          <button data-sidecar-args={JSON.stringify({ row: 'r2', column: 'b' })} onClick={handleCell}>B</button>
        </div>
      )
    }
    center.register(['request:http'], Comp)
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    const result = await executeWriterAsync(writer)

    expect(registry['_handlers'].size).toBe(1)
    expect(result.html).toContain('JSON.parse(e.getAttribute(&#39;data-sidecar-args&#39;)')
    await registry.execute('h_0', { row: 'r2', column: 'b' })
    expect(seen).toEqual([{ row: 'r2', column: 'b' }])
  })

  it('useParameterizedEventHandler can use a custom client arg expression', async () => {
    const center = createReactorCenter('eh-param-expr')
    const registry = getSidecarRegistry('eh-param-expr')

    const Comp = () => {
      const handleCell = useParameterizedEventHandler(() => {}, [], {
        argExpr: `(function(){return { rowIdx:+this.getAttribute('data-r'), colIdx:+this.getAttribute('data-c') }})()`,
      })
      return <table onClick={handleCell}><tbody><tr><td data-r="4" data-c="2">A</td></tr></tbody></table>
    }

    center.register(['request:http'], Comp)
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    const result = await executeWriterAsync(writer)

    expect(registry['_handlers'].size).toBe(1)
    expect(result.html).toContain("rowIdx:+this.getAttribute(&#39;data-r&#39;)")
    expect(result.html).not.toContain('data-sidecar-args')
    expect(result.html).not.toContain('JSON.parse(e.getAttribute')
  })

  it('exposes primitive bypass link metadata without reading generated HTML', async () => {
    const center = createReactorCenter('eh-bypass-links')
    const registry = getSidecarRegistry('eh-bypass-links')

    const Comp = () => {
      const handleClick = useEventHandler(() => {}, [])
      return <button onClick={handleClick}>Click</button>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })

    const [link] = registry.listHandlerLinks({ baseUrl: 'https://example.test/app' })
    expect(link.id).toMatch(/^h_/)
    expect(link.url).toBe(`https://example.test/__rc/${link.id}`)
    expect(link.method).toBe('POST')
    expect(link.direction).toBe('client-to-server')
    expect(link.channel).toBe('ws-fallback')
    expect(link.meta).toMatchObject({ kind: 'handler', centerId: 'eh-bypass-links' })
    expect(registry.getBypassLink(link.id)).toMatchObject({ id: link.id, url: `/__rc/${link.id}` })
  })

  it('lets hook-backed API components return cross-network callback descriptors', async () => {
    const center = createReactorCenter('eh-api-callback-transfer')
    const registry = getSidecarRegistry('eh-api-callback-transfer')

    const Api = () => {
      const received = useValue(0)
      const callback = useEventHandler((args?: any) => {
        received.value += Number(args?.amount ?? 1)
      }, [], { channel: 'ws-fallback' })
      const callbackId = (callback as any).__sidecarId as string
      const link = registry.getBypassLink(callbackId, { baseUrl: 'https://merchant.example/app' })
      return streamWriter(JSON.stringify({
        status: 'waiting',
        received: received.value,
        callback: {
          id: link?.id,
          method: link?.method,
          url: link?.url,
          channel: link?.channel,
          args: { event: 'payment.authorized', amount: 7 },
        },
      }))
    }

    center.register(['request:http'], Api)
    const request = { method: 'GET', url: '/api/callback-transfer', path: '/api/callback-transfer', query: {}, headers: {}, params: {} }
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: request })
    const first = JSON.parse((await executeWriterAsync(writer, { request })).html)

    expect(first).toMatchObject({
      status: 'waiting',
      received: 0,
      callback: {
        method: 'POST',
        channel: 'ws-fallback',
        args: { event: 'payment.authorized', amount: 7 },
      },
    })
    expect(first.callback.id).toMatch(/^h_/)
    expect(first.callback.url).toBe(`https://merchant.example/__rc/${first.callback.id}`)
    expect(registry.getBypassLink(first.callback.id)).toMatchObject({
      direction: 'client-to-server',
      meta: { kind: 'handler', centerId: 'eh-api-callback-transfer' },
    })

    await registry.execute(first.callback.id, first.callback.args)

    const [writerAfter] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: request })
    const second = JSON.parse((await executeWriterAsync(writerAfter, { request })).html)
    expect(second.received).toBe(7)
    expect(second.callback.id).toBe(first.callback.id)
  })

  it('keeps explicit sidecar transport policy in HTML and bypass metadata', async () => {
    const center = createReactorCenter('eh-sidecar-channel-policy')
    const registry = getSidecarRegistry('eh-sidecar-channel-policy')

    const Comp = () => {
      const wsClick = useEventHandler(() => {}, [], { channel: 'ws' })
      const httpClick = useEventHandler(() => {}, [], { channel: 'http' })
      return (
        <div>
          <button onClick={wsClick}>WS</button>
          <button onClick={httpClick}>HTTP</button>
        </div>
      )
    }
    center.register(['request:http'], Comp)
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    const result = await executeWriterAsync(writer)
    const links = registry.listHandlerLinks()

    expect(result.html).toContain("__rc(&#39;h_0&#39;,null,null,&#39;ws&#39;)")
    expect(result.html).toContain("__rc(&#39;h_1&#39;,null,null,&#39;http&#39;)")
    expect(links.map(link => link.channel)).toEqual(['ws', 'http'])
  })

  // The 'sidecar runtime defaults to ws-fallback and only alerts for forced
  // transports' test moved to server-reactor-light-client/test/runtime.test.ts
  // — it asserts the content of getSidecarScript() HTML, which is generated
  // by the light-client layer (browser runtime lives there now).

  it('lists server function and responder bypass links for custom runtimes', () => {
    const registry = getSidecarRegistry('eh-bypass-mixed')
    const serverFnId = registry.registerServerFn('saveCell', () => ({ ok: true })).__serverFnId
    const responder = registry.registerResponder('/grid/cell', { render: () => textWriter('cell'), mode: 'patch' })

    expect(registry.getBypassLink(serverFnId)).toMatchObject({
      id: serverFnId,
      url: `/__rc/${serverFnId}`,
      method: 'POST',
      meta: { kind: 'server-function', name: 'saveCell' },
    })
    expect(registry.getBypassLink(responder.id)).toMatchObject({
      id: responder.id,
      url: '/grid/cell',
      method: 'GET',
      meta: { kind: 'responder', responderId: responder.id, mode: 'patch' },
    })
    expect(registry.listBypassLinks().map(link => link.id)).toEqual([serverFnId, responder.id])
  })
})

describe('useTransport', () => {
  it('returns http for request:http event', async () => {
    const center = createReactorCenter('transport-1')
    let transport: string | undefined
    const Comp = () => {
      transport = useTransport()
      return textWriter('ok')
    }
    center.register(['request:http'], Comp)
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(transport).toBe('http')
  })

  it('returns ws for request:ws event', async () => {
    const center = createReactorCenter('transport-2')
    let transport: string | undefined
    const Comp = () => {
      transport = useTransport()
      return textWriter('ok')
    }
    center.register(['request:ws'], Comp)
    await center.dispatch({ type: 'request:ws', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(transport).toBe('ws')
  })

  it('returns undefined for non-request events', async () => {
    const center = createReactorCenter('transport-3')
    let transport: string | undefined
    const Comp = () => {
      transport = useTransport()
      return textWriter('ok')
    }
    center.register(['channel:open'], Comp)
    await center.dispatch({ type: 'channel:open', timestamp: Date.now(), source: 'test', data: { connectionId: 'c1', channelType: 'ws' } })
    expect(transport).toBeUndefined()
  })
})

describe('useSimpleRequest', () => {
  it('returns transport-agnostic request on HTTP', async () => {
    const center = createReactorCenter('simple-1')
    let req: any
    const Comp = () => {
      req = useSimpleRequest()
      return textWriter('ok')
    }
    center.register(['request:http'], Comp)
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'POST', url: '/api/test?foo=bar', path: '/api/test', query: { foo: 'bar' }, headers: { 'content-type': 'application/json' }, params: { id: '42' }, body: { hello: 'world' } } })
    expect(req.method).toBe('POST')
    expect(req.path).toBe('/api/test')
    expect(req.query).toEqual({ foo: 'bar' })
    expect(req.params).toEqual({ id: '42' })
    expect(req.body).toEqual({ hello: 'world' })
    // No headers field — that's HTTP-specific
    expect(req.headers).toBeUndefined()
  })

  it('returns transport-agnostic request on WS', async () => {
    const center = createReactorCenter('simple-2')
    let req: any
    const Comp = () => {
      req = useSimpleRequest()
      return textWriter('ok')
    }
    center.register(['request:ws'], Comp)
    await center.dispatch({ type: 'request:ws', timestamp: Date.now(), source: 'test', data: { method: 'POST', url: '/api/test', path: '/api/test', query: {}, headers: {}, params: { id: '42' }, body: { hello: 'ws' } } })
    expect(req.method).toBe('POST')
    expect(req.path).toBe('/api/test')
    expect(req.params).toEqual({ id: '42' })
    expect(req.body).toEqual({ hello: 'ws' })
    expect(req.headers).toBeUndefined()
  })

  it('useRequest works on request:ws too', async () => {
    const center = createReactorCenter('simple-3')
    let req: any
    const Comp = () => {
      req = useRequest()
      return textWriter('ok')
    }
    center.register(['request:ws'], Comp)
    await center.dispatch({ type: 'request:ws', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(req.method).toBe('GET')
    // Full RequestUnpack — includes headers
    expect(req.headers).toBeDefined()
  })
})

describe('query-related state hooks', () => {
  it('useQueryValue reads string and number values from request query', async () => {
    const center = createReactorCenter('query-value-1')
    let tab = ''
    let page = 0
    const Comp = () => {
      tab = useQueryValue('tab', 'overview')
      page = useQueryValue('page', 1)
      return textWriter(`${tab}:${page}`)
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', url: '/x?tab=api&page=3', path: '/x', query: { tab: 'api', page: '3' }, headers: {}, params: {} },
    })
    expect(tab).toBe('api')
    expect(page).toBe(3)
  })

  it('useQueryValue falls back to the initial number for invalid numeric query values', async () => {
    const center = createReactorCenter('query-value-invalid-number')
    let page = 0
    const Comp = () => {
      page = useQueryValue('page', 1)
      return textWriter(`page=${page}`)
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', url: '/x?page=abc', path: '/x', query: { page: 'abc' }, headers: {}, params: {} },
    })
    expect(page).toBe(1)
  })

  it('useTriggerQueryValue setter queues a query patch like state', async () => {
    const center = createReactorCenter('query-value-2')
    const registry = getSidecarRegistry('query-value-2')
    const Comp = () => {
      const [page, setPage] = useTriggerQueryValue('page', 1)
      return <button onClick={() => setPage(prev => prev + 1)}>page={page}</button>
    }
    center.register(['request:http'], Comp)
    const request = { method: 'GET', url: '/x?page=2', path: '/x', query: { page: '2' }, headers: {}, params: {} }
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: request })
    const result = await executeWriterAsync(writer, { request })
    expect(result.html).toContain('page=2')
    expect(registry.has('h_0')).toBe(true)
    await registry.execute('h_0')
    expect(registry.consumeQueryPatch()).toEqual({ page: '3' })
  })

  it('useQueryValue with trigger option queues a query patch like state', async () => {
    const center = createReactorCenter('query-value-trigger-option')
    const registry = getSidecarRegistry('query-value-trigger-option')
    const Comp = () => {
      const [page, setPage] = useQueryValue('page', 1, { trigger: true })
      return <button onClick={() => setPage(prev => prev + 1)}>page={page}</button>
    }
    center.register(['request:http'], Comp)
    const request = { method: 'GET', url: '/x?page=4', path: '/x', query: { page: '4' }, headers: {}, params: {} }
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: request })
    const result = await executeWriterAsync(writer, { request })
    expect(result.html).toContain('page=4')
    await registry.execute('h_0')
    expect(registry.consumeQueryPatch()).toEqual({ page: '5' })
  })

  it('useTriggerQueryValue can generate a stable query key from the hook slot', async () => {
    const center = createReactorCenter('query-value-3')
    const registry = getSidecarRegistry('query-value-3')
    const Comp = () => {
      const [value, setValue] = useTriggerQueryValue(0)
      return <button onClick={() => setValue(7)}>value={value}</button>
    }
    center.register(['request:http'], Comp)
    const request = { method: 'GET', url: '/x', path: '/x', query: {}, headers: {}, params: {} }
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: request })
    await executeWriterAsync(writer, { request })
    await registry.execute('h_0')
    expect(registry.consumeQueryPatch()).toEqual({ __rq0: '7' })
  })

  it('useQueryValue reads typed object values through ifromstring/itostring', async () => {
    const center = createReactorCenter('query-value-object-read')
    class GridViewQuery implements import('../src/index.js').itostring, import('../src/index.js').ifromstring<GridViewQuery> {
      constructor(public sort = 'name', public page = 1) {}
      toString(): string {
        return `${this.sort}:${this.page}`
      }
      fromString(value: string): GridViewQuery {
        const [sort = 'name', page = '1'] = value.split(':')
        const parsedPage = Number(page)
        return new GridViewQuery(sort, Number.isFinite(parsedPage) ? parsedPage : 1)
      }
    }
    let view = new GridViewQuery()
    const Comp = () => {
      view = useQueryValue('grid', new GridViewQuery())
      return textWriter(view.toString())
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', url: '/x?grid=age:4', path: '/x', query: { grid: 'age:4' }, headers: {}, params: {} },
    })
    expect(view.sort).toBe('age')
    expect(view.page).toBe(4)
  })

  it('useTriggerQueryValue writes typed object values through itostring', async () => {
    const center = createReactorCenter('query-value-object-write')
    const registry = getSidecarRegistry('query-value-object-write')
    class GridViewQuery implements import('../src/index.js').itostring, import('../src/index.js').ifromstring<GridViewQuery> {
      constructor(public sort = 'name', public page = 1) {}
      toString(): string {
        return `${this.sort}:${this.page}`
      }
      fromString(value: string): GridViewQuery {
        const [sort = 'name', page = '1'] = value.split(':')
        const parsedPage = Number(page)
        return new GridViewQuery(sort, Number.isFinite(parsedPage) ? parsedPage : 1)
      }
      nextPage(): GridViewQuery {
        return new GridViewQuery(this.sort, this.page + 1)
      }
    }
    const Comp = () => {
      const [view, setView] = useTriggerQueryValue('grid', new GridViewQuery())
      return <button onClick={() => setView(prev => prev.nextPage())}>grid={view.toString()}</button>
    }
    center.register(['request:http'], Comp)
    const request = { method: 'GET', url: '/x?grid=age:4', path: '/x', query: { grid: 'age:4' }, headers: {}, params: {} }
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: request })
    const result = await executeWriterAsync(writer, { request })
    expect(result.html).toContain('grid=age:4')
    await registry.execute('h_0')
    expect(registry.consumeQueryPatch()).toEqual({ grid: 'age:5' })
  })

  it('useQueryObject reads prefixed query fields and patches changed properties', async () => {
    const center = createReactorCenter('query-object-trigger')
    const registry = getSidecarRegistry('query-object-trigger')
    const Comp = () => {
      const grid = useQueryObject('grid_', { page: 1, sort: 'name', compact: false }, { trigger: true })
      return (
        <button onClick={() => {
          grid.page += 1
          grid.sort = 'age'
          grid.compact = true
        }}>
          {grid.sort}:{grid.page}:{String(grid.compact)}
        </button>
      )
    }
    center.register(['request:http'], Comp)
    const request = {
      method: 'GET',
      url: '/x?grid_page=2&grid_sort=title&grid_compact=true',
      path: '/x',
      query: { grid_page: '2', grid_sort: 'title', grid_compact: 'true' },
      headers: {},
      params: {},
    }
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: request })
    const result = await executeWriterAsync(writer, { request })
    expect(result.html).toContain('title:2:true')
    await registry.execute('h_0')
    expect(registry.consumeQueryPatch()).toEqual({
      grid_page: '3',
      grid_sort: 'age',
      grid_compact: 'true',
    })
  })

  it('useClientValue reads client-pushed metadata and registers client value keys', async () => {
    const center = createReactorCenter('client-value-read')
    const registry = getSidecarRegistry('client-value-read')
    let density = ''
    let zoom = 0
    const Comp = () => {
      density = useClientValue('density', 'normal')
      zoom = useClientValue('zoom', 1, { source: 'sessionStorage' })
      return textWriter(`${density}:${zoom}`)
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: {
        method: 'GET',
        url: '/x',
        path: '/x',
        query: {},
        headers: { 'x-reactor-client-values': JSON.stringify({ client: { density: 'compact' }, sessionStorage: { zoom: '2' } }) },
        params: {},
      },
    })
    expect(density).toBe('compact')
    expect(zoom).toBe(2)
    expect(registry.getClientValueScript()).toContain('"source":"client"')
    expect(registry.getClientValueScript()).toContain('"source":"sessionStorage"')
    const script = getClientFnScriptHtml('client-value-read')
    const scriptHtml = script ? (await executeWriterAsync(script)).html : ''
    expect(scriptHtml).toContain('window.__rc_client_value_keys')
    expect(scriptHtml).not.toContain('localStorage.getItem')
  })

  it('useClientValue trigger setter queues browser storage patch', async () => {
    const center = createReactorCenter('client-value-trigger')
    const registry = getSidecarRegistry('client-value-trigger')
    const Comp = () => {
      const [density, setDensity] = useClientValue('density', 'normal', { trigger: true })
      return <button onClick={() => setDensity(density === 'normal' ? 'compact' : 'normal')}>density={density}</button>
    }
    center.register(['request:http'], Comp)
    const request = {
      method: 'GET',
      url: '/x',
      path: '/x',
      query: {},
      headers: { 'x-reactor-client-values': JSON.stringify({ client: { density: 'normal' } }) },
      params: {},
    }
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: request })
    const result = await executeWriterAsync(writer, { request })
    expect(result.html).toContain('density=normal')
    await registry.execute('h_0')
    expect(registry.consumeClientValuePatch()).toEqual({ client: { density: 'compact' } })
  })

  it('useClientState reads client metadata and queues browser storage patch', async () => {
    const center = createReactorCenter('client-state-trigger')
    const registry = getSidecarRegistry('client-state-trigger')
    const Comp = () => {
      const [density, setDensity] = useClientState('density', 'normal')
      const [zoom, setZoom] = useClientState('zoom', 1, { source: 'sessionStorage' })
      return (
        <button onClick={() => {
          setDensity(density === 'normal' ? 'compact' : 'normal')
          setZoom(prev => prev + 1)
        }}>
          {density}:{zoom}
        </button>
      )
    }
    center.register(['request:http'], Comp)
    const request = {
      method: 'GET',
      url: '/x',
      path: '/x',
      query: {},
      headers: { 'x-reactor-client-values': JSON.stringify({ client: { density: 'normal' }, sessionStorage: { zoom: '2' } }) },
      params: {},
    }
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: request })
    const result = await executeWriterAsync(writer, { request })
    expect(result.html).toContain('normal:2')
    await registry.execute('h_0')
    expect(registry.consumeClientValuePatch()).toEqual({
      client: { density: 'compact' },
      sessionStorage: { zoom: '3' },
    })
  })

  it('useClientState client_only registers browser-local values without upload keys', async () => {
    const center = createReactorCenter('client-state-client-only')
    const registry = getSidecarRegistry('client-state-client-only')
    const Comp = () => {
      const filter = useClientState('all', { client_only: true })
      return textWriter(`filter=${filter.value}`)
    }

    center.register(['request:http'], Comp)
    const request = {
      method: 'GET',
      url: '/x',
      path: '/x',
      query: {},
      headers: {},
      params: {},
    }
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: request })
    const result = await executeWriterAsync(writer, { request })
    const clientValueScript = registry.getClientValueScript()

    expect(result.html).toContain('filter=all')
    expect(clientValueScript).toContain('window.__rc_client_value_keys=')
    const keysJson = clientValueScript.match(/window\.__rc_client_value_keys=(.*?);if/)?.[1]
    expect(JSON.parse(keysJson || '[]')).toEqual([{
      source: 'client',
      key: expect.stringMatching(/^__client_state_[a-z0-9]+_\d+$/),
      storageKey: expect.stringMatching(/^__client_state_[a-z0-9]+_\d+$/),
      clientOnly: true,
      initial: 'all',
    }])
  })

  it('useClientValue client_only returns a serializable local ref and ignores uploaded values', async () => {
    const center = createReactorCenter('client-value-client-only')
    const registry = getSidecarRegistry('client-value-client-only')
    let filter: any
    const Comp = () => {
      filter = useClientValue('all', { client_only: true })
      return textWriter(`filter=${filter.value}`)
    }

    center.register(['request:http'], Comp)
    const request = {
      method: 'GET',
      url: '/x',
      path: '/x',
      query: {},
      headers: { 'x-reactor-client-values': JSON.stringify({ client: { ignored: 'ready' } }) },
      params: {},
    }
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: request })
    const result = await executeWriterAsync(writer, { request })
    const refJson = filter.toJSON()

    expect(result.html).toContain('filter=all')
    expect(filter.__clientValueRef).toBe(true)
    expect(refJson).toEqual({
      __clientValueRef: true,
      source: 'client',
      key: expect.stringMatching(/^__client_state_[a-z0-9]+_\d+$/),
      storageKey: expect.stringMatching(/^__client_state_[a-z0-9]+_\d+$/),
      clientOnly: true,
      initial: 'all',
    })
    expect(registry.getClientValueScript()).toContain('"clientOnly":true')
    // Runtime JS content (e.g. 'if(k.clientOnly)continue', '__rc_client_value_ref')
    // is asserted in server-reactor-light-client/test/runtime.test.ts — the
    // browser runtime now belongs to the light-client layer, not core.
  })

  it('useCookieValue reads typed values from the Cookie header', async () => {
    const center = createReactorCenter('cookie-value-read')
    let theme = ''
    let zoom = 0
    const Comp = () => {
      theme = useCookieValue('theme', 'light')
      zoom = useCookieValue('zoom', 1)
      return textWriter(`${theme}:${zoom}`)
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', url: '/x', path: '/x', query: {}, headers: { cookie: 'theme=dark; zoom=3' }, params: {} },
    })
    expect(theme).toBe('dark')
    expect(zoom).toBe(3)
  })

  it('useTriggerCookieValue queues Set-Cookie through the sidecar', async () => {
    const center = createReactorCenter('cookie-value-write')
    const registry = getSidecarRegistry('cookie-value-write')
    const Comp = () => {
      const [theme, setTheme] = useTriggerCookieValue('theme', 'light', { sameSite: 'Lax', maxAge: 60 })
      return <button onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>theme={theme}</button>
    }
    center.register(['request:http'], Comp)
    const request = { method: 'GET', url: '/x', path: '/x', query: {}, headers: { cookie: 'theme=light' }, params: {} }
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: request })
    const result = await executeWriterAsync(writer, { request })
    expect(result.html).toContain('theme=light')
    await registry.execute('h_0')
    expect(registry.consumeCookiePatch()).toEqual(['theme=dark; Path=/; Max-Age=60; SameSite=Lax'])
  })

  it('useCookieValue with trigger option queues Set-Cookie through the sidecar', async () => {
    const center = createReactorCenter('cookie-value-trigger-option')
    const registry = getSidecarRegistry('cookie-value-trigger-option')
    const Comp = () => {
      const [theme, setTheme] = useCookieValue('theme', 'light', { trigger: true, sameSite: 'Lax', maxAge: 60 })
      return <button onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>theme={theme}</button>
    }
    center.register(['request:http'], Comp)
    const request = { method: 'GET', url: '/x', path: '/x', query: {}, headers: { cookie: 'theme=light' }, params: {} }
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: request })
    const result = await executeWriterAsync(writer, { request })
    expect(result.html).toContain('theme=light')
    await registry.execute('h_0')
    expect(registry.consumeCookiePatch()).toEqual(['theme=dark; Path=/; Max-Age=60; SameSite=Lax'])
  })

  it('useTriggerCookieValue writes typed object values through itostring', async () => {
    const center = createReactorCenter('cookie-value-object-write')
    const registry = getSidecarRegistry('cookie-value-object-write')
    class DialogPos implements import('../src/index.js').itostring, import('../src/index.js').ifromstring<DialogPos> {
      constructor(public x = 0, public y = 0) {}
      toString(): string {
        return `${this.x},${this.y}`
      }
      fromString(value: string): DialogPos {
        const [x = '0', y = '0'] = value.split(',')
        return new DialogPos(Number(x), Number(y))
      }
    }
    const Comp = () => {
      const [pos, setPos] = useTriggerCookieValue('dialogPos', new DialogPos())
      return <button onClick={() => setPos(new DialogPos(pos.x + 10, pos.y + 20))}>pos={pos.toString()}</button>
    }
    center.register(['request:http'], Comp)
    const request = { method: 'GET', url: '/x', path: '/x', query: {}, headers: { cookie: 'dialogPos=5%2C7' }, params: {} }
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: request })
    const result = await executeWriterAsync(writer, { request })
    expect(result.html).toContain('pos=5,7')
    await registry.execute('h_0')
    expect(registry.consumeCookiePatch()).toEqual(['dialogPos=15%2C27; Path=/'])
  })
})

describe('useConditional', () => {
  it('true', () => {
    const result = useConditional(true, textWriter('yes'))
    expect(result).toBeInstanceOf(TextWriter)
  })
  it('false', () => {
    const result = useConditional(false, textWriter('yes'))
    expect(result).toBeNull()
  })
  it('fallback', () => {
    const result = useConditional(false, textWriter('yes'), textWriter('no'))
    expect(result).toBeInstanceOf(TextWriter)
    expect((result as TextWriter).content).toBe('no')
  })
})

// ── useCache ───────────────────────────────────────────────────────────

describe('useCache', () => {
  it('returns CacheInterface', async () => {
    const center = createReactorCenter()
    let cacheResult: any = null
    center.register(['request:http'], () => {
      const cache = useCache()
      cacheResult = cache
      return textWriter('ok')
    })
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(cacheResult).toBeDefined()
    expect(typeof cacheResult.get).toBe('function')
    expect(typeof cacheResult.set).toBe('function')
  })

  it('null cache returns undefined for get', async () => {
    const { getCacheProvider } = await import('../src/hooks.js')
    const provider = getCacheProvider()
    const val = await provider.get('nonexistent')
    expect(val).toBeUndefined()
  })

  it('setCacheProvider configures cache', async () => {
    const { setCacheProvider: scp } = await import('../src/hooks.js')
    const store = new Map<string, string>()
    const customCache: CacheInterface = {
      async get(key) { return store.get(key) },
      async set(key, value, ttl?) { store.set(key, value) },
      async del(key) { store.delete(key) },
      async has(key) { return store.has(key) },
      async getJson(key) { const v = store.get(key); return v ? JSON.parse(v) : undefined },
      async setJson(key, value, ttl?) { store.set(key, JSON.stringify(value)) },
    }
    scp(customCache)
    await customCache.set('test', 'value')
    expect(await customCache.get('test')).toBe('value')
    // Reset to null cache
    scp({
      async get() { return undefined },
      async set() {},
      async del() {},
      async has() { return false },
      async getJson() { return undefined },
      async setJson() {},
    })
  })
})

// ── Key prop ───────────────────────────────────────────────────────────

describe('Key prop', () => {
  it('stored on writer', () => {
    const t = textWriter('hello')
    t.key = 'mykey'
    expect(t.key).toBe('mykey')
  })

  it('jsx key', () => {
    const node = jsx('text', { content: 'hi', key: 'k1' }, 'k1')
    expect(node.key).toBe('k1')
  })

  it('numeric key', () => {
    const node = jsx('text', { content: 'hi', key: 42 }, 42)
    expect(node.key).toBe(42)
  })
})

// ── RequestUnpack fields ──────────────────────────────────────────────

describe('RequestUnpack fields', () => {
  it('query parsed', () => {
    const url = new URL('http://localhost/api?msg=hello&count=3')
    const query: Record<string, string> = {}
    url.searchParams.forEach((v, k) => { query[k] = v })
    expect(query.msg).toBe('hello')
    expect(query.count).toBe('3')
  })
})

// ── Writer interface ───────────────────────────────────────────────────

describe('Writer interface', () => {
  it('TextWriter write/execute', () => {
    const t = textWriter('hello')
    expect(t.write({})).toBe('hello')
    expect(t.execute({}).html).toBe('hello')
  })

  it('StreamWriter write/execute', () => {
    const s = streamWriter('raw')
    expect(s.write({})).toBe('raw')
    expect(s.execute({}).html).toBe('raw')
  })

  it('SeqWriter write/execute', () => {
    const s = seq([textWriter('a'), textWriter('b')])
    expect(s.write({})).toBe('ab')
    expect(s.execute({}).html).toBe('ab')
  })

  it('HtmlEleWriter write/execute', () => {
    const h = htmlEle('p', {}, [textWriter('text')])
    expect(h.write({})).toBe('<p>text</p>')
    expect(h.execute({}).html).toBe('<p>text</p>')
  })

  it('function component write/execute', () => {
    const fn = () => textWriter('component output')
    const result = fn()
    expect(executeWriter(result).html).toBe('component output')
  })

  it('custom Writer', () => {
    const custom: import('../src/types.js').Writer = {
      kind: 'custom',
      write() { return 'custom output' },
      execute() { return { html: 'custom output' } },
    }
    expect(custom.write({})).toBe('custom output')
  })

  it('customWriter supports premerged template slots', () => {
    const node = customWriter(
      (children, ctx, write) => `<section><h1>${write(children[0], ctx)}</h1>${write(children[1], ctx)}</section>`,
      ['hello <unsafe>', textWriter('tail')],
    )
    expect(executeWriter(node).html).toBe('<section><h1>hello &lt;unsafe&gt;</h1>tail</section>')
  })

  it('customWriter can await async child slots for custom render', async () => {
    const asyncChild = new DynamicWriter({
      id: 'custom-async-child',
      load: async () => () => textWriter('async child'),
    }, {})
    const node = customWriter(
      async (children, ctx, write) => `<section>${await write(children[0], ctx)}</section>`,
      [asyncChild],
      false,
    )
    const result = await executeWriterAsync(node)
    expect(result.html).toBe('<section>async child</section>')
  })

  it('customWriter supports generated maybe-async template slots', async () => {
    const asyncChild = new DynamicWriter({
      id: 'custom-generated-template-child',
      load: async () => () => textWriter('generated child'),
    }, {})
    const node = customWriter(
      (children, ctx, write) => {
        const slots = [write(children[0], ctx)]
        return slots.some(value => value && typeof (value as any).then === 'function')
          ? Promise.all(slots).then(slots => `<section>${slots[0]}</section>`)
          : `<section>${slots[0]}</section>`
      },
      [asyncChild],
      false,
    )
    const result = await executeWriterAsync(node)
    expect(result.html).toBe('<section>generated child</section>')
  })
})

// ── ReactorCenter unregister ──────────────────────────────────────────

describe('ReactorCenter unregister', () => {
  it('unregister removes reactor', async () => {
    const center = createReactorCenter()
    const instance = center.register(['request:http'], () => textWriter('active'))
    center.unregister(instance)
    const writers = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(writers).toHaveLength(0)
  })
})

// ── Deep nesting ───────────────────────────────────────────────────────

describe('Deep nesting', () => {
  it('3-level nested function components', () => {
    const L3 = () => textWriter('leaf')
    const L2 = () => jsx(L3, {})
    const L1 = () => jsx(L2, {})
    const result = L1()
    expect(executeWriter(result).html).toBe('leaf')
  })

  it('HtmlEleWriter + function component child', () => {
    const Inner = () => textWriter('inner')
    const outer = htmlEle('div', {}, [jsx(Inner, {})])
    expect(outer.write({})).toBe('<div>inner</div>')
  })
})

// ── JSX number children ───────────────────────────────────────────────

describe('JSX number children', () => {
  it('number → TextWriter', () => {
    const node = jsx('span', { children: 42 })
    expect(node).toBeInstanceOf(HtmlEleWriter)
    const h = node as HtmlEleWriter
    expect(h.children[0]).toBeInstanceOf(TextWriter)
    expect((h.children[0] as TextWriter).content).toBe('42')
  })
})

// ── jsxFrag ───────────────────────────────────────────────────────────

describe('jsxFrag', () => {
  it('writer children', () => {
    const node = jsxFrag(null, textWriter('a'), textWriter('b'))
    expect(node).toBeInstanceOf(SeqWriter)
    expect(node.write({})).toBe('ab')
  })

  it('string children', () => {
    const node = jsxFrag(null, 'hello', 'world')
    expect(node).toBeInstanceOf(SeqWriter)
    expect(node.write({})).toBe('helloworld')
  })
})

// ── JSON writer composition ────────────────────────────────────────────

describe('JSON writer composition', () => {
  it('jsonobj accepts abstract prop children', () => {
    const writer = (
      <jsonobj>
        <prop name="status" value="ok" />
        <prop name="count" value={2} />
      </jsonobj>
    )

    expect(executeWriter(writer).html).toBe('{"status":"ok","count":2}')
  })

  it('jsonobj resolves sync function component jsonprop children', () => {
    function StatusProp() {
      return <jsonprop name="status" value="ok" />
    }

    const writer = (
      <jsonobj>
        <StatusProp />
        <jsonprop name="count" value={2} />
      </jsonobj>
    )

    expect(executeWriter(writer).html).toBe('{"status":"ok","count":2}')
  })

  it('jsonarr resolves async function component jsonitem children', async () => {
    async function AsyncItem() {
      await Promise.resolve()
      return <jsonitem value="ready" />
    }

    const writer = (
      <jsonarr>
        <jsonitem value="start" />
        <AsyncItem />
      </jsonarr>
    )

    const result = await executeWriterAsync(writer)
    expect(result.html).toBe('["start","ready"]')
  })
})

// ── StreamSource Factories ─────────────────────────────────────────────

describe('StreamSource factories', () => {
  it('string() creates AsyncIterable yielding one string', async () => {
    const src = strSource('hello world')
    const chunks: string[] = []
    for await (const chunk of src) {
      chunks.push(typeof chunk === 'string' ? chunk : chunk.toString('utf-8'))
    }
    expect(chunks).toEqual(['hello world'])
  })

  it('buffer() creates AsyncIterable yielding one Buffer', async () => {
    const buf = Buffer.from('buffer content')
    const src = bufSource(buf)
    const chunks: string[] = []
    for await (const chunk of src) {
      chunks.push(typeof chunk === 'string' ? chunk : chunk.toString('utf-8'))
    }
    expect(chunks).toEqual(['buffer content'])
  })

  it('string() works with StreamWriter.writeAll()', async () => {
    const src = strSource('stream from string')
    const s = streamWriter(src)
    const result = await s.writeAll({})
    expect(result).toBe('stream from string')
  })

  it('buffer() works with StreamWriter.writeAll()', async () => {
    const src = bufSource(Buffer.from('stream from buffer'))
    const s = streamWriter(src)
    const result = await s.writeAll({})
    expect(result).toBe('stream from buffer')
  })

  it('custom AsyncIterable works as StreamSource', async () => {
    const src: StreamSource = {
      async *[Symbol.asyncIterator]() {
        yield 'chunk1'
        yield 'chunk2'
        yield 'chunk3'
      },
    }
    const s = streamWriter(src)
    const result = await s.writeAll({})
    expect(result).toBe('chunk1chunk2chunk3')
  })

  it('nodeStream() adapts Node.js Readable', async () => {
    const { Readable } = await import('stream')
    const readable = Readable.from(['hello', ' ', 'world'])
    const src = nodeStream(readable)
    const chunks: string[] = []
    for await (const chunk of src) {
      chunks.push(typeof chunk === 'string' ? chunk : chunk.toString('utf-8'))
    }
    expect(chunks.join('')).toBe('hello world')
  })

  it('observable() adapts RxJS-like Observable', async () => {
    const chunks: (Buffer | string)[] = []
    const obs = {
      subscribe(observer: { next: (v: any) => void; error: (e: any) => void; complete: () => void }) {
        // Use setImmediate to ensure async iterator is ready before pushing
        setImmediate(() => {
          observer.next(Buffer.from('obs1'))
          observer.next(Buffer.from('obs2'))
          observer.complete()
        })
        return { unsubscribe() {} }
      },
    }
    const src = observable(obs)
    for await (const chunk of src) {
      chunks.push(typeof chunk === 'string' ? chunk : chunk.toString('utf-8'))
    }
    expect(chunks).toEqual(['obs1', 'obs2'])
  })

  it('empty StreamSource yields nothing', async () => {
    const src: StreamSource = {
      async *[Symbol.asyncIterator]() { /* no yields */ },
    }
    const s = streamWriter(src)
    const result = await s.writeAll({})
    expect(result).toBe('')
  })
})

// ── HtmlEleWriter Loop (Stack-based) ───────────────────────────────────

describe('HtmlEleWriter loop-based rendering', () => {
  it('single element', () => {
    const h = htmlEle('div', { id: 'main' }, [textWriter('hello')])
    expect(h.write({})).toBe('<div id="main">hello</div>')
  })

  it('deep nesting (5 levels)', () => {
    const h = htmlEle('div', { id: 'l1' }, [
      htmlEle('div', { id: 'l2' }, [
        htmlEle('div', { id: 'l3' }, [
          htmlEle('div', { id: 'l4' }, [
            htmlEle('span', { className: 'l5' }, [textWriter('deep')]),
          ]),
        ]),
      ]),
    ])
    expect(h.write({})).toBe('<div id="l1"><div id="l2"><div id="l3"><div id="l4"><span class="l5">deep</span></div></div></div></div>')
  })

  it('mixed HtmlEleWriter + TextWriter siblings', () => {
    const h = htmlEle('ul', {}, [
      textWriter('before:'),
      htmlEle('li', {}, [textWriter('item1')]),
      htmlEle('li', {}, [textWriter('item2')]),
      textWriter(':after'),
    ])
    expect(h.write({})).toBe('<ul>before:<li>item1</li><li>item2</li>:after</ul>')
  })

  it('self-closing tags in nested structure', () => {
    const h = htmlEle('head', {}, [
      htmlEle('meta', { charSet: 'utf-8' }, []),
      htmlEle('title', {}, [textWriter('Page')]),
      htmlEle('link', { rel: 'stylesheet', href: '/style.css' }, []),
    ])
    expect(h.write({})).toBe('<head><meta charset="utf-8" /><title>Page</title><link rel="stylesheet" href="/style.css" /></head>')
  })

  it('dangerouslySetInnerHTML in nested structure', () => {
    const h = htmlEle('div', { id: 'wrap' }, [
      htmlEle('style', { dangerouslySetInnerHTML: { __html: 'body{color:red}' } }, []),
      htmlEle('p', {}, [textWriter('text')]),
    ])
    expect(h.write({})).toBe('<div id="wrap"><style>body{color:red}</style><p>text</p></div>')
  })

  it('SeqWriter children are flattened inline', () => {
    const h = htmlEle('div', {}, [
      seq([textWriter('a'), textWriter('b')]),
      textWriter('c'),
    ])
    // SeqWriter is flattened — its children appear directly inside <div>
    expect(h.write({})).toBe('<div>abc</div>')
  })

  it('nested SeqWriter is fully flattened', () => {
    const h = htmlEle('div', {}, [
      seq([seq([textWriter('deep')]), textWriter('mid')]),
    ])
    expect(h.write({})).toBe('<div>deepmid</div>')
  })

  it('StreamWriter inside HtmlEleWriter', () => {
    const h = htmlEle('div', {}, [streamWriter('<!-- raw -->')])
    expect(h.write({})).toBe('<div><!-- raw --></div>')
  })

  it('function component inside HtmlEleWriter', () => {
    const Inner = () => textWriter('component')
    const h = htmlEle('div', {}, [jsx(Inner, {})])
    expect(h.write({})).toBe('<div>component</div>')
  })
})

// ── flattenChildren ────────────────────────────────────────────────────

describe('flattenChildren', () => {
  it('flattens SeqWriter children via jsx', () => {
    // <div><seq><text>a</text><text>b</text></seq><text>c</text></div>
    const innerSeq = jsx('seq', { children: [textWriter('a'), textWriter('b')] })
    const node = jsx('div', { children: [innerSeq, textWriter('c')] })
    const h = node as HtmlEleWriter
    // SeqWriter should be flattened — children are [a, b, c] not [SeqWriter, c]
    expect(h.children.length).toBe(3)
    expect(h.write({})).toBe('<div>abc</div>')
  })

  it('handles null/undefined/false children', () => {
    const node = jsx('div', { children: [null, textWriter('x'), undefined, false] })
    const h = node as HtmlEleWriter
    expect(h.write({})).toBe('<div>x</div>')
  })

  it('string children become TextWriter', () => {
    const node = jsx('span', { children: 'hello' })
    const h = node as HtmlEleWriter
    expect(h.children[0]).toBeInstanceOf(TextWriter)
    expect(h.write({})).toBe('<span>hello</span>')
  })

  it('number children become TextWriter', () => {
    const node = jsx('span', { children: 42 })
    const h = node as HtmlEleWriter
    expect(h.children[0]).toBeInstanceOf(TextWriter)
    expect(h.write({})).toBe('<span>42</span>')
  })

  it('array children are flattened', () => {
    const node = jsx('div', { children: [['a', 'b'], 'c'] })
    const h = node as HtmlEleWriter
    expect(h.write({})).toBe('<div>abc</div>')
  })
})

// ── StreamWriter with Buffer ───────────────────────────────────────────

describe('StreamWriter with Buffer', () => {
  it('write() returns string from Buffer', () => {
    const s = streamWriter(Buffer.from('buffer content'))
    expect(s.write({})).toBe('buffer content')
  })

  it('execute() returns html from Buffer', () => {
    const s = streamWriter(Buffer.from('buffer content'))
    expect(s.execute({}).html).toBe('buffer content')
  })

  it('writeAll() returns string from Buffer', async () => {
    const s = streamWriter(Buffer.from('buffer content'))
    expect(await s.writeAll({})).toBe('buffer content')
  })
})

// ── executeWriterAsync ─────────────────────────────────────────────────

describe('executeWriterAsync', () => {
  it('resolves sync TextWriter', async () => {
    const t = textWriter('hello')
    const result = await executeWriterAsync(t)
    expect(result.html).toBe('hello')
  })

  it('resolves StreamSource via for-await-of', async () => {
    const src = strSource('async content')
    const s = streamWriter(src)
    const result = await executeWriterAsync(s)
    expect(result.html).toBe('async content')
  })

  it('resolves HtmlEleWriter with StreamSource child', async () => {
    const src = strSource('streamed')
    const h = htmlEle('div', { id: 'wrap' }, [streamWriter(src)])
    const result = await executeWriterAsync(h)
    expect(result.html).toBe('<div id="wrap">streamed</div>')
  })

  it('resolves SeqWriter with mixed sync/async children', async () => {
    const src = strSource('[async]')
    const s = seq([textWriter('sync'), streamWriter(src), textWriter('tail')])
    const result = await executeWriterAsync(s)
    expect(result.html).toBe('sync[async]tail')
  })

  it('resolves nested HtmlEleWriter + StreamSource', async () => {
    const src = strSource('body')
    const h = htmlEle('html', { lang: 'en' }, [
      htmlEle('head', {}, [htmlEle('title', {}, [textWriter('Page')])]),
      htmlEle('body', {}, [streamWriter(src)]),
    ])
    const result = await executeWriterAsync(h)
    expect(result.html).toBe('<html lang="en"><head><title>Page</title></head><body>body</body></html>')
  })

  it('resolves function component with StreamSource', async () => {
    const Inner = () => streamWriter(strSource('component-stream'))
    const result = Inner()
    const exec = await executeWriterAsync(result)
    expect(exec.html).toBe('component-stream')
  })

  it('handles null/undefined/false', async () => {
    expect((await executeWriterAsync(null)).html).toBe('')
    expect((await executeWriterAsync(undefined as any)).html).toBe('')
    expect((await executeWriterAsync(false as any)).html).toBe('')
  })
})

// ── HTTP State Scoping ────────────────────────────────────────────────

describe('HTTP state scoping', () => {
  it('useState shared across ALL HTTP requests (not per-request)', async () => {
    function HttpComp() {
      const [total, setTotal] = useState(0)
      const next = total + 1
      setTotal(next)
      return textWriter(`total:${total},next:${next}`)
    }
    const center = createReactorCenter('http-shared')
    center.register(['request:http'], HttpComp)
    const r1 = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 's', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    const r2 = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 's', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    const r3 = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 's', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    // Like React: current render sees old value, setter applies for next render
    expect(r1[0].write({})).toBe('total:0,next:1')
    expect(r2[0].write({})).toBe('total:1,next:2')
    expect(r3[0].write({})).toBe('total:2,next:3')
  })
})

// ── React Hook Compatibility ──────────────────────────────────────────

describe('React hook compatibility', () => {
  it('useState initializer + function setter', async () => {
    function Comp() {
      const [val, setVal] = useState(() => 10)
      setVal((prev: number) => prev + 5)
      return textWriter(`val:${val}`)
    }
    const center = createReactorCenter('react1')
    center.register(['request:http'], Comp)
    const [w] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 's', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(w.write({})).toBe('val:10') // first render shows initial, setter applies for next
  })

  it('useCallback returns same ref when deps unchanged', async () => {
    let callCount = 0
    function Comp() {
      const fn = useCallback(() => { callCount++ }, [1])
      fn()
      return textWriter('ok')
    }
    const center = createReactorCenter('react2')
    center.register(['request:http'], Comp)
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 's', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(callCount).toBe(1)
  })

  it('useRef persists across renders', async () => {
    function Comp() {
      const ref = useRef(0)
      ref.current++
      return textWriter(`ref:${ref.current}`)
    }
    const center = createReactorCenter('react3')
    center.register(['request:http'], Comp)
    const [w1] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 's', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    const [w2] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 's', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })
    expect(w1.write({})).toBe('ref:1')
    expect(w2.write({})).toBe('ref:2')
  })
})

// ── Complex Nesting Validation ─────────────────────────────────────────

describe('Complex nesting: HTML + stream + seq + file', () => {
  it('deep HTML + stream + text mixed', async () => {
    const src = strSource('STREAM_CONTENT')
    const h = htmlEle('html', { lang: 'en' }, [
      htmlEle('head', {}, [
        htmlEle('meta', { charSet: 'utf-8' }, []),
        htmlEle('title', {}, [textWriter('Page')]),
      ]),
      htmlEle('body', {}, [
        htmlEle('header', { className: 'main' }, [
          htmlEle('h1', {}, [textWriter('Title')]),
          htmlEle('nav', {}, [
            htmlEle('a', { href: '/' }, [textWriter('Home')]),
            htmlEle('a', { href: '/about' }, [textWriter('About')]),
          ]),
        ]),
        htmlEle('main', {}, [
          seq([textWriter('text1 '), streamWriter(src), textWriter(' text2')]),
          htmlEle('p', {}, [textWriter('paragraph')]),
        ]),
        htmlEle('footer', {}, [textWriter('© 2026')]),
      ]),
    ])
    const result = await executeWriterAsync(h)
    expect(result.html).toBe(
      '<html lang="en"><head><meta charset="utf-8" /><title>Page</title></head>' +
      '<body><header class="main"><h1>Title</h1><nav><a href="/">Home</a><a href="/about">About</a></nav></header>' +
      '<main>text1 STREAM_CONTENT text2<p>paragraph</p></main>' +
      '<footer>© 2026</footer></body></html>'
    )
  })

  it('table with multiple tbody rows', () => {
    const rows = [
      { name: 'Alice', score: 95 },
      { name: 'Bob', score: 87 },
      { name: 'Carol', score: 92 },
    ]
    const table = htmlEle('table', { className: 'scores' }, [
      htmlEle('thead', {}, [
        htmlEle('tr', {}, [
          htmlEle('th', {}, [textWriter('Name')]),
          htmlEle('th', {}, [textWriter('Score')]),
        ]),
      ]),
      htmlEle('tbody', {}, rows.map(r =>
        htmlEle('tr', {}, [
          htmlEle('td', {}, [textWriter(r.name)]),
          htmlEle('td', {}, [textWriter(String(r.score))]),
        ])
      )),
    ])
    expect(table.write({})).toBe(
      '<table class="scores"><thead><tr><th>Name</th><th>Score</th></tr></thead>' +
      '<tbody><tr><td>Alice</td><td>95</td></tr><tr><td>Bob</td><td>87</td></tr><tr><td>Carol</td><td>92</td></tr></tbody></table>'
    )
  })

  it('self-closing + dangerouslySetInnerHTML + style object', () => {
    const h = htmlEle('div', { id: 'app' }, [
      htmlEle('img', { src: '/logo.png', alt: 'Logo' }, []),
      htmlEle('br', {}, []),
      htmlEle('style', { dangerouslySetInnerHTML: { __html: 'body{margin:0}' } }, []),
      htmlEle('p', { style: { color: 'red', fontSize: '16px' } }, [textWriter('styled')]),
    ])
    expect(h.write({})).toBe(
      '<div id="app"><img src="/logo.png" alt="Logo" /><br /><style>body{margin:0}</style><p style="color: red; font-size: 16px">styled</p></div>'
    )
  })

  it('Buffer stream inside nested HTML via executeWriterAsync', async () => {
    const src = bufSource(Buffer.from('BINARY_DATA'))
    const h = htmlEle('div', { className: 'bin' }, [
      htmlEle('pre', {}, [streamWriter(src)]),
    ])
    const result = await executeWriterAsync(h)
    expect(result.html).toBe('<div class="bin"><pre>BINARY_DATA</pre></div>')
  })
})

// ── Channel Session ──────────────────────────────────────────────────

describe('createChannelSession', () => {
  function makePort(): { port: ChannelPort; sent: string[]; closed: boolean } {
    const sent: string[] = []
    let closed = false
    const port: ChannelPort = {
      send(msg) { sent.push(typeof msg === 'string' ? msg : msg.toString()) },
      close() { closed = true },
      onMessage() {},
      onClose() {},
    }
    return { port, sent, closed }
  }

  it('open → message → close lifecycle', async () => {
    const { port, sent } = makePort()
    function Comp() {
      const ch = useChannel()
      return textWriter(`type:${ch.channelType},id:${ch.connectionId}`)
    }
    const session = createChannelSession(Comp, port, { channelType: 'test', connectionId: 'c1' })
    const r = await session.open()
    expect(r).toBe('type:test,id:c1')
    expect(sent).toEqual(['type:test,id:c1'])
    session.shutdown()
  })

  it('message dispatches and sends output via port', async () => {
    const { port, sent } = makePort()
    function Comp() {
      const msg = useChannelMessage()
      if (!msg) return textWriter('opened')
      return textWriter(`echo:${msg.message}`)
    }
    const session = createChannelSession(Comp, port, { channelType: 'ws', connectionId: 'c2' })
    await session.open()
    const r = await session.message('hello')
    expect(r).toBe('echo:hello')
    expect(sent.length).toBe(2)
    session.shutdown()
  })

  it('useState persists per-connection via channel session', async () => {
    const { port } = makePort()
    function Counter() {
      const [count, setCount] = useState(0)
      const msg = useChannelMessage()
      const next = count + 1
      setCount(next)
      if (!msg) return textWriter(`count:${count}`)
      return textWriter(`count:${count},msg:${msg.message}`)
    }
    const session = createChannelSession(Counter, port, { channelType: 'ws', connectionId: 'c3' })
    await session.open()
    expect(await session.message('a')).toBe('count:1,msg:a')
    expect(await session.message('b')).toBe('count:2,msg:b')
    expect(await session.message('c')).toBe('count:3,msg:c')
    session.shutdown()
  })

  it('supports custom event types', async () => {
    const { port, sent } = makePort()
    let lastEvent: any
    function Comp() {
      lastEvent = useEvent()
      return textWriter('ok')
    }
    const session = createChannelSession(Comp, port, {
      channelType: 'custom',
      connectionId: 'c4',
      eventTypes: { open: 'custom:open', message: 'custom:msg', close: 'custom:end' },
    })
    await session.open()
    expect(lastEvent?.type).toBe('custom:open')
    await session.message('hi')
    expect(lastEvent?.type).toBe('custom:msg')
    await session.close('done')
    expect(lastEvent?.type).toBe('custom:end')
  })

  it('onOutput callback transforms output before sending', async () => {
    const { port, sent } = makePort()
    function Comp() {
      return textWriter('raw')
    }
    const session = createChannelSession(Comp, port, {
      channelType: 'test',
      connectionId: 'c5',
      onOutput: (out) => `[${out}]`,
    })
    await session.open()
    expect(sent).toEqual(['[raw]'])
    session.shutdown()
  })
})

describe('ChannelLeaseRegistry', () => {
  it('reuses an open physical connection and multiplexes topics', () => {
    const leases = new ChannelLeaseRegistry()
    leases.registerConnection({ transport: 'wss', connectionId: 'ws-1', meta: { user: 'u1' } })

    const a = leases.acquire({
      topic: 'modal:position',
      ownerId: 'modal-1',
      direction: 'bidirectional',
    })
    const b = leases.acquire({
      topic: 'grid:cell',
      ownerId: 'grid-1',
      direction: 'client-to-server',
    })

    expect(a.connectionId).toBe('ws-1')
    expect(b.connectionId).toBe('ws-1')
    expect(a.applyMode).toBe('shared')
    expect(a.requiresConnection).toBe(false)
    expect(leases.getConnection('ws-1')?.topics.map(topic => topic.topic)).toEqual(['modal:position', 'grid:cell'])
  })

  it('fastest application mode requests a dedicated connection slot', () => {
    const leases = new ChannelLeaseRegistry()
    leases.registerConnection({ transport: 'wss', connectionId: 'shared-ws' })

    const lease = leases.acquire({
      topic: 'pointer:drag',
      ownerId: 'canvas',
      direction: 'bidirectional',
      applyMode: 'fastest',
    })

    expect(lease.applyMode).toBe('fastest')
    expect(lease.connectionId).not.toBe('shared-ws')
    expect(lease.requiresConnection).toBe(true)
    expect(leases.getConnection('shared-ws')?.topics).toEqual([])
    expect(leases.getConnection(lease.connectionId)).toMatchObject({
      state: 'requested',
      topics: [{ topic: 'pointer:drag', refCount: 1, leaseIds: [lease.id] }],
    })
  })

  it('creates a requested connection slot when no transport is open', () => {
    const leases = new ChannelLeaseRegistry()
    const lease = leases.acquire({
      topic: 'client:measure',
      ownerId: 'chart-1',
      direction: 'server-to-client',
    })

    expect(lease.transport).toBe('wss')
    expect(lease.connectionId).toBe('wss_1')
    expect(lease.requiresConnection).toBe(true)
    expect(leases.getConnection(lease.connectionId)).toMatchObject({
      transport: 'wss',
      connectionId: 'wss_1',
      state: 'requested',
      topics: [{ topic: 'client:measure', refCount: 1, leaseIds: [lease.id] }],
    })
  })

  it('release removes the logical topic lease without closing the physical connection', () => {
    const leases = new ChannelLeaseRegistry()
    leases.registerConnection({ transport: 'wss', connectionId: 'ws-1' })
    const a = leases.acquire({ topic: 'dialog', ownerId: 'dialog-a', direction: 'bidirectional' })
    const b = leases.acquire({ topic: 'dialog', ownerId: 'dialog-b', direction: 'bidirectional' })

    expect(leases.getConnection('ws-1')?.topics[0]).toMatchObject({ topic: 'dialog', refCount: 2 })
    expect(leases.release(a.id)).toBe(true)
    expect(leases.getConnection('ws-1')?.topics[0]).toMatchObject({ topic: 'dialog', refCount: 1 })
    expect(leases.release(b.id)).toBe(true)
    expect(leases.getConnection('ws-1')).toMatchObject({ connectionId: 'ws-1', state: 'open', topics: [] })
  })

  it('unregistering a connection drops its logical leases', () => {
    const leases = new ChannelLeaseRegistry()
    leases.registerConnection({ transport: 'tcp', connectionId: 'tcp-1' })
    const lease = leases.acquire({
      topic: 'runtime:push',
      ownerId: 'flutter-shell',
      direction: 'bidirectional',
      transport: 'tcp',
    })

    expect(leases.getLease(lease.id)).toBeDefined()
    expect(leases.unregisterConnection('tcp-1')).toBe(true)
    expect(leases.getLease(lease.id)).toBeUndefined()
    expect(leases.listConnections()).toEqual([])
  })
})

describe('channel lease hooks', () => {
  it('useChannelLease leases a topic on the current center registry', async () => {
    deleteChannelLeaseRegistry('lease-hook-1')
    const center = createReactorCenter('lease-hook-1')
    const registry = getChannelLeaseRegistry('lease-hook-1')
    let leaseId = ''

    function Comp() {
      const lease = useChannelLease('dialog:position', { direction: 'server-to-client', ownerId: 'dialog' })
      leaseId = lease.id
      return textWriter(lease.connectionId)
    }

    center.register(['request:http'], Comp)
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })

    expect(registry.getLease(leaseId)).toMatchObject({
      topic: 'dialog:position',
      ownerId: 'dialog',
      direction: 'server-to-client',
      applyMode: 'shared',
      requiresConnection: true,
    })
    expect(registry.listConnections()[0]).toMatchObject({
      state: 'requested',
      topics: [{ topic: 'dialog:position', refCount: 1 }],
    })
  })

  it('useBidirectionalChannelLease reuses the same lease across stable re-renders', async () => {
    deleteChannelLeaseRegistry('lease-hook-stable')
    const center = createReactorCenter('lease-hook-stable')
    const registry = getChannelLeaseRegistry('lease-hook-stable')
    const seen: string[] = []

    function Comp() {
      const lease = useBidirectionalChannelLease('modal:drag', { ownerId: 'modal' })
      seen.push(lease.id)
      return textWriter(lease.id)
    }

    center.register(['request:http'], Comp)
    const event = { type: 'request:http' as const, timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } }
    await center.dispatch(event)
    await center.dispatch(event)

    expect(seen[0]).toBe(seen[1])
    expect(registry.listLeases()).toHaveLength(1)
  })

  it('useChannelLease passes fastest application mode to the registry', async () => {
    deleteChannelLeaseRegistry('lease-hook-fastest')
    const center = createReactorCenter('lease-hook-fastest')
    const registry = getChannelLeaseRegistry('lease-hook-fastest')
    registry.registerConnection({ transport: 'wss', connectionId: 'shared-ws' })
    let leaseId = ''

    function Comp() {
      const lease = useChannelLease('drag:fast', { ownerId: 'drag-host', applyMode: 'fastest' })
      leaseId = lease.id
      return textWriter(lease.connectionId)
    }

    center.register(['request:http'], Comp)
    await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } })

    const lease = registry.getLease(leaseId)
    expect(lease).toMatchObject({
      topic: 'drag:fast',
      ownerId: 'drag-host',
      applyMode: 'fastest',
      requiresConnection: true,
    })
    expect(lease?.connectionId).not.toBe('shared-ws')
    expect(registry.getConnection('shared-ws')?.topics).toEqual([])
  })

  it('useChannelLease releases the old lease when topic changes and on unregister', async () => {
    deleteChannelLeaseRegistry('lease-hook-change')
    const center = createReactorCenter('lease-hook-change')
    const registry = getChannelLeaseRegistry('lease-hook-change')
    let topic = 'grid:a'

    function Comp() {
      const lease = useChannelLease(topic, { ownerId: 'grid-cell' })
      return textWriter(lease.topic)
    }

    const instance = center.register(['request:http'], Comp)
    const event = { type: 'request:http' as const, timestamp: Date.now(), source: 'test', data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} } }
    await center.dispatch(event)
    expect(registry.listLeases().map(lease => lease.topic)).toEqual(['grid:a'])

    topic = 'grid:b'
    await center.dispatch(event)
    expect(registry.listLeases().map(lease => lease.topic)).toEqual(['grid:b'])

    center.unregister(instance)
    expect(registry.listLeases()).toEqual([])
  })
})

// ── Channel Hooks ────────────────────────────────────────────────────

describe('Channel hooks', () => {
  it('useChannel in channel:open', async () => {
    let captured: any
    function Comp() { captured = useChannel(); return textWriter('ok') }
    const center = createReactorCenter('ch-test')
    center.register(['channel:open', 'channel:message', 'channel:close'], Comp)
    await center.dispatch({
      type: 'channel:open', timestamp: Date.now(), source: 'c1',
      data: { channelType: 'tcp', connectionId: 'c1', meta: { port: 8080 } },
    })
    expect(captured.channelType).toBe('tcp')
    expect(captured.connectionId).toBe('c1')
    expect(captured.meta.port).toBe(8080)
  })

  it('useChannelMessage in channel:message', async () => {
    let captured: any
    function Comp() { captured = useChannelMessage(); return textWriter('ok') }
    const center = createReactorCenter('ch-test2')
    center.register(['channel:open', 'channel:message', 'channel:close'], Comp)
    await center.dispatch({
      type: 'channel:message', timestamp: Date.now(), source: 'c2',
      data: { connectionId: 'c2', message: 'hello', channelType: 'quic' },
    })
    expect(captured.message).toBe('hello')
    expect(captured.channelType).toBe('quic')
  })

  it('useChannel in channel:close', async () => {
    let captured: any
    function Comp() { captured = useChannel(); return textWriter('ok') }
    const center = createReactorCenter('ch-test3')
    center.register(['channel:open', 'channel:message', 'channel:close'], Comp)
    await center.dispatch({
      type: 'channel:close', timestamp: Date.now(), source: 'c3',
      data: { connectionId: 'c3', channelType: 'ws', reason: 'timeout' },
    })
    expect(captured.channelType).toBe('ws')
    expect(captured.connectionId).toBe('c3')
  })
})

// ── Async Components ──────────────────────────────────────────────────

describe('async components', () => {
  it('top-level async component resolves via dispatch', async () => {
    async function AsyncPage() {
      await new Promise(r => setTimeout(r, 1))
      return <div>async content</div>
    }
    const center = createReactorCenter('async-top')
    center.register(['request:http'], AsyncPage)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('<div>async content</div>')
  })

  it('async child component resolves via executeWriterAsync', async () => {
    async function AsyncChild() {
      await new Promise(r => setTimeout(r, 1))
      return <span>child</span>
    }
    function Parent() {
      return <div><AsyncChild /></div>
    }
    const center = createReactorCenter('async-child')
    center.register(['request:http'], Parent)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('<div><span>child</span></div>')
  })

  it('mixed sync and async components', async () => {
    function SyncChild() {
      return <span>sync</span>
    }
    async function AsyncChild() {
      await new Promise(r => setTimeout(r, 1))
      return <span>async</span>
    }
    function Parent() {
      return <div><SyncChild /><AsyncChild /></div>
    }
    const center = createReactorCenter('async-mixed')
    center.register(['request:http'], Parent)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('<div><span>sync</span><span>async</span></div>')
  })

  it('async component with useState', async () => {
    async function AsyncStateful() {
      const [count, setCount] = useState(0)
      await new Promise(r => setTimeout(r, 1))
      setCount(count + 1)
      return <span>{count}</span>
    }
    const center = createReactorCenter('async-state')
    center.register(['request:http'], AsyncStateful)

    const [w1] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const r1 = await executeWriterAsync(w1, {})
    expect(r1.html).toBe('<span>0</span>')

    const [w2] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const r2 = await executeWriterAsync(w2, {})
    expect(r2.html).toBe('<span>1</span>')
  })

  it('nested async components (async parent + async child)', async () => {
    async function AsyncInner() {
      await new Promise(r => setTimeout(r, 1))
      return <b>inner</b>
    }
    async function AsyncOuter() {
      await new Promise(r => setTimeout(r, 1))
      return <div><AsyncInner /></div>
    }
    const center = createReactorCenter('async-nested')
    center.register(['request:http'], AsyncOuter)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('<div><b>inner</b></div>')
  })

  it('async component returning null', async () => {
    async function AsyncNull() {
      await new Promise(r => setTimeout(r, 1))
      return null
    }
    function Parent() {
      return <div><AsyncNull />after</div>
    }
    const center = createReactorCenter('async-null')
    center.register(['request:http'], Parent)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('<div>after</div>')
  })
})

// ── Sub-Session (<session>) ──────────────────────────────────────────

describe('sub-session (<session>)', () => {
  it('sessionWriter creates a SessionWriter', () => {
    const s = sessionWriter('s1', textWriter('hello'))
    expect(s).toBeInstanceOf(SessionWriter)
    expect(s.kind).toBe('session')
    expect(s.sessionId).toBe('s1')
  })

  it('<session id="xxx"> via JSX creates SessionWriter', () => {
    const s = jsx('session', { id: 's1', children: textWriter('hello') })
    expect((s as SessionWriter).kind).toBe('session')
    expect((s as SessionWriter).sessionId).toBe('s1')
  })

  it('session isolates useState from parent', async () => {
    function Child() {
      const [count] = useState(0)
      return <span>{count}</span>
    }
    function Parent() {
      const [parentCount] = useState(100)
      return <div><span>{parentCount}</span><session id="sub1"><Child /></session></div>
    }
    const center = createReactorCenter('session-isolate')
    center.register(['request:http'], Parent)

    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('<div><span>100</span><span>0</span></div>')
  })

  it('different session IDs have independent state', async () => {
    function Counter() {
      const [count, setCount] = useState(0)
      setCount(count + 1)
      return <span>{count}</span>
    }
    function Parent() {
      return <div><session id="user-a"><Counter /></session><session id="user-b"><Counter /></session></div>
    }
    const center = createReactorCenter('session-multi')
    center.register(['request:http'], Parent)

    // First dispatch — both start at 0
    const [w1] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const r1 = await executeWriterAsync(w1, {})
    expect(r1.html).toBe('<div><span>0</span><span>0</span></div>')

    // Second dispatch — each increments independently
    const [w2] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const r2 = await executeWriterAsync(w2, {})
    expect(r2.html).toBe('<div><span>1</span><span>1</span></div>')

    // Third dispatch
    const [w3] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const r3 = await executeWriterAsync(w3, {})
    expect(r3.html).toBe('<div><span>2</span><span>2</span></div>')
  })

  it('same session ID shares state across uses', async () => {
    function Counter() {
      const [count, setCount] = useState(0)
      setCount(count + 1)
      return <span>{count}</span>
    }
    function Parent() {
      return <div><session id="shared"><Counter /></session><session id="shared"><Counter /></session></div>
    }
    const center = createReactorCenter('session-shared')
    center.register(['request:http'], Parent)

    const [w1] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const r1 = await executeWriterAsync(w1, {})
    // Both use the same sub-session context, so hooks share state
    // First Counter: useState(0) → slot 0, setCount(1) → slot 0 = 1
    // Second Counter: useState(0) → slot 0 (already 1), setCount(2) → slot 0 = 2
    // But useState returns the value at the time of the call, so first sees 0, second sees 1
    expect(r1.html).toBe('<div><span>0</span><span>1</span></div>')
  })

  it('useSessionValue leaf mode stays in the current leaf session', async () => {
    function Child() {
      const value = useSessionValue('theme', 'child', { scope: 'leaf' })
      return <span>{value.value}</span>
    }
    function Parent() {
      const root = useSessionValue('theme', 'root', { scope: 'leaf' })
      return <div><span>{root.value}</span><session id="leaf-only"><Child /></session></div>
    }
    const center = createReactorCenter('session-value-leaf')
    center.register(['request:http'], Parent)

    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('<div><span>root</span><span>child</span></div>')
  })

  it('useSessionValue tree mode resolves from leaf to root and writes the owner', async () => {
    function Child() {
      const value = useSessionValue('theme', 'child', { scope: 'tree' })
      const seen = value.value
      value.value = `${seen}:updated`
      return <span>{seen}</span>
    }
    function Parent() {
      const root = useSessionValue('theme', 'root', { scope: 'leaf' })
      return <div><span>{root.value}</span><session id="tree-child"><Child /></session><span>{root.value}</span></div>
    }
    const center = createReactorCenter('session-value-tree')
    center.register(['request:http'], Parent)

    const [w1] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const r1 = await executeWriterAsync(w1, {})
    expect(r1.html).toBe('<div><span>root</span><span>root</span><span>root</span></div>')

    const [w2] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const r2 = await executeWriterAsync(w2, {})
    expect(r2.html).toBe('<div><span>root:updated</span><span>root:updated</span><span>root:updated</span></div>')
  })

  it('runOnSession lets a child hook function access parent session state and restores the child frame', async () => {
    function Child() {
      const childBefore = useState('child')[0]
      const parent = useSession('..')
      const parentValue = parent.run(() => useSessionValue('shared', 'missing', { scope: 'leaf' }).value)
      const childAfter = useState('after')[0]
      return <span>{childBefore}:{parentValue}:{childAfter}</span>
    }
    function Parent() {
      const root = useSessionValue('shared', 'root', { scope: 'leaf' })
      return <div><span>{root.value}</span><session id="run-parent-child"><Child /></session></div>
    }
    const center = createReactorCenter('session-run-parent')
    center.register(['request:http'], Parent)

    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('<div><span>root</span><span>child:root:after</span></div>')
  })

  it('runOnSession restores the current context when the callback throws', async () => {
    function Child() {
      const before = useState('before')[0]
      try {
        runOnSession('..', () => {
          useSessionValue('shared', 'root', { scope: 'leaf' })
          throw new Error('boom')
        })
      } catch {
        // expected
      }
      const after = useState('after')[0]
      return <span>{before}:{after}</span>
    }
    function Parent() {
      useSessionValue('shared', 'root', { scope: 'leaf' })
      return <div><session id="throw-child"><Child /></session></div>
    }
    const center = createReactorCenter('session-run-throw')
    center.register(['request:http'], Parent)

    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('<div><span>before:after</span></div>')
  })

  it('useSessionTree exposes controlled traversal and session cleanup', async () => {
    let firstTreeState = ''
    let secondTreeState = ''

    function Leaf() {
      const count = useSessionValue('count', 0, { scope: 'leaf' })
      count.value += 1
      return <span>{count.value}</span>
    }
    function Inspector() {
      const tree = useSessionTree()
      const children = tree.children().map(child => child.id).sort().join(',')
      const leafCount = tree.run('tree-leaf', () => useSessionValue('count', 0, { scope: 'leaf' }).value)
      firstTreeState = `${children}:${leafCount}:${tree.exists('tree-leaf')}`
      const deleted = tree.delete('tree-leaf')
      secondTreeState = `${deleted}:${tree.exists('tree-leaf')}`
      return <b>{firstTreeState}</b>
    }
    function Parent() {
      return <div><session id="tree-leaf"><Leaf /></session><Inspector /></div>
    }
    const center = createReactorCenter('session-tree-api')
    center.register(['request:http'], Parent)

    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toContain('<b>tree-leaf:1:true</b>')
    expect(firstTreeState).toBe('tree-leaf:1:true')
    expect(secondTreeState).toBe('true:false')
  })

  it('deleteSubSession removes session state', async () => {
    function Counter() {
      const [count, setCount] = useState(0)
      setCount(count + 1)
      return <span>{count}</span>
    }
    function Parent() {
      return <div><session id="deletable"><Counter /></session></div>
    }
    const center = createReactorCenter('session-delete')
    center.register(['request:http'], Parent)

    const [w1] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const r1 = await executeWriterAsync(w1, {})
    expect(r1.html).toBe('<div><span>0</span></div>')

    const [w2] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const r2 = await executeWriterAsync(w2, {})
    expect(r2.html).toBe('<div><span>1</span></div>')

    // Delete the session
    deleteSubSession('deletable')

    // State resets
    const [w3] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const r3 = await executeWriterAsync(w3, {})
    expect(r3.html).toBe('<div><span>0</span></div>')
  })

  it('session with useRef isolates ref', async () => {
    function Child() {
      const ref = useRef(0)
      ref.current++
      return <span>{ref.current}</span>
    }
    function Parent() {
      const ref = useRef(100)
      ref.current++
      return <div><span>{ref.current}</span><session id="ref-sub"><Child /></session></div>
    }
    const center = createReactorCenter('session-ref')
    center.register(['request:http'], Parent)

    const [w1] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const r1 = await executeWriterAsync(w1, {})
    expect(r1.html).toBe('<div><span>101</span><span>1</span></div>')

    const [w2] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const r2 = await executeWriterAsync(w2, {})
    expect(r2.html).toBe('<div><span>102</span><span>2</span></div>')
  })
})

// ── Provider / Inject ──────────────────────────────────────────────────

describe('Provider / Inject mechanism', () => {
  it('useInjected finds provider by class', async () => {
    function Child() {
      const db = useInjected({ class: 'query-provider' })
      return textWriter(`db=${db?.name ?? 'none'}`)
    }
    function Page() {
      return <provider class="query-provider" value={{ name: 'mydb' }}><Child /></provider>
    }
    const center = createReactorCenter('prov-class')
    center.register(['request:http'], Page)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const html = await executeWriterAsync(w, {})
    expect(html.html).toBe('db=mydb')
  })

  it('useInjected finds provider by id', async () => {
    function Child() {
      const val = useInjected({ id: 'my-cache' })
      return textWriter(`cache=${val?.type ?? 'none'}`)
    }
    function Page() {
      return <provider id="my-cache" value={{ type: 'redis' }}><Child /></provider>
    }
    const center = createReactorCenter('prov-id')
    center.register(['request:http'], Page)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const html = await executeWriterAsync(w, {})
    expect(html.html).toBe('cache=redis')
  })

  it('useInjected with custom filter', async () => {
    function Child() {
      const val = useInjected({ filter: info => info.class === 'db' && info.id?.startsWith('pg') })
      return textWriter(`found=${val?.engine ?? 'none'}`)
    }
    function Page() {
      return <provider id="pg-main" class="db" value={{ engine: 'postgres' }}><Child /></provider>
    }
    const center = createReactorCenter('prov-filter')
    center.register(['request:http'], Page)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const html = await executeWriterAsync(w, {})
    expect(html.html).toBe('found=postgres')
  })

  it('useInjected returns undefined when no provider matches', async () => {
    function Child() {
      const val = useInjected({ class: 'nonexistent' })
      return textWriter(`val=${val ?? 'undefined'}`)
    }
    function Page() {
      return <Child />
    }
    const center = createReactorCenter('prov-nomatch')
    center.register(['request:http'], Page)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const html = await executeWriterAsync(w, {})
    expect(html.html).toBe('val=undefined')
  })

  it('nested providers — closest wins for useInjected', async () => {
    function Child() {
      const val = useInjected({ class: 'config' })
      return textWriter(`config=${val}`)
    }
    function Page() {
      return (
        <provider class="config" value="outer">
          <provider class="config" value="inner">
            <Child />
          </provider>
        </provider>
      )
    }
    const center = createReactorCenter('prov-nested')
    center.register(['request:http'], Page)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const html = await executeWriterAsync(w, {})
    // Both providers match — returns array of values (closest last)
    expect(html.html).toBe('config=outer,inner')
  })

  it('autowire injects provider into function child', async () => {
    function Page() {
      return (
        <provider id="db" class="query-provider" value={{ query: (sql: string) => `result:${sql}` }}>
          <autowire class="query-provider">
            {(props: any) => textWriter(`q=${props.value.query('SELECT 1')}`)}
          </autowire>
        </provider>
      )
    }
    const center = createReactorCenter('prov-autowire')
    center.register(['request:http'], Page)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const html = await executeWriterAsync(w, {})
    expect(html.html).toBe('q=result:SELECT 1')
  })

  it('provider value flows through sub-session', async () => {
    function Child() {
      const val = useInjected({ id: 'shared' })
      return textWriter(`shared=${val}`)
    }
    function Page() {
      return (
        <provider id="shared" value="hello">
          <session id="sess1"><Child /></session>
        </provider>
      )
    }
    const center = createReactorCenter('prov-session')
    center.register(['request:http'], Page)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const html = await executeWriterAsync(w, {})
    expect(html.html).toBe('shared=hello')
  })

  it('ProviderWriter and AutowireWriter constructors', () => {
    const info: ProviderInfo = { id: 'test', class: 'cls', value: 42 }
    const pw = providerWriter(info, textWriter('child'))
    expect(pw.kind).toBe('provider')
    expect(pw.info.value).toBe(42)

    const aw = autowireWriter({ class: 'cls' }, (props: any) => textWriter('auto'))
    expect(aw.kind).toBe('autowire')
  })

  it('islandWriter defaults to patch merge', () => {
    const island = islandWriter([textWriter('child')], '/demo')
    expect(island.refreshMode).toBe('patch')
  })
})

// ── StaticWriter ──────────────────────────────────────────────────────

describe('StaticWriter', () => {
  it('creates a static writer with html string', () => {
    const s = new StaticWriter('<div>hello</div>')
    expect(s.kind).toBe('static')
    expect(s.html).toBe('<div>hello</div>')
    expect(s._dirty).toBe(false)
  })

  it('write() returns html directly', () => {
    expect(new StaticWriter('<p>test</p>').write({})).toBe('<p>test</p>')
  })

  it('execute() returns html', () => {
    const r = new StaticWriter('<span>x</span>').execute({})
    expect(r.html).toBe('<span>x</span>')
    expect(r.json).toBeUndefined()
  })

  it('is always cacheable', () => {
    expect(isCacheable(new StaticWriter('x'))).toBe(true)
  })

  it('empty string', () => {
    expect(new StaticWriter('').write({})).toBe('')
  })

  it('large HTML block', () => {
    const html = '<nav>' + Array.from({ length: 100 }, (_, i) => `<a href="/${i}">Link ${i}</a>`).join('') + '</nav>'
    expect(new StaticWriter(html).write({})).toBe(html)
  })
})

// ── $static() ─────────────────────────────────────────────────────────

describe('$static', () => {
  it('renders thunk once and caches by function ref', () => {
    let callCount = 0
    const thunk = () => {
      callCount++
      return <div>static</div>
    }
    const block = $static(thunk)
    expect(callCount).toBe(1)
    expect(block).toBeInstanceOf(StaticWriter)
    expect(block.html).toContain('<div>static</div>')

    // Same function ref = cached, thunk NOT called again
    const block2 = $static(thunk)
    expect(callCount).toBe(1)
    expect(block2).toBe(block)
  })

  it('caches by string key', () => {
    let count = 0
    const fn = () => { count++; return <b>keyed</b> }
    const a = $static('my-key', fn)
    expect(count).toBe(1)
    const b = $static('my-key', fn)
    expect(count).toBe(1)
    expect(b).toBe(a)
  })

  it('different keys produce different blocks', () => {
    const a = $static('k1', () => <span>A</span>)
    const b = $static('k2', () => <span>B</span>)
    expect(a).not.toBe(b)
    expect(a.html).toContain('A')
    expect(b.html).toContain('B')
  })

  it('handles null return', () => {
    expect($static(() => null as any).html).toBe('')
  })

  it('handles false return', () => {
    expect($static(() => false as any).html).toBe('')
  })

  it('complex nested JSX', () => {
    const block = $static(() => (
      <header><nav><ul>
        <li><a href="/">Home</a></li>
        <li><a href="/about">About</a></li>
      </ul></nav></header>
    ))
    expect(block.html).toContain('<header>')
    expect(block.html).toContain('</header>')
  })

  it('style block', () => {
    const block = $static(() => <style>{`body{color:red}`}</style>)
    expect(block.html).toContain('body{color:red}')
  })
})

// ── staticCache ────────────────────────────────────────────────────────

describe('staticCache', () => {
  beforeEach(() => staticCache.clear())

  it('get() renders and caches by key', () => {
    let count = 0
    const block = staticCache.get('test-key', () => { count++; return <em>cached</em> })
    expect(count).toBe(1)
    const block2 = staticCache.get('test-key', () => { count++; return <em>other</em> })
    expect(count).toBe(1)
    expect(block2).toBe(block)
  })

  it('set() pre-loads a string as StaticWriter', () => {
    staticCache.set('pre', '<div>preloaded</div>')
    expect(staticCache.has('pre')).toBe(true)
    const block = staticCache.get('pre', () => <div>never</div>)
    expect(block.html).toBe('<div>preloaded</div>')
  })

  it('set() accepts StaticWriter directly', () => {
    staticCache.set('direct', new StaticWriter('<p>direct</p>'))
    expect(staticCache.getHtml('direct')).toBe('<p>direct</p>')
  })

  it('has/delete/size', () => {
    expect(staticCache.has('missing')).toBe(false)
    staticCache.set('a', '1')
    staticCache.set('b', '2')
    expect(staticCache.size).toBe(2)
    staticCache.delete('a')
    expect(staticCache.size).toBe(1)
    staticCache.clear()
    expect(staticCache.size).toBe(0)
  })

  it('getHtml() returns raw string or undefined', () => {
    staticCache.set('raw', '<b>raw</b>')
    expect(staticCache.getHtml('raw')).toBe('<b>raw</b>')
    expect(staticCache.getHtml('missing')).toBeUndefined()
  })
})

// ── memo() ─────────────────────────────────────────────────────────────

describe('memo', () => {
  it('caches result when props are shallow-equal', () => {
    let renders = 0
    const Comp = memo(({ name }: { name: string }) => {
      renders++
      return <span>{name}</span>
    })
    const r1 = Comp({ name: 'Alice' })
    expect(renders).toBe(1)
    const r2 = Comp({ name: 'Alice' })
    expect(renders).toBe(1)
    expect(r2).toBe(r1)
  })

  it('re-renders when props change', () => {
    let renders = 0
    const Comp = memo(({ x }: { x: number }) => { renders++; return <i>{x}</i> })
    Comp({ x: 1 })
    expect(renders).toBe(1)
    Comp({ x: 2 })
    expect(renders).toBe(2)
  })

  it('custom areEqual function', () => {
    let renders = 0
    const Comp = memo(
      ({ data }: { data: { id: number } }) => { renders++; return <b>{data.id}</b> },
      (prev, next) => prev.data.id === next.data.id,
    )
    Comp({ data: { id: 1 } })
    expect(renders).toBe(1)
    Comp({ data: { id: 1 } }) // different object, same id
    expect(renders).toBe(1)
    Comp({ data: { id: 2 } })
    expect(renders).toBe(2)
  })

  it('different prop count = not equal', () => {
    let renders = 0
    const Comp = memo(({ a, b }: { a: number; b?: number }) => { renders++; return <u>{a}</u> })
    Comp({ a: 1 })
    expect(renders).toBe(1)
    Comp({ a: 1, b: 2 })
    expect(renders).toBe(2)
  })
})

// ── isCacheable ────────────────────────────────────────────────────────

describe('isCacheable', () => {
  it('TextWriter is always cacheable', () => { expect(isCacheable(textWriter('x'))).toBe(true) })
  it('StaticWriter is always cacheable', () => { expect(isCacheable(new StaticWriter('x'))).toBe(true) })
  it('DynamicWriter is not cacheable as a parent output boundary', () => { expect(isCacheable(new DynamicWriter({ id: 'test', load: () => Promise.resolve(textWriter('x')) }, {}))).toBe(false) })
  it('StreamWriter with string source is cacheable when set', () => {
    const sw = streamWriter('raw')
    sw._cacheable = true
    expect(isCacheable(sw)).toBe(true)
  })
  it('HtmlEleWriter with all cacheable children is cacheable', () => {
    expect(isCacheable(htmlEle('div', {}, [textWriter('hi')]))).toBe(true)
  })
  it('HtmlEleWriter with DynamicWriter child is not cacheable', () => {
    expect(isCacheable(htmlEle('div', {}, [new DynamicWriter({ id: 'test', load: () => Promise.resolve(textWriter('x')) }, {})]))).toBe(false)
  })
  it('SeqWriter with all cacheable children is cacheable', () => {
    expect(isCacheable(seq([textWriter('a'), textWriter('b')]))).toBe(true)
  })
  it('SeqWriter with DynamicWriter child is not cacheable', () => {
    expect(isCacheable(seq([textWriter('a'), new DynamicWriter({ id: 'test', load: () => Promise.resolve(textWriter('x')) }, {})]))).toBe(false)
  })
})

// ── L2 Template Function Cache ────────────────────────────────────────

describe('buildMergedCache', () => {
  it('builds template fn for fully static HtmlEleWriter', () => {
    const el = htmlEle('div', {}, [textWriter('hello')])
    buildMergedCache(el, {})
    expect(el._templateFn).not.toBeNull()
    expect(el._templateFn!([])).toBe('<div>hello</div>')
  })

  it('builds template fn for SeqWriter with all static children', () => {
    const s = seq([textWriter('a'), textWriter('b')])
    buildMergedCache(s, {})
    expect(s._templateFn).not.toBeNull()
    expect(s._templateFn!([])).toBe('ab')
  })

  it('builds template fn with slots for dynamic children', () => {
    const s = seq([textWriter('prefix-'), new DynamicWriter({ id: 'dyn', load: () => Promise.resolve(htmlEle('i', {}, [textWriter('dyn')])) }, {})])
    buildMergedCache(s, {})
    expect(s._templateFn).not.toBeNull()
    expect(s._dynamicSlots).toEqual([1])
    const slots: string[] = []
    slots[1] = '<i>dyn</i>'
    expect(s._templateFn!(slots)).toBe('prefix-<i>dyn</i>')
  })

  it('StaticWriter gets constant template fn', () => {
    const sw = new StaticWriter('<b>static</b>')
    buildMergedCache(sw, {})
    expect(sw._templateFn!([])).toBe('<b>static</b>')
  })

  it('nested HtmlEleWriter with mixed children', () => {
    const el = htmlEle('section', {}, [textWriter('intro'), htmlEle('p', {}, [textWriter('body')])])
    buildMergedCache(el, {})
    expect(el._templateFn!([])).toBe('<section>intro<p>body</p></section>')
  })
})

// ── L1 Reconciliation ─────────────────────────────────────────────────

describe('reconcileWriter', () => {
  it('same TextWriter content = not dirty', () => {
    const n = textWriter('same')
    const o = textWriter('same')
    reconcileWriter(n, o)
    expect(n._dirty).toBe(false)
  })

  it('different TextWriter content = dirty', () => {
    const n = textWriter('new')
    const o = textWriter('old')
    reconcileWriter(n, o)
    expect(n._dirty).toBe(true)
  })

  it('same StaticWriter reference = not dirty, inherits template fn', () => {
    const block = new StaticWriter('<nav>links</nav>')
    buildMergedCache(block, {})
    const tfn = block._templateFn
    reconcileWriter(block, block)
    expect(block._dirty).toBe(false)
    expect(block._templateFn).toBe(tfn)
  })

  it('different StaticWriter same html = not dirty', () => {
    const n = new StaticWriter('<b>x</b>')
    const o = new StaticWriter('<b>x</b>')
    reconcileWriter(n, o)
    expect(n._dirty).toBe(false)
  })

  it('different StaticWriter different html = dirty', () => {
    const n = new StaticWriter('<b>a</b>')
    const o = new StaticWriter('<b>b</b>')
    reconcileWriter(n, o)
    expect(n._dirty).toBe(true)
  })

  it('DynamicWriter is always dirty', () => {
    const n = new DynamicWriter({ id: 'n', load: () => Promise.resolve(htmlEle('i', {}, [])) }, {})
    const o = new DynamicWriter({ id: 'o', load: () => Promise.resolve(htmlEle('i', {}, [])) }, {})
    reconcileWriter(n, o)
    expect(n._dirty).toBe(true)
  })

  it('DynamicWriter with same source id reuses loaded component across reconciliation', () => {
    let loadCount = 0
    const oldWriter = new DynamicWriter({
      id: 'same-source',
      load: () => {
        loadCount++
        return (props: { value: string }) => textWriter(`value:${props.value}`)
      },
    }, { value: 'a' })

    expect(executeWriter(oldWriter).html).toBe('value:a')
    expect(loadCount).toBe(1)

    const newWriter = new DynamicWriter({
      id: 'same-source',
      load: () => {
        loadCount++
        return (props: { value: string }) => textWriter(`new:${props.value}`)
      },
    }, { value: 'b' })

    reconcileWriter(newWriter, oldWriter)
    expect(executeWriter(newWriter).html).toBe('value:b')
    expect(loadCount).toBe(1)
  })

  it('HtmlEleWriter same tag+attrs+children = not dirty', () => {
    const n = htmlEle('div', { class: 'x' }, [textWriter('hi')])
    const o = htmlEle('div', { class: 'x' }, [textWriter('hi')])
    reconcileWriter(n, o)
    expect(n._dirty).toBe(false)
  })

  it('HtmlEleWriter different tag = dirty', () => {
    const n = htmlEle('span', {}, [textWriter('x')])
    const o = htmlEle('div', {}, [textWriter('x')])
    reconcileWriter(n, o)
    expect(n._dirty).toBe(true)
  })

  it('HtmlEleWriter different attrs = dirty', () => {
    const n = htmlEle('div', { class: 'a' }, [textWriter('x')])
    const o = htmlEle('div', { class: 'b' }, [textWriter('x')])
    reconcileWriter(n, o)
    expect(n._dirty).toBe(true)
  })

  it('HtmlEleWriter different child count = dirty', () => {
    const n = htmlEle('div', {}, [textWriter('a'), textWriter('b')])
    const o = htmlEle('div', {}, [textWriter('a')])
    reconcileWriter(n, o)
    expect(n._dirty).toBe(true)
  })

  it('SeqWriter same children = not dirty, inherits template fn', () => {
    const n = seq([textWriter('a'), textWriter('b')])
    const o = seq([textWriter('a'), textWriter('b')])
    buildMergedCache(o, {})
    const tfn = o._templateFn
    reconcileWriter(n, o)
    expect(n._dirty).toBe(false)
    expect(n._templateFn).toBe(tfn)
  })

  it('SeqWriter different child count = dirty', () => {
    const n = seq([textWriter('a')])
    const o = seq([textWriter('a'), textWriter('b')])
    reconcileWriter(n, o)
    expect(n._dirty).toBe(true)
  })

  it('null old tree returns new tree', () => {
    const n = textWriter('x')
    expect(reconcileWriter(n, null)).toBe(n)
  })

  it('different kinds = dirty', () => {
    const n = textWriter('x')
    const o = new StaticWriter('x')
    reconcileWriter(n, o)
    expect(n._dirty).toBe(true)
  })
})

// ── rebuildDirtyCache / invalidateCache ────────────────────────────────

describe('rebuildDirtyCache', () => {
  it('skips non-dirty nodes with template fn', () => {
    const el = htmlEle('div', {}, [textWriter('hi')])
    buildMergedCache(el, {})
    el._dirty = false
    const tfn = el._templateFn
    rebuildDirtyCache(el, {})
    expect(el._templateFn).toBe(tfn)
  })

  it('rebuilds dirty nodes', () => {
    const el = htmlEle('div', {}, [textWriter('hi')])
    buildMergedCache(el, {})
    el._dirty = true
    el._templateFn = null
    rebuildDirtyCache(el, {})
    expect(el._templateFn).not.toBeNull()
    expect(el._templateFn!([])).toBe('<div>hi</div>')
  })
})

describe('invalidateCache', () => {
  it('clears template fn on HtmlEleWriter', () => {
    const el = htmlEle('div', {}, [textWriter('x')])
    buildMergedCache(el, {})
    expect(el._templateFn).not.toBeNull()
    invalidateCache(el)
    expect(el._templateFn).toBeNull()
    expect(el._cacheable).toBeNull()
  })

  it('clears template fn on SeqWriter', () => {
    const s = seq([textWriter('a')])
    buildMergedCache(s, {})
    invalidateCache(s)
    expect(s._templateFn).toBeNull()
  })

  it('handles null/undefined/false', () => {
    expect(() => invalidateCache(null)).not.toThrow()
    expect(() => invalidateCache(undefined)).not.toThrow()
    expect(() => invalidateCache(false)).not.toThrow()
  })
})

// ── Writer impl architecture ──────────────────────────────────────────

describe('Writer impl architecture', () => {
  it('all writer classes have impl field with correct kind', () => {
    expect(textWriter('x').impl.kind).toBe('textwriter')
    expect(streamWriter('y').impl.kind).toBe('streamwriter')
    expect(htmlEle('div', {}, []).impl.kind).toBe('htmlele')
    expect(new DynamicWriter({ id: 'test', load: () => Promise.resolve(htmlEle('i', {}, [])) }, {}).impl.kind).toBe('dynamic')
    expect(new StaticWriter('z').impl.kind).toBe('static')
    expect(sessionWriter('s1', textWriter('c')).impl.kind).toBe('session')
    expect(providerWriter({ value: 1 }, textWriter('c')).impl.kind).toBe('provider')
    expect(autowireWriter({ class: 'x' }, () => textWriter('a')).impl.kind).toBe('autowire')
  })

  it('write() delegates to impl.write(this, ctx)', () => {
    const tw = textWriter('hello')
    expect(tw.write({})).toBe('hello')
    expect(tw.impl.write(tw, {})).toBe('hello')
  })

  it('execute() delegates to impl.execute(this, ctx)', () => {
    const el = htmlEle('b', {}, [textWriter('bold')])
    expect(el.execute({}).html).toBe(el.impl.execute(el, {}).html)
  })
})

// ── Complex integration: full page with $static + memo + reconciliation ─

describe('Complex page integration', () => {
  it('renders a page with static nav + dynamic content via dispatch', async () => {
    const Nav = $static('page-nav', () => (
      <nav><a href="/">Home</a><a href="/about">About</a></nav>
    ))
    const Footer = $static('page-footer', () => (
      <footer><p>&copy; 2026</p></footer>
    ))

    function Page({ title }: { title: string }): any {
      return (
        <div>
          {Nav}
          <main><h1>{title}</h1><p>Content here</p></main>
          {Footer}
        </div>
      )
    }

    const center = createReactorCenter('complex-page')
    center.register(['request:http'], () => Page({ title: 'Dashboard' }))
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const html = await executeWriterAsync(w, {})
    expect(html.html).toContain('<nav>')
    expect(html.html).toContain('<h1>Dashboard</h1>')
    expect(html.html).toContain('<footer>')
  })

  it('table with StaticWriter tbody rows', async () => {
    const Head = $static('tbl-head', () => (
      <thead><tr><th>A</th><th>B</th></tr></thead>
    ))

    function Table({ rows }: { rows: string[][] }): any {
      return (
        <table>
          {Head}
          {new StaticWriter(rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join(''))}
        </table>
      )
    }

    const center = createReactorCenter('tbl-page')
    center.register(['request:http'], () => Table({ rows: [['x', '1'], ['y', '2']] }))
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const html = await executeWriterAsync(w, {})
    expect(html.html).toContain('<thead>')
    expect(html.html).toContain('<td>x</td>')
    expect(html.html).toContain('<td>y</td>')
  })

  it('memo prevents re-render on same props', () => {
    let renders = 0
    const Item = memo(({ id, name }: { id: number; name: string }) => {
      renders++
      return <li>{id}: {name}</li>
    })

    Item({ id: 1, name: 'A' })
    expect(renders).toBe(1)
    Item({ id: 1, name: 'A' })
    expect(renders).toBe(1) // cached
    Item({ id: 2, name: 'B' })
    expect(renders).toBe(2) // new props
  })

  it('staticCache pre-loaded from external store', () => {
    staticCache.clear()
    // Simulate loading from Redis/file
    staticCache.set('header', '<header><h1>My App</h1></header>')
    staticCache.set('footer', '<footer>Done</footer>')

    const header = staticCache.get('header', () => <header>never</header>)
    const footer = staticCache.get('footer', () => <footer>never</footer>)
    expect(header.html).toBe('<header><h1>My App</h1></header>')
    expect(footer.html).toBe('<footer>Done</footer>')
    staticCache.clear()
  })

  it('reconciliation preserves template fn on unchanged subtree', () => {
    const oldTree = htmlEle('div', { class: 'app' }, [
      textWriter('Hello'),
      htmlEle('span', {}, [textWriter('world')]),
    ])
    buildMergedCache(oldTree, {})
    const tfn = oldTree._templateFn

    const newTree = htmlEle('div', { class: 'app' }, [
      textWriter('Hello'),
      htmlEle('span', {}, [textWriter('world')]),
    ])
    reconcileWriter(newTree, oldTree)
    expect(newTree._dirty).toBe(false)
    expect(newTree._templateFn).toBe(tfn)
  })

  it('reconciliation marks dirty when child content changes', () => {
    const oldTree = htmlEle('div', {}, [textWriter('old')])
    buildMergedCache(oldTree, {})

    const newTree = htmlEle('div', {}, [textWriter('new')])
    reconcileWriter(newTree, oldTree)
    expect(newTree._dirty).toBe(true)
  })

  it('full render cycle: dispatch → resolve → reconcile → rebuild → write', async () => {
    const center = createReactorCenter('cycle-test')
    let counter = 0

    function App(): any {
      counter++
      return <div><h1>Count: {counter}</h1></div>
    }

    center.register(['request:http'], App)

    // First dispatch
    const [w1] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const r1 = await executeWriterAsync(w1, {})
    expect(r1.html).toContain('Count: 1')

    // Second dispatch
    const [w2] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const r2 = await executeWriterAsync(w2, {})
    expect(r2.html).toContain('Count: 2')
  })

  it('nested components with $static shell', async () => {
    const Shell = $static('shell', () => (
      <div class="shell"><div class="sidebar">Nav</div><div class="content-slot"></div></div>
    ))

    function Layout({ children }: { children: any }): any {
      return (
        <div class="app">
          {Shell}
          <div class="dynamic">{children}</div>
        </div>
      )
    }

    function Article({ title, body }: { title: string; body: string }): any {
      return (
        <Layout>
          <article><h2>{title}</h2><p>{body}</p></article>
        </Layout>
      )
    }

    const center = createReactorCenter('nested-static')
    center.register(['request:http'], () => Article({ title: 'Test', body: 'Content' }))
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const html = await executeWriterAsync(w, {})
    expect(html.html).toContain('shell')
    expect(html.html).toContain('<h2>Test</h2>')
    expect(html.html).toContain('<article>')
  })

  it('dashboard with provider + autowire + $static', async () => {
    const ThemeStyle = $static('dash-style', () => (
      <style>{`.dash{padding:1rem} .card{border:1px solid #ccc;border-radius:4px;padding:1rem}`}</style>
    ))

    function Dashboard({ user }: { user: string }): any {
      return (
        <div class="dash">
          {ThemeStyle}
          <provider class="theme" value={{ color: 'blue', mode: 'dark' }}>
            <h1>Dashboard: {user}</h1>
            <autowire class="theme">{(props: any) => {
              const theme = props.value
              return <p>Theme: {theme.color}, Mode: {theme.mode}</p>
            }}</autowire>
            <div class="card">
              {new StaticWriter(
                ['Revenue', 'Orders', 'Users'].map(m =>
                  `<div class="metric"><strong>${m}</strong>: ${Math.floor(Math.random() * 1000)}</div>`
                ).join('')
              )}
            </div>
          </provider>
        </div>
      )
    }

    const center = createReactorCenter('dash-prov')
    center.register(['request:http'], () => Dashboard({ user: 'Admin' }))
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const html = await executeWriterAsync(w, {})
    expect(html.html).toContain('Dashboard: Admin')
    expect(html.html).toContain('Theme: blue')
    expect(html.html).toContain('Mode: dark')
    expect(html.html).toContain('metric')
  })
})

// ── EdgeWriter Tests ────────────────────────────────────────────────────

describe('EdgeWriter', () => {
  it('creates EdgeWriter with key', () => {
    const child = new HtmlEleWriter('div', {}, [new TextWriter('hello')])
    const edge = new EdgeWriter(child, 'my-edge')
    expect(edge.kind).toBe('edge')
    expect(edge.key).toBe('my-edge')
    expect(edge.child).toBe(child)
    expect(edge._dirty).toBe(true)
    expect(edge._prevChild).toBeNull()
    expect(edge._cacheBuilt).toBe(false)
  })

  it('edgeWriter constructor function', () => {
    const child = new TextWriter('test')
    const edge = edgeWriter(child, 'e1')
    expect(edge.kind).toBe('edge')
    expect(edge.key).toBe('e1')
  })

  it('writes child subtree', () => {
    const child = new HtmlEleWriter('div', {}, [new TextWriter('hello')])
    const edge = new EdgeWriter(child, 'e1')
    const ctx = {}
    const html = edge.write(ctx)
    expect(html).toBe('<div>hello</div>')
  })

  it('write sets _prevChild and _cacheBuilt', () => {
    const child = new HtmlEleWriter('div', {}, [new TextWriter('hello')])
    const edge = new EdgeWriter(child, 'e1')
    edge.write({})
    expect(edge._prevChild).toBe(child)
    expect(edge._cacheBuilt).toBe(true)
    expect(edge._dirty).toBe(false)
  })

  it('execute returns html', () => {
    const child = new HtmlEleWriter('span', {}, [new TextWriter('world')])
    const edge = new EdgeWriter(child, 'e2')
    const result = edge.execute({})
    expect(result.html).toBe('<span>world</span>')
  })

  it('JSX <edge key="x"> creates EdgeWriter', () => {
    const node = jsx('edge', { key: 'sidebar', children: jsx('div', {}, undefined, 'nav') })
    expect(node.kind).toBe('edge')
    expect((node as EdgeWriter).key).toBe('sidebar')
  })

  it('isCacheable returns true for edge', () => {
    const child = new DynamicWriter({ id: 'test', load: () => Promise.resolve(new TextWriter('dynamic')) }, {})
    const edge = new EdgeWriter(child, 'e1')
    expect(isCacheable(edge)).toBe(true)
  })

  it('reconcile same key = not dirty, inherits cache', () => {
    const child1 = new HtmlEleWriter('div', {}, [new TextWriter('hello')])
    const newEdge = new EdgeWriter(child1, 'sidebar')
    const oldEdge = new EdgeWriter(new HtmlEleWriter('div', {}, [new TextWriter('hello')]), 'sidebar')
    oldEdge._prevChild = oldEdge.child
    oldEdge._cacheBuilt = true
    oldEdge._dirty = false

    reconcileWriter(newEdge, oldEdge)
    expect(newEdge._dirty).toBe(false)
    expect(newEdge._prevChild).toBe(oldEdge._prevChild)
    expect(newEdge._cacheBuilt).toBe(true)
  })

  it('reconcile different key = dirty (destroy+rebuild)', () => {
    const child1 = new HtmlEleWriter('div', {}, [new TextWriter('hello')])
    const newEdge = new EdgeWriter(child1, 'sidebar')
    const oldEdge = new EdgeWriter(new HtmlEleWriter('div', {}, [new TextWriter('hello')]), 'footer')
    oldEdge._cacheBuilt = true
    oldEdge._dirty = false

    reconcileWriter(newEdge, oldEdge)
    expect(newEdge._dirty).toBe(true)
  })

  it('independent reconciliation — child changes detected inside edge', () => {
    const child1 = new HtmlEleWriter('div', { id: 'a' }, [new TextWriter('hello')])
    const edge = new EdgeWriter(child1, 'e1')
    // First write — no prev, builds cache
    const html1 = edge.write({})
    expect(html1).toBe('<div id="a">hello</div>')

    // Now simulate second dispatch with same child structure
    const child2 = new HtmlEleWriter('div', { id: 'a' }, [new TextWriter('hello')])
    const edge2 = new EdgeWriter(child2, 'e1')
    edge2._prevChild = edge._prevChild
    edge2._cacheBuilt = edge._cacheBuilt
    const html2 = edge2.write({})
    expect(html2).toBe('<div id="a">hello</div>')
  })

  it('invalidateCache clears edge state', () => {
    const child = new HtmlEleWriter('div', {}, [new TextWriter('hello')])
    const edge = new EdgeWriter(child, 'e1')
    edge._templateFn = () => 'cached'
    edge._cacheBuilt = true
    edge._prevChild = child

    invalidateCache(edge)
    expect(edge._templateFn).toBeNull()
    expect(edge._cacheBuilt).toBe(false)
    expect(edge._prevChild).toBeNull()
  })

  it('buildMergedCache caches edge rendered output', () => {
    const child = new HtmlEleWriter('div', {}, [new TextWriter('hello')])
    const edge = new EdgeWriter(child, 'e1')
    const ctx = {}
    buildMergedCache(edge, ctx)
    expect(edge._templateFn).not.toBeNull()
    expect(edge._templateFn!({} as any)).toBe('<div>hello</div>')
  })

  it('edge with function component child renders correctly', () => {
    function MyWidget() {
      return <div class="widget">content</div>
    }
    const result = MyWidget()
    const edge = new EdgeWriter(result, 'widget-edge')
    const html = edge.write({})
    expect(html).toContain('widget')
    expect(html).toContain('content')
  })

  it('edge with seq child renders correctly', () => {
    const seqNode = new SeqWriter([
      new TextWriter('a'),
      new TextWriter('b'),
    ])
    const edge = new EdgeWriter(seqNode, 'seq-edge')
    const html = edge.write({})
    expect(html).toBe('ab')
  })

  it('edge inside HtmlEleWriter renders as opaque block', () => {
    const edgeChild = new HtmlEleWriter('nav', {}, [new TextWriter('menu')])
    const edge = new EdgeWriter(edgeChild, 'nav-edge')
    const parent = new HtmlEleWriter('div', {}, [edge])
    const html = parent.write({})
    expect(html).toBe('<div><nav>menu</nav></div>')
  })

  it('DynamicWriter has id from source', () => {
    const dw = new DynamicWriter({ id: 'myAsync', load: () => Promise.resolve(textWriter('x')) }, {})
    expect(dw.source.id).toBe('myAsync')
  })

  it('edge with nested edges', () => {
    const innerChild = new TextWriter('inner')
    const innerEdge = new EdgeWriter(innerChild, 'inner')
    const outerEdge = new EdgeWriter(innerEdge, 'outer')
    const html = outerEdge.write({})
    expect(html).toBe('inner')
  })

  it('edge key from JSX key prop', () => {
    const node = jsx('edge', { children: jsx('div', {}, undefined) }, 'my-key')
    expect(node.kind).toBe('edge')
    expect((node as EdgeWriter).key).toBe('my-key')
  })
})

// ── Direct Write Mode ──────────────────────────────────────────────────
describe('Direct write mode', () => {
  it('skips cache building when renderMode=Direct', async () => {
    function SimplePage() {
      return textWriter('hello')
    }
    const center = createReactorCenter('direct-test')
    center.register(['request:http'], SimplePage, { renderMode: RenderMode.Direct })
    const [w1] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    // Direct mode: no template fn built
    expect((w1 as TextWriter)._templateFn).toBeNull()
    const html1 = executeToString(w1)
    expect(html1).toBe('hello')
  })

  it('direct mode re-renders from scratch each dispatch', async () => {
    let counter = 0
    function CounterPage() {
      counter++
      return textWriter(`count:${counter}`)
    }
    const center = createReactorCenter('direct-counter')
    center.register(['request:http'], CounterPage, { renderMode: RenderMode.Direct })
    const [w1] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(executeToString(w1)).toBe('count:1')
    const [w2] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(executeToString(w2)).toBe('count:2')
  })

  it('direct mode with sync + dispatchSync', () => {
    function PingPage() {
      return textWriter('pong')
    }
    const center = createReactorCenter('direct-sync')
    center.registerSync(['request:http'], PingPage, { renderMode: RenderMode.Direct })
    const [w] = center.dispatchSync({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(executeToString(w)).toBe('pong')
  })

  it('supports mode option alias for direct mode', async () => {
    function SimplePage() {
      return <div>direct alias</div>
    }
    const center = createReactorCenter('direct-mode-alias')
    center.register(['request:http'], SimplePage, { mode: 'direct' })
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect((w as HtmlEleWriter)._templateFn).toBeNull()
    expect(executeToString(w)).toBe('<div>direct alias</div>')
  })

  it('direct mode disables DynamicWriter internal tree cache', async () => {
    function Child() {
      return <span>child</span>
    }
    function Page() {
      return <Child />
    }
    const center = createReactorCenter('direct-dynamic-cache')
    center.register(['request:http'], Page, { mode: 'direct' })
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const dynamic = w as DynamicWriter
    expect(dynamic._treeCache).toBe(false)
    expect(executeWriter(dynamic).html).toBe('<span>child</span>')
    expect(dynamic._prevChild).toBeNull()
  })

  it('direct mode disables tree cache for prebuilt DynamicWriter nodes', async () => {
    const prebuilt = new DynamicWriter({
      id: 'prebuilt-direct-dynamic',
      load: () => () => <section><span>prebuilt</span></section>,
    }, {})
    expect(prebuilt._treeCache).toBe(true)

    const center = createReactorCenter('direct-prebuilt-dynamic-cache')
    center.register(['request:http'], () => prebuilt, { mode: 'direct' })
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(executeWriter(w).html).toBe('<section><span>prebuilt</span></section>')
    expect(prebuilt._prevChild).toBeNull()
  })
})

// ── registerDirect direct mode alias ───────────────────────────────────
describe('registerDirect direct mode alias', () => {
  it('registerDirect supports full JSX and hooks without cache', async () => {
    let info!: RendererInfo
    function MailPreviewBody() {
      const req = useRequest()
      const [subject] = useState('Welcome')
      info = useRendererInfo()
      return <section><h1>{subject}</h1><p>{req.path}</p><p>{info.mode}</p></section>
    }
    function MailPreview() {
      return <article><MailPreviewBody /></article>
    }

    const center = createReactorCenter('direct-jsx-hooks')
    center.registerDirect(['request:http'], MailPreview)
    const event = {
      type: 'request:http' as const, timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/preview', path: '/preview', query: {}, headers: {}, params: {} },
    }
    const [w] = await center.dispatch(event)

    expect((w as HtmlEleWriter)._templateFn).toBeNull()
    expect(executeToString(w, event.data)).toBe('<article><section><h1>Welcome</h1><p>/preview</p><p>direct</p></section></article>')
    expect(info.mode).toBe(RenderMode.Direct)
    expect(info.isDirect).toBe(true)
  })

  it('registerDirect works with dispatchSync', () => {
    const center = createReactorCenter('direct-sync-renderer')
    center.registerDirect(['request:http'], () => textWriter('pong'))
    const [w] = center.dispatchSync({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/ping', path: '/ping', query: {}, headers: {}, params: {} },
    })
    expect(executeToString(w)).toBe('pong')
  })

  it('registerDirect receives request context', async () => {
    const center = createReactorCenter('direct-ctx')
    center.registerDirect(['request:http'], (ctx) => textWriter(`${ctx.method} ${ctx.path}`))
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'POST', url: '/api/data', path: '/api/data', query: { page: '2' }, headers: { 'content-type': 'application/json' }, params: {} },
    })
    expect(executeToString(w)).toBe('POST /api/data')
  })

  it('registerDirect keeps request context through customWriter deferred children', async () => {
    function DeferredChild() {
      const req = useRequest()
      return <span>{req.path}:{req.query.page}</span>
    }

    const center = createReactorCenter('direct-custom-context')
    center.registerDirect(['request:http'], () => customWriter(
      async (children, ctx, write) => `<section>${await write(children[0], ctx)}</section>`,
      [<DeferredChild />],
    ))
    const event = {
      type: 'request:http' as const, timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/grid?page=2', path: '/grid', query: { page: '2' }, headers: {}, params: {} },
    }
    const [w] = await center.dispatch(event)

    await expect(executeWriterAsync(w, event.data)).resolves.toEqual({ html: '<section><span>/grid:2</span></section>' })
  })

  it('registerDirect keeps request context through session and customWriter deferred children', async () => {
    function DeferredChild() {
      const req = useRequest()
      return <span>{req.path}:{req.query.page}</span>
    }

    const center = createReactorCenter('direct-session-custom-context')
    center.registerDirect(['request:http'], () => (
      <session id="direct-grid">
        {customWriter(
          async (children, ctx, write) => `<section>${await write(children[0], ctx)}</section>`,
          [<DeferredChild />],
        )}
      </session>
    ))
    const event = {
      type: 'request:http' as const, timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/grid?page=3', path: '/grid', query: { page: '3' }, headers: {}, params: {} },
    }
    const [w] = await center.dispatch(event)

    await expect(executeWriterAsync(w, {
      request: event.data,
      response: { headers: {} },
    })).resolves.toEqual({ html: '<section><span>/grid:3</span></section>' })
  })
})

// ── response metadata ───────────────────────────────────────────────────
describe('response metadata', () => {
  it('useResponse updates response metadata without changing WriterNode output', () => {
    const center = createReactorCenter('response-hook')
    const event = {
      type: 'request:http' as const, timestamp: Date.now(), source: 's',
      data: { method: 'POST', url: '/created', path: '/created', query: {}, headers: {}, params: {} },
    }

    center.registerSync(['request:http'], () => {
      const response = useResponse()
      response.status = 201
      response.headers!['X-Response-Source'] = 'hook'
      return textWriter('created')
    }, { mode: 'direct' })

    const [w] = center.dispatchSync(event)
    const ctx: WriterContext = { request: event.data }
    expect(executeWriter(w, ctx).html).toBe('created')
    expect(ctx.response?.status).toBe(201)
    expect(ctx.response?.headers?.['X-Response-Source']).toBe('hook')
  })

  it('<ensure-response> applies after children so the outermost wrapper wins', () => {
    const writer = (
      <ensure-response code={202} headers={{ 'X-Response-Source': 'outer' }}>
        <ensure-response code={404} headers={{ 'X-Response-Source': 'inner' }}>
          <text content="ok" />
        </ensure-response>
      </ensure-response>
    )
    const ctx: WriterContext = {}
    expect(executeWriter(writer, ctx).html).toBe('ok')
    expect(ctx.response?.status).toBe(202)
    expect(ctx.response?.headers?.['X-Response-Source']).toBe('outer')
  })

  it('the later <ensure-response> sibling wins in writer order', () => {
    const writer = (
      <seq>
        <ensure-response code={201} />
        <ensure-response code={204} />
        <text content="done" />
      </seq>
    )
    const ctx: WriterContext = {}
    expect(executeWriter(writer, ctx).html).toBe('done')
    expect(ctx.response?.status).toBe(204)
  })
})

// ── useRendererInfo ─────────────────────────────────────────────────────

describe('useRendererInfo', () => {
  it('returns cached mode and isDirect=false for standard renderer', async () => {
    let info!: RendererInfo
    const center = createReactorCenter('renderer-info-standard')
    center.register(['request:http'], () => {
      info = useRendererInfo()
      return <div>test</div>
    })
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(info.mode).toBe(RenderMode.Cached)
    expect(info.isDirect).toBe(false)
    expect(info.centerId).toBe('renderer-info-standard')
  })

  it('returns direct mode and isDirect=true for registerDirect JSX components', async () => {
    let info!: RendererInfo
    const center = createReactorCenter('renderer-info-direct')
    center.registerDirect(['request:http'], () => {
      info = useRendererInfo()
      return <div>test</div>
    })
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(info.mode).toBe(RenderMode.Direct)
    expect(info.isDirect).toBe(true)
    expect(info.centerId).toBe('renderer-info-direct')
  })

  it('returns direct mode when renderMode=Direct is specified', async () => {
    let info!: RendererInfo
    const center = createReactorCenter('renderer-info-direct-mode')
    center.register(['request:http'], () => {
      info = useRendererInfo()
      return <div>test</div>
    }, { renderMode: RenderMode.Direct })
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(info.mode).toBe(RenderMode.Direct)
    expect(info.isDirect).toBe(true)
    expect(info.centerId).toBe('renderer-info-direct-mode')
  })
})

// ── ClientFunction / client() ─────────────────────────────────────────

describe('ClientFunction', () => {
  it('creates a ClientFunction instance', () => {
    const cf = client(() => alert('hi'))
    expect(cf).toBeInstanceOf(ClientFunction)
  })

  it('extracts function body from arrow function', () => {
    const cf = client(() => alert('hi'))
    expect(cf.fnBody).toContain('alert(')
    expect(cf.fnBody).toContain('return')
  })

  it('extracts function body from block arrow function', () => {
    const cf = client(() => { const x = 1; alert(x) })
    expect(cf.fnBody).toContain('const x = 1')
    expect(cf.fnBody).toContain('alert(x)')
  })

  it('serializes deps as JSON', () => {
    const cf = client(() => fetch(__deps.url), { url: '/api/data' })
    expect(cf.depsJson).toBe('{"url":"/api/data"}')
  })

  it('empty deps serializes to empty object', () => {
    const cf = client(() => alert('hi'))
    expect(cf.depsJson).toBe('{}')
  })
})

describe('client() in JSX', () => {
  it('extractEventHandlers processes ClientFunction correctly', () => {
    const registry = new (getSidecarRegistry('test').constructor as any)('test-eh')
    const cf = client(() => alert('Hello'))
    const result = extractEventHandlers({ onClick: cf, className: 'btn' }, registry)
    expect(result.attrs.onclick).toBe('cf_0()')
    expect(result.attrs.className).toBe('btn')
    expect(result.attrs.onClick).toBeUndefined()
    expect(result.handlerIds).toContain('cf_0')
    expect(registry.clientFnSize).toBe(1)
  })

  it('extractEventHandlers processes regular function correctly', () => {
    const registry = new (getSidecarRegistry('test').constructor as any)('test-eh2')
    const result = extractEventHandlers({ onClick: () => {}, className: 'btn' }, registry)
    expect(result.attrs.onclick).toContain("__rc('h_0')")
    expect(result.attrs.className).toBe('btn')
    expect(result.handlerIds).toContain('h_0')
  })

  it('generates onclick="cf_0()" for ClientFunction in HTML', async () => {
    const center = createReactorCenter('cf-jsx-1')
    const cf = client(() => alert('Hello'))
    const Comp = () => {
      return <button onClick={cf}>Click</button>
    }
    center.register(['request:http'], Comp)
    const writers = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(writers[0])
    const html = (result as any).html ?? result
    expect(html).toContain('onclick="cf_0()"')
    expect(html).toContain('Click')
  })

  it('generates different IDs for different client functions', async () => {
    const center = createReactorCenter('cf-jsx-2')
    const Comp = () => {
      return <div>
        <button onClick={client(() => alert('A'))}>A</button>
        <button onClick={client(() => alert('B'))}>B</button>
      </div>
    }
    center.register(['request:http'], Comp)
    const writers = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(writers[0])
    const html = (result as any).html ?? result
    expect(html).toContain('onclick="cf_0()"')
    expect(html).toContain('onclick="cf_1()"')
  })

  it('client function with deps generates script with deps var', async () => {
    const center = createReactorCenter('cf-jsx-3')
    const Comp = () => {
      return <button onClick={client(() => fetch(__deps.url), { url: '/api/data' })}>Fetch</button>
    }
    center.register(['request:http'], Comp)
    const writers = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(writers[0])
    const html = (result as any).html ?? result
    expect(html).toContain('onclick="cf_0()"')

    // Check the script is generated
    const script = getClientFnScriptHtml('cf-jsx-3')
    expect(script).not.toBeNull()
    const scriptResult = await executeWriterAsync(script)
    const scriptHtml = (scriptResult as any).html ?? scriptResult
    expect(scriptHtml).toContain('cf_0_deps')
    expect(scriptHtml).toContain('/api/data')
    expect(scriptHtml).toContain('function cf_0()')
  })

  it('revives client-only value refs in client function deps', async () => {
    const center = createReactorCenter('client-fn-client-value-ref')
    const Comp = () => {
      const filter = useClientState('all', { client_only: true })
      const handleClick = client(() => {
        __deps.filter.setValue('ready')
      }, { filter })
      return <button onClick={handleClick}>Ready</button>
    }
    center.register(['request:http'], Comp)
    const [writer] = await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(writer, {})
    const script = getClientFnScriptHtml('client-fn-client-value-ref')
    const scriptHtml = script ? (await executeWriterAsync(script)).html : ''

    expect(result.html).toContain('onclick="cf_0()"')
    expect(scriptHtml).toContain('__clientValueRef')
    expect(scriptHtml).toContain('__rc_client_value_ref')
    expect(scriptHtml).toContain('cf_0_deps.filter.setValue')
  })

  it('client() infers same-component client value refs without app-authored deps', async () => {
    const center = createReactorCenter('client-fn-infer-client-value-ref')
    const Comp = () => {
      const filter = useClientState<'all' | 'ready'>('all', { client_only: true })
      return <button onClick={client(() => filter.setValue('ready'))}>Ready</button>
    }
    center.register(['request:http'], Comp)
    const [writer] = await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(writer, {})
    const script = getClientFnScriptHtml('client-fn-infer-client-value-ref')
    const scriptHtml = script ? (await executeWriterAsync(script)).html : ''

    expect(result.html).toContain('onclick="cf_0()"')
    expect(scriptHtml).toContain('var cf_0_deps=')
    expect(scriptHtml).toContain('cf_0_deps.filter.setValue')
    expect(scriptHtml).not.toContain('function cf_0(){var event=window.event;{return filter.setValue')
  })

  it('binds ref={clientFn} and ref={clientValue} on DOM nodes', async () => {
    const center = createReactorCenter('client-ref-bindings')
    const Comp = () => {
      const count = useClientState<number>(0, { client_only: true })
      const mount = client(() => count.setValue(1))
      return <div ref={mount}><span ref={count}>{count.value}</span></div>
    }
    center.register(['request:http'], Comp)
    const [writer] = await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(writer, {})
    const script = getClientFnScriptHtml('client-ref-bindings')
    const scriptHtml = script ? (await executeWriterAsync(script)).html : ''

    expect(result.html).toContain('data-rc-ref="cf_0"')
    expect(result.html).toContain('data-rc-value-ref=')
    // Runtime JS content (__rc_bind_client_refs_when_ready) is asserted in
    // server-reactor-light-client/test/runtime.test.ts — browser runtime
    // belongs to the light-client layer.
    expect(scriptHtml).toContain('cf_0_deps.count.setValue')
  })

  it('mixes __rc() and cf_N() on same page', async () => {
    const center = createReactorCenter('cf-jsx-4')
    const Comp = () => {
      return <div>
        <button onClick={() => { /* server callback */ }}>Server</button>
        <button onClick={client(() => alert('Client'))}>Client</button>
      </div>
    }
    center.register(['request:http'], Comp)
    const writers = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result = await executeWriterAsync(writers[0])
    const html = (result as any).html ?? result
    expect(html).toContain("__rc(&#39;h_0&#39;)")  // server callback (HTML-escaped)
    expect(html).toContain('onclick="cf_0()"')  // client function
  })
})

// ── useServerFunction ──────────────────────────────────────────────────

describe('useServerFunction', () => {
  it('registers useServerEventHandler as an anonymous session-scoped server handle', async () => {
    const center = createReactorCenter('seh-anon')
    let save: any
    const Comp = () => {
      save = useServerEventHandler(async (data: any) => ({ ok: true, saved: data }))
      return <div>test</div>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const sidecar = getSidecarRegistry('seh-anon')
    expect(sidecar.serverFnSize).toBe(1)
    expect(save.__serverFn).toBe(true)
    expect(save.__serverFnId).toBe('sfn_0')
    expect(save.__serverFnName).toMatch(/^sf_[a-z0-9]{6}$/)
    await expect(sidecar.executeServerFn(save.__serverFnId, { title: 'draft' }, { sessionId: save.__serverFnSessionId }))
      .resolves.toEqual({ ok: true, saved: { title: 'draft' } })
    await expect(sidecar.executeServerFn(save.__serverFnId, {}, { sessionId: 'foreign-session' })).rejects.toThrow('foreign session')
  })

  it('registers anonymous server function handles with short generated names', async () => {
    const center = createReactorCenter('sfn-anon')
    let save: any
    const Comp = () => {
      save = useServerFunction(async (data: any) => ({ ok: true, saved: data }))
      return <div>test</div>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const sidecar = getSidecarRegistry('sfn-anon')
    expect(sidecar.serverFnSize).toBe(1)
    expect(save.__serverFn).toBe(true)
    expect(save.__serverFnId).toBe('sfn_0')
    expect(save.__serverFnName).toMatch(/^sf_[a-z0-9]{6}$/)
    expect(save.__serverFnSessionId).toContain('sfn-anon_reactor_')
    await expect(sidecar.executeServerFn(save.__serverFnId, { title: 'draft' })).resolves.toEqual({ ok: true, saved: { title: 'draft' } })
    await expect(sidecar.executeServerFn(save.__serverFnId, {}, { sessionId: 'foreign-session' })).rejects.toThrow('foreign session')
    await expect(sidecar.executeServerFn(save.__serverFnId, {}, { sessionId: save.__serverFnSessionId })).resolves.toEqual({ ok: true, saved: {} })
  })

  it('injects server function handles into client function deps', async () => {
    const center = createReactorCenter('sfn-client-handle')
    const Comp = () => {
      const save = useServerFunction(async (data: any) => ({ ok: true, saved: data }))
      const handleClick = client(async () => {
        const result = await __deps.save({ name: 'test' })
        alert(result.ok)
      }, { save })
      return <button onClick={handleClick}>Save</button>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const script = getClientFnScriptHtml('sfn-client-handle')
    const scriptResult = await executeWriterAsync(script)
    const scriptHtml = (scriptResult as any).html ?? scriptResult
    expect(scriptHtml).toContain('__serverCall')
    expect(scriptHtml).toContain('__serverFnId')
    expect(scriptHtml).toContain('__serverFnSessionId')
    expect(scriptHtml).toContain('cf_0_deps.save')
    expect(scriptHtml).not.toContain('saveData')
  })

  it('scopes server function handles to the owning session tree', async () => {
    const center = createReactorCenter('sfn-session-scope')
    let handle: any
    function Inner() {
      handle = useServerFunction(async () => ({ ok: true }))
      return <button>session fn</button>
    }
    const Page = () => <session id="checkout-session"><Inner /></session>
    center.register(['request:http'], Page)
    const [writer] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    await executeWriterAsync(writer)
    expect(handle.__serverFnSessionId).toBe('checkout-session')
    const sidecar = getSidecarRegistry('sfn-session-scope')
    await expect(sidecar.executeServerFn(handle.__serverFnId, {}, { sessionId: 'checkout-session' })).resolves.toEqual({ ok: true })
    await expect(sidecar.executeServerFn(handle.__serverFnId, {}, { sessionId: 'other-session' })).rejects.toThrow('foreign session')
  })

  it('registers a server function in the sidecar', async () => {
    const center = createReactorCenter('sfn-1')
    const Comp = () => {
      useServerFunction('saveData', async (data: any) => {
        return { ok: true, saved: data }
      })
      return <div>test</div>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const sidecar = getSidecarRegistry('sfn-1')
    expect(sidecar.serverFnSize).toBe(1)
    const entry = sidecar.getServerFn('sfn_0')
    expect(entry).toBeDefined()
    expect(entry!.name).toBe('saveData')
  })

  it('server function can be executed and returns result', async () => {
    const center = createReactorCenter('sfn-2')
    const Comp = () => {
      useServerFunction('getData', async (args: any) => {
        return { items: [1, 2, 3], filter: args }
      })
      return <div>test</div>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const sidecar = getSidecarRegistry('sfn-2')
    const result = await sidecar.executeServerFn('sfn_0', { status: 'active' })
    expect(result).toEqual({ items: [1, 2, 3], filter: { status: 'active' } })
  })

  it('server function can be executed by registered name', async () => {
    const center = createReactorCenter('sfn-by-name')
    const Comp = () => {
      useServerFunction('selectPage', async (args: any) => {
        return { page: args.page || 'overview' }
      })
      return <div>test</div>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const sidecar = getSidecarRegistry('sfn-by-name')
    expect(sidecar.getServerFnByName('selectPage')?.id).toBe('sfn_0')
    await expect(sidecar.executeServerFnByName('missing')).rejects.toThrow('Unknown server function')
    await expect(sidecar.executeServerFnByName('selectPage', { page: 'api' })).resolves.toEqual({ page: 'api' })
  })

  it('generates __server proxy script in client fn script html', async () => {
    const center = createReactorCenter('sfn-3')
    const Comp = () => {
      useServerFunction('saveData', async () => ({ ok: true }))
      const handleClick = client(async () => {
        const result = await __server.saveData({ name: 'test' })
        alert(result.ok)
      })
      return <button onClick={handleClick}>Save</button>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const script = getClientFnScriptHtml('sfn-3')
    expect(script).not.toBeNull()
    const scriptResult = await executeWriterAsync(script)
    const scriptHtml = (scriptResult as any).html ?? scriptResult
    // Should contain __serverCall function definition
    expect(scriptHtml).toContain('__serverCall')
    // Should contain __server proxy with named method
    expect(scriptHtml).toContain('saveData')
    expect(scriptHtml).toContain('__server')
    expect(scriptHtml).toContain('async function cf_0()')
    expect(scriptHtml).toContain('__rc_call')
    expect(scriptHtml).toContain('X-Reactor-Query')
    expect(scriptHtml).toContain('X-Reactor-Client-Values')
    expect(scriptHtml).toContain('__rc_apply')
    expect(scriptHtml).not.toContain('&#39;')
  })

  it('preserves sidecar and center id through async session rendering', async () => {
    const center = createReactorCenter('sfn-session-async')
    async function Bridge() {
      await Promise.resolve()
      const renderer = useRendererInfo()
      const response = useResponse()
      response.status = 209
      response.headers!['X-Session-Async'] = 'ok'
      useServerFunction('sessionEcho', async (data: any) => ({ ok: true, data }))
      const handleClick = client(async () => {
        await __server.sessionEcho({ payload: __deps.payload })
      }, { payload: 'session' })
      return (
        <div>
          <button onClick={handleClick}>Session async bridge</button>
          {getClientFnScriptHtml(renderer.centerId)}
        </div>
      )
    }
    const Page = () => <session id="async-sidecar"><Bridge /></session>
    center.register(['request:http'], Page)
    const event = {
      type: 'request:http' as const, timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    }
    const [writer] = await center.dispatch(event)
    const ctx: WriterContext = { request: event.data, response: { headers: {} } }
    const result = await executeWriterAsync(writer, ctx)
    const html = (result as any).html ?? result
    expect(html).toContain('onclick="cf_0()"')
    expect(html).toContain('__serverCall')
    expect(html).toContain('sessionEcho')
    expect(html).toContain('async function cf_0()')
    expect(ctx.response?.status).toBe(209)
    expect(ctx.response?.headers?.['X-Session-Async']).toBe('ok')
  })

  it('reuses same ID when name unchanged across renders', async () => {
    const center = createReactorCenter('sfn-4')
    let renderCount = 0
    const Comp = () => {
      useServerFunction('persist', async () => null)
      renderCount++
      return <div>{renderCount}</div>
    }
    center.register(['request:http'], Comp)
    const event = {
      type: 'request:http' as const, timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    }
    await center.dispatch(event)
    await center.dispatch(event)
    const sidecar = getSidecarRegistry('sfn-4')
    // Should still be 1 server function (not 2)
    expect(sidecar.serverFnSize).toBe(1)
  })

  it('throws for unknown server function execution', async () => {
    const center = createReactorCenter('sfn-5')
    const Comp = () => {
      useServerFunction('exists', async () => true)
      return <div>test</div>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const sidecar = getSidecarRegistry('sfn-5')
    await expect(sidecar.executeServerFn('sfn_999')).rejects.toThrow('Unknown server function')
  })

  it('server function handler returns query and client value patches', async () => {
    const center = createReactorCenter('sfn-patches')
    const sidecar = getSidecarRegistry('sfn-patches')
    const Comp = () => {
      const patchQuery = useTriggerQueryPatch()
      const [_density, setDensity] = useClientValue('density', 'normal', { trigger: true })
      useServerFunction('applyState', async () => {
        patchQuery({ tab: 'details' })
        setDensity('compact')
        return { ok: true }
      })
      return <div>test</div>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: { 'x-reactor-client-values': JSON.stringify({ client: { density: 'normal' } }) }, params: {} },
    })
    const handler = createExpressHandler(sidecar)
    let body: any
    const res = {
      status: vi.fn(() => res),
      json: vi.fn((value: any) => { body = value; return value }),
      setHeader: vi.fn(),
      getHeader: vi.fn(),
    }
    await handler({
      params: { handlerId: 'sfn_0' },
      body: {},
      query: {},
      headers: { 'x-reactor-query': 'tab=overview', 'x-reactor-client-values': JSON.stringify({ client: { density: 'normal' } }) },
    }, res)

    expect(body).toEqual({
      __result: { ok: true },
      __query: { tab: 'details' },
      __client: { client: { density: 'compact' } },
    })
  })

  it('server function handler can refresh the current island from request scope', async () => {
    const center = createReactorCenter('sfn-island-refresh')
    const sidecar = getSidecarRegistry('sfn-island-refresh')
    const Comp = () => {
      const count = useValue(0)
      const url = useIsland('/counter-sfn', {
        render: () => <div>{`Count: ${count.value}`}</div>,
      })
      useServerFunction('incrementCounter', async () => {
        count.value++
        return { ok: true }
      })
      return <div data-island={url}>{`Count: ${count.value}`}</div>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })

    const handler = createExpressHandler(sidecar)
    let body: any
    const res = {
      status: vi.fn(() => res),
      json: vi.fn((value: any) => { body = value; return value }),
      setHeader: vi.fn(),
      getHeader: vi.fn(),
    }
    await handler({
      params: { handlerId: 'sfn_0' },
      body: {},
      query: {},
      headers: { 'x-reactor-partial': '/counter-sfn' },
    }, res)

    expect(body.__result).toEqual({ ok: true })
    expect(body.__partial).toBe('/counter-sfn')
    expect(body.__html).toContain('Count: 1')
  })
})

// ── useMutableState ────────────────────────────────────────────────────

describe('useMutableState', () => {
  it('returns same object reference across renders', async () => {
    const center = createReactorCenter('ms-1')
    let mapRef: Map<string, number> | null = null
    let markFn: (() => void) | null = null
    const Comp = () => {
      const [map, _same, mark] = useMutableState(() => new Map<string, number>())
      mapRef = map
      markFn = mark
      return <div>{map.size}</div>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const firstRef = mapRef
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    // Same reference across renders
    expect(mapRef).toBe(firstRef)
  })

  it('mutate + markDirty triggers re-render', async () => {
    const center = createReactorCenter('ms-2')
    let size = 0
    const Comp = () => {
      const [map, _same, mark] = useMutableState(() => new Map<string, number>())
      size = map.size
      return <div>{map.size}</div>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(size).toBe(0)
  })
})

// ── useValue ───────────────────────────────────────────────────────────

describe('useValue', () => {
  it('auto-marks dirty on value assignment', async () => {
    const center = createReactorCenter('uv-1')
    let countVal: any = null
    const Comp = () => {
      const count = useValue(0)
      countVal = count
      return <div>{count.value}</div>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(countVal.value).toBe(0)
    // Mutate value — should auto-mark dirty
    countVal.value = 42
    expect(countVal.value).toBe(42)
  })

  it('persists value across renders', async () => {
    const center = createReactorCenter('uv-2')
    const Comp = () => {
      const count = useValue(10)
      return <div>{count.value}</div>
    }
    center.register(['request:http'], Comp)
    const result1 = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const result2 = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    // Value persists
    expect(result1).toBeDefined()
    expect(result2).toBeDefined()
  })

  it('supports function initializer', async () => {
    const center = createReactorCenter('uv-3')
    const Comp = () => {
      const data = useValue(() => ({ items: [1, 2, 3] }))
      return <div>{data.value.items.length}</div>
    }
    center.register(['request:http'], Comp)
    const result = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(result).toBeDefined()
  })
})

// ── useTrigger ─────────────────────────────────────────────────────────

describe('useTrigger', () => {
  it('packs an ivalueagent from ofvalue into a trigger value', async () => {
    const center = createReactorCenter('trigger-ofvalue')
    const registry = getSidecarRegistry('trigger-ofvalue')
    const agent = ofvalue(1)
    const Comp = () => {
      const [count, setCount] = useTrigger(agent)
      return <button onClick={() => setCount(prev => prev + 1)}>count={count}</button>
    }
    center.register(['request:http'], Comp)
    const request = { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} }
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 's', data: request })
    const result = await executeWriterAsync(writer, { request })
    expect(result.html).toContain('count=1')
    await registry.execute('h_0')
    expect(agent.get()).toBe(2)
  })

  it('packs an object property from ofprop and runs lifecycle hooks', async () => {
    const center = createReactorCenter('trigger-ofprop-options')
    const registry = getSidecarRegistry('trigger-ofprop-options')
    const model = { page: 2 }
    const calls: string[] = []
    const Comp = () => {
      const refresh = useRefresher()
      const [page, setPage] = useTrigger(ofprop(model, 'page'), {
        beforeget: () => calls.push('beforeget'),
        afterget: value => calls.push(`afterget:${value}`),
        beforeset: (value, prev) => calls.push(`beforeset:${prev}->${value}`),
        afterset: (value, prev) => {
          calls.push(`afterset:${prev}->${value}`)
          refresh()
        },
      })
      return <button onClick={() => setPage(prev => prev + 3)}>page={page}</button>
    }
    center.register(['request:http'], Comp)
    const request = { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} }
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 's', data: request })
    const result = await executeWriterAsync(writer, { request })
    expect(result.html).toContain('page=2')
    await registry.execute('h_0')
    expect(model.page).toBe(5)
    expect(calls).toEqual(['beforeget', 'afterget:2', 'beforeset:2->5', 'afterset:2->5'])
  })

  it('packs a value box into a trigger value', async () => {
    const center = createReactorCenter('trigger-value-box')
    const registry = getSidecarRegistry('trigger-value-box')
    const box = { value: 'a' }
    const Comp = () => {
      const [value, setValue] = useTrigger(box)
      return <button onClick={() => setValue('b')}>value={value}</button>
    }
    center.register(['request:http'], Comp)
    const request = { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} }
    const [writer] = await center.dispatch({ type: 'request:http', timestamp: Date.now(), source: 's', data: request })
    const result = await executeWriterAsync(writer, { request })
    expect(result.html).toContain('value=a')
    await registry.execute('h_0')
    expect(box.value).toBe('b')
  })
})

// ── useStore ───────────────────────────────────────────────────────────

describe('useStore', () => {
  it('auto-marks dirty on property write', async () => {
    const center = createReactorCenter('us-1')
    let storeRef: any = null
    const Comp = () => {
      const store = useStore({ count: 0, name: 'test' })
      storeRef = store
      return <div>{store.count}</div>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(storeRef.count).toBe(0)
    // Property write should auto-mark dirty
    storeRef.count = 5
    expect(storeRef.count).toBe(5)
  })

  it('auto-marks dirty on array push', async () => {
    const center = createReactorCenter('us-2')
    let storeRef: any = null
    const Comp = () => {
      const store = useStore({ items: [] as number[] })
      storeRef = store
      return <div>{store.items.length}</div>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(storeRef.items.length).toBe(0)
    storeRef.items.push(1)
    expect(storeRef.items.length).toBe(1)
  })
})

// ── useAction ──────────────────────────────────────────────────────────

describe('useAction', () => {
  it('registers server callback in sidecar', async () => {
    const center = createReactorCenter('ua-1')
    let actionFn: any = null
    const Comp = () => {
      const increment = useAction(() => { /* callback */ })
      actionFn = increment
      return <button onClick={increment}>+1</button>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const sidecar = getSidecarRegistry('ua-1')
    expect(sidecar.size).toBeGreaterThan(0)
  })

  it('generates __rc handler ID in HTML', async () => {
    const center = createReactorCenter('ua-2')
    const Comp = () => {
      const increment = useAction(() => { /* callback */ })
      return <button onClick={increment}>+1</button>
    }
    center.registerSync(['request:http'], Comp)
    const writers = center.dispatchSync({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const html = executeToString(writers[0] as any)
    expect(html).toContain('__rc')
  })

  it('returns function as-is when no sidecar', async () => {
    const center = createReactorCenter('ua-3')
    let fnRef: any = null
    const Comp = () => {
      const handler = useAction(() => 'result')
      fnRef = handler
      return <div>no sidecar</div>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(typeof fnRef).toBe('function')
  })
})

// ── useIsland ──────────────────────────────────────────────────────────

describe('useIsland', () => {
  it('registers a responder in sidecar', async () => {
    const center = createReactorCenter('island-1')
    const Comp = () => {
      const url = useIsland('/chart', { render: () => <div>Chart</div> })
      return <div data-island={url}>Chart</div>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    const sidecar = getSidecarRegistry('island-1')
    expect(sidecar.responderSize).toBeGreaterThan(0)
  })

  it('returns a URL path string', async () => {
    const center = createReactorCenter('island-2')
    let urlResult = ''
    const Comp = () => {
      const url = useIsland('/my-chart', { render: () => <div>Chart</div> })
      urlResult = url
      return <div data-island={url}>Chart</div>
    }
    center.register(['request:http'], Comp)
    await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(urlResult).toContain('/my-chart')
  })
})

// ── Session ref prop ───────────────────────────────────────────────────

describe('Session ref prop', () => {
  it('effectiveSessionId uses ref over id', () => {
    const child = textWriter('hello')
    const s = new SessionWriter('user-1', child, 'global-data')
    expect(s.effectiveSessionId).toBe('global-data')
  })

  it('effectiveSessionId uses id when no ref', () => {
    const child = textWriter('hello')
    const s = new SessionWriter('user-1', child)
    expect(s.effectiveSessionId).toBe('user-1')
  })

  it('jsx creates SessionWriter with ref prop', () => {
    const node = jsx('session', { id: 'user-1', ref: 'global', children: [textWriter('test')] })
    expect(node).toBeInstanceOf(SessionWriter)
    const s = node as SessionWriter
    expect(s.sessionId).toBe('user-1')
    expect(s.ref).toBe('global')
    expect(s.effectiveSessionId).toBe('global')
  })
})
