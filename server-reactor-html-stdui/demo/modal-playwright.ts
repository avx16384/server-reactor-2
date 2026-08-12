import assert from 'node:assert/strict'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createServer } from 'node:net'
import type { Locator, Page } from 'playwright'
import { launchLocalChromium } from '../../../../scripts/playwright-local-chromium.mjs'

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
  const deadline = Date.now() + 12_000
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

async function expectBox(locator: Locator, label: string) {
  await locator.waitFor({ state: 'visible', timeout: 5_000 })
  const box = await locator.boundingBox()
  assert.ok(box, `${label} has no bounding box`)
  assert.ok(box.width > 50 && box.height > 30, `${label} box too small`)
  return box
}

async function dragModal(page: Page, dx: number, dy: number) {
  const header = page.locator('[class*="modal-header"]').first()
  const modal = page.locator('[data-stdui-modal="true"]').first()
  const before = await expectBox(modal, 'modal before drag')
  const handle = await expectBox(header, 'modal drag handle')
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
  await page.mouse.down()
  await page.mouse.move(handle.x + handle.width / 2 + dx, handle.y + handle.height / 2 + dy, { steps: 8 })
  await page.mouse.up()
  await page.waitForFunction(() => window.localStorage.getItem('demoModalPos'), undefined, { timeout: 5_000 })
  const after = await expectBox(modal, 'modal after drag')
  assert.ok(Math.abs(after.x - before.x) >= Math.min(Math.abs(dx) * 0.5, 20), `modal x did not move enough: ${before.x} -> ${after.x}`)
  assert.ok(Math.abs(after.y - before.y) >= Math.min(Math.abs(dy) * 0.5, 15), `modal y did not move enough: ${before.y} -> ${after.y}`)
  return after
}

async function assertModalDragRefresh(page: Page, baseUrl: string): Promise<void> {
  await page.goto(`${baseUrl}?page=modal`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Open Modal' }).click()
  await page.locator('[data-stdui-modal="true"]').waitFor({ state: 'visible', timeout: 5_000 })
  await page.waitForFunction(() => new URL(location.href).searchParams.get('modal') === '1', undefined, { timeout: 5_000 })
  const firstDrag = await dragModal(page, 90, 50)
  const urlAfterFirstDrag = page.url()
  assert.doesNotMatch(urlAfterFirstDrag, /demoModalPos=/)
  assert.match(await page.evaluate(() => window.localStorage.getItem('demoModalPos') || ''), /^-?\d+,-?\d+$/)

  const afterPartialRefreshDrag = await dragModal(page, 35, 25)
  assert.ok(Math.abs(afterPartialRefreshDrag.x - firstDrag.x) >= 15, 'modal did not move after sidecar partial refresh')
  assert.ok(Math.abs(afterPartialRefreshDrag.y - firstDrag.y) >= 10, 'modal did not move vertically after sidecar partial refresh')

  await page.reload({ waitUntil: 'networkidle' })
  const refreshedModal = page.locator('[data-stdui-modal="true"]').first()
  const refreshed = await expectBox(refreshedModal, 'refreshed modal')
  assert.match(await page.evaluate(() => window.localStorage.getItem('demoModalPos') || ''), /^-?\d+,-?\d+$/)
  assert.ok(await page.locator('[class*="modal-drag-handle"]').count(), 'refreshed modal lost drag handle')
  assert.match(await page.locator('[class*="modal-header"]').first().getAttribute('onmousedown') || '', /^cf_\d+\(\)$/)

  const secondDrag = await dragModal(page, -45, 35)
  assert.ok(Math.abs(secondDrag.x - refreshed.x) >= 20, 'refreshed modal did not move on second drag')
  assert.ok(Math.abs(secondDrag.y - refreshed.y) >= 15, 'refreshed modal did not move vertically on second drag')
}

async function main(): Promise<void> {
  const port = await freePort()
  const baseUrl = `http://127.0.0.1:${port}/`
  const child: ChildProcessWithoutNullStreams = spawn('pnpm', ['exec', 'tsx', 'demo/server.tsx'], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let logs = ''
  child.stdout.on('data', chunk => { logs += String(chunk) })
  child.stderr.on('data', chunk => { logs += String(chunk) })

  const browser = await launchLocalChromium()
  try {
    await waitForServer(baseUrl)
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 } })
    await assertModalDragRefresh(page, baseUrl)
    console.log(`stdui modal playwright ok ${baseUrl}`)
  } catch (error) {
    console.error(logs)
    throw error
  } finally {
    await browser.close()
    child.kill('SIGTERM')
    setTimeout(() => {
      if (!child.killed) child.kill('SIGKILL')
    }, 500).unref()
  }
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
