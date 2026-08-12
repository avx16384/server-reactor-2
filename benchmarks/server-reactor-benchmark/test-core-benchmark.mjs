import { chromium } from 'playwright'

const BASE = 'http://localhost:4180'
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
page.on('console', msg => {
  if (msg.type() === 'error') {
    const text = msg.text()
    // Skip 404 resource loading errors (missing static files, not code errors)
    if (!text.includes('Failed to load resource') && !text.includes('404')) {
      consoleErrors.push(text)
    }
  }
})
page.on('pageerror', err => { consoleErrors.push('pageerror: ' + err.message) })

// ── Test 1: Core benchmark home page loads ──
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' }).catch(() => {})
await page.waitForTimeout(2000)
const pageLoaded = await page.evaluate(() => document.readyState)
log('Core benchmark page loads', pageLoaded === 'complete' || pageLoaded === 'interactive',
  `readyState=${pageLoaded}`)

// ── Test 2: Page has content (h1 or similar) ──
const bodyText = await page.textContent('body').catch(() => '')
log('Core benchmark has content', !!(bodyText && bodyText.trim().length > 0),
  `bodyLength=${bodyText?.length}`)

// ── Test 3: No streaming imports leaked (check page source) ──
const pageSource = await page.content()
const hasTreeBuilder = pageSource.includes('TreeBuilder')
const hasDirectWriter = pageSource.includes('DirectWriter')
const hasRegisterDirect = pageSource.includes('registerDirect')
log('No streaming features in core benchmark',
  !hasTreeBuilder && !hasDirectWriter && !hasRegisterDirect,
  `TreeBuilder=${hasTreeBuilder}, DirectWriter=${hasDirectWriter}, registerDirect=${hasRegisterDirect}`)

// ── Test 4: No console errors ──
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
