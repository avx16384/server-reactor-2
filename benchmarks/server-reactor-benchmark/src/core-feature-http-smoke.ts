import assert from 'node:assert/strict'
import net from 'node:net'

import { startReactor } from './servers/reactor.js'
import { startReactorCustom } from './servers/reactor-custom.js'

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close((err) => err ? reject(err) : resolve(port))
    })
  })
}

async function closeServer(server: any) {
  await new Promise<void>((resolve, reject) => {
    server.close((err: Error | undefined) => err ? reject(err) : resolve())
  })
}

async function assertServer(name: string, start: (port: number) => Promise<{ server: any; port: number }>) {
  const port = await freePort()
  const started = await start(port)
  const base = `http://127.0.0.1:${port}`
  try {
    const page = await fetch(`${base}/html/core-feature-demo`)
    assert.equal(page.status, 200, `${name} core feature page status`)
    assert.match(page.headers.get('content-type') || '', /text\/html/, `${name} page content-type`)
    const html = await page.text()
    assert.match(html, /onclick="cf_\d+\(\)"/, `${name} client function handler`)
    assert.match(html, /__serverCall/, `${name} server function proxy`)
    assert.match(html, /coreFeatureEcho/, `${name} named server function`)
    assert.match(html, /Data Hooks And Providers/, `${name} data hook section`)
    assert.match(html, /useRedis/, `${name} redis hook demo`)
    assert.match(html, /useRedisCollection/, `${name} redis collection hook demo`)
    assert.match(html, /useQuery/, `${name} query hook demo`)
    assert.match(html, /useSqliteTable/, `${name} sqlite table hook demo`)
    assert.match(html, /async function cf_\d+\(\)/, `${name} async client function`)
    assert.doesNotMatch(html, /window\.__coreFeatureDemo/, `${name} no old hand-written state script`)

    const sfn = await fetch(`${base}/__rc/sfn_0`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ smoke: name }),
    })
    assert.equal(sfn.status, 200, `${name} server function status`)
    assert.match(sfn.headers.get('content-type') || '', /application\/json/, `${name} server function content-type`)
    const body = await sfn.json()
    assert.equal(body.__result.ok, true)
    assert.equal(body.__result.feature, 'useServerEventHandler')
    assert.deepEqual(body.__result.received, { smoke: name })

    const multipart = await fetch(`${base}/api/core-feature-multipart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        _multipartFields: {
          title: { fieldname: 'title', value: `report-${name}`, isFile: false },
          upload: { fieldname: 'upload', filename: 'report.txt', mimetype: 'text/plain', data: 'ok', isFile: true },
        },
      }),
    })
    assert.equal(multipart.status, 200, `${name} multipart hook status`)
    assert.match(multipart.headers.get('content-type') || '', /application\/json/, `${name} multipart content-type`)
    const multipartBody = await multipart.json()
    assert.equal(multipartBody.ok, true)
    assert.equal(multipartBody.feature, 'useMultipart')
    assert.deepEqual(multipartBody.values, { title: `report-${name}` })
    assert.equal(multipartBody.fieldCount, 2)
    assert.equal(multipartBody.fileCount, 1)
    assert.deepEqual(multipartBody.files[0], { fieldname: 'upload', filename: 'report.txt', mimetype: 'text/plain' })
  } finally {
    await closeServer(started.server)
  }
}

await assertServer('reactor-cached', startReactor)
await assertServer('reactor-direct', startReactorCustom)

console.log('core-feature-http-smoke ok')
