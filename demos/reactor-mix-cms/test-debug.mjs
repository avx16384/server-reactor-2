import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();

// Capture console errors
page.on('console', msg => {
  if (msg.type() === 'error') console.log('[BROWSER ERROR]', msg.text());
});
page.on('pageerror', err => console.log('[PAGE ERROR]', err.message));

// Also check the raw HTTP response
const resp = await page.goto('http://localhost:3200/', { waitUntil: 'domcontentloaded', timeout: 10000 }).catch(e => null);
if (resp) {
  const status = resp.status();
  const body = await resp.text();
  console.log('[HTTP STATUS]', status);
  console.log('[BODY]', body.slice(0, 2000));
} else {
  console.log('[NO RESPONSE]');
}

// Try admin page
const resp2 = await page.goto('http://localhost:3200/admin', { waitUntil: 'domcontentloaded', timeout: 10000 }).catch(e => null);
if (resp2) {
  const status = resp2.status();
  const body = await resp2.text();
  console.log('[ADMIN STATUS]', status);
  console.log('[ADMIN BODY]', body.slice(0, 2000));
}

await browser.close();
