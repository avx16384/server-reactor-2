import { chromium } from 'playwright'

const BASE = 'http://localhost:4182'
const browser = await chromium.launch({
  headless: true,
  executablePath: '/home/phnics/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome',
})
const page = await browser.newPage()
const logs = []
page.on('console', m => logs.push(`[${m.type()}] ${m.text()}`))
page.on('pageerror', e => logs.push(`[pageerror] ${e.message}`))
page.on('requestfailed', r => logs.push(`[reqfail] ${r.url()} ${r.failure()?.errorText}`))

await page.goto(`${BASE}/ui-showcase`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)

// 1. markdown with fill()
const mdTa = page.locator('.stdui-stream-md-textarea').first()
const pv = page.locator('.stdui-stream-md-preview').first()
const before = (await pv.innerHTML()) || ''
await mdTa.fill('# Fill Test\n\n**bold**')
await page.waitForTimeout(600)
const after = (await pv.innerHTML()) || ''
console.log('fill markdown:', before.slice(0, 30) === after.slice(0, 30) ? 'NO CHANGE' : 'CHANGED')
console.log('  before:', before.slice(0, 50))
console.log('  after:', after.slice(0, 50))

// 2. color preset
const preset = page.locator('.stdui-stream-cp-preset').nth(3)
const presetHex = (await preset.getAttribute('data-hex')) || ''
const hexInput = page.locator('.stdui-stream-cp-hex').first()
const hexBefore = await hexInput.inputValue()
await preset.click({ force: true })
await page.waitForTimeout(600)
const hexAfter = await hexInput.inputValue()
const swatchVal = (await page.locator('[data-cp-current]').first().getAttribute('data-value')) || ''
console.log('preset:', { presetHex, hexBefore, hexAfter, swatchVal })
const ae = await page.evaluate(() => document.activeElement ? document.activeElement.className : 'none')
console.log('activeEl after preset click:', ae)

// 3. kanban add — check what handlers are wired
const kanbanInfo = await page.evaluate(() => {
  const addBtn = document.querySelector('.stdui-stream-kanban-add')
  const attr = addBtn ? addBtn.getAttribute('onclick') : 'no-btn'
  const id = attr ? attr.match(/cf_\d+/) : null
  const f = id && window[id[0]]
  const body = f ? f.toString().slice(0, 300) : 'no-fn'
  return { attr, body }
})
console.log('kanban add fn:', JSON.stringify(kanbanInfo))

console.log('--- logs ---')
logs.slice(-15).forEach(l => console.log(l))
await browser.close()
