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
await page.waitForTimeout(1200)

// Direct dispatch test: does the oninput handler fire and update preview?
const direct = await page.evaluate(() => {
  const ta = document.querySelector('.stdui-stream-md-textarea')
  const pv = document.querySelector('.stdui-stream-md-preview')
  const before = pv ? pv.innerHTML.slice(0, 40) : 'no-preview'
  if (ta) {
    ta.value = '# Direct Test\n\nSome **bold**'
    ta.dispatchEvent(new Event('input', { bubbles: true }))
  }
  return { before, after: pv ? pv.innerHTML.slice(0, 60) : 'no-preview' }
})
console.log('direct dispatch:', JSON.stringify(direct))

// Kanban: check current add button handler + form state by id
const kanban = await page.evaluate(() => {
  const btn = document.querySelector('.stdui-stream-kanban-add')
  const btnOnclick = btn ? btn.getAttribute('onclick') : 'no-btn'
  const form = document.getElementById('stdui-stream-kanban-add-form-todo')
  const formHtml = form ? form.outerHTML.slice(0, 120) : 'no-form'
  return { btnOnclick, formExists: !!form, formHtml }
})
console.log('kanban:', JSON.stringify(kanban))

// Try clicking the add button via native click() and re-check form display
await page.evaluate(() => {
  const btn = document.querySelector('.stdui-stream-kanban-add')
  if (btn) btn.click()
})
await page.waitForTimeout(300)
const afterClick = await page.evaluate(() => {
  const form = document.getElementById('stdui-stream-kanban-add-form-todo')
  return form ? form.style.display : 'no-form'
})
console.log('form display after native click:', afterClick)

// Try calling the handler function directly
const directCall = await page.evaluate(() => {
  const btn = document.querySelector('.stdui-stream-kanban-add')
  const form = document.getElementById('stdui-stream-kanban-add-form-todo')
  const before = form ? form.style.display : 'no-form'
  if (btn) btn.focus()
  // find the onclick handler id from the attribute and call it
  const attr = btn.getAttribute('onclick')
  const id = attr ? attr.match(/cf_\d+/) : null
  if (id) { window[id[0]](); }
  const after = form ? form.style.display : 'no-form'
  return { before, after, attr, funcType: id ? typeof window[id[0]] : 'no-id' }
})
console.log('direct call:', JSON.stringify(directCall))

console.log('--- console logs ---')
logs.slice(-15).forEach(l => console.log(l))
await browser.close()
