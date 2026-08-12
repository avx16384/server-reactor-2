import { chromium } from 'playwright'

const BASE = 'http://localhost:4182'
const results = []

function log(name, pass, detail) {
  results.push({ name, pass, detail })
  console.log(`[${pass ? 'PASS' : 'FAIL'}] ${name}: ${detail}`)
}

const browser = await chromium.launch({
  headless: true,
  executablePath: '/home/phnics/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome',
})
const page = await browser.newPage()

const consoleErrors = []
page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()) })
page.on('pageerror', err => { consoleErrors.push('pageerror: ' + err.message) })

// ── Test 1: Heavy Client Dashboard h1 title ──
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
const h1Text = await page.locator('h1').first().textContent()
log('h1 title is "Server Reactor Heavy Client Dashboard"',
  h1Text?.trim() === 'Server Reactor Heavy Client Dashboard',
  `h1="${h1Text?.trim()}"`)

// ── Test 2: Advanced demo page loads ──
await page.goto(`${BASE}/advanced-demo`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
const advancedTitle = await page.locator('h1').first().textContent()
log('Advanced demo page loads', !!(advancedTitle && advancedTitle.length > 0),
  `title="${advancedTitle?.trim().slice(0, 50)}"`)

// ── Test 3: DataGrid present on advanced demo ──
const gridCount = await page.locator('.stdui-grid').count()
log('DataGrid present on advanced demo', gridCount > 0,
  `gridCount=${gridCount}`)

// ── Test 4: Selection mode buttons present (heavy-ui: client-side patch) ──
const modeOptions = await page.locator('.stdui-grid-mode-options').count()
log('Selection mode options present', modeOptions > 0,
  `modeOptionsCount=${modeOptions}`)

// ── Test 5: Animation demo page loads ──
await page.goto(`${BASE}/animation`, { waitUntil: 'networkidle' })
await page.waitForTimeout(500)
const animTitle = await page.locator('h1').first().textContent()
log('Animation demo page loads', !!(animTitle && animTitle.length > 0),
  `title="${animTitle?.trim().slice(0, 50)}"`)

// ── Test 6: API/data page loads ──
await page.goto(`${BASE}/data`, { waitUntil: 'networkidle' })
const dataContent = await page.textContent('body')
log('Data endpoint returns JSON', dataContent?.includes('{') || dataContent?.includes('['),
  `contentLength=${dataContent?.length}`)

// ── Test 7: UI Showcase page ──
await page.goto(`${BASE}/ui-showcase`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
const showcaseTitle = await page.locator('h1').first().textContent()
const kanbanCount = await page.locator('.stdui-stream-kanban, [class*="kanban"]').count()
const sheetCount = await page.locator('[class*="sheet"]').count()
const dashCount = await page.locator('.stdui-stream-dash, [class*="dash"]').count()
const chartCount = await page.locator('svg').count()
const treeCount = await page.locator('.stdui-stream-tree, [class*="stream-tree"]').count()
const colorPickerCount = await page.locator('.stdui-stream-cp, [class*="stream-cp"]').count()
log('UI Showcase page loads', showcaseTitle?.includes('Showcase') || showcaseTitle?.includes('Dashboard'),
  `title=${showcaseTitle}`)
log('KanbanBoard renders', kanbanCount > 0,
  `kanbanCount=${kanbanCount}`)
log('Spreadsheet renders', sheetCount > 0,
  `sheetCount=${sheetCount}`)
log('Dashboard renders', dashCount > 0,
  `dashCount=${dashCount}`)
log('Charts render (SVG)', chartCount > 0,
  `svgCount=${chartCount}`)
log('DragTreeView renders', treeCount > 0,
  `treeCount=${treeCount}`)
log('ColorPicker renders', colorPickerCount > 0,
  `colorPickerCount=${colorPickerCount}`)

// ── Test 8: No console errors ──
log('No console errors', consoleErrors.length === 0,
  consoleErrors.length === 0 ? 'none' : JSON.stringify(consoleErrors))

await browser.close()

const passed = results.filter(r => r.pass).length
const failed = results.filter(r => !r.pass).length
console.log(`\n=== SUMMARY: ${passed} passed, ${failed} failed ===`)
if (failed > 0) {
  console.log('\nFailures:')
  results.filter(r => !r.pass).forEach(r => console.log(`  - ${r.name}: ${r.detail}`))
  process.exit(1)
}
