import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'
import { afterAll, describe, expect, it } from 'vitest'
import { executeWriterAsync } from 'server-reactor'

import { transformServerReactorJsx, transformReactorDi } from './transform.js'

const runtimeFixtureDir = join(dirname(fileURLToPath(import.meta.url)), '..', '.cache', 'transform-runtime')
let runtimeFixtureCounter = 0

async function importTransformedModule(source: string, filename = 'fixture.tsx') {
  const result = transformServerReactorJsx(source, filename)
  const compiled = ts.transpileModule(result.code, {
    fileName: filename,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ES2022,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      jsx: ts.JsxEmit.ReactJSX,
      jsxImportSource: 'server-reactor',
    },
  })

  await mkdir(runtimeFixtureDir, { recursive: true })
  const modulePath = join(runtimeFixtureDir, `case-${Date.now()}-${runtimeFixtureCounter++}.mjs`)
  await writeFile(modulePath, compiled.outputText, 'utf8')
  return {
    result,
    module: await import(`${pathToFileURL(modulePath).href}?v=${runtimeFixtureCounter}`),
  }
}

afterAll(async () => {
  await rm(runtimeFixtureDir, { recursive: true, force: true })
})

describe('transformServerReactorJsx', () => {
  it('rewrites JSON and response tags to writer factories', () => {
    const input = `
export function Api() {
  return <ensure-response code={201} type="application/json">
    <jsonobj>
      <jsonprop name="ok" value={true} />
      <jsonprop name="items"><jsonarr><jsonitem value={1} /></jsonarr></jsonprop>
    </jsonobj>
  </ensure-response>
}
`
    const result = transformServerReactorJsx(input, 'api.tsx')

    expect(result.changed).toBe(true)
    expect(result.stats.rewrittenTags).toBe(1)
    expect(result.code).toContain('ensureResponseWriter as __sr_ensureResponseWriter')
    expect(result.code).toContain('__sr_ensureResponseWriter({ status: Number(201), contentType: String("application/json") }')
    expect(result.code).toContain('StaticWriter as __sr_StaticWriter')
    expect(result.code).toContain('new __sr_StaticWriter("{\\"ok\\":true,\\"items\\":[1]}")')
    expect(result.code).not.toContain('__sr_customWriter')
    expect(result.code).not.toContain('__sr_jsonObjWriter')
    expect(result.code).not.toContain('__sr_jsonPropWriter')
    expect(result.code).not.toContain('__sr_jsonArrWriter')
    expect(result.code).not.toContain('<jsonobj')
    expect(result.code).not.toContain('<ensure-response')
  })

  it('rewrites seq, text, and stream tags', () => {
    const input = `
const source = "raw"
export const node = <seq><text content="safe" /><stream source={source} cachable /></seq>
`
    const result = transformServerReactorJsx(input, 'page.tsx')

    expect(result.changed).toBe(true)
    expect(result.code).toContain('__sr_seq([new __sr_StaticWriter("safe"), __sr_streamWriter(source, true, undefined)])')
    expect(result.code).toContain('StaticWriter as __sr_StaticWriter')
    expect(result.code).toContain('__sr_streamWriter(source, true, undefined)')
  })

  it('flattens nested seq children at compile time', () => {
    const input = `export const node = <seq><text content="a" /><seq><text content="b" /><text content="c" /></seq></seq>`
    const result = transformServerReactorJsx(input, 'flat-seq.tsx')

    expect(result.changed).toBe(true)
    expect(result.code).toContain('__sr_seq([new __sr_StaticWriter("abc")])')
    expect(result.code).not.toContain('__sr_seq([new __sr_StaticWriter("b")')
    expect(result.code).not.toContain('__sr_reactorChildren')
  })

  it('keeps runtime child normalization only for expression children', () => {
    const input = `export const node = <seq><text content="a" />{maybeMany}</seq>`
    const result = transformServerReactorJsx(input, 'expr-children.tsx')

    expect(result.changed).toBe(true)
    expect(result.code).toContain('__sr_reactorChildren([new __sr_StaticWriter("a"), maybeMany])')
  })

  it('merges adjacent static text writers at compile time', () => {
    const input = `export const node = <seq>hello <text content="there " />world</seq>`
    const result = transformServerReactorJsx(input, 'text-merge.tsx')

    expect(result.changed).toBe(true)
    expect(result.code).toContain('__sr_seq([new __sr_StaticWriter("hello there world")])')
  })

  it('folds static text tags to escaped static writers', async () => {
    const { result, module } = await importTransformedModule(`
export const node = <text content="safe & sound" />
`)

    expect(result.changed).toBe(true)
    expect(result.code).toContain('new __sr_StaticWriter("safe &amp; sound")')
    expect(result.code).not.toContain('__sr_textWriter')
    const output = await executeWriterAsync(module.node)
    expect(output.html).toBe('safe &amp; sound')
  })

  it('specializes pure json tag trees to direct custom writers', async () => {
    const { result, module } = await importTransformedModule(`
const method = 'GET'
export const node = <jsonobj>
  <jsonprop name="ok" value={true} />
  <jsonprop name="method" value={method} />
  <jsonprop name="items"><jsonarr><jsonitem value={1} /><jsonitem value="two" /></jsonarr></jsonprop>
</jsonobj>
`)

    expect(result.changed).toBe(true)
    expect(result.code).toContain('customWriter as __sr_customWriter')
    expect(result.code).toContain('__sr_customWriter(() =>')
    expect(result.code).toContain('`{"ok":true,"method":${JSON.stringify(method)},"items":[1,"two"]}`')
    expect(result.code).not.toContain('__sr_jsonObjWriter')
    expect(result.code).not.toContain('__sr_jsonPropWriter')
    const output = await executeWriterAsync(module.node)
    expect(output.html).toBe('{"ok":true,"method":"GET","items":[1,"two"]}')
  })

  it('folds fully static json tag trees to static writers', async () => {
    const { result, module } = await importTransformedModule(`
export const node = <jsonobj>
  <jsonprop name="ok" value={true} />
  <jsonprop name="items"><jsonarr><jsonitem value={1} /><jsonitem value="two" /></jsonarr></jsonprop>
</jsonobj>
`)

    expect(result.changed).toBe(true)
    expect(result.code).toContain('StaticWriter as __sr_StaticWriter')
    expect(result.code).toContain('new __sr_StaticWriter("{\\"ok\\":true,\\"items\\":[1,\\"two\\"]}")')
    expect(result.code).not.toContain('__sr_customWriter')
    expect(result.code).not.toContain('__sr_jsonObjWriter')
    const output = await executeWriterAsync(module.node)
    expect(output.html).toBe('{"ok":true,"items":[1,"two"]}')
  })

  it('keeps json carriers when json children are runtime components', () => {
    const input = `
function RuntimeProp() { return <jsonprop name="ok" value={true} /> }
export const node = <jsonobj><RuntimeProp /></jsonobj>
`
    const result = transformServerReactorJsx(input, 'json-runtime-child.tsx')

    expect(result.changed).toBe(true)
    expect(result.code).toContain('__sr_jsonObjWriter')
    expect(result.code).toContain('<RuntimeProp />')
  })

  it('premerges safe HTML cascades to a custom writer template', () => {
    const input = `export const node = <div className="box"><span>{label}</span><jsonobj><jsonprop name="ok" value={true} /></jsonobj></div>`
    const result = transformServerReactorJsx(input, 'page.tsx')

    expect(result.changed).toBe(true)
    expect(result.code).toContain('customWriter as __sr_customWriter')
    expect(result.code).toContain('__sr_customWriter((children, ctx, write) =>')
    expect(result.code).not.toContain('Promise.all(__sr_slots)')
    expect(result.code).toContain('], false)')
    expect(result.code).toContain('<div class=\\"box\\"><span>')
    expect(result.code).toContain('write(children[0], ctx)')
    expect(result.code).toContain('"</span>{\\"ok\\":true}</div>"')
    expect(result.code).not.toContain('__sr_jsonObjWriter')
    expect(result.code).not.toContain('__sr_StaticWriter')
    expect(result.code).not.toContain('__sr_htmlEle')
  })

  it('premerges safe HTML cascades with dynamic non-event attributes', async () => {
    const { result, module } = await importTransformedModule(`
const cls = 'box & ready'
const id = 7
export const node = <div class={cls} data-id={id} disabled={false} hidden={true}><span>{'ok'}</span></div>
`)

    expect(result.changed).toBe(true)
    expect(result.code).toContain('customWriter as __sr_customWriter')
    expect(result.code).toContain('function __sr_escapeHtml')
    expect(result.code).toContain('__sr_escapeHtml(String(__sr_attr))')
    expect(result.code).toContain('data-id')
    expect(result.code).not.toContain('__sr_htmlEle')
    const output = await executeWriterAsync(module.node)
    expect(output.html).toBe('<div class="box &amp; ready" data-id="7" hidden><span>ok</span></div>')
  })

  it('keeps camelCase event handler attributes on the runtime JSX path', () => {
    const input = `export const node = <button onClick={handler} class={klass}>Run</button>`
    const result = transformServerReactorJsx(input, 'event-attr.tsx')

    expect(result.changed).toBe(false)
  })

  it('folds fully static safe html cascades to static writers', async () => {
    const { result, module } = await importTransformedModule(`
export const node = <section className="box"><h1>Title</h1><p>safe & sound</p></section>
`)

    expect(result.changed).toBe(true)
    expect(result.code).toContain('StaticWriter as __sr_StaticWriter')
    expect(result.code).toContain('new __sr_StaticWriter("<section class=\\"box\\"><h1>Title</h1><p>safe &amp; sound</p></section>")')
    expect(result.code).not.toContain('__sr_customWriter')
    const output = await executeWriterAsync(module.node)
    expect(output.html).toBe('<section class="box"><h1>Title</h1><p>safe &amp; sound</p></section>')
  })

  it('inlines static json tags into premerged html templates', async () => {
    const { result, module } = await importTransformedModule(`
const label = 'ready'
export const node = <div><span>{label}</span><jsonobj><jsonprop name="ok" value={true} /></jsonobj></div>
`)

    expect(result.changed).toBe(true)
    expect(result.code).toContain('customWriter as __sr_customWriter')
    expect(result.code).toContain('"</span>{\\"ok\\":true}</div>"')
    expect(result.code).not.toContain('new __sr_StaticWriter("{\\"ok\\":true}")')
    const output = await executeWriterAsync(module.node)
    expect(output.html).toBe('<div><span>ready</span>{"ok":true}</div>')
  })

  it('keeps async-capable component slots on the Promise-aware custom writer path', () => {
    const input = `export const node = <main><AsyncPart /><span>{label}</span></main>`
    const result = transformServerReactorJsx(input, 'async-slot.tsx')

    expect(result.changed).toBe(true)
    expect(result.code).toContain('customWriter as __sr_customWriter')
    expect(result.code).toContain('Promise.all(__sr_slots)')
    expect(result.code).toContain('<AsyncPart />')
  })

  it('keeps event-handler HTML tags on the runtime JSX path', () => {
    const input = `export const node = <button onClick={handler}><jsonobj><jsonprop name="ok" value={true} /></jsonobj></button>`
    const result = transformServerReactorJsx(input, 'page.tsx')

    expect(result.changed).toBe(false)
  })

  it('transfers caller-side server$ calls to declared server functions inside client functions', () => {
    const input = `
export function Page() {
  const saveData = useServerFunction(async (data) => ({ ok: true, data }))
  const onSave = useClientFunction(server$(async () => {
    const result = await saveData({ count: __deps.count })
    console.log(result.ok)
  }), { count: 1 })
  return <button onClick={onSave}>Save</button>
}
`
    const result = transformServerReactorJsx(input, 'direct-server-call.tsx')

    expect(result.changed).toBe(true)
    expect(result.stats.loweredServerFunctions).toBe(0)
    expect(result.stats.transferredServerCalls).toBe(1)
    expect(result.code).toContain('const saveData = useServerFunction(async (data) => ({ ok: true, data }))')
    expect(result.code).toContain('await __deps.saveData({ count: __deps.count })')
    expect(result.code).toMatch(/\{ count: 1\s*,\s*saveData\s*\}/)
    expect(result.code).not.toContain('server$(')
  })

  it('adds server function handles to existing client deps when transferring direct calls', () => {
    const input = `
export function Page() {
  const save = useServerFunction(async (draft) => ({ ok: true, draft }))
  const onSave = useClientFunction(server$(async () => {
    await save({ title: __deps.title })
  }), { title: 'hello' })
  return <button onClick={onSave}>Save</button>
}
`
    const result = transformServerReactorJsx(input, 'direct-server-call-name.tsx')

    expect(result.changed).toBe(true)
    expect(result.stats.loweredServerFunctions).toBe(0)
    expect(result.stats.transferredServerCalls).toBe(1)
    expect(result.code).toContain('const save = useServerFunction(async (draft) => ({ ok: true, draft }))')
    expect(result.code).toContain('await __deps.save({ title: __deps.title })')
    expect(result.code).toMatch(/\{ title: 'hello'\s*,\s*save\s*\}/)
  })

  it('transfers caller-side server$ calls to useServerEventHandler handles', () => {
    const input = `
export function Page() {
  const authorize = useServerEventHandler(async (draft) => ({ ok: true, draft }))
  const onAuthorize = useClientFunction(server$(async () => {
    const result = await authorize({ amount: __deps.amount })
    console.log(result.ok)
  }), { amount: 199 })
  return <button onClick={onAuthorize}>Authorize</button>
}
`
    const result = transformServerReactorJsx(input, 'direct-server-event-handler.tsx')

    expect(result.changed).toBe(true)
    expect(result.stats.loweredServerFunctions).toBe(0)
    expect(result.stats.transferredServerCalls).toBe(1)
    expect(result.code).toContain('const authorize = useServerEventHandler(async (draft) => ({ ok: true, draft }))')
    expect(result.code).toContain('await __deps.authorize({ amount: __deps.amount })')
    expect(result.code).toMatch(/\{ amount: 199\s*,\s*authorize\s*\}/)
    expect(result.code).not.toContain('server$(')
  })

  it('transfers nested mixed API and partial component server calls', () => {
    const input = `
export function OrderSurface({ mode = 'html' }) {
  const order = useValue({ id: 'ord_42', status: 'waiting', received: 0 })
  const authorize = useServerFunction(async ({ amount }) => {
    order.value = { ...order.value, status: 'authorized', received: order.value.received + amount }
    return { ok: true, order: order.value }
  })
  const [tab, setTab] = useQueryValue('tab', 'summary', { trigger: true })
  const authorizeFromBrowser = useClientFunction(server$(async () => {
    const result = await authorize({ amount: 199 })
    console.log(result.order)
  }))
  if (mode === 'api') return <OrderApiContract order={order.value} authorize={authorize} />
  return <HtmlPage title="Order Console">
    <ScriptVar name="boot" value={{ order: order.value, tab }} />
    <Partial path="/orders/console">
      <OrderTabs tab={tab} setTab={setTab} />
      <OrderActions onAuthorize={authorizeFromBrowser} />
      <OrderPanel tab={tab} order={order.value} />
    </Partial>
  </HtmlPage>
}
function OrderTabs({ tab, setTab }) {
  return <nav><button onClick={() => setTab('summary')}>summary</button></nav>
}
function OrderActions({ onAuthorize }) {
  return <button onClick={onAuthorize}>authorize payment</button>
}
function OrderPanel({ order }) {
  return <section><h3>{order.id}</h3><p>{order.status}</p></section>
}
function OrderApiContract({ order, authorize }) {
  return <Json data={{ ok: true, mode: 'pure-api', order, serverFunction: authorize }} />
}
`
    const result = transformServerReactorJsx(input, 'mixed-component-transfer.tsx')

    expect(result.changed).toBe(true)
    expect(result.stats.loweredServerFunctions).toBe(0)
    expect(result.stats.transferredServerCalls).toBe(1)
    expect(result.code).toContain('const authorize = useServerFunction(async ({ amount }) => {')
    expect(result.code).toContain('await __deps.authorize({ amount: 199 })')
    expect(result.code).toMatch(/useClientFunction\(async \(\) =>[\s\S]*\}, \{ authorize \}\)/)
    expect(result.code).toContain('<OrderTabs tab={tab} setTab={setTab} />')
    expect(result.code).toContain('<OrderApiContract order={order.value} authorize={authorize} />')
    expect(result.code).not.toContain('server$(')
  })

  it('does not premerge server-reactor runtime intrinsic tags as HTML', () => {
    const custom = transformServerReactorJsx(
      `export const node = <custom write={render}><span>ok</span></custom>`,
      'custom.tsx',
    )
    const session = transformServerReactorJsx(
      `export const node = <session id="user"><div>ok</div></session>`,
      'session.tsx',
    )

    expect(custom.changed).toBe(false)
    expect(session.changed).toBe(false)
  })

  it('skips tags with key because key identity is runtime-owned', () => {
    const input = `export const node = <jsonobj key="a"><jsonprop name="ok" value={true} /></jsonobj>`
    const result = transformServerReactorJsx(input, 'page.tsx')

    expect(result.changed).toBe(false)
  })

  it('executes transformed JSON and response metadata writers', async () => {
    const { result, module } = await importTransformedModule(`
export function Api() {
  return <ensure-response code={202} type="application/json" headers={{ 'x-plugin': 'compiled' }}>
    <jsonobj>
      <jsonprop name="ok" value={true} />
      <jsonprop name="items"><jsonarr><jsonitem value={1} /><jsonitem value="two" /></jsonarr></jsonprop>
    </jsonobj>
  </ensure-response>
}
`)

    expect(result.changed).toBe(true)
    expect(result.code).not.toContain('<jsonobj')
    const ctx: any = {}
    const output = await executeWriterAsync(module.Api(), ctx)
    expect(output.html).toBe('{"ok":true,"items":[1,"two"]}')
    expect(ctx.response).toMatchObject({
      status: 202,
      contentType: 'application/json',
      headers: { 'x-plugin': 'compiled' },
    })
  })

  it('keeps outer ensure-response semantics after transform', async () => {
    const { module } = await importTransformedModule(`
export const node = <ensure-response code={201} headers={{ 'x-layer': 'outer' }}>
  <ensure-response code={404} headers={{ 'x-layer': 'inner' }}>
    <text content="ok" />
  </ensure-response>
</ensure-response>
`)

    const ctx: any = {}
    const output = await executeWriterAsync(module.node, ctx)
    expect(output.html).toBe('ok')
    expect(ctx.response?.status).toBe(201)
    expect(ctx.response?.headers?.['x-layer']).toBe('outer')
  })

  it('executes premerged HTML templates with async stream slots', async () => {
    const { result, module } = await importTransformedModule(`
const label = 'A & B'
const asyncSource = {
  async: true,
  async *[Symbol.asyncIterator]() {
    yield '<raw>'
  },
}
export const node = <section className="box" data-id={7}><h1>Title</h1><p>{label}</p><stream source={asyncSource} async /></section>
`)

    expect(result.changed).toBe(true)
    expect(result.code).toContain('customWriter as __sr_customWriter')
    expect(result.code).not.toContain('__sr_htmlEle')
    const output = await executeWriterAsync(module.node)
    expect(output.html).toBe('<section class="box" data-id="7"><h1>Title</h1><p>A &amp; B</p><raw></section>')
  })

  it('keeps full JSX, async component, and hook runtime under premerged HTML slots', async () => {
    const { result, module } = await importTransformedModule(`
import { useResponse } from 'server-reactor'

function HookPart() {
  const response = useResponse()
  response.headers!['x-hook'] = 'yes'
  return <text content="hook" />
}

async function AsyncPart() {
  return <span>async</span>
}

export const node = <main className="shell"><HookPart /><AsyncPart /></main>
`)

    expect(result.changed).toBe(true)
    expect(result.code).toContain('customWriter as __sr_customWriter')
    expect(result.code).toContain('<HookPart />')
    expect(result.code).toContain('<AsyncPart />')
    const ctx: any = {}
    const output = await executeWriterAsync(module.node, ctx)
    expect(output.html).toBe('<main class="shell">hook<span>async</span></main>')
    expect(ctx.response?.headers?.['x-hook']).toBe('yes')
  })

  it('leaves custom writers on the runtime JSX path and executes them', async () => {
    const { result, module } = await importTransformedModule(`
export const node = <custom write={(children, ctx, write) => '<wrap>' + write(children, ctx) + '</wrap>'}>
  <span>ok</span>
</custom>
`)

    expect(result.changed).toBe(false)
    const output = await executeWriterAsync(module.node)
    expect(output.html).toBe('<wrap><span>ok</span></wrap>')
  })
})

describe('transformReactorDi', () => {
  it('emits defineDeps for classes with typed constructor parameters', () => {
    const input = `
class Config {
  readonly dbUrl = 'postgres://localhost/mydb'
}

class UserService {
  constructor(private config: Config) {}
  getUser(id: string) { return { id } }
}
`.trim()

    const result = transformReactorDi(input, 'services.ts', { importSource: 'di-system' })
    expect(result.changed).toBe(true)
    expect(result.code).toContain('defineDeps(UserService, [Config])')
    expect(result.code).toContain("import { defineDeps } from 'di-system'")
    expect(result.stats.defineDepsEmitted).toBe(1)
  })

  it('skips classes without a constructor', () => {
    const input = `
class SimpleService {
  getData() { return 'hello' }
}
`.trim()

    const result = transformReactorDi(input, 'simple.ts')
    expect(result.changed).toBe(false)
  })

  it('skips classes with untyped constructor parameters', () => {
    const input = `
class UntypedService {
  constructor(config) {}
}
`.trim()

    const result = transformReactorDi(input, 'untyped.ts')
    expect(result.changed).toBe(false)
  })

  it('skips classes that already have static deps', () => {
    const input = `
class ExistingDeps {
  static deps = [Config]
  constructor(private config: Config) {}
}
`.trim()

    const result = transformReactorDi(input, 'existing.ts')
    expect(result.changed).toBe(false)
  })

  it('generates createToken for interface-type dependencies', () => {
    const input = `
interface ICache {
  get(key: string): string | undefined
  set(key: string, value: string): void
}

class UserService {
  constructor(private cache: ICache) {}
}
`.trim()

    const result = transformReactorDi(input, 'interface-dep.ts', { importSource: 'di-system' })
    expect(result.changed).toBe(true)
    expect(result.code).toContain('defineDeps(UserService, [__token_ICache])')
    expect(result.code).toContain("const __token_ICache = createToken<ICache>('ICache')")
    expect(result.code).toContain("import { defineDeps, createToken } from 'di-system'")
    expect(result.stats.interfaceTokensGenerated).toBe(1)
  })

  it('handles multiple classes with shared interface dependencies', () => {
    const input = `
interface IRepo {
  find(id: string): any
}

class UserService {
  constructor(private repo: IRepo) {}
}

class OrderService {
  constructor(private repo: IRepo) {}
}
`.trim()

    const result = transformReactorDi(input, 'shared.ts')
    expect(result.changed).toBe(true)
    expect(result.code).toContain('defineDeps(UserService, [__token_IRepo])')
    expect(result.code).toContain('defineDeps(OrderService, [__token_IRepo])')
    expect(result.stats.defineDepsEmitted).toBe(2)
    expect(result.stats.interfaceTokensGenerated).toBe(1)
  })

  it('handles mixed class and interface dependencies', () => {
    const input = `
class Config {
  readonly name = 'app'
}

interface ILogger {
  log(msg: string): void
}

class AppService {
  constructor(private config: Config, private logger: ILogger) {}
}
`.trim()

    const result = transformReactorDi(input, 'mixed.ts')
    expect(result.changed).toBe(true)
    expect(result.code).toContain('defineDeps(AppService, [Config, __token_ILogger])')
    expect(result.code).toContain("const __token_ILogger = createToken<ILogger>('ILogger')")
  })

  it('does not emit defineDeps for classes with no constructor parameters', () => {
    const input = `
class NoDepsService {
  constructor() {}
}
`.trim()

    const result = transformReactorDi(input, 'nodeps.ts')
    expect(result.changed).toBe(false)
  })

  it('respects custom importSource option', () => {
    const input = `
class Config {
  readonly name = 'app'
}

class MyService {
  constructor(private config: Config) {}
}
`.trim()

    const result = transformReactorDi(input, 'custom-import.ts', { importSource: '@myorg/di-system' })
    expect(result.changed).toBe(true)
    expect(result.code).toContain("import { defineDeps } from '@myorg/di-system'")
  })
})
