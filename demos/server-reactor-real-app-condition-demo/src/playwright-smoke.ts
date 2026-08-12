import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import type { Browser, BrowserContext, Page } from 'playwright'
// @ts-expect-error shared repo script is a plain ESM helper used by multiple Playwright smokes.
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
  const requests: { url: string, headers: Record<string, string> }[] = []
  page.on('request', request => {
    requests.push({ url: request.url(), headers: request.headers() })
  })

  await page.goto(`${base}/client-render`, { waitUntil: 'networkidle' })
  const clientRequestCountBeforeClicks = requests.length
  await expectText(page, '[data-client-status]', 'client rendered 3 rows')
  await expectText(page, '[data-client-effect]', 'Client Render Console')
  await expectText(page, '[data-effect-code="client-render"]', 'client-render.tsx')
  await page.getByRole('button', { name: 'Ready' }).click()
  await expectText(page, '[data-client-status]', 'client rendered 1 rows')
  await expectText(page, '[data-client-filter-label]', 'ready')
  assert.equal(await page.locator('[data-client-effect] [data-project-id]:visible').count(), 1)
  await page.getByRole('button', { name: 'Client action' }).click()
  await expectText(page, '[data-client-clicks]', '1')
  const clientRequestsAfterClicks = requests.slice(clientRequestCountBeforeClicks)
  assert.equal(
    clientRequestsAfterClicks.some(request => request.url.includes('/__rc')),
    false,
    'client-render island controls must call local client functions without /__rc requests',
  )

  await page.goto(`${base}/server-render?status=ready`, { waitUntil: 'networkidle' })
  await expectText(page, '[data-demo-mode="server-render"]', 'Server Render Site (Normal MPA)')
  await expectText(page, '[data-demo-mode="server-render"]', 'Client Render Console')
  assert.equal(await page.locator('[data-demo-mode="server-render"] [data-project-id]').count(), 1)

  await page.goto(`${base}/server-island-render`, { waitUntil: 'networkidle' })
  await expectText(page, '[data-demo-mode="server-island-render"]', 'Refresh Island')
  await expectText(page, '[data-effect-code="server-island-render"]', 'server-island-render.tsx')

  await page.goto(`${base}/spa-api`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-spa-ready="true"]', { timeout: 10_000 })
  await expectText(page, '[data-spa-ready="true"]', 'React hook reuse')
  await expectText(page, '[data-spa-ready="true"]', 'Client Render Console')
  await page.getByRole('button', { name: 'Ready' }).click()
  await expectText(page, '[data-spa-ready="true"]', 'Rows')
  await page.waitForFunction(() => document.querySelectorAll('[data-spa-ready="true"] article.row').length === 1)

  const projectRequests = requests.filter(request => request.url.includes('/api/projects'))
  assert.ok(projectRequests.length >= 2, 'expected browser to fetch API project data')
  assert.equal(
    projectRequests.some(request => 'x-reactor-client-values' in request.headers),
    false,
    'client-render and SPA pages must not upload X-Reactor-Client-Values',
  )

  console.log(`real-app-condition-demo-playwright ok ${base}`)
} finally {
  await context?.close().catch(() => undefined)
  await browser?.close().catch(() => undefined)
  child.kill()
}

async function expectText(page: Page, selector: string, text: string): Promise<void> {
  await page.waitForFunction(
    ({ selector, text }) => document.querySelector(selector)?.textContent?.includes(text),
    { selector, text },
    { timeout: 10_000 },
  )
}
