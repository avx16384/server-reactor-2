/** @jsxImportSource server-reactor */

import {
  $static,
  createReactorCenter,
  htmlEle,
  seq,
  streamWriter,
  string as streamString,
  textWriter,
  useAction,
  useCallback,
  useEffect,
  useEvent,
  useEventHandler,
  useInjected,
  useIsland,
  useMemo,
  useOnce,
  useRef,
  useRendererInfo,
  useRequest,
  useResponse,
  useServerFunction,
  useSimpleRequest,
  useState,
  useStore,
  useTransport,
  useValue,
  type WriterNode,
} from 'server-reactor'
import { getClientFnScriptHtml, getSidecarScript } from 'server-reactor-light-client'
import { TreeBuilder, useClientFunction } from 'server-reactor-mix-html-streaming'
import { createHttpServer } from 'server-reactor-stdlib/http-adapter'
import {
  CSSMappingProvider,
  HtmlPage,
  JsonArray,
  JsonItem,
  JsonObject,
  Prop,
  Router,
  Route,
  matchRoutes,
  useCSS,
  useCSSClasses,
} from 'server-reactor-stdlib'

type Draft = {
  id: string
  to: string
  subject: string
  body: string
  status: 'draft' | 'queued' | 'sent'
}

const center = createReactorCenter('core-tech-demo')

const initialDrafts: Draft[] = [
  { id: 'd1', to: 'nat@example.com', subject: 'Core runtime demo', body: 'Hello from server-reactor.', status: 'draft' },
  { id: 'd2', to: 'team@example.com', subject: 'Direct mode note', body: 'Direct mode reruns component + writer per request.', status: 'queued' },
  { id: 'd3', to: 'ops@example.com', subject: 'Cached tree mode', body: 'Deep writer/html trees benefit from patch/cache.', status: 'sent' },
]

const mailService = {
  saveDraft(input: { to: string; subject: string; body: string }) {
    return { ok: true, id: `draft-${Date.now()}`, ...input }
  },
  queueDraft(id: string) {
    return { ok: true, queued: id }
  },
}

const StaticHead = $static('core-tech-demo-head', () => (
  <>
    <meta charSet="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>server-reactor core tech demo</title>
  </>
))

function CoreTechPage(): WriterNode {
  const css = useCSS(`
    .shell{font-family:Inter,system-ui,sans-serif;margin:0;background:#f6f7fb;color:#1f2937}
    .page{max-width:1180px;margin:0 auto;padding:28px}
    .header{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;margin-bottom:20px}
    .title{margin:0;font-size:28px;line-height:1.15}
    .subtitle{margin:8px 0 0;color:#64748b}
    .grid{display:grid;grid-template-columns:1.2fr .8fr;gap:18px;align-items:start}
    .panel{background:white;border:1px solid #d9dee8;border-radius:8px;padding:16px}
    .panelTitle{font-size:16px;margin:0 0 12px}
    .toolbar{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
    .button{border:1px solid #b8c2d6;background:#fff;border-radius:6px;padding:8px 10px;cursor:pointer}
    .buttonPrimary{border-color:#2563eb;background:#2563eb;color:white}
    .input{box-sizing:border-box;width:100%;border:1px solid #cbd5e1;border-radius:6px;padding:8px;margin:4px 0 10px}
    .table{width:100%;border-collapse:collapse;font-size:14px}
    .table th,.table td{border-bottom:1px solid #e2e8f0;padding:8px;text-align:left}
    .muted{color:#64748b}
    .mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:10px;white-space:pre-wrap}
    .sent{color:#15803d}.queued{color:#a16207}.draft{color:#475569}
  `)

  return (
    <html>
      <head>{StaticHead}{css.style}{getSidecarScript()}</head>
      <body class={css.classes.shell}>
        <CSSMappingProvider mapping={{ scopeId: css.scopeId, classes: css.classes }}>
          <provider id="mail-service" class="mail-service" value={mailService}>
            <main class={css.classes.page}>
              <header class={css.classes.header}>
                <div>
                  <h1 class={css.classes.title}>server-reactor core tech demo</h1>
                  <p class={css.classes.subtitle}>Cached tree mode for the page; direct mode for JSON writer and stream APIs.</p>
                </div>
                <ModeBadge />
              </header>
              <section class={css.classes.grid}>
                <DraftConsole />
                <RuntimePanel />
              </section>
              <ClientFunctionScripts />
            </main>
          </provider>
        </CSSMappingProvider>
      </body>
    </html>
  )
}

function ModeBadge(): WriterNode {
  const parent = useCSSClasses()
  const local = useCSS(`.badge{border:1px solid #94a3b8;border-radius:999px;padding:6px 10px;background:#eef2ff;color:#3730a3}`, { scoped: true })
  return <>{local.style}<span class={local.classes.badge}>cached page mode · parent panel class: {parent?.panel || 'none'}</span></>
}

function ClientFunctionScripts(): WriterNode {
  return getClientFnScriptHtml(center.id)
}

const DraftRow = function DraftRow({ draft, selected, onSelect }: {
  draft: Draft
  selected: boolean
  onSelect: () => void
}) {
  return (
    <tr>
      <td><button class="row-select" onClick={onSelect}>{selected ? 'open' : 'view'}</button></td>
      <td>{draft.to}</td>
      <td>{draft.subject}</td>
      <td class={draft.status}>{draft.status}</td>
    </tr>
  )
}

function DraftConsole(): WriterNode {
  const event = useEvent()
  const req = useSimpleRequest()
  const transport = useTransport()
  const service = useInjected({ id: 'mail-service' }) as typeof mailService
  const parentClasses = useCSSClasses()

  const [selectedId, setSelectedId] = useState(initialDrafts[0].id)
  const renderCount = useRef(0)
  renderCount.current++

  const sentCount = useValue(0)
  const ui = useStore({ lastResult: 'ready', filter: 'all' })
  const rows = useValue(() => new TreeBuilder(initialDrafts.map(row => ({ ...row })), {
    leafSize: 8,
    build: (draft) => <DraftRow draft={draft} selected={draft.id === selectedId} onSelect={() => setSelectedId(draft.id)} />,
  }))

  useEffect(() => {
    ui.lastResult = `visited:${req.path}`
  }, [req.path])

  const selected = useMemo(
    () => rows.value.items.find(row => row.id === selectedId) || rows.value.items[0],
    [rows.value.version, selectedId],
  )

  const queueSelected = useCallback(() => {
    const idx = rows.value.items.findIndex(row => row.id === selected.id)
    if (idx >= 0) {
      rows.value.mutate(idx)
      rows.value.get(idx).status = 'queued'
      ui.lastResult = `queued:${selected.id}`
    }
  }, [selected.id])

  const sendSelected = useAction(async () => {
    await service.queueDraft(selected.id)
    const idx = rows.value.items.findIndex(row => row.id === selected.id)
    if (idx >= 0) {
      rows.value.mutate(idx)
      rows.value.get(idx).status = 'sent'
      sentCount.value++
      ui.lastResult = `sent:${selected.id}`
    }
  })

  const stableQueueHandler = useEventHandler(queueSelected, [queueSelected])
  const initMessage = useOnce(() => `initialized:${Date.now()}`)

  const saveDraft = useServerFunction(async (input: { to: string; subject: string; body: string }) => {
    const saved = service.saveDraft(input)
    rows.value.push({ id: saved.id, to: input.to, subject: input.subject, body: input.body, status: 'draft' })
    ui.lastResult = `saved:${saved.id}`
    return { ok: true, id: saved.id }
  })

  const saveFromBrowser = useClientFunction(async () => {
    const to = (document.getElementById('draft-to') as HTMLInputElement).value
    const subject = (document.getElementById('draft-subject') as HTMLInputElement).value
    const body = (document.getElementById('draft-body') as HTMLTextAreaElement).value
    const result = await __deps.saveDraft({ to, subject, body })
    const target = document.getElementById(__deps.resultId)
    if (target) target.textContent = JSON.stringify(result)
  }, { resultId: 'client-result', saveDraft })

  const statsPath = useIsland('/islands/runtime-stats', {
    render: () => <StatsIsland renders={renderCount.current} sent={sentCount.value} result={ui.lastResult} />,
  })

  return (
    <section class={parentClasses?.panel}>
      <h2 class={parentClasses?.panelTitle}>Sync cached component</h2>
      <p class={parentClasses?.muted}>Event: {event?.type}; transport: {transport}; init: {initMessage}</p>
      <div class={parentClasses?.toolbar}>
        <button class={`${parentClasses?.button} ${parentClasses?.buttonPrimary}`} onClick={sendSelected}>server action: send</button>
        <button class={parentClasses?.button} onClick={stableQueueHandler}>stable handler: queue</button>
      </div>
      <table class={parentClasses?.table}>
        <thead><tr><th></th><th>To</th><th>Subject</th><th>Status</th></tr></thead>
        <tbody>{rows.value.render()}</tbody>
      </table>
      <h3>Client function calls server function</h3>
      <input id="draft-to" class={parentClasses?.input} defaultValue="nat@example.com" />
      <input id="draft-subject" class={parentClasses?.input} defaultValue="Saved from browser function" />
      <textarea id="draft-body" class={parentClasses?.input}>Client function body</textarea>
      <button class={parentClasses?.button} onClick={saveFromBrowser}>client function: save draft</button>
      <pre id="client-result" class={parentClasses?.mono}>waiting</pre>
      <island path={statsPath} partial>
        <StatsIsland renders={renderCount.current} sent={sentCount.value} result={ui.lastResult} />
      </island>
    </section>
  )
}

function RuntimePanel(): WriterNode {
  const parentClasses = useCSSClasses()
  const manual = seq([
    textWriter('Manual writer composition: '),
    htmlEle('strong', {}, [textWriter('seq + textWriter + htmlEle + streamWriter')]),
    streamWriter(streamString('\nstream source is also a writer node')),
  ])
  const customRender = (
    <custom async={false} write={(children, ctx, write) => `<section data-render="custom"><h3>Custom render</h3>${write(children, ctx)}</section>`}>
      <p>Custom writer renders raw wrapper HTML and normal JSX children.</p>
    </custom>
  )

  return (
    <aside class={parentClasses?.panel}>
      <h2 class={parentClasses?.panelTitle}>Core feature routes</h2>
      <ul>
        <li><a href="/async">/async</a> async component</li>
        <li><a href="/api/status">/api/status</a> direct JSON with jsonobj tags</li>
        <li><a href="/api/stream">/api/stream</a> direct stream response</li>
      </ul>
      {customRender}
      <pre class={parentClasses?.mono}>{manual}</pre>
    </aside>
  )
}

function StatsIsland(props: { renders: number; sent: number; result: string }): WriterNode {
  return (
    <section>
      <h3>Island / partial target</h3>
      <p>Renders: {props.renders}; sent: {props.sent}; last result: {props.result}</p>
    </section>
  )
}

function AsyncReportPage(): WriterNode {
  return (
    <HtmlPage title="Async component">
      <main>
        <h1>Async component route</h1>
        <p>This route is registered with center.register(), returns a Promise, and still composes HTML tags normally.</p>
        <a href="/">Back</a>
      </main>
    </HtmlPage>
  )
}

function StatusApi(): WriterNode {
  const renderer = useRendererInfo()
  const response = useResponse()
  response.headers!['X-Core-Tech-Demo'] = 'useResponse'
  return (
    <ensure-response code={200} contentType="application/json" headers={{ 'X-Ensure-Response': 'outer-wins' }}>
      <ensure-response code={299} headers={{ 'X-Ensure-Response': 'inner-overridden' }} />
      <jsonobj>
        <jsonprop name="ok" value={true} />
        <jsonprop name="mode" value={renderer.mode} />
        <jsonprop name="directReruns" value="component+writer per request" />
        <jsonprop name="features">
          <jsonarr>
            <jsonitem value="hooks" />
            <jsonitem value="jsonobj" />
            <jsonitem value="html-tags" />
            <jsonitem value="stream" />
          </jsonarr>
        </jsonprop>
      </jsonobj>
    </ensure-response>
  )
}

function StreamApi(): WriterNode {
  return (
    <seq>
      <stream source={streamString('direct stream line 1\n')} />
      <stream source={streamString('direct stream line 2\n')} />
    </seq>
  )
}

function StdlibJsonApi(): WriterNode {
  return (
    <JsonObject>
      <Prop name="ok" value={true} />
      <Prop name="items">
        <JsonArray>
          <JsonItem value="JsonObject" />
          <JsonItem value="Prop" />
          <JsonItem value="JsonArray" />
        </JsonArray>
      </Prop>
    </JsonObject>
  )
}

const CACHED_ROUTES = ['/']
const ASYNC_CACHED_ROUTES = ['/async']
const DIRECT_ROUTES = ['/api/status', '/api/stdlib-json', '/api/stream']

function CachedRouteGroup(): WriterNode {
  const req = useRequest()
  if (!matchRoutes(req.path, CACHED_ROUTES, true)) return null
  return (
    <Router>
      <Route path="/" exact><CoreTechPage /></Route>
    </Router>
  )
}

async function AsyncCachedRouteGroup(): Promise<WriterNode> {
  const req = useRequest()
  if (!matchRoutes(req.path, ASYNC_CACHED_ROUTES, true)) return null
  await new Promise(resolve => setTimeout(resolve, 5))
  return (
    <Router>
      <Route path="/async" exact><AsyncReportPage /></Route>
    </Router>
  )
}

function DirectApiRouteGroup(): WriterNode {
  const req = useRequest()
  if (!matchRoutes(req.path, DIRECT_ROUTES, true)) return null
  return (
    <Router>
      <Route path="/api/status" exact><StatusApi /></Route>
      <Route path="/api/stdlib-json" exact><StdlibJsonApi /></Route>
      <Route path="/api/stream" exact><StreamApi /></Route>
    </Router>
  )
}

center.registerSync(['request:http'], CachedRouteGroup, { mode: 'cached' })
center.register(['request:http'], AsyncCachedRouteGroup, { mode: 'cached' })
center.registerSync(['request:http'], DirectApiRouteGroup, { mode: 'direct' })

const { listen } = createHttpServer(center, {
  port: Number(process.env.PORT ?? 3210),
  host: process.env.HOST ?? '127.0.0.1',
})

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = await listen()
  console.log(`server-reactor core tech demo: http://127.0.0.1:${port}`)
}

export { center }
