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

await page.goto(`${BASE}/ui-showcase`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)

// 1. Check functions exist
const fnCheck = await page.evaluate(() => ({
  cf31: typeof cf_31,
  cf30: typeof cf_30,
  cf9: typeof cf_9,
  hasDeps31: typeof cf_31_deps,
}))
console.log('fn check:', JSON.stringify(fnCheck))

// 2. Tree toggle
const twisty = page.locator('.stdui-stream-tree-twisty[data-node-id]').first()
await twisty.click({ force: true })
await page.waitForTimeout(300)
const treeState = await twisty.evaluate(el => {
  const btn = el
  const nodeId = btn.dataset.nodeId
  const nodeEl = btn.closest('[data-node-id]')
  let container = null
  if (nodeEl) container = nodeEl.querySelector(':scope > [data-children]')
  return {
    btnText: btn.textContent,
    activeEl: document.activeElement ? document.activeElement.tagName + '.' + document.activeElement.className : 'none',
    containerDisplay: container ? container.style.display : 'no-container',
    activeDataset: document.activeElement ? JSON.stringify((document.activeElement.dataset || {})) : '{}',
  }
})
console.log('tree state:', JSON.stringify(treeState))

// 3. Markdown preview
const mdTa = page.locator('.stdui-stream-md-textarea').first()
const previewBefore = (await page.locator('.stdui-stream-md-preview').first().innerHTML()) || ''
await mdTa.fill('# Real Heading\n\nSome **bold** text')
await page.waitForTimeout(500)
const previewAfter = (await page.locator('.stdui-stream-md-preview').first().innerHTML()) || ''
console.log('md before:', previewBefore.slice(0, 60))
console.log('md after:', previewAfter.slice(0, 60))

// 4. Kanban add form
const addBtn = page.locator('.stdui-stream-kanban-add').first()
await addBtn.click({ force: true })
await page.waitForTimeout(300)
const kanbanState = await addBtn.evaluate(el => {
  const colBody = el.closest('[data-column-body]')
  const formEl = colBody ? colBody.querySelector('[data-field="title"]') : null
  return {
    formDisplay: formEl && formEl.closest('.stdui-stream-kanban-editor') ? formEl.closest('.stdui-stream-kanban-editor').style.display : 'no-form',
    activeEl: document.activeElement ? document.activeElement.tagName + '.' + document.activeElement.className : 'none',
  }
})
console.log('kanban state:', JSON.stringify(kanbanState))

console.log('--- console logs (last 20) ---')
logs.slice(-20).forEach(l => console.log(l))

await browser.close()
