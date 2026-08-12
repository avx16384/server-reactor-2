import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer as createHttpServer } from 'node:http'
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
      lastError = new Error(`server returned ${res.status}`)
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
  const helperPort = await freePort()
  const helperUrl = `http://127.0.0.1:${helperPort}`

  const helper = createHttpServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', chunk => chunks.push(chunk))
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8')
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ method: req.method, url: req.url, body }))
    })
  })
  await new Promise<void>((resolve, reject) => {
    helper.once('error', reject)
    helper.listen(helperPort, '127.0.0.1', () => resolve())
  })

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

    const res = await fetch(`${url}api/stdlib/contract?fetchBase=${encodeURIComponent(helperUrl)}`)
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type') || '', /application\/json/)
    const json = await res.json() as any
    assert.equal(json.ok, true, json.error || JSON.stringify(json))
    assert.equal(json.runtime, 'spidermonkey')
    assert.deepEqual(json.sections, [
      'Convert',
      'Collections',
      'MathEx',
      'System',
      'Binary',
      'IO',
      'HttpClient',
      'Environment',
      'Task',
      'Runtime',
      'Events',
      'Crypto',
    ])

    console.log(`spidermonkey-stdlib-contract-smoke ok ${url}`)
  } catch (error) {
    console.error(logs)
    throw error
  } finally {
    child.kill('SIGTERM')
    helper.close()
    setTimeout(() => {
      if (!child.killed) child.kill('SIGKILL')
    }, 500).unref()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
