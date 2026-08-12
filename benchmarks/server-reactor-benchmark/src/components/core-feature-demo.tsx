import {
  useMemo,
  useRequest,
  useServerEventHandler,
  useSessionValue,
  type WriterNode,
} from 'server-reactor'
import {
  CSSMappingProvider,
  Download,
  HtmlPage,
  Json,
  useCSS,
  useCSSClasses,
  useMultipart,
  useQueryValue,
} from 'server-reactor-stdlib'

export const CORE_FEATURE_BINARY_PAYLOAD = [
  'server-reactor core feature binary payload',
  'source=Download function component',
  'mode=raw-stream-response',
  '',
].join('\n')

const CORE_FEATURE_BINARY_URL = `data:application/octet-stream;base64,${Buffer.from(CORE_FEATURE_BINARY_PAYLOAD).toString('base64')}`

const featureRows = [
  { feature: 'HTML tag flow', mode: 'safe cascaded tags', note: 'eligible for plugin premerge to customWriter templates' },
  { feature: 'JSON object tag', mode: 'jsonobj/jsonprop/jsonarr', note: 'writer-level JSON composition, no escaped HTML string' },
  { feature: 'Download stream', mode: 'Download + stream writer', note: 'octet-stream response body, not an HTML wrapper' },
  { feature: 'CSS scope mapping', mode: 'useCSS + CSSMappingProvider', note: 'parent and nested scope mappings visible in output' },
  { feature: 'Server/client handlers', mode: 'useServerEventHandler/useServerFunction', note: 'session-scoped sidecar handler callable via sidecar bypass link' },
  { feature: 'Data provider hooks', mode: 'useQueryValue/useRedis/useQuery/useSqliteTable', note: 'query, Redis, and SQLite table access are part of the backend hook surface' },
  { feature: 'Request body hooks', mode: 'useMultipart', note: 'adapter-parsed multipart fields and files are consumed through stdlib hooks' },
]

const dataProviderRows = [
  { hook: 'useQueryValue', provider: 'URL query state', mode: 'live in this demo', note: 'shareable request state with trigger refresh support' },
  { hook: 'useRedis', provider: 'server-reactor-redis', mode: 'injected redis client', note: 'low-level Redis client from provider scope' },
  { hook: 'useRedisCollection', provider: 'server-reactor-redis', mode: 'list/set/sorted-set/hash', note: 'typed Redis data structure hook' },
  { hook: 'useQuery', provider: 'server-reactor-db-stdlib', mode: 'QueryProvider alias', note: 'read-only query hook over injected provider' },
  { hook: 'useSqliteTable', provider: 'server-reactor-sqlite-query-provider', mode: 'SQLite table query', note: 'read-only table helper over query provider' },
]

function TemplateStat({ label, value }: { label: string; value: string | number }): WriterNode {
  return (
    <div class="stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

async function AsyncTemplateNote(): Promise<WriterNode> {
  await Promise.resolve()
  return <span class="async-note">async component resolved inside the HTML template flow</span>
}
const AsyncTemplateNoteComponent = AsyncTemplateNote as unknown as () => WriterNode

function CustomTemplateFrame({ children }: { children: any }): WriterNode {
  return (
    <custom
      async={false}
      write={(children, ctx, write) => `<aside class="custom-frame">${write(children, ctx)}</aside>`}
    >
      {children}
    </custom>
  )
}

function ChildScopePanel(): WriterNode {
  const parentClasses = useCSSClasses()
  const child = useCSS(`
.child-box { border-left: 4px solid #2563eb; padding: 0.75rem; background: #eff6ff; }
.child-label { font-weight: 700; color: #1d4ed8; }
`, { scoped: true })

  return (
    <div class={child.classes['child-box']}>
      {child.style}
      <div class={child.classes['child-label']}>child inherited scope</div>
      <p>parent panel class: {parentClasses?.panel || 'missing'}</p>
      <p>child scope id: {child.scopeId}</p>
    </div>
  )
}

function NestedScopeBadge(): WriterNode {
  const local = useCSS(`
.badge { display: inline-block; padding: 0.25rem 0.5rem; border-radius: 999px; background: #dcfce7; color: #166534; font-weight: 700; }
`)

  function NestedChild(): WriterNode {
    const inherited = useCSS(`
.caption { display: block; margin-top: 0.35rem; color: #166534; }
`, { scoped: true })
    return (
      <span>
        {inherited.style}
        <span class={inherited.classes.caption}>nested child scope id: {inherited.scopeId}</span>
      </span>
    )
  }

  return (
    <CSSMappingProvider mapping={{ scopeId: local.scopeId, classes: local.classes }}>
      {local.style}
      <span class={local.classes.badge}>nested scope badge</span>
      <NestedChild />
    </CSSMappingProvider>
  )
}

function DataProviderHooksDemo(): WriterNode {
  const [filter] = useQueryValue('dataFilter', 'active', { trigger: true })
  const sessionScope = useSessionValue('coreFeatureDataScope', 'leaf-session', { scope: 'leaf' })

  return (
    <section class="data-hooks">
      <h2>Data Hooks And Providers</h2>
      <p>
        This section keeps the demo runnable without requiring Redis or SQLite
        services, while documenting the real hook names used by the runtime
        provider packages.
      </p>
      <div class="data-summary">
        <TemplateStat label="useQueryValue dataFilter" value={String(filter)} />
        <TemplateStat label="useSessionValue scope" value={sessionScope.value} />
      </div>
      <table class="data-hook-table">
        <thead><tr><th>Hook</th><th>Provider</th><th>Mode</th><th>Note</th></tr></thead>
        <tbody>
          {dataProviderRows.map(row => (
            <tr>
              <td><code>{row.hook}</code></td>
              <td>{row.provider}</td>
              <td>{row.mode}</td>
              <td>{row.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function CssMappingDemo({
  requestPath,
  queryKeys,
}: {
  requestPath: string
  queryKeys: string
}): WriterNode {
  const css = useCSS(`
.page { min-height: 100vh; background: #f7f9fc; color: #172033; font-family: Inter, ui-sans-serif, system-ui, sans-serif; }
.hero { background: #123047; color: white; padding: 1.35rem 2rem; }
.wrap { max-width: 1120px; margin: 0 auto; padding: 1.25rem; }
.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.panel { background: white; border: 1px solid #d8e0ec; border-radius: 8px; padding: 1rem; }
.stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.75rem; margin: 1rem 0; }
.stat { background: #f1f5f9; border: 1px solid #d8e0ec; border-radius: 6px; padding: 0.75rem; }
.stat span { display: block; color: #64748b; font-size: 0.78rem; }
.stat strong { display: block; margin-top: 0.25rem; font-size: 1.15rem; color: #0f172a; }
.feature-table { width: 100%; border-collapse: collapse; margin-top: 0.75rem; }
.feature-table th, .feature-table td { border-bottom: 1px solid #e2e8f0; padding: 0.55rem 0.65rem; text-align: left; font-size: 0.9rem; }
.feature-table th { color: #334155; background: #eef2f7; }
.data-hooks { margin-top: 1rem; background: white; border: 1px solid #d8e0ec; border-radius: 8px; padding: 1rem; }
.data-summary { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.75rem; margin: 0.75rem 0; }
.data-hook-table { width: 100%; border-collapse: collapse; }
.data-hook-table th, .data-hook-table td { border-bottom: 1px solid #e2e8f0; padding: 0.55rem 0.65rem; text-align: left; font-size: 0.9rem; vertical-align: top; }
.data-hook-table th { color: #334155; background: #eef2f7; }
.async-note { display: inline-block; margin-top: 0.75rem; color: #0f766e; font-weight: 700; }
@media (max-width: 820px) { .grid, .stats { grid-template-columns: 1fr; } .hero { padding: 1rem; } }
`)

  return (
    <div class={css.classes.page}>
      {css.style}
      <CSSMappingProvider mapping={{ scopeId: css.scopeId, classes: css.classes }}>
        <div class={css.classes.hero}>
          <h1>Core Feature Demo</h1>
          <p>HTML template/tag flow, JSON object writer, raw Download stream, and scoped CSS mapping.</p>
        </div>
        <main class={css.classes.wrap}>
          <div class={css.classes.stats}>
            <TemplateStat label="feature rows" value={featureRows.length} />
            <TemplateStat label="scope id" value={css.scopeId} />
            <TemplateStat label="request path" value={requestPath} />
            <TemplateStat label="query keys" value={queryKeys} />
            <TemplateStat label="render path" value="JSX writer" />
          </div>
          <div class={css.classes.grid}>
            <section class={css.classes.panel}>
              <h2>HTML Template Flow</h2>
              <p>Nested HTML tags compose as writer nodes. With the Farm plugin, safe cascades are premerged into a custom writer template.</p>
              <table class={css.classes['feature-table']}>
                <thead><tr><th>Feature</th><th>Mode</th><th>Note</th></tr></thead>
                <tbody>
                  {featureRows.map(row => (
                    <tr>
                      <td>{row.feature}</td>
                      <td>{row.mode}</td>
                      <td>{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <AsyncTemplateNoteComponent />
            </section>
            <section class={css.classes.panel}>
              <h2>CSS Mapping</h2>
              <ChildScopePanel />
              <p>Nested provider below creates a second local scope.</p>
              <NestedScopeBadge />
            </section>
          </div>
          <DataProviderHooksDemo />
          <CustomTemplateFrame>
            <strong>custom writer:</strong> children are rendered through a user supplied write function.
          </CustomTemplateFrame>
        </main>
      </CSSMappingProvider>
    </div>
  )
}

export function CoreFeatureHtmlTemplateDemo(): WriterNode {
  const req = useRequest()
  const summary = useMemo(() => ({
    path: req.path,
    queryKeys: Object.keys(req.query || {}).join(',') || 'none',
  }), [req.path, req.query])

  const coreFeatureEcho = useServerEventHandler(async (data: any) => ({
    ok: true,
    feature: 'useServerEventHandler',
    requestPath: req.path,
    received: data,
  }))

  return (
    <ensure-response type="text/html; charset=utf-8" headers={{ 'X-Core-Feature': 'html-template-css' }}>
      <HtmlPage title="server-reactor core feature demo">
        <CssMappingDemo
          requestPath={summary.path}
          queryKeys={summary.queryKeys}
        />
      </HtmlPage>
    </ensure-response>
  )
}

async function AsyncJsonStatus(): Promise<WriterNode> {
  await Promise.resolve()
  return <jsonprop name="asyncComponent" value="resolved" />
}
const AsyncJsonStatusComponent = AsyncJsonStatus as unknown as () => WriterNode

export function CoreFeatureJsonObjectDemo(): WriterNode {
  const req = useRequest()
  return (
    <ensure-response type="application/json" headers={{ 'X-Core-Feature': 'jsonobj' }}>
      <jsonobj>
        <jsonprop name="ok" value={true} />
        <jsonprop name="feature" value="jsonobj" />
        <jsonprop name="method" value={req.method} />
        <jsonprop name="path" value={req.path} />
        <jsonprop name="queryKeys">
          <jsonarr>
            {Object.keys(req.query || {}).map(key => <jsonitem value={key} />)}
          </jsonarr>
        </jsonprop>
        <jsonprop name="template">
          <jsonobj>
            <jsonprop name="htmlTagFlow" value={true} />
            <jsonprop name="pluginPremergeTarget" value="customWriter" />
          </jsonobj>
        </jsonprop>
        <jsonprop name="features">
          <jsonarr>
            {featureRows.map(row => (
              <jsonitem>
                <jsonobj>
                  <jsonprop name="name" value={row.feature} />
                  <jsonprop name="mode" value={row.mode} />
                </jsonobj>
              </jsonitem>
            ))}
          </jsonarr>
        </jsonprop>
        <AsyncJsonStatusComponent />
      </jsonobj>
    </ensure-response>
  )
}

export function CoreFeatureMultipartDemo(): WriterNode {
  const multipart = useMultipart()
  return (
    <ensure-response type="application/json" headers={{ 'X-Core-Feature': 'multipart-hook' }}>
      <Json data={{
        ok: true,
        feature: 'useMultipart',
        values: multipart.values,
        fieldCount: Object.keys(multipart.fields).length,
        fileCount: multipart.files.length,
        files: multipart.files.map(file => ({
          fieldname: file.fieldname,
          filename: file.filename,
          mimetype: file.mimetype,
        })),
      }} />
    </ensure-response>
  )
}

export function CoreFeatureDownloadDemo(): WriterNode {
  return (
    <ensure-response
      type="application/octet-stream"
      headers={{
        'Content-Disposition': 'attachment; filename="server-reactor-core-demo.bin"',
        'X-Core-Feature': 'download-binary-stream',
      }}
    >
      <Download href={CORE_FEATURE_BINARY_URL} encoding="binary" />
    </ensure-response>
  )
}
