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
  assert.match(indexHtml, /DI Demo/)
  assert.match(indexHtml, /Class DI/)
  assert.match(indexHtml, /Interface Token/)
  assert.match(indexHtml, /Scoped Container/)

  const classDi = await fetch(`${base}/class-di`)
  const classDiHtml = await classDi.text()
  assert.equal(classDi.headers.get('x-powered-by'), 'server-reactor-di')
  assert.match(classDiHtml, /Class-based Dependency Injection/)
  assert.match(classDiHtml, /data-class-di-panel/)
  assert.match(classDiHtml, /data-user-list/)
  assert.match(classDiHtml, /data-order-list/)
  assert.match(classDiHtml, /Alice/)
  assert.match(classDiHtml, /Bob/)
  assert.match(classDiHtml, /Charlie/)
  assert.match(classDiHtml, /data-user-id="u1"/)
  assert.match(classDiHtml, /data-order-id="o1"/)

  const interfaceToken = await fetch(`${base}/interface-token`)
  const interfaceHtml = await interfaceToken.text()
  assert.match(interfaceHtml, /Interface Token Injection/)
  assert.match(interfaceHtml, /data-interface-token-panel/)
  assert.match(interfaceHtml, /DI Demo App/)
  assert.match(interfaceHtml, /postgres:\/\/localhost\/di_demo/)
  assert.match(interfaceHtml, /data-config-name/)
  assert.match(interfaceHtml, /data-logger-count/)
  assert.match(interfaceHtml, /undefined/)
  assert.match(interfaceHtml, /data-optional-missing/)

  const scoped = await fetch(`${base}/scoped`)
  const scopedHtml = await scoped.text()
  assert.match(scopedHtml, /Scoped Container/)
  assert.match(scopedHtml, /data-scoped-panel/)
  assert.match(scopedHtml, /Scoped App/)
  assert.match(scopedHtml, /postgres:\/\/scoped\/demo/)
  assert.match(scopedHtml, /data-scoped-name/)
  assert.match(scopedHtml, /data-scoped-max/)

  const api = await fetch(`${base}/api/status`)
  const apiJson = await api.json()
  assert.equal(apiJson.ok, true)
  assert.equal(apiJson.di, true)
  assert.ok(apiJson.providers.includes('IConfig'))
  assert.ok(apiJson.providers.includes('UserService'))

  console.log(`di-demo-smoke ok ${base}`)
} finally {
  child.kill()
}
