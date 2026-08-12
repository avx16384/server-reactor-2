import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import path from 'node:path'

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

async function main() {
  const benchDir = process.cwd()
  const root = path.resolve(benchDir, '..', '..', '..', '..')
  const port = await freePort()
  const serverBin = path.join(root, 'rust', 'target', 'debug', 'server')
  const moduleDir = path.join(benchDir, 'servers')
  const libDir = path.join(root, 'cpp', 'reactor-sm', 'build')
  const url = `http://127.0.0.1:${port}/`

  const child = spawn(serverBin, [
    `--port=${port}`,
    `--dir=${moduleDir}`,
    '--execution-heads=1',
    '--runtime-slots-per-head=1',
  ], {
    cwd: benchDir,
    env: {
      ...process.env,
      LD_LIBRARY_PATH: `${libDir}${process.env.LD_LIBRARY_PATH ? `:${process.env.LD_LIBRARY_PATH}` : ''}`,
      RUST_LOG: 'warn',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  let logs = ''
  child.stdout.on('data', chunk => { logs += String(chunk) })
  child.stderr.on('data', chunk => { logs += String(chunk) })

  try {
    await waitForServer(`${url}api/ping`)

    const page = await fetch(`${url}core-mixed`)
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-type') || '', /text\/html/)
    const html = await page.text()
    assert.match(html, /Order Console/)
    assert.match(html, /data-partial="\/orders\/console"/)
    assert.match(html, /orderBoot/)
    assert.match(html, /authorizePayment/)
    assert.match(html, /provider class: sr_order-status/)
    assert.match(html, /client state density: normal/)
    assert.match(html, /orderDensity/)
    assert.match(html, /&quot;mode&quot;:&quot;mixed&quot;/)

    const partial = await fetch(`${url}orders/console?orderSurface=html&orderTab=events`)
    assert.equal(partial.status, 200)
    const partialHtml = await partial.text()
    assert.match(partialHtml, /data-partial="\/orders\/console"/)
    assert.match(partialHtml, /orderBoot/)
    assert.match(partialHtml, /provider class: sr_order-status/)
    assert.match(partialHtml, /client state density: normal/)
    assert.equal(/<html/i.test(partialHtml), false)

    const action = await fetch(`${url}__rc/authorizePayment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 199 }),
    })
    assert.equal(action.status, 200)
    const json = await action.json() as any
    assert.equal(json.ok, true)
    assert.equal(json.order.status, 'authorized')
    assert.equal(json.order.received, 199)

    console.log(`spidermonkey-core-mixed-smoke ok ${url}`)
  } catch (error) {
    console.error(logs)
    throw error
  } finally {
    child.kill('SIGTERM')
    setTimeout(() => {
      if (!child.killed) child.kill('SIGKILL')
    }, 500).unref()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
