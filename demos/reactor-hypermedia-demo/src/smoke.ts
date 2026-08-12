import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import {
  flattenHypermediaAsync,
  getSourceRequest,
  isDirectObject,
  isIndirectObject,
  parseHypermedia,
  type HypermediaObject,
  type HypermediaSourceFetch,
} from 'hypermedia'

function getChild(object: HypermediaObject, name: string): HypermediaObject {
  assert.equal(object.type, 'object', `expected mid object for child ${name}`)
  const value = object.children[name]
  assert.ok(value, `expected child ${name}`)
  return value
}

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
  await waitFor(`${base}/hypermedia`)
  const detail = await fetch(`${base}/hypermedia/orders/ord_1`)
  assert.match(detail.headers.get('content-type') || '', /application\/hypermedia\+json/)
  const detailJson = parseHypermedia(await detail.text())
  assert.equal(detailJson.type, 'object')
  assert.equal(detailJson.data.resource, 'order.detail')
  assert.equal(detailJson.data.id, 'ord_1')
  const auditRef = getChild(detailJson, 'audit')
  assert.ok(isIndirectObject(auditRef))
  assert.equal(auditRef.source.lazy, true)
  assert.equal(auditRef.source.url, '/hypermedia/orders/ord_1/audit')
  assert.deepEqual(getSourceRequest(auditRef), {
    method: 'GET',
    url: '/hypermedia/orders/ord_1/audit?limit=10',
    headers: {},
  })

  const list = await fetch(`${base}/hypermedia/orders`)
  const listJson = parseHypermedia(await list.text())
  assert.equal(listJson.type, 'object')
  assert.equal(listJson.data.resource, 'order.list')
  const items = getChild(listJson, 'items')
  assert.equal(items.type, 'object')
  assert.ok(isDirectObject(getChild(items, 'ord_1')))
  const nextRef = getChild(listJson, 'next')
  assert.ok(isIndirectObject(nextRef))
  assert.equal(nextRef.source.lazy, true)

  const demoFetch: HypermediaSourceFetch = async (url, init) => {
    const response = await fetch(`${base}${url}`, init)
    return {
      async text() {
        return await response.text()
      },
    }
  }
  const flattened = await flattenHypermediaAsync(detailJson, demoFetch)
  assert.deepEqual(flattened, {
    resource: 'order.detail',
    id: 'ord_1',
    status: 'waiting',
    total: 199,
    audit: {
      resource: 'order.audit',
      orderId: 'ord_1',
      events: {
        '0': { at: '2026-05-25T04:52:00+08:00', event: 'created' },
        '1': { at: '2026-05-25T04:52:28+08:00', event: 'lazy audit loaded' },
      },
    },
    receipt: {
      orderId: 'ord_1',
      format: 'json-receipt',
    },
  })

  console.log(`hypermedia-demo-smoke ok ${base}`)
} finally {
  child.kill()
}
