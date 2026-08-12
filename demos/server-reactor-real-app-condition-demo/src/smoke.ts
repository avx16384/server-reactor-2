import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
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

async function waitFor(url: string): Promise<void> {
  const deadline = Date.now() + 10_000
  let lastError: unknown
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch (error) {
      lastError = error
    }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error(`Timed out waiting for ${url}: ${String((lastError as Error | undefined)?.message || lastError || 'no response')}\n${logs}`)
}

const port = await freePort()
const base = `http://127.0.0.1:${port}`
const child = spawn('pnpm', ['exec', 'tsx', 'src/server.tsx'], {
  cwd: new URL('..', import.meta.url),
  env: { ...process.env, PORT: String(port) },
  stdio: ['ignore', 'pipe', 'pipe'],
})

let logs = ''
child.stdout.on('data', chunk => { logs += String(chunk) })
child.stderr.on('data', chunk => { logs += String(chunk) })

try {
  await waitFor(base)

  const index = await fetch(base)
  const indexHtml = await index.text()
  assert.match(index.headers.get('content-type') || '', /text\/html/)
  assert.match(indexHtml, /Server Reactor Demo Conditions/)
  assert.match(indexHtml, /Client Render Demo Site/)
  assert.match(indexHtml, /Server Render MPA Site/)
  assert.match(indexHtml, /Server Island Render With Loading Site/)
  assert.match(indexHtml, /SPA \+ API-only Site/)

  const clientRender = await fetch(`${base}/client-render`)
  const clientHtml = await clientRender.text()
  assert.equal(clientRender.headers.get('x-demo-mode'), 'client-render')
  assert.match(clientHtml, /Client-owned Render Surface/)
  assert.match(clientHtml, /data-partial="\/__partial\/real-app-condition-demo\//)
  assert.match(clientHtml, /onclick="cf_\d+\(\)"/)
  assert.match(clientHtml, /function cf_0|async function cf_0/)
  assert.match(clientHtml, /data-client-effect/)
  assert.match(clientHtml, /client-render\.tsx/)
  assert.match(clientHtml, /window\.__rc_client_value_keys=/)
  assert.match(clientHtml, /"clientOnly":true/)
  assert.doesNotMatch(clientHtml, /setTimeout\(function\(\)\{ cf_0\(\) \}/)
  assert.doesNotMatch(clientHtml, /__rc\('cf_/)
  assert.doesNotMatch(clientHtml, /__srClientRender/)

  const removedClientScript = await fetch(`${base}/assets/client-render.js`)
  assert.equal(removedClientScript.status, 404)

  const serverRender = await fetch(`${base}/server-render?status=ready`)
  const serverHtml = await serverRender.text()
  assert.equal(serverRender.headers.get('x-demo-mode'), 'server-render')
  assert.match(serverHtml, /Server Render Site \(Normal MPA\)/)
  assert.match(serverHtml, /Full Server HTML Response/)
  assert.match(serverHtml, /server-render\.tsx/)
  assert.match(serverHtml, /Client Render Console/)
  assert.doesNotMatch(serverHtml, /Server Render MPA<\/strong>/)

  const islandRender = await fetch(`${base}/server-island-render`)
  const islandHtml = await islandRender.text()
  assert.equal(islandRender.headers.get('x-demo-mode'), 'server-island-render')
  assert.match(islandHtml, /Refresh Island/)
  assert.match(islandHtml, /server-island-render\.tsx/)
  assert.match(islandHtml, /data-partial/)

  const spa = await fetch(`${base}/spa-api`)
  const spaHtml = await spa.text()
  assert.match(spa.headers.get('content-type') || '', /text\/html/)
  assert.match(spaHtml, /SPA \+ API-only Site/)
  assert.match(spaHtml, /\/assets\/react\.js/)
  assert.match(spaHtml, /\/assets\/react-dom-client\.js/)
  assert.match(spaHtml, /\/assets\/spa-api\.js/)

  const spaJs = await fetch(`${base}/assets/spa-api.js`)
  const spaScript = await spaJs.text()
  assert.match(spaJs.headers.get('content-type') || '', /text\/javascript/)
  assert.match(spaScript, /React\.useReducer/)
  assert.match(spaScript, /ReactDOM\.createRoot/)

  const reactAsset = await fetch(`${base}/assets/react.js`)
  assert.match(await reactAsset.text(), /React/)

  const projects = await fetch(`${base}/api/projects?status=ready`)
  assert.match(projects.headers.get('content-type') || '', /application\/json/)
  const projectsJson = await projects.json()
  assert.equal(projectsJson.mode, 'api-only')
  assert.equal(projectsJson.meta.count, 1)
  assert.equal(projectsJson.data[0].status, 'ready')

  const detail = await fetch(`${base}/api/projects/p2`)
  const detailJson = await detail.json()
  assert.equal(detailJson.data.id, 'p2')

  const echo = await fetch(`${base}/api/effect-log`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ explicit: true }),
  })
  const echoJson = await echo.json()
  assert.deepEqual(echoJson.data.receivedBody, { explicit: true })
  assert.deepEqual(echoJson.data.receivedQuery, {})

  const stream = await fetch(`${base}/api/stream`)
  const streamText = await stream.text()
  assert.match(streamText, /"event":"open"/)
  assert.match(streamText, /"event":"close"/)

  console.log(`real-app-condition-demo-smoke ok ${base}`)
} finally {
  child.kill()
}
