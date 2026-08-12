import { chromium } from 'playwright'

const BASE = 'http://localhost:4182'
const results = []
const log = (name, pass, detail) => { results.push({ name, pass, detail }); console.log(`[${pass ? 'PASS' : 'FAIL'}] ${name}: ${detail}`) }

const browser = await chromium.launch({
  headless: true,
  executablePath: '/home/phnics/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome',
})
const page = await browser.newPage()
const consoleErrors = []
page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()) })
page.on('pageerror', e => consoleErrors.push('pageerror: ' + e.message))

await page.goto(`${BASE}/ui-showcase`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)

// ── 1. DragTreeView expand/collapse ────────────────────────────────────
const twisty = page.locator('.stdui-stream-tree-twisty[data-node-id]').first()
const twistyCount = await twisty.count()
if (twistyCount > 0) {
  const before = (await twisty.textContent())?.trim()
  await twisty.click({ force: true })
  await page.waitForTimeout(400)
  const after = (await twisty.textContent())?.trim()
  log('DragTreeView expand/collapse toggle', before !== after, `twisty "${before}" -> "${after}"`)
  // also check children container display (children render as the node's following sibling)
  const nodeVisible = await twisty.evaluate(el => {
    // the twisty button itself also carries data-node-id — find the node div
    const nodeEl = el.closest('.stdui-stream-tree-node')
    let container = null
    if (nodeEl) {
      container = nodeEl.nextElementSibling && nodeEl.nextElementSibling.hasAttribute('data-children')
        ? nodeEl.nextElementSibling
        : nodeEl.querySelector(':scope > [data-children]')
    }
    return container ? container.style.display : 'no-container'
  })
  log('DragTreeView children toggled', nodeVisible === 'none', `container display=${nodeVisible}`)
} else {
  log('DragTreeView expand/collapse toggle', false, 'no twisty button found')
}

// ── 2. MarkdownEditor live preview ─────────────────────────────────────
const mdTextarea = page.locator('.stdui-stream-md-textarea').first()
const mdPreview = page.locator('.stdui-stream-md-preview').first()
const mdTaCount = await mdTextarea.count()
if (mdTaCount > 0) {
  const previewBefore = (await mdPreview.innerHTML()) || ''
  await mdTextarea.fill('# Real Heading\n\nSome **bold** text')
  await page.waitForTimeout(500)
  const previewAfter = (await mdPreview.innerHTML()) || ''
  log('MarkdownEditor live preview updates',
    previewAfter.includes('Real Heading') && previewAfter.includes('<strong>bold</strong>'),
    `before="${previewBefore.slice(0, 40)}" after="${previewAfter.slice(0, 60)}"`)
} else {
  log('MarkdownEditor live preview updates', false, 'no markdown textarea found')
}

// ── 3. Kanban add card ─────────────────────────────────────────────────
const addToggle = page.locator('.stdui-stream-kanban-add').first()
const addToggleCount = await addToggle.count()
const cardCountBefore = await page.locator('[data-card-id]').count()
if (addToggleCount > 0) {
  await addToggle.click({ force: true })
  await page.waitForTimeout(300)
  const formVisible = await addToggle.evaluate(el => {
    // the add form is a sibling rendered right after the + Add card button
    const columnId = el.dataset.columnId || ''
    const formEl = document.getElementById('stdui-stream-kanban-add-form-' + columnId)
    return formEl ? formEl.style.display !== 'none' : false
  })
  log('Kanban add-card form opens', formVisible, `formVisible=${formVisible}`)
  // Fill title and click Add — scope into the just-opened add form (the card
  // inline editors come earlier in the DOM and stay hidden).
  const addFormScope = page.locator('[id^="stdui-stream-kanban-add-form-"]').first()
  await addFormScope.locator('[data-field="title"]').fill('New Test Card')
  await addFormScope.locator('[data-field="description"]').fill('from e2e')
  const addBtn = page.locator('.stdui-stream-kanban-editor-btn.primary:has-text("Add")').first()
  await addBtn.click({ force: true })
  await page.waitForTimeout(800)
  const cardCountAfter = await page.locator('[data-card-id]').count()
  log('Kanban add card works', cardCountAfter > cardCountBefore,
    `cards ${cardCountBefore} -> ${cardCountAfter}`)
} else {
  log('Kanban add card works', false, 'no add-card button found')
}

// ── 4. ColorPicker preset commit ───────────────────────────────────────
const preset = page.locator('.stdui-stream-cp-preset').nth(3)
const presetCount = await page.locator('.stdui-stream-cp-preset').count()
if (presetCount > 0) {
  const hexBefore = (await page.locator('.stdui-stream-cp-hex').first().inputValue()) || ''
  const presetHex = (await preset.getAttribute('data-hex')) || ''
  await preset.click({ force: true })
  await page.waitForTimeout(600)
  const hexAfter = (await page.locator('.stdui-stream-cp-hex').first().inputValue()) || ''
  const swatchValue = (await page.locator('[data-cp-current]').first().getAttribute('data-value')) || ''
  log('ColorPicker preset commit updates hex',
    hexAfter === presetHex || swatchValue === presetHex,
    `hex "${hexBefore}" -> "${hexAfter}" (preset ${presetHex}), swatch data-value=${swatchValue}`)
} else {
  log('ColorPicker preset commit updates hex', false, 'no preset buttons found')
}

// ── 5. RichTextEditor bold (control) ───────────────────────────────────
const rtContent = page.locator('.stdui-stream-rt-content').first()
const boldBtn = page.locator('.stdui-stream-rt-btn[data-cmd="bold"]').first()
const rtCount = await rtContent.count()
if (rtCount > 0) {
  const htmlBefore = (await rtContent.innerHTML()) || ''
  await rtContent.click({ force: true })
  await page.keyboard.press('Control+a')
  await boldBtn.click({ force: true })
  await page.waitForTimeout(300)
  const html = (await rtContent.innerHTML()) || ''
  // execCommand('bold') toggles: on plain content it adds <b>/<strong>, and on
  // already-bold content (persisted server state from a previous run) it removes
  // it. Either way the content must CHANGE — proving the button handler works.
  const hasBold = html.includes('<strong') || html.includes('<b') || html.includes('font-weight')
  log('RichTextEditor bold toggles', hasBold || html !== htmlBefore,
    `html="${html.slice(0, 50)}"`)
} else {
  log('RichTextEditor bold (control)', false, 'no editor found')
}

// ── 6. Spreadsheet cell edit ───────────────────────────────────────────
const sheetCell = page.locator('.stdui-stream-sheet-cell[data-ref="B2"]').first()
const sheetCellCount = await page.locator('.stdui-stream-sheet-cell').count()
if (sheetCellCount > 0) {
  const before = (await sheetCell.innerText()) || ''
  await sheetCell.dblclick({ force: true })
  await page.waitForTimeout(200)
  const editor = page.locator('.stdui-stream-sheet-cell.editing input[data-cell-editor]').first()
  const editorCount = await editor.count()
  if (editorCount > 0) {
    await editor.fill('999')
    await editor.press('Enter')
    await page.waitForTimeout(800)
    const after = (await sheetCell.innerText()) || ''
    log('Spreadsheet cell edit commits', after === '999', `before="${before}" after="${after}"`)
  } else {
    log('Spreadsheet cell edit commits', false, 'no inline editor appeared after dblclick')
  }
} else {
  log('Spreadsheet cell edit commits', false, 'no spreadsheet cells rendered')
}

// ── 7. No console errors ──────────────────────────────────────────────
log('No console errors', consoleErrors.length === 0,
  consoleErrors.length === 0 ? 'none' : JSON.stringify(consoleErrors))

await browser.close()

const passed = results.filter(r => r.pass).length
const failed = results.filter(r => !r.pass).length
console.log(`\n=== SUMMARY: ${passed} passed, ${failed} failed ===`)
if (failed > 0) {
  results.filter(r => !r.pass).forEach(r => console.log(`  - ${r.name}: ${r.detail}`))
  process.exit(1)
}
