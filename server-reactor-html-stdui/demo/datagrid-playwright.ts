import assert from 'node:assert/strict'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createServer } from 'node:net'
import { inflateSync } from 'node:zlib'
import type { Locator, Page } from 'playwright'
import { launchLocalChromium } from '../../../../scripts/playwright-local-chromium.mjs'

interface PngStats {
  width: number
  height: number
  uniqueColors: number
  nonWhitePixels: number
  sampledPixels: number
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

function readUInt32(buffer: Buffer, offset: number): number {
  return buffer.readUInt32BE(offset)
}

function bytesPerPixel(colorType: number): number {
  if (colorType === 6) return 4
  if (colorType === 2) return 3
  if (colorType === 4) return 2
  if (colorType === 0) return 1
  throw new Error(`Unsupported PNG color type ${colorType}`)
}

function paeth(left: number, up: number, upLeft: number): number {
  const p = left + up - upLeft
  const pa = Math.abs(p - left)
  const pb = Math.abs(p - up)
  const pc = Math.abs(p - upLeft)
  if (pa <= pb && pa <= pc) return left
  if (pb <= pc) return up
  return upLeft
}

function pngStats(buffer: Buffer): PngStats {
  assert.equal(buffer.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  let offset = 8
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  const chunks: Buffer[] = []
  while (offset < buffer.length) {
    const length = readUInt32(buffer, offset)
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii')
    const data = buffer.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      width = readUInt32(data, 0)
      height = readUInt32(data, 4)
      bitDepth = data[8]
      colorType = data[9]
    } else if (type === 'IDAT') {
      chunks.push(data)
    } else if (type === 'IEND') {
      break
    }
    offset += 12 + length
  }
  assert.equal(bitDepth, 8)
  assert.ok(width > 0 && height > 0)
  const bpp = bytesPerPixel(colorType)
  const stride = width * bpp
  const inflated = inflateSync(Buffer.concat(chunks))
  const previous = Buffer.alloc(stride)
  const current = Buffer.alloc(stride)
  const colors = new Set<string>()
  let nonWhitePixels = 0
  let sampledPixels = 0
  let input = 0
  const sampleEvery = Math.max(1, Math.floor((width * height) / 12_000))

  for (let y = 0; y < height; y++) {
    const filter = inflated[input++]
    inflated.copy(current, 0, input, input + stride)
    input += stride
    for (let x = 0; x < stride; x++) {
      const left = x >= bpp ? current[x - bpp] : 0
      const up = previous[x] || 0
      const upLeft = x >= bpp ? previous[x - bpp] : 0
      if (filter === 1) current[x] = (current[x] + left) & 255
      else if (filter === 2) current[x] = (current[x] + up) & 255
      else if (filter === 3) current[x] = (current[x] + Math.floor((left + up) / 2)) & 255
      else if (filter === 4) current[x] = (current[x] + paeth(left, up, upLeft)) & 255
      else if (filter !== 0) throw new Error(`Unsupported PNG filter ${filter}`)
    }
    for (let x = 0; x < width; x++) {
      const pixelIndex = y * width + x
      if (pixelIndex % sampleEvery !== 0) continue
      const base = x * bpp
      const r = current[base]
      const g = colorType === 0 ? r : current[base + 1]
      const b = colorType === 0 ? r : current[base + 2]
      const a = colorType === 6 ? current[base + 3] : 255
      if (a > 0) {
        sampledPixels++
        colors.add(`${r},${g},${b},${a}`)
        if (r < 245 || g < 245 || b < 245) nonWhitePixels++
      }
    }
    current.copy(previous)
  }

  return { width, height, uniqueColors: colors.size, nonWhitePixels, sampledPixels }
}

async function expectVisibleBox(locator: Locator, label: string): Promise<void> {
  await locator.first().waitFor({ state: 'visible', timeout: 5_000 })
  const box = await locator.first().boundingBox()
  assert.ok(box, `${label} missing bounding box`)
  assert.ok(box.width > 20, `${label} width too small: ${box.width}`)
  assert.ok(box.height > 12, `${label} height too small: ${box.height}`)
}

async function expectCount(page: Page, selector: string, min: number, label: string): Promise<void> {
  const count = await page.locator(selector).count()
  assert.ok(count >= min, `${label} expected at least ${min}, got ${count}`)
}

async function expectGridScreenshot(locator: Locator, path: string, label: string, minWidth = 500, minHeight = 180): Promise<void> {
  const image = await locator.first().screenshot({ path })
  const stats = pngStats(image)
  assert.ok(stats.width >= minWidth, `${label} screenshot too narrow: ${stats.width}`)
  assert.ok(stats.height >= minHeight, `${label} screenshot too short: ${stats.height}`)
  assert.ok(stats.uniqueColors >= 20, `${label} screenshot has too few colors: ${stats.uniqueColors}`)
  assert.ok(stats.nonWhitePixels / stats.sampledPixels > 0.08, `${label} screenshot looks blank`)
}

async function waitForGridClass(page: Page, className: string): Promise<void> {
  await page.waitForFunction(
    (name) => document.querySelector('.stdui-grid')?.classList.contains(name),
    className,
    { timeout: 5_000 },
  )
}

async function assertGridScrollAndSticky(page: Page): Promise<void> {
  const scroll = page.locator('.stdui-grid-scroll').first()
  await expectVisibleBox(scroll, 'grid scroll container')
  const metrics = await scroll.evaluate(el => {
    const style = getComputedStyle(el)
    return {
      overflowX: style.overflowX,
      overflowY: style.overflowY,
      clientWidth: el.clientWidth,
      scrollWidth: el.scrollWidth,
      clientHeight: el.clientHeight,
      scrollHeight: el.scrollHeight,
    }
  })
  assert.ok(metrics.overflowX === 'auto' || metrics.overflowX === 'scroll', `unexpected overflow-x: ${metrics.overflowX}`)
  assert.ok(metrics.overflowY === 'auto' || metrics.overflowY === 'scroll', `unexpected overflow-y: ${metrics.overflowY}`)
  assert.ok(metrics.scrollWidth > metrics.clientWidth, `expected horizontal overflow, got ${metrics.scrollWidth} <= ${metrics.clientWidth}`)
  assert.ok(metrics.scrollHeight >= metrics.clientHeight, `expected stable scroll height, got ${metrics.scrollHeight} < ${metrics.clientHeight}`)

  const positions = await scroll.evaluate(el => {
    el.scrollLeft = el.scrollWidth
    const scrollBox = el.getBoundingClientRect()
    const leftCell = el.querySelector('.stdui-grid-fixed-left')?.getBoundingClientRect()
    const rightCell = el.querySelector('.stdui-grid-fixed-right')?.getBoundingClientRect()
    const header = el.querySelector('.stdui-grid-th')?.getBoundingClientRect()
    return {
      scrollLeft: el.scrollLeft,
      scrollLeftEdge: scrollBox.left,
      scrollRightEdge: scrollBox.right,
      leftCellLeft: leftCell?.left ?? 0,
      rightCellRight: rightCell?.right ?? 0,
      headerTop: header?.top ?? 0,
      scrollTop: scrollBox.top,
    }
  })
  assert.ok(positions.scrollLeft > 0, 'grid did not scroll horizontally')
  assert.ok(Math.abs(positions.leftCellLeft - positions.scrollLeftEdge) <= 2, `fixed-left drifted: ${positions.leftCellLeft} vs ${positions.scrollLeftEdge}`)
  assert.ok(Math.abs(positions.rightCellRight - positions.scrollRightEdge) <= 2, `fixed-right drifted: ${positions.rightCellRight} vs ${positions.scrollRightEdge}`)
  assert.ok(positions.headerTop >= positions.scrollTop - 1, 'sticky header escaped scroll container')
}

async function assertDefaultDataGrid(page: Page, baseUrl: string, screenshotDir: string): Promise<void> {
  await page.goto(`${baseUrl}?page=datagrid`, { waitUntil: 'networkidle' })
  const grid = page.locator('.stdui-grid').first()
  await expectVisibleBox(grid, 'DataGrid')
  await expectCount(page, '.stdui-grid-table', 1, 'grid table')
  await expectCount(page, '.stdui-grid-toolbar', 1, 'operation toolbar')
  await expectCount(page, '.stdui-grid-quick-filter', 1, 'quick filter')
  await expectCount(page, '.stdui-grid-column-options', 1, 'column chooser')
  await expectCount(page, '.stdui-grid-summary-row', 1, 'summary row')
  await expectCount(page, '.stdui-grid-rownum', 1, 'row numbers')
  await expectCount(page, '.stdui-grid-col-letter', 1, 'column letters')
  await expectCount(page, '.stdui-grid-cell-trigger', 5, 'cell triggers')
  await expectCount(page, '.stdui-grid-tool-ribbon', 1, 'mouse tool ribbon')
  await expectCount(page, '.stdui-grid-sticky-header', 1, 'sticky header')
  await expectVisibleBox(page.locator('.stdui-grid-tool-ribbon'), 'mouse tool ribbon')
  assert.ok(await page.getByText('Pointer', { exact: true }).count(), 'missing Pointer tool')
  assert.ok(await page.getByText('Select cells', { exact: true }).count(), 'missing Select cells tool')
  await waitForGridClass(page, 'stdui-grid-mouse-cell-select')
  await waitForGridClass(page, 'stdui-grid-mouse-active')
  await waitForGridClass(page, 'stdui-grid-mouse-tool-active')

  const firstCell = page.locator('td.stdui-grid-cell-trigger').first()
  await expectVisibleBox(firstCell, 'selectable cell')
  assert.equal(await firstCell.evaluate(el => getComputedStyle(el).cursor), 'crosshair')
  assert.equal(await page.locator('.stdui-ribbon-item-active:has-text("Select cells")').count(), 1)

  await page.getByRole('button', { name: 'Pointer' }).click()
  await waitForGridClass(page, 'stdui-grid-mouse-normal')
  assert.notEqual(await firstCell.evaluate(el => getComputedStyle(el).cursor), 'crosshair')
  assert.equal(await page.locator('.stdui-ribbon-item-active:has-text("Pointer")').count(), 1)

  await page.getByRole('button', { name: 'Select cells' }).click()
  await waitForGridClass(page, 'stdui-grid-mouse-cell-select')
  await firstCell.click()
  await page.locator('.stdui-grid-selected-cell').first().waitFor({ state: 'visible', timeout: 5_000 })
  await page.locator('.stdui-grid-active-cell').first().waitFor({ state: 'visible', timeout: 5_000 })
  assert.ok((await page.locator('.stdui-grid-status').textContent())?.includes('1 cells selected'))

  await expectGridScreenshot(grid, `${screenshotDir}/datagrid-default.png`, 'DataGrid default')
}

async function assertComplexGrid(page: Page, baseUrl: string, screenshotDir: string): Promise<void> {
  await page.goto(`${baseUrl}?demo=9`, { waitUntil: 'networkidle' })
  await page.getByText('Complex STDUI Grid').waitFor({ state: 'visible', timeout: 5_000 })
  const grid = page.locator('.stdui-grid').first()
  await expectVisibleBox(grid, 'complex grid')
  await expectCount(page, '.stdui-grid-tool-ribbon', 1, 'complex mouse tool ribbon')
  await expectCount(page, '.stdui-grid-toolbar', 1, 'complex operation toolbar')
  await expectCount(page, '.stdui-grid-fixed-left', 1, 'fixed left cells')
  await expectCount(page, '.stdui-grid-fixed-right', 1, 'fixed right cells')
  await expectCount(page, '.stdui-grid-row-fixed-top', 1, 'fixed top row')
  await expectCount(page, '.stdui-grid-merged-cell', 2, 'merged cells')
  await expectCount(page, '.demo-grid-merged', 2, 'custom merged cell class')
  await expectCount(page, 'td.stdui-grid-merged-cell[colspan="2"]', 1, 'colspan merge')
  await expectCount(page, 'td.stdui-grid-merged-cell[rowspan="2"]', 1, 'rowspan merge')
  await waitForGridClass(page, 'stdui-grid-mouse-cell-select')
  assert.equal(await page.locator('.stdui-grid-table').first().evaluate(el => getComputedStyle(el).tableLayout), 'fixed')
  assert.equal(await page.locator('.stdui-grid-scroll').first().evaluate(el => getComputedStyle(el).maxHeight), '320px')
  await assertGridScrollAndSticky(page)
  assert.ok((await page.locator('.stdui-grid-merged-cell').first().textContent())?.includes('merged profile'))

  await page.locator('td.stdui-grid-cell-trigger:not(.stdui-grid-merged-cell)').first().click()
  await page.locator('.stdui-grid-selected-cell').first().waitFor({ state: 'visible', timeout: 5_000 })
  await expectGridScreenshot(grid, `${screenshotDir}/datagrid-complex.png`, 'complex grid')
}

async function assertMobileDataGrid(page: Page, baseUrl: string, screenshotDir: string): Promise<void> {
  await page.goto(`${baseUrl}?page=datagrid`, { waitUntil: 'networkidle' })
  const grid = page.locator('.stdui-grid').first()
  await expectVisibleBox(grid, 'mobile DataGrid')
  await expectCount(page, '.stdui-grid-toolbar', 1, 'mobile operation toolbar')
  await expectCount(page, '.stdui-grid-tool-ribbon', 1, 'mobile mouse tool ribbon')
  await expectCount(page, '.stdui-grid-scroll', 1, 'mobile grid scroll')
  await waitForGridClass(page, 'stdui-grid-mouse-cell-select')

  const layout = await page.evaluate(() => {
    const body = document.scrollingElement || document.documentElement
    const grid = document.querySelector('.stdui-grid')!.getBoundingClientRect()
    const toolbar = document.querySelector('.stdui-grid-toolbar')!.getBoundingClientRect()
    const scroll = document.querySelector('.stdui-grid-scroll') as HTMLElement
    const ribbon = document.querySelector('.stdui-grid-tool-ribbon')!.getBoundingClientRect()
    return {
      viewportWidth: window.innerWidth,
      bodyScrollWidth: body.scrollWidth,
      gridLeft: grid.left,
      gridRight: grid.right,
      toolbarHeight: toolbar.height,
      ribbonLeft: ribbon.left,
      ribbonRight: ribbon.right,
      scrollClientWidth: scroll.clientWidth,
      scrollWidth: scroll.scrollWidth,
      overflowX: getComputedStyle(scroll).overflowX,
    }
  })
  assert.ok(layout.bodyScrollWidth <= layout.viewportWidth + 4, `mobile page overflowed horizontally: ${layout.bodyScrollWidth} > ${layout.viewportWidth}`)
  assert.ok(layout.gridLeft >= 0 && layout.gridRight <= layout.viewportWidth + 2, 'mobile grid escaped viewport')
  assert.ok(layout.toolbarHeight > 60, `mobile toolbar did not wrap controls: ${layout.toolbarHeight}`)
  assert.ok(layout.ribbonLeft >= layout.gridLeft - 1 && layout.ribbonRight <= layout.gridRight + 1, 'mobile ribbon escaped grid')
  assert.ok(layout.scrollWidth > layout.scrollClientWidth, 'mobile grid should keep table overflow inside grid scroll')
  assert.ok(layout.overflowX === 'auto' || layout.overflowX === 'scroll', `unexpected mobile overflow-x: ${layout.overflowX}`)

  await page.locator('td.stdui-grid-cell-trigger').first().click()
  await page.locator('.stdui-grid-selected-cell').first().waitFor({ state: 'visible', timeout: 5_000 })
  await expectGridScreenshot(grid, `${screenshotDir}/datagrid-mobile.png`, 'mobile DataGrid', 330, 220)
}

async function main(): Promise<void> {
  const port = await freePort()
  const baseUrl = `http://127.0.0.1:${port}/`
  const screenshotDir = new URL('./screenshots', import.meta.url)
  mkdirSync(screenshotDir, { recursive: true })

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
    const page = await browser.newPage({ viewport: { width: 1360, height: 920 } })
    await assertDefaultDataGrid(page, baseUrl, screenshotDir.pathname)
    await assertComplexGrid(page, baseUrl, screenshotDir.pathname)
    const mobilePage = await browser.newPage({ viewport: { width: 390, height: 760 }, isMobile: true })
    await assertMobileDataGrid(mobilePage, baseUrl, screenshotDir.pathname)
    console.log(`stdui datagrid playwright ok ${baseUrl}`)
    console.log(`screenshots: ${screenshotDir.pathname}/datagrid-default.png, ${screenshotDir.pathname}/datagrid-complex.png, ${screenshotDir.pathname}/datagrid-mobile.png`)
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
