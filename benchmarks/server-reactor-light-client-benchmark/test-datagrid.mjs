import { chromium } from 'playwright'

const BASE = 'http://localhost:4183'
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

// Collect console errors
const consoleErrors = []
page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()) })
page.on('pageerror', err => { consoleErrors.push('pageerror: ' + err.message) })

// ── Test 1: Sort by Name column ──
await page.goto(`${BASE}/datagrid`, { waitUntil: 'networkidle' })
// Click the Name column header
const nameHeader = page.locator('th.stdui-grid-th', { hasText: 'Name' })
await nameHeader.click()
await page.waitForURL(/users_sort=name/)
await page.waitForTimeout(500)
let url = page.url()
let firstRow = await page.locator('tr.stdui-grid-tr').first().textContent()
log('Sort by Name (asc)', url.includes('users_sort=name') && url.includes('users_dir=asc') && firstRow.includes('Alice'),
  `url=${url}, firstRow=${firstRow?.trim().slice(0, 40)}`)

// Click again for desc
await nameHeader.click()
await page.waitForURL(/users_dir=desc/)
await page.waitForTimeout(500)
url = page.url()
firstRow = await page.locator('tr.stdui-grid-tr').first().textContent()
log('Sort by Name (desc)', url.includes('users_dir=desc') && firstRow.includes('Leo'),
  `url=${url}, firstRow=${firstRow?.trim().slice(0, 40)}`)

// ── Test 2: Filter by Name ──
await page.goto(`${BASE}/datagrid`, { waitUntil: 'networkidle' })
const filterInput = page.locator('input.stdui-grid-filter-input').first()
await filterInput.fill('Alice')
await filterInput.dispatchEvent('change')
await page.waitForURL(/users_filter_name=Alice/)
await page.waitForTimeout(500)
url = page.url()
const rowCount = await page.locator('tr.stdui-grid-tr').count()
const rowText = await page.locator('tr.stdui-grid-tr').first().textContent()
log('Filter by Name=Alice', url.includes('users_filter_name=Alice') && rowCount === 1 && rowText.includes('Alice'),
  `url=${url}, rowCount=${rowCount}, rowText=${rowText?.trim().slice(0, 40)}`)

// ── Test 3: Clear filter ──
await page.locator('button.stdui-grid-filter-reset').click()
await page.waitForTimeout(500)
url = page.url()
const clearedRowCount = await page.locator('tr.stdui-grid-tr').count()
log('Clear filter', !url.includes('users_filter_name') && clearedRowCount === 5,
  `url=${url}, rowCount=${clearedRowCount}`)

// ── Test 4: Page size selector ──
await page.goto(`${BASE}/datagrid`, { waitUntil: 'networkidle' })
const select = page.locator('select')
await select.selectOption('10')
await page.waitForURL(/users_size=10/)
await page.waitForTimeout(500)
url = page.url()
const sizeRowCount = await page.locator('tr.stdui-grid-tr').count()
log('Page size = 10', url.includes('users_size=10') && sizeRowCount === 10,
  `url=${url}, rowCount=${sizeRowCount}`)

// ── Test 5: Filter by Email ──
await page.goto(`${BASE}/datagrid`, { waitUntil: 'networkidle' })
const emailFilter = page.locator('input.stdui-grid-filter-input').nth(1)
await emailFilter.fill('example.com')
await emailFilter.dispatchEvent('change')
await page.waitForURL(/users_filter_email=example/)
await page.waitForTimeout(500)
url = page.url()
const emailRowCount = await page.locator('tr.stdui-grid-tr').count()
log('Filter by Email=example.com', url.includes('users_filter_email=example.com') && emailRowCount === 5,
  `url=${url}, rowCount=${emailRowCount}`)

// ── Test 6: Pagination Next/Prev ──
await page.goto(`${BASE}/datagrid`, { waitUntil: 'networkidle' })
await page.locator('button.stdui-grid-pager-btn', { hasText: 'Next' }).click()
await page.waitForURL(/users_page=2/)
await page.waitForTimeout(500)
url = page.url()
firstRow = await page.locator('tr.stdui-grid-tr').first().textContent()
log('Pagination Next (page 2)', url.includes('users_page=2') && firstRow.includes('Frank'),
  `url=${url}, firstRow=${firstRow?.trim().slice(0, 40)}`)

// ── Test 7: Complex grid loads ──
await page.goto(`${BASE}/complex-grid`, { waitUntil: 'networkidle' })
const complexTitle = await page.locator('h1').textContent()
log('Complex Grid page loads', complexTitle?.includes('Complex') || complexTitle?.includes('Grid'),
  `title=${complexTitle}`)

// ── Test 8: Form submit ──
await page.goto(`${BASE}/form`, { waitUntil: 'networkidle' })
await page.locator('input[name="username"]').fill('testuser')
await page.locator('input[name="email"]').fill('test@example.com')
await page.locator('button[type="submit"]').click()
// Wait for the partial refresh to update the form result
let formResult = null
try {
  await page.waitForFunction(
    () => {
      const el = document.querySelector('.bench-form-result')
      return el && el.textContent && el.textContent.includes('testuser')
    },
    { timeout: 10000 }
  )
  formResult = await page.locator('.bench-form-result').textContent()
} catch (e) {
  formResult = await page.locator('.bench-form-result').textContent().catch(() => null)
}
log('Form submit shows result', formResult?.includes('testuser') && formResult?.includes('test@example.com'),
  `result=${formResult?.trim().slice(0, 60)}`)

// ── Test 9: Tabs ──
await page.goto(`${BASE}/tabs`, { waitUntil: 'networkidle' })
await page.locator('button', { hasText: 'Details' }).click()
await page.waitForURL(/tab=/)
await page.waitForTimeout(500)
url = page.url()
log('Tabs switch to Details', url.includes('tab='),
  `url=${url}`)

// ── Test 10: Counter ──
await page.goto(`${BASE}/counter`, { waitUntil: 'networkidle' })
const beforeVal = await page.locator('.counter-value strong').textContent()
await page.locator('button', { hasText: '+1' }).click()
await page.waitForTimeout(500)
const afterVal = await page.locator('.counter-value strong').textContent()
log('Counter +1', Number(afterVal) === Number(beforeVal) + 1,
  `before=${beforeVal}, after=${afterVal}`)

// ── Test 11: Selection mode switching (light-client: __rc.patch partial refresh) ──
await page.goto(`${BASE}/datagrid`, { waitUntil: 'networkidle' })

// Verify mode-switching buttons exist
const modeButtons = page.locator('.stdui-grid-mode-options button')
const modeBtnCount = await modeButtons.count()
log('Selection mode buttons present', modeBtnCount >= 2,
  `modeBtnCount=${modeBtnCount}`)

// Default mode should be 'row' (first button is active)
const firstBtnClass = await modeButtons.first().getAttribute('class')
log('Default mode is row (active)', firstBtnClass?.includes('stdui-btn-active'),
  `firstBtnClass=${firstBtnClass}`)

// Click 'cell' button to switch mode
await modeButtons.nth(1).click()
await page.waitForURL(/users_selMode=cell/)
await page.waitForTimeout(500)
url = page.url()
const cellModeActiveClass = await modeButtons.nth(1).getAttribute('class')
log('Switch to cell mode', url.includes('users_selMode=cell') && cellModeActiveClass?.includes('stdui-btn-active'),
  `url=${url}, cellBtnClass=${cellModeActiveClass}`)

// In cell mode, clicking a cell should select it
const firstCell = page.locator('td.stdui-grid-td').first()
await firstCell.click()
await page.waitForTimeout(500)
url = page.url()
const selectedCellClass = await page.locator('td.stdui-grid-td-selected').count()
log('Cell selection works', url.includes('users_selCell') && selectedCellClass > 0,
  `url=${url}, selectedCellCount=${selectedCellClass}`)

// Switch back to row mode
await modeButtons.first().click()
await page.waitForTimeout(500)
url = page.url()
const rowModeUrl = !url.includes('users_selMode=cell')
log('Switch back to row mode', rowModeUrl,
  `url=${url}`)

// In row mode, clicking a row should select it
const firstRowEl = page.locator('tr.stdui-grid-tr').first()
await firstRowEl.click()
await page.waitForTimeout(500)
url = page.url()
const selectedRowClass = await page.locator('tr.stdui-grid-tr-selected').count()
log('Row selection works', url.includes('users_selected') && selectedRowClass > 0,
  `url=${url}, selectedRowCount=${selectedRowClass}`)

// ── Test 12: Components showcase page ──
await page.goto(`${BASE}/components`, { waitUntil: 'networkidle' })
const compTitle = await page.locator('h1').textContent()
const toastCount = await page.locator('.stdui-toast, [class*="toast"]').count()
const datePickerCount = await page.locator('.stdui-datepicker, [class*="datepicker"], input[type="date"]').count()
const timelineCount = await page.locator('[class*="timeline"]').count()
const navbarCount = await page.locator('[class*="navbar"]').count()
log('Components page loads', compTitle?.includes('Components'),
  `title=${compTitle}`)
log('Toast renders', toastCount > 0,
  `toastCount=${toastCount}`)
log('DatePicker renders', datePickerCount > 0,
  `datePickerCount=${datePickerCount}`)
log('Timeline renders', timelineCount > 0,
  `timelineCount=${timelineCount}`)
log('NavBar renders', navbarCount > 0,
  `navbarCount=${navbarCount}`)

// ── Console errors ──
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
