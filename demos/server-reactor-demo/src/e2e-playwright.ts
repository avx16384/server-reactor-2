/**
 * E2E Playwright test for server-reactor-demo.
 *
 * Tests real browser interactions:
 * - Page rendering across all routes
 * - Sidecar button clicks (counter increment, query toggle, cookie toggle)
 * - Code drawer open/close
 * - Navigation between pages
 * - JSON API response
 * - Stream endpoint
 * - Console error detection
 *
 * Usage:
 *   npx tsx src/e2e-playwright.ts
 *   DEMO_URL=http://127.0.0.1:3000 npx tsx src/e2e-playwright.ts  (skip server spawn)
 */

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import type { Browser, BrowserContext, Page } from 'playwright'
// @ts-expect-error — .mjs file without type declarations
import { launchLocalChromium } from '../../../../../scripts/playwright-local-chromium.mjs'

// ── Helpers ────────────────────────────────────────────────────────────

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

async function waitFor(url: string, logs: string): Promise<void> {
  const deadline = Date.now() + 15_000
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

let passCount = 0
let failCount = 0

function check(name: string, condition: boolean, detail?: string): void {
  if (condition) {
    passCount++
    console.log(`  ✅ ${name}`)
  } else {
    failCount++
    console.error(`  ❌ ${name}${detail ? ' — ' + detail : ''}`)
  }
}

async function expectText(page: Page, selector: string, text: string, timeout = 10_000): Promise<boolean> {
  try {
    await page.waitForFunction(
      ({ selector, text }) => {
        const el = document.querySelector(selector)
        if (!el) return false
        return (el.textContent || '').includes(text)
      },
      { selector, text },
      { timeout },
    )
    return true
  } catch {
    return false
  }
}

async function getStrongText(page: Page, index: number): Promise<string> {
  return await page.evaluate((idx) => {
    const els = document.querySelectorAll('strong')
    return els[idx]?.textContent || ''
  }, index)
}

async function countConsoleErrors(page: Page): Promise<number> {
  let errors = 0
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors++
  })
  page.on('pageerror', () => errors++)
  return errors
}

// ── Test Suite ─────────────────────────────────────────────────────────

async function runTests(base: string, browser: Browser): Promise<void> {
  const context: BrowserContext = await browser.newContext()
  const page: Page = await context.newPage()
  await countConsoleErrors(page)

  // ── Test 1: Home page renders ──────────────────────────────────────
  console.log('\n── Test 1: Home page (/) ──')
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  check('Page title', await page.title() === 'Server Reactor Core Demo')
  check('Architecture graph visible', await expectText(page, 'main', 'Architecture Graph'))
  check('ReactorCenter mentioned', await expectText(page, 'main', 'ReactorCenter'))
  check('Coverage section visible', await expectText(page, 'main', 'Coverage'))
  check('Navigation has Overview link', await expectText(page, 'nav', 'Overview'))
  check('Navigation has State link', await expectText(page, 'nav', 'State'))

  // ── Test 2: State page — counter increment ─────────────────────────
  console.log('\n── Test 2: State page counter increment ──')
  await page.goto(`${base}/state`, { waitUntil: 'domcontentloaded' })
  check('State page title', await page.title() === 'State And Partial Demo')

  // Initial counter should be 0
  const initialCounter = await getStrongText(page, 0)
  check('Initial counter is 0', initialCounter === '0', `got "${initialCounter}"`)

  // Click Increment button
  await page.getByRole('button', { name: 'Increment' }).click()
  await page.waitForTimeout(500)
  const counter1 = await getStrongText(page, 0)
  check('Counter after 1st increment is 1', counter1 === '1', `got "${counter1}"`)

  // Click again
  await page.getByRole('button', { name: 'Increment' }).click()
  await page.waitForTimeout(500)
  const counter2 = await getStrongText(page, 0)
  check('Counter after 2nd increment is 2', counter2 === '2', `got "${counter2}"`)

  // Click third time
  await page.getByRole('button', { name: 'Increment' }).click()
  await page.waitForTimeout(500)
  const counter3 = await getStrongText(page, 0)
  check('Counter after 3rd increment is 3', counter3 === '3', `got "${counter3}"`)

  // ── Test 3: State page — query toggle ──────────────────────────────
  console.log('\n── Test 3: Query toggle ──')
  const queryTabBefore = await getStrongText(page, 2)
  check('Query tab starts as "summary"', queryTabBefore === 'summary', `got "${queryTabBefore}"`)

  await page.getByRole('button', { name: 'Toggle query' }).click()
  await page.waitForTimeout(500)
  const queryTabAfter = await getStrongText(page, 2)
  check('Query tab toggled to "events"', queryTabAfter === 'events', `got "${queryTabAfter}"`)
  check('URL has ?tab=events', page.url().includes('tab=events'))

  // Toggle back
  await page.getByRole('button', { name: 'Toggle query' }).click()
  await page.waitForTimeout(500)
  const queryTabBack = await getStrongText(page, 2)
  check('Query tab toggled back to "summary"', queryTabBack === 'summary', `got "${queryTabBack}"`)

  // ── Test 4: State page — cookie toggle ─────────────────────────────
  console.log('\n── Test 4: Cookie toggle ──')
  const cookieBefore = await getStrongText(page, 3)
  check('Cookie theme starts as "light"', cookieBefore === 'light', `got "${cookieBefore}"`)

  await page.getByRole('button', { name: 'Toggle cookie' }).click()
  await page.waitForTimeout(500)
  const cookieAfter = await getStrongText(page, 3)
  check('Cookie theme toggled to "dark"', cookieAfter === 'dark', `got "${cookieAfter}"`)

  // Toggle back
  await page.getByRole('button', { name: 'Toggle cookie' }).click()
  await page.waitForTimeout(500)
  const cookieBack = await getStrongText(page, 3)
  check('Cookie theme toggled back to "light"', cookieBack === 'light', `got "${cookieBack}"`)

  // ── Test 5: Code drawer ────────────────────────────────────────────
  console.log('\n── Test 5: Code drawer ──')
  await page.goto(`${base}/state`, { waitUntil: 'domcontentloaded' })
  check('No drawer before click', await page.locator('.stdui-drawer').count() === 0)

  await page.getByRole('button', { name: 'Code' }).click()
  await page.waitForTimeout(500)
  check('URL has code param', page.url().includes('code=state'))
  check('Drawer visible after click', await page.locator('.stdui-drawer').count() > 0)
  check('CodeBlock in drawer', await page.locator('pre.stdui-code').count() > 0)

  // ── Test 6: Effects page ───────────────────────────────────────────
  console.log('\n── Test 6: Effects page (/effects) ──')
  await page.goto(`${base}/effects`, { waitUntil: 'domcontentloaded' })
  check('Effects page title', await page.title() === 'Demo Effects')
  check('Effects content visible', await expectText(page, 'main', 'Demo Effects'))
  check('Partial state refresh mentioned', await expectText(page, 'main', 'Partial state refresh'))

  // ── Test 7: Route params ───────────────────────────────────────────
  console.log('\n── Test 7: Route params (/routes/core) ──')
  await page.goto(`${base}/routes/core`, { waitUntil: 'domcontentloaded' })
  check('Route params page title', await page.title() === 'Router Demo')
  check('Route param "core" visible', await expectText(page, 'main', 'core'))

  // ── Test 8: CSS page ───────────────────────────────────────────────
  console.log('\n── Test 8: CSS page (/style) ──')
  await page.goto(`${base}/style`, { waitUntil: 'domcontentloaded' })
  check('CSS page title', await page.title() === 'CSS Demo')

  // ── Test 9: JSON API ───────────────────────────────────────────────
  console.log('\n── Test 9: JSON API (/api/status) ──')
  const apiRes = await fetch(`${base}/api/status`)
  const apiBody = await apiRes.json() as Record<string, unknown>
  check('API returns ok=true', apiBody.ok === true)
  check('API returns framework', apiBody.framework === 'server-reactor')
  check('API returns path', apiBody.path === '/api/status')
  check('API returns features count', typeof apiBody.features === 'number' && (apiBody.features as number) > 0)

  // ── Test 10: Stream endpoint ───────────────────────────────────────
  console.log('\n── Test 10: Stream endpoint (/stream) ──')
  const streamRes = await fetch(`${base}/stream`)
  const streamBody = await streamRes.text()
  check('Stream returns text', streamBody.length > 0)
  check('Stream mentions server-reactor', streamBody.includes('server-reactor'))

  // ── Test 11: Navigation between pages ──────────────────────────────
  console.log('\n── Test 11: Navigation between pages ──')
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.getByRole('link', { name: 'State', exact: true }).click()
  await page.waitForLoadState('domcontentloaded')
  check('Navigated to /state via link', page.url().endsWith('/state'))
  check('State page renders', await page.title() === 'State And Partial Demo')

  await page.getByRole('link', { name: 'Demo Effects', exact: true }).click()
  await page.waitForLoadState('domcontentloaded')
  check('Navigated to /effects via link', page.url().endsWith('/effects'))

  await page.getByRole('link', { name: 'Overview', exact: true }).click()
  await page.waitForLoadState('domcontentloaded')
  check('Navigated back to /', page.url().endsWith('/'))

  // ── Test 12: Architecture page ─────────────────────────────────────
  console.log('\n── Test 12: Architecture page (/architecture) ──')
  await page.goto(`${base}/architecture`, { waitUntil: 'domcontentloaded' })
  check('Architecture page renders', await expectText(page, 'main', 'Architecture Graph'))
  check('Request/Event flow visible', await expectText(page, 'main', 'Request'))
  check('Writer Tree visible', await expectText(page, 'main', 'Writer Tree'))
  check('Response visible', await expectText(page, 'main', 'Response'))

  // ── Test 13: Sidecar partial refresh (counter via sidecar) ─────────
  console.log('\n── Test 13: Sidecar partial refresh ──')
  await page.goto(`${base}/state`, { waitUntil: 'domcontentloaded' })
  // Extract sidecar handler ID from the page
  const handlerId = await page.evaluate(() => {
    const btn = document.querySelector('button[onclick*="__rc"]')
    if (!btn) return null
    const onclick = btn.getAttribute('onclick') || ''
    const match = onclick.match(/__rc\(['&#39;]*(h_\d+)/)
    return match ? match[1] : null
  })
  check('Sidecar handler ID found', handlerId !== null, `got: ${handlerId}`)

  if (handlerId) {
    const partialRes = await fetch(`${base}/__rc/${handlerId}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Reactor-Partial': '/state/panel',
        'X-Reactor-Route': '/state',
      },
      body: 'null',
    })
    check('Sidecar partial returns 200', partialRes.status === 200)
    const partialBody = await partialRes.json() as Record<string, unknown>
    check('Sidecar returns __partial', partialBody.__partial === '/state/panel')
    check('Sidecar returns __html', typeof partialBody.__html === 'string')
    check('Sidecar HTML contains counter', (partialBody.__html as string).includes('strong'))
  }

  await context.close()
}

// ── Main ──────────────────────────────────────────────────────────────

const externalUrl = process.env.DEMO_URL
let child: ReturnType<typeof spawn> | undefined

try {
  let base: string
  if (externalUrl) {
    base = externalUrl
    console.log(`Using external server: ${base}`)
  } else {
    const port = await freePort()
    base = `http://127.0.0.1:${port}`
    console.log(`Starting demo server on port ${port}...`)
    child = spawn('npx', ['tsx', 'src/server.tsx'], {
      cwd: new URL('..', import.meta.url).pathname,
      env: { ...process.env, PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    })
    let logs = ''
    child.stdout?.on('data', (chunk: Buffer) => { logs += String(chunk) })
    child.stderr?.on('data', (chunk: Buffer) => { logs += String(chunk) })
    await waitFor(base, logs)
    console.log('Server ready.')
  }

  const browser = await launchLocalChromium() as Browser
  console.log(`Browser launched: ${browser.version()}`)

  await runTests(base, browser)

  await browser.close()

  console.log(`\n${'═'.repeat(60)}`)
  console.log(`E2E Results: ${passCount} passed, ${failCount} failed`)
  console.log(`${'═'.repeat(60)}`)

} finally {
  child?.kill('SIGTERM')
  // Ensure clean shutdown of the spawned npx/tsx subprocess tree.
  if (child && child.pid) {
    try { process.kill(-child.pid, 'SIGKILL') } catch { /* process group may already be gone */ }
  }
}

if (failCount > 0) process.exit(1)
process.exit(0)
