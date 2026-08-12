// Diagnostic: does clicking a DIFFERENT color preset persist after partial re-render?
import { chromium } from 'playwright'

const BASE = 'http://localhost:4182'
const browser = await chromium.launch({
  headless: true,
  executablePath: '/home/phnics/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome',
})
const page = await browser.newPage()
page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE-ERR:', m.text()) })
page.on('pageerror', e => console.log('PAGE-ERR:', e.message))

await page.goto(`${BASE}/ui-showcase`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)

const hexInput = page.locator('.stdui-stream-cp-hex').first()
const swatch = page.locator('[data-cp-current]').first()
console.log('initial hex:', await hexInput.inputValue(), 'swatch:', await swatch.getAttribute('data-value'))

// click preset #ef4444 (index 5 in DEFAULT_PRESETS)
const preset = page.locator('.stdui-stream-cp-preset').nth(5)
console.log('preset hex:', await preset.getAttribute('data-hex'))
await preset.click({ force: true })
await page.waitForTimeout(800)
console.log('after preset click hex:', await hexInput.inputValue(), 'swatch:', await swatch.getAttribute('data-value'))

// also test typing in hex input
await hexInput.fill('#123456')
await page.waitForTimeout(800)
console.log('after hex fill hex:', await hexInput.inputValue(), 'swatch:', await swatch.getAttribute('data-value'))

await browser.close()
