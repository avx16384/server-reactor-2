import assert from 'node:assert/strict'

const baseUrl = process.env.DEMO_URL || 'http://127.0.0.1:3000'

async function html(path: string): Promise<string> {
  const res = await fetch(new URL(path, baseUrl))
  assert.equal(res.status, 200, `${path} status`)
  assert.match(res.headers.get('content-type') || '', /text\/html/, `${path} content-type`)
  return res.text()
}

function sidecarHandlerFor(pageHtml: string, label: string, partialPath: string): string {
  const escapedPath = partialPath.replace(/\//g, '\\/')
  const pattern = new RegExp(`<button[^>]*onclick="__rc\\(&#39;(h_\\d+)&#39;,null,&#39;${escapedPath}&#39;,&#39;http&#39;\\)"[^>]*>${label}<\\/button>`)
  const id = pageHtml.match(pattern)?.[1]
  assert.ok(id, `${label} sidecar handler exists`)
  return id
}

const pages = [
  ['/', 'overview', 'OverviewPage'],
  ['/architecture', 'architecture', 'ArchitectureGraphPage'],
  ['/effects', 'effects', 'DemoEffectsPage'],
  ['/state', 'state', 'StatePanel'],
  ['/routes/core', 'routes', 'RouteParamPage'],
  ['/style', 'style', 'StylePage'],
] as const

for (const [path, codeKey, title] of pages) {
  const pageHtml = await html(path)
  assert.match(pageHtml, /function __rc/, `${path} sidecar runtime`)
  assert.doesNotMatch(pageHtml, /window\["__REACTOR_SIDECAR_TRANSPORT"\]|window\.__REACTOR_SIDECAR_TRANSPORT\s*=\s*['"]http['"]/, `${path} does not set global transport`)
  const codeHandler = sidecarHandlerFor(pageHtml, 'Code', '/demo/code-drawer')

  const sidecarPartial = await fetch(new URL(`/__rc/${codeHandler}`, baseUrl), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Reactor-Partial': '/demo/code-drawer',
      'X-Reactor-Route': path,
    },
    body: 'null',
  })
  assert.equal(sidecarPartial.status, 200, `${path} code sidecar status`)
  const sidecarBody = await sidecarPartial.json() as any
  assert.equal(sidecarBody.__partial, '/demo/code-drawer')
  assert.deepEqual(sidecarBody.__query, { code: codeKey })
  assert.match(sidecarBody.__html, /stdui-drawer/)
  assert.match(sidecarBody.__html, new RegExp(title), `${path} code sidecar drawer title`)

  const drawerHtml = await html(`${path}?code=${codeKey}`)
  assert.match(drawerHtml, /stdui-drawer/, `${path} drawer`)
  assert.match(drawerHtml, /stdui-codeblock/, `${path} codeblock`)
  assert.match(drawerHtml, new RegExp(title), `${path} drawer title`)
  sidecarHandlerFor(drawerHtml, 'Close', '/demo/code-drawer')
}

const stateHtml = await html('/state')
const incrementHandler = sidecarHandlerFor(stateHtml, 'Increment', '/state/panel')
sidecarHandlerFor(stateHtml, 'Toggle query', '/state/panel')
sidecarHandlerFor(stateHtml, 'Toggle cookie', '/state/panel')

const partial = await fetch(new URL(`/__rc/${incrementHandler}`, baseUrl), {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-Reactor-Partial': '/state/panel',
    'X-Reactor-Route': '/state',
  },
  body: 'null',
})
assert.equal(partial.status, 200, 'increment sidecar status')
const body = await partial.json() as any
assert.equal(body.__partial, '/state/panel')
assert.match(body.__html, /Hook And Event State/)
assert.match(body.__html, /<strong>1<\/strong>/, 'first increment visible state')

const secondPartial = await fetch(new URL(`/__rc/${incrementHandler}`, baseUrl), {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-Reactor-Partial': '/state/panel',
    'X-Reactor-Route': '/state',
  },
  body: 'null',
})
assert.equal(secondPartial.status, 200, 'second increment sidecar status')
const secondBody = await secondPartial.json() as any
assert.equal(secondBody.__partial, '/state/panel')
assert.match(secondBody.__html, /<strong>2<\/strong>/, 'second increment visible state')

const architectureHtml = await html('/architecture')
assert.match(architectureHtml, /Architecture Graph/)
assert.match(architectureHtml, /ReactorCenter/)
assert.match(architectureHtml, /standard Server Reactor runtime/)

const effectsHtml = await html('/effects')
assert.match(effectsHtml, /Demo Effects/)
assert.match(effectsHtml, /Partial state refresh/)
assert.match(effectsHtml, /Scoped CSS and provider reuse/)
assert.match(effectsHtml, /stdui-codeblock/)

console.log(`demo-site-smoke ok ${baseUrl}`)
