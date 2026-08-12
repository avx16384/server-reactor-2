import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:net'

async function freePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close(() => resolve(port))
    })
  })
}

function partialButtonHandlerFor(html: string, label: string, partialPath: string): string | undefined {
  const escapedPath = partialPath.replace(/\//g, '\\/')
  const pattern = new RegExp(`<button[^>]*onclick="__rc\\(&#39;(h_\\d+)&#39;,null,&#39;${escapedPath}&#39;\\)"[^>]*>${label}<\\/button>`)
  return html.match(pattern)?.[1]
}

async function waitForServer(url: string): Promise<void> {
  const deadline = Date.now() + 10_000
  let lastError: unknown
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch (error) {
      lastError = error
    }
    await new Promise(resolve => setTimeout(resolve, 120))
  }
  throw lastError || new Error(`Timed out waiting for ${url}`)
}

async function clickPartial(url: string, handlerId: string, expectedPartial: string): Promise<any> {
  const res = await fetch(`${url}__rc/${handlerId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: 'null',
  })
  assert.equal(res.status, 200)
  const json = await res.json() as any
  assert.equal(json.__partial, expectedPartial)
  assert.equal(/<html/i.test(json.__html), false)
  assert.equal(/<a\b/i.test(json.__html), false)
  assert.equal(/method="get"/i.test(json.__html), false)
  assert.equal(/window\.location/i.test(json.__html), false)
  return json
}

const port = await freePort()
const url = `http://127.0.0.1:${port}/`
const demoServerSource = readFileSync(new URL('./server.tsx', import.meta.url), 'utf8')
const coreMixedSnippet = readFileSync(new URL('./snippets/core-mixed.tsx', import.meta.url), 'utf8')
assert.equal(/const\s+\w+_CODE\s*=\s*`/.test(demoServerSource), false)
assert.match(demoServerSource, /readDemoSnippet\('basic-page-api\.tsx'\)/)
assert.match(demoServerSource, /readDemoSnippet\('core-mixed\.tsx'\)/)
assert.match(demoServerSource, /readDemoSnippet\('complex-grid\.tsx'\)/)
assert.match(coreMixedSnippet, /server\$\(/)
assert.match(coreMixedSnippet, /<HtmlPage title="Order Console">/)
assert.match(coreMixedSnippet, /<ScriptVar name="boot"/)
assert.match(coreMixedSnippet, /<Partial path="\/orders\/console">/)
assert.match(coreMixedSnippet, /<CSSMappingProvider /)
assert.match(coreMixedSnippet, /function OrderTabs/)
assert.match(coreMixedSnippet, /function OrderActions/)
assert.match(coreMixedSnippet, /function OrderPanel/)
assert.match(coreMixedSnippet, /useCSSClasses\(\)/)
const child = spawn('pnpm', ['exec', 'tsx', 'demo/server.tsx'], {
  cwd: new URL('..', import.meta.url),
  env: { ...process.env, PORT: String(port) },
  stdio: ['ignore', 'pipe', 'pipe'],
})

let logs = ''
child.stdout.on('data', chunk => { logs += String(chunk) })
child.stderr.on('data', chunk => { logs += String(chunk) })

try {
  await waitForServer(url)
  const page = await fetch(url)
  assert.equal(page.status, 200)
  assert.match(page.headers.get('content-type') || '', /text\/html/)
  const html = await page.text()
  assert.match(html, /stdui Demo/)
  assert.match(html, /Demo Lab/)
  assert.match(html, /data-partial="\/stdui\/demo\/app"/)
  assert.match(html, /data-partial="\/stdui\/demo\/lab"/)
  assert.match(html, /center\.register/)
  assert.match(html, /function __rc/)
  assert.equal(/<a\b/i.test(html), false)
  assert.equal(/method="get"/i.test(html), false)
  assert.equal(/window\.location/i.test(html), false)

  const dataGridHandler = partialButtonHandlerFor(html, 'DataGrid', '/stdui/demo/app')
  assert.ok(dataGridHandler)
  const gridJson = await clickPartial(url, dataGridHandler, '/stdui/demo/app')
  assert.deepEqual(gridJson.__query, { page: 'datagrid' })
  assert.match(gridJson.__html, /DataGrid Demo/)
  assert.match(gridJson.__html, /data-partial="\/stdui\/grid\/users"/)
  assert.equal(/href="\?users_/.test(gridJson.__html), false)
  assert.equal(/method="get"/i.test(gridJson.__html), false)

  const labTabs = [
    { label: 'Core Mixed', query: { demo: '1' }, text: /Core Mixed API\/HTML\/Partial/, partial: /data-partial="\/stdui\/demo\/core-mixed"/ },
    { label: 'State', query: { demo: '2' }, text: /Simple State/, partial: /data-partial="\/stdui\/demo\/simple-state"/ },
    { label: 'Session Tree', query: { demo: '3' }, text: /Session Tree Model/, partial: /data-partial="\/stdui\/demo\/session-tree"/ },
    { label: 'Query/Cookie', query: { demo: '4' }, text: /Query and Cookie Trigger Values/, partial: /data-partial="\/stdui\/demo\/query-cookie"/ },
    { label: 'Island Replace', query: { demo: '5' }, text: /Island Replace/, partial: /data-partial="\/stdui\/demo\/island-replace"/ },
    { label: 'Tree Patch', query: { demo: '6' }, text: /Tree Patch/, partial: /data-partial="\/stdui\/demo\/session-tree"/ },
    { label: 'Custom Patch', query: { demo: '7' }, text: /Custom Patch/, partial: /data-partial="\/stdui\/demo\/custom-patch"/ },
    { label: 'Loading', query: { demo: '8' }, text: /Loading State/, partial: /data-partial="\/stdui\/demo\/loading"/ },
    { label: 'Complex Grid', query: { demo: '9' }, text: /Complex STDUI Grid/, partial: /data-partial="\/stdui\/grid\/complexGrid"/ },
  ] as const

  for (const tab of labTabs) {
    const handler = partialButtonHandlerFor(html, tab.label, '/stdui/demo/lab')
    assert.ok(handler, `missing tab handler: ${tab.label}`)
    const tabJson = await clickPartial(url, handler, '/stdui/demo/lab')
    assert.deepEqual(tabJson.__query, tab.query)
    assert.match(tabJson.__html, tab.text)
    assert.match(tabJson.__html, tab.partial)
    assert.match(tabJson.__html, /stdui-code/)
  }

  console.log(`stdui-demo-smoke ok ${url}`)
} finally {
  child.kill('SIGTERM')
  setTimeout(() => {
    if (!child.killed) child.kill('SIGKILL')
  }, 500).unref()
}

child.on('exit', code => {
  if (code && code !== 143) {
    console.error(logs)
  }
})
