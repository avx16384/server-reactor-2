/**
 * Playwright WebDriver debug script for stdui demo.
 * Navigates to each component page, takes screenshots, and verifies DOM structure.
 */

import { chromium } from 'playwright'

const BASE = 'http://localhost:3210'

async function main() {
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })

  console.log('=== stdui Demo WebDriver Debug ===\n')

  // ── DataGrid ─────────────────────────────────────────────────────────
  console.log('1. DataGrid page')
  await page.goto(`${BASE}?page=datagrid`, { waitUntil: 'networkidle' })
  await page.screenshot({ path: 'demo/screenshots/01-datagrid.png', fullPage: true })

  const gridRows = await page.locator('.stdui-grid-row').count()
  console.log(`   Grid rows: ${gridRows}`)
  const sortLinks = await page.locator('.stdui-grid-sort').count()
  console.log(`   Sortable headers: ${sortLinks}`)
  const filterInputs = await page.locator('.stdui-grid-filter input').count()
  console.log(`   Filter inputs: ${filterInputs}`)
  const pagerInfo = await page.locator('.stdui-grid-info').textContent()
  console.log(`   Pager: ${pagerInfo}`)

  // Click sort by Name
  console.log('   Clicking sort by Name...')
  await page.click('a:has-text("Name")')
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: 'demo/screenshots/01b-datagrid-sorted.png', fullPage: true })
  const sortIcon = await page.locator('.stdui-sort-icon').textContent()
  console.log(`   Sort direction: ${sortIcon?.trim()}`)

  // Navigate to page 2
  console.log('   Navigating to page 2...')
  await page.click('a:has-text("Next")')
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: 'demo/screenshots/01c-datagrid-page2.png', fullPage: true })
  const pagerInfo2 = await page.locator('.stdui-grid-info').textContent()
  console.log(`   Pager: ${pagerInfo2}`)

  // ── Tabs ─────────────────────────────────────────────────────────────
  console.log('\n2. Tabs page')
  await page.goto(`${BASE}?page=tabs`, { waitUntil: 'networkidle' })
  await page.screenshot({ path: 'demo/screenshots/02-tabs.png', fullPage: true })

  const tabLinks = await page.locator('[class*="tabs-tab"]').count()
  console.log(`   Tab items: ${tabLinks}`)
  const activeTab = await page.locator('[class*="tabs-tab-active"]').textContent()
  console.log(`   Active tab: ${activeTab?.trim()}`)

  // Click Settings tab
  console.log('   Clicking Settings tab...')
  await page.click('a:has-text("Settings")')
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: 'demo/screenshots/02b-tabs-settings.png', fullPage: true })
  const settingsContent = await page.locator('[class*="tabs-panel"]').textContent()
  console.log(`   Settings content visible: ${settingsContent?.includes('Theme')}`)

  // ── Accordion ────────────────────────────────────────────────────────
  console.log('\n3. Accordion page')
  await page.goto(`${BASE}?page=accordion`, { waitUntil: 'networkidle' })
  await page.screenshot({ path: 'demo/screenshots/03-accordion.png', fullPage: true })

  const accItems = await page.locator('[class*="accordion-item"]').count()
  console.log(`   Accordion items: ${accItems}`)
  const openItem = await page.locator('[class*="accordion-body"]:not([class*="closed"])').count()
  console.log(`   Open items: ${openItem}`)

  // Toggle second item
  console.log('   Toggling second item...')
  const secondHeader = page.locator('[class*="accordion-header"]').nth(1)
  await secondHeader.click()
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: 'demo/screenshots/03b-accordion-toggle.png', fullPage: true })
  const openItems2 = await page.locator('[class*="accordion-body"]:not([class*="closed"])').count()
  console.log(`   Open items after toggle: ${openItems2}`)

  // ── Modal ────────────────────────────────────────────────────────────
  console.log('\n4. Modal page')
  await page.goto(`${BASE}?page=modal`, { waitUntil: 'networkidle' })
  await page.screenshot({ path: 'demo/screenshots/04-modal.png', fullPage: true })
  console.log('   Modal closed state rendered')

  // Open modal
  console.log('   Opening modal...')
  await page.click('a:has-text("Open Modal")')
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: 'demo/screenshots/04b-modal-open.png', fullPage: true })
  const modalOverlay = await page.locator('[class*="modal-overlay"]').count()
  console.log(`   Modal overlay visible: ${modalOverlay > 0}`)
  const modalTitle = await page.locator('[class*="modal-header"]').first().textContent()
  console.log(`   Modal title: ${modalTitle?.trim()}`)

  // Close modal
  console.log('   Closing modal...')
  await page.click('[class*="modal-close"]')
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: 'demo/screenshots/04c-modal-closed.png', fullPage: true })

  // ── Wizard ────────────────────────────────────────────────────────────
  console.log('\n5. Wizard page')
  await page.goto(`${BASE}?page=wizard`, { waitUntil: 'networkidle' })
  await page.screenshot({ path: 'demo/screenshots/05-wizard.png', fullPage: true })

  const stepIndicators = await page.locator('[class*="wizard-step-indicator"]').count()
  console.log(`   Step indicators: ${stepIndicators}`)
  const activeStep = await page.locator('[class*="wizard-step-indicator-active"]').textContent()
  console.log(`   Active step: ${activeStep?.trim()}`)

  // Navigate to step 2
  console.log('   Going to step 2...')
  await page.click('a:has-text("Next")')
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: 'demo/screenshots/05b-wizard-step2.png', fullPage: true })
  const activeStep2 = await page.locator('[class*="wizard-step-indicator-active"]').textContent()
  console.log(`   Active step: ${activeStep2?.trim()}`)

  // Navigate to step 3
  console.log('   Going to step 3...')
  await page.click('a:has-text("Next")')
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: 'demo/screenshots/05c-wizard-step3.png', fullPage: true })
  const submitBtn = await page.locator('button:has-text("Submit")').count()
  console.log(`   Submit button visible: ${submitBtn > 0}`)
  const doneSteps = await page.locator('[class*="wizard-step-num-done"]').count()
  console.log(`   Completed steps: ${doneSteps}`)

  // ── Dropdown ──────────────────────────────────────────────────────────
  console.log('\n6. Dropdown page')
  await page.goto(`${BASE}?page=dropdown`, { waitUntil: 'networkidle' })
  await page.screenshot({ path: 'demo/screenshots/06-dropdown.png', fullPage: true })

  const selects = await page.locator('select').count()
  console.log(`   Select elements: ${selects}`)
  const errorVisible = await page.locator('[class*="dropdown-errmsg"]').textContent()
  console.log(`   Error message: ${errorVisible?.trim()}`)

  // Select an option
  console.log('   Selecting Technology...')
  await page.selectOption('select:first-of-type', 'tech')
  await page.screenshot({ path: 'demo/screenshots/06b-dropdown-selected.png', fullPage: true })

  // ── Form ──────────────────────────────────────────────────────────────
  console.log('\n7. Form page')
  await page.goto(`${BASE}?page=form`, { waitUntil: 'networkidle' })
  await page.screenshot({ path: 'demo/screenshots/07-form.png', fullPage: true })

  const inputs = await page.locator('input[type="text"], input[type="email"]').count()
  console.log(`   Text inputs: ${inputs}`)
  const textareas = await page.locator('textarea').count()
  console.log(`   Textareas: ${textareas}`)
  const checkboxes = await page.locator('input[type="checkbox"]').count()
  console.log(`   Checkboxes: ${checkboxes}`)

  // Fill form
  console.log('   Filling form...')
  await page.fill('input[name="name"]', 'Test User')
  await page.fill('input[name="email"]', 'test@example.com')
  await page.selectOption('select[name="role"]', 'editor')
  await page.screenshot({ path: 'demo/screenshots/07b-form-filled.png', fullPage: true })
  console.log('   Form filled successfully')

  // ── Summary ──────────────────────────────────────────────────────────
  console.log('\n=== All screenshots saved to demo/screenshots/ ===')
  console.log('=== WebDriver debug complete ===')

  await browser.close()
}

main().catch(err => {
  console.error('WebDriver error:', err)
  process.exit(1)
})
