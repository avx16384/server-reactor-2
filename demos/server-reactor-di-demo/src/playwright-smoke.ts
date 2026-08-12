import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import type { Browser, BrowserContext, Page } from 'playwright'
import { launchLocalChromium } from '../../../../../scripts/playwright-local-chromium.mjs'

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

let browser: Browser | undefined
let context: BrowserContext | undefined

try {
  await waitFor(base)

  const launched = await launchLocalChromium() as Browser
  browser = launched
  context = await launched.newContext()
  const page = await context.newPage()

  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await expectText(page, '[data-di-demo]', 'DI Demo')
  await expectText(page, '[data-demo-link="class-di"]', 'Class DI')
  await expectText(page, '[data-demo-link="interface-token"]', 'Interface Token')
  await expectText(page, '[data-demo-link="scoped"]', 'Scoped Container')

  await page.goto(`${base}/class-di`, { waitUntil: 'domcontentloaded' })
  await expectText(page, '[data-class-di-panel]', 'Class-based Dependency Injection')
  await expectText(page, '[data-user-list]', 'Alice')
  await expectText(page, '[data-user-list]', 'Bob')
  await expectText(page, '[data-user-list]', 'Charlie')
  await expectText(page, '[data-order-list]', '100')
  await expectText(page, '[data-order-list]', '250')
  assert.equal(await page.locator('[data-user-id="u1"]').count(), 1)
  assert.equal(await page.locator('[data-order-id="o1"]').count(), 1)

  await page.goto(`${base}/interface-token`, { waitUntil: 'domcontentloaded' })
  await expectText(page, '[data-interface-token-panel]', 'Interface Token Injection')
  await expectText(page, '[data-config-name]', 'DI Demo App')
  await expectText(page, '[data-config-db]', 'postgres://localhost/di_demo')
  await expectText(page, '[data-config-max]', '42')
  await page.waitForSelector('[data-logger-count]', { timeout: 15_000 })
  await expectText(page, '[data-optional-missing]', 'undefined')

  await page.goto(`${base}/scoped`, { waitUntil: 'domcontentloaded' })
  await expectText(page, '[data-scoped-panel]', 'Scoped Container')
  await expectText(page, '[data-scoped-name]', 'Scoped App')
  await expectText(page, '[data-scoped-db]', 'postgres://scoped/demo')
  await expectText(page, '[data-scoped-max]', '10')
  await expectText(page, '[data-scoped-users]', 'Alice')

  console.log(`di-demo-playwright ok ${base}`)
} finally {
  await context?.close().catch(() => undefined)
  await browser?.close().catch(() => undefined)
  child.kill()
}

async function expectText(page: Page, selector: string, text: string): Promise<void> {
  await page.waitForFunction(
    ({ selector, text }) => {
      const el = document.querySelector(selector)
      if (!el) return false
      return (el.textContent || '').includes(text)
    },
    { selector, text },
    { timeout: 15_000 },
  )
}
