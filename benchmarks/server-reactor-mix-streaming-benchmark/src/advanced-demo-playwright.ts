import assert from 'node:assert/strict'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createServer } from 'node:net'
import { launchLocalChromium } from '../../../../../scripts/playwright-local-chromium.mjs'

async function freePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close(() => resolve(port))
    })
  })
}

async function waitFor(url: string, logs: () => string): Promise<void> {
  const deadline = Date.now() + 10_000
  let lastError: unknown
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch (error) {
      lastError = error
    }
    await new Promise(resolve => setTimeout(resolve, 120))
  }
  throw new Error(`Timed out waiting for ${url}: ${String((lastError as Error | undefined)?.message || lastError || 'no response')}\n${logs()}`)
}

let child: ChildProcessWithoutNullStreams | undefined
let logs = ''
let url = process.env.BENCHMARK_DEMO_URL
if (!url) {
  const port = await freePort()
  const base = `http://127.0.0.1:${port}`
  const resultsFile = process.env.BENCHMARK_RESULTS || 'results/all-runtime-benchmark-results.json'
  child = spawn('npx', ['tsx', 'src/server.tsx', resultsFile, '--port', String(port)], {
    cwd: new URL('..', import.meta.url),
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  })
  child.stdout.on('data', chunk => { logs += String(chunk) })
  child.stderr.on('data', chunk => { logs += String(chunk) })
  await waitFor(base, () => logs)
  url = `${base}/advanced-demo`
}

const browser = await launchLocalChromium()
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  await page.goto(url, { waitUntil: 'networkidle' })

  // Determine the expected framework count from the report data so the
  // modal assertion adapts to whichever results file was loaded (core vs
  // all-runtime). The modal demo lists one result row per framework.
  const reportData = await fetch(new URL('/data', new URL(url).origin)).then(r => r.json()) as { frameworks?: string[] }
  const expectedFrameworkCount = Array.isArray(reportData.frameworks) ? reportData.frameworks.length : 0
  const result = await page.evaluate(() => {
    const pairs = Array.from(document.querySelectorAll('.advanced-demo-pair'))
    const codeBlocks = Array.from(document.querySelectorAll('.benchmark-codeblock')) as HTMLElement[]
    const grids = Array.from(document.querySelectorAll('.stdui-grid-scroll')) as HTMLElement[]
    const callbackDemo = document.querySelector('[data-callback-transfer-demo="cross-network-callback"]') as HTMLElement | null
    const callbackFlowText = callbackDemo?.querySelector('.callback-transfer-flow span') as HTMLElement | null
    const callbackEmptyText = callbackDemo?.querySelector('p.muted') as HTMLElement | null
    const scriptBridgeDemo = document.querySelector('[data-script-bridge-demo="script-var-scope"]') as HTMLElement | null
    const islandPathDemo = document.querySelector('[data-island-path-demo="stable-path-contract"]') as HTMLElement | null
    const stateModeDemo = document.querySelector('[data-state-mode-demo="cdn-friendly-state"]') as HTMLElement | null
    const modalDemo = document.querySelector('[data-detail-modal-demo="query-draggable-modal"]') as HTMLElement | null
    const eventApiDemo = document.querySelector('[data-event-api-counter-demo="event-handler-api-counter"]') as HTMLElement | null
    const operationsDemo = document.querySelector('[data-operations-console-demo="runtime-control-plane"]') as HTMLElement | null
    const settlementDemo = document.querySelector('[data-settlement-workbench-demo="caller-transform"]') as HTMLElement | null
    const reverseDemo = document.querySelector('[data-reverse-channel-demo="server-to-client"]') as HTMLElement | null
    const persistenceDemo = document.querySelector('[data-persistence-control-demo="multi-patch"]') as HTMLElement | null
    const channelLeaseDemo = document.querySelector('[data-channel-lease-demo="logical-transport"]') as HTMLElement | null
    const sessionRouterDemo = document.querySelector('[data-session-router-demo="same-session-dispatch"]') as HTMLElement | null
    const treeSchedulerDemo = document.querySelector('[data-tree-scheduler-demo="tree-builder-store"]') as HTMLElement | null
    const scriptBridgeCode = document.querySelector('[data-script-bridge-demo="script-var-scope"] pre code') as HTMLElement | null
    const scriptBridgeCodeStyle = scriptBridgeCode ? getComputedStyle(scriptBridgeCode) : null
    const body = document.scrollingElement || document.documentElement
    return {
      heading: document.querySelector('.page-title h2')?.textContent || '',
      pairCount: pairs.length,
      codeBlockCount: codeBlocks.length,
      scrollableCodeBlocks: codeBlocks.filter(el => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight).length,
      scrollableGrids: grids.filter(el => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight).length,
      bodyOverflowsX: body.scrollWidth > window.innerWidth + 4,
      hasDataGrid: !!document.querySelector('[data-contract-grid-demo="stdui-datagrid-island"] .stdui-grid'),
      hasCallbackDemo: !!callbackDemo,
      hasJsonHtmlHooksMix: callbackDemo?.textContent?.includes('JSON API response from hooks')
        && callbackDemo.textContent.includes('HTML island from the same hook state')
        && callbackDemo.textContent.includes('useValue'),
      hasScriptVar: Array.from(document.scripts).some(script => script.textContent?.includes('window["callbackTransferState"]')),
      hasScopedScript: Array.from(document.scripts).some(script => script.textContent?.includes('window["callbackTransferRuntime"]')),
      hasScriptBridgeDemo: !!scriptBridgeDemo && scriptBridgeDemo.textContent?.includes('scriptBridgeRuntime.read()'),
      hasScriptBridgeVar: Array.from(document.scripts).some(script => script.textContent?.includes('window["scriptBridgeModel"]')),
      hasScriptBridgeScope: Array.from(document.scripts).some(script => script.textContent?.includes('window["scriptBridgeRuntime"]')),
      scriptBridgeCodeColor: scriptBridgeCodeStyle?.color || '',
      scriptBridgeCodeBackground: scriptBridgeCodeStyle?.backgroundColor || '',
      hasIslandPathDemo: !!islandPathDemo && islandPathDemo.textContent?.includes('/report/advanced/stable-island-path'),
      hasIslandPathPartial: !!document.querySelector('[data-partial="/report/advanced/stable-island-path"]'),
      hasStateModeDemo: !!stateModeDemo
        && stateModeDemo.textContent?.includes('location.hash')
        && stateModeDemo.textContent.includes('useLocalStorageValue')
        && stateModeDemo.textContent.includes('declared and needed')
        && !!stateModeDemo.querySelector('[data-hash-state-button]')
        && !!stateModeDemo.querySelector('[data-common-state-button]'),
      hasStateModePartial: !!document.querySelector('[data-partial="/report/advanced/state-modes"]'),
      hasEventApiDemo: !!eventApiDemo
        && eventApiDemo.textContent?.includes('/api/counter/increment')
        && eventApiDemo.textContent.includes('CDN friendly')
        && !!eventApiDemo.querySelector('[data-api-counter-button]'),
      hasEventApiPartial: !!document.querySelector('[data-partial="/report/advanced/event-api-counter"]'),
      hasOperationsDemo: !!operationsDemo
        && operationsDemo.textContent?.includes('Runtime Risk Register')
        && operationsDemo.textContent.includes('ScriptVar')
        && operationsDemo.textContent.includes('derived benchmark risk analysis')
        && !!operationsDemo.querySelector('[data-ops-promote]')
        && !!operationsDemo.querySelector('[data-ops-slo]')
        && !!operationsDemo.querySelector('[data-ops-stage-value]')
        && !!operationsDemo.querySelector('.stdui-grid'),
      hasOperationsPartial: !!document.querySelector('[data-partial="/report/advanced/operations-console"]'),
      hasOperationsGridPartial: !!document.querySelector('[data-partial="/report/advanced/operations-console/grid"]'),
      hasOperationsScriptVar: Array.from(document.scripts).some(script => script.textContent?.includes('window["operationsConsoleModel"]')),
      hasOperationsScopedRuntime: Array.from(document.scripts).some(script => script.textContent?.includes('window["operationsConsoleRuntime"]')),
      hasSettlementDemo: !!settlementDemo
        && settlementDemo.textContent?.includes('Settlement Order Ledger')
        && settlementDemo.textContent.includes('serverFunction')
        && !!settlementDemo.querySelector('[data-settlement-server-authorize]')
        && !!settlementDemo.querySelector('[data-settlement-client-authorize]')
        && !!settlementDemo.querySelector('[data-settlement-status]')
        && !!settlementDemo.querySelector('.stdui-grid'),
      hasSettlementPartial: !!document.querySelector('[data-partial="/report/advanced/settlement-workbench"]'),
      hasSettlementGridPartial: !!document.querySelector('[data-partial="/report/advanced/settlement-workbench/grid"]'),
      hasSettlementScriptVar: Array.from(document.scripts).some(script => script.textContent?.includes('window["settlementWorkbenchModel"]')),
      hasReverseDemo: !!reverseDemo
        && reverseDemo.textContent?.includes('Reverse Channel Calls')
        && reverseDemo.textContent.includes('Server calls client')
        && !!reverseDemo.querySelector('[data-reverse-send]')
        && !!reverseDemo.querySelector('[data-reverse-connection]')
        && !!reverseDemo.querySelector('[data-reverse-client-fn]')
        && !!reverseDemo.querySelector('.stdui-grid'),
      hasReversePartial: !!document.querySelector('[data-partial="/report/advanced/reverse-channel"]'),
      hasReverseGridPartial: !!document.querySelector('[data-partial="/report/advanced/reverse-channel/grid"]'),
      hasReverseScriptVar: Array.from(document.scripts).some(script => script.textContent?.includes('window["reverseChannelModel"]')),
      hasReverseClientFunction: !!reverseDemo?.querySelector('[data-reverse-client-last]'),
      hasPersistenceDemo: !!persistenceDemo
        && persistenceDemo.textContent?.includes('Persistence Patch Matrix')
        && persistenceDemo.textContent.includes('Set-Cookie')
        && persistenceDemo.textContent.includes('client value patch')
        && !!persistenceDemo.querySelector('[data-persistence-rotate]')
        && !!persistenceDemo.querySelector('[data-persistence-density]')
        && !!persistenceDemo.querySelector('.stdui-grid'),
      hasPersistencePartial: !!document.querySelector('[data-partial="/report/advanced/persistence-control"]'),
      hasPersistenceGridPartial: !!document.querySelector('[data-partial="/report/advanced/persistence-control/grid"]'),
      hasPersistenceScriptVar: Array.from(document.scripts).some(script => script.textContent?.includes('window["persistenceControlModel"]')),
      hasChannelLeaseDemo: !!channelLeaseDemo
        && channelLeaseDemo.textContent?.includes('Channel Lease Registry')
        && channelLeaseDemo.textContent.includes('browser-shared-wss')
        && channelLeaseDemo.textContent.includes('shared or fastest WSS transport slots')
        && !!channelLeaseDemo.querySelector('[data-channel-lease-topic]')
        && !!channelLeaseDemo.querySelector('[data-channel-lease-mode]')
        && !!channelLeaseDemo.querySelector('[data-channel-lease-record]')
        && !!channelLeaseDemo.querySelector('[data-channel-lease-primary]')
        && !!channelLeaseDemo.querySelector('.stdui-grid'),
      hasChannelLeasePartial: !!document.querySelector('[data-partial="/report/advanced/channel-lease"]'),
      hasChannelLeaseGridPartial: !!document.querySelector('[data-partial="/report/advanced/channel-lease/grid"]'),
      hasChannelLeaseScriptVar: Array.from(document.scripts).some(script => script.textContent?.includes('window["channelLeaseModel"]')),
      hasSessionRouterDemo: !!sessionRouterDemo
        && sessionRouterDemo.textContent?.includes('Same Session Event Audit')
        && sessionRouterDemo.textContent.includes('Dynamic handler dispatch is scoped by session id')
        && sessionRouterDemo.textContent.includes('/__rc/h_')
        && !!sessionRouterDemo.querySelector('[data-session-router-send-b]')
        && !!sessionRouterDemo.querySelector('[data-session-router-send-a]')
        && !!sessionRouterDemo.querySelector('[data-session-router-reject]')
        && !!sessionRouterDemo.querySelector('[data-session-router-handler-a]')
        && !!sessionRouterDemo.querySelector('[data-session-router-handler-b]')
        && !!sessionRouterDemo.querySelector('.stdui-grid'),
      hasSessionRouterPartial: !!document.querySelector('[data-partial="/report/advanced/session-router"]'),
      hasSessionRouterGridPartial: !!document.querySelector('[data-partial="/report/advanced/session-router/grid"]'),
      hasSessionRouterScriptVar: Array.from(document.scripts).some(script => script.textContent?.includes('window["sessionRouterModel"]')),
      hasTreeSchedulerDemo: !!treeSchedulerDemo
        && treeSchedulerDemo.textContent?.includes('Tree Mutation Audit')
        && treeSchedulerDemo.textContent.includes('TreeBuilder edge nodes')
        && !!treeSchedulerDemo.querySelector('[data-tree-scheduler-batch]')
        && !!treeSchedulerDemo.querySelector('[data-tree-scheduler-move]')
        && !!treeSchedulerDemo.querySelector('[data-tree-scheduler-append]')
        && !!treeSchedulerDemo.querySelector('[data-tree-task="job-01"]')
        && !!treeSchedulerDemo.querySelector('.stdui-grid'),
      hasTreeSchedulerPartial: !!document.querySelector('[data-partial="/report/advanced/tree-scheduler"]'),
      hasTreeSchedulerGridPartial: !!document.querySelector('[data-partial="/report/advanced/tree-scheduler/grid"]'),
      hasTreeSchedulerScriptVar: Array.from(document.scripts).some(script => script.textContent?.includes('window["treeSchedulerModel"]')),
      callbackFlowTextColor: callbackFlowText ? getComputedStyle(callbackFlowText).color : '',
      callbackEmptyTextColor: callbackEmptyText ? getComputedStyle(callbackEmptyText).color : '',
      hasModalDemo: !!modalDemo,
      modalFrameworkCount: modalDemo ? new Set(Array.from(modalDemo.querySelectorAll('.demo-result-row strong')).map(el => el.textContent || '')).size : 0,
      modalUsesClientOwnedDrag: !!modalDemo
        && modalDemo.textContent?.includes('query: demoDetail')
        && modalDemo.textContent.includes('localStorage: demoModalPos')
        && !modalDemo.textContent.includes('drag position is also query-backed'),
      pageHasModalLocalStorageKey: document.documentElement.innerHTML.includes('demoModalPos') && document.documentElement.innerHTML.includes('localStorage'),
    }
  })
  assert.equal(result.heading, 'Advanced Reactor Demo')
  assert.equal(result.pairCount, 18)
  assert.equal(result.codeBlockCount, 18)
  assert.ok(result.scrollableCodeBlocks >= 7)
  assert.ok(result.scrollableGrids >= 1)
  assert.equal(result.bodyOverflowsX, false)
  assert.equal(result.hasDataGrid, true)
  assert.equal(result.hasCallbackDemo, true)
  assert.equal(result.hasJsonHtmlHooksMix, true)
  assert.equal(result.hasScriptVar, true)
  assert.equal(result.hasScopedScript, true)
  assert.equal(result.hasScriptBridgeDemo, true)
  assert.equal(result.hasScriptBridgeVar, true)
  assert.equal(result.hasScriptBridgeScope, true)
  assert.equal(result.scriptBridgeCodeColor, 'rgb(226, 232, 240)')
  assert.equal(result.scriptBridgeCodeBackground, 'rgba(0, 0, 0, 0)')
  assert.equal(result.hasIslandPathDemo, true)
  assert.equal(result.hasIslandPathPartial, true)
  assert.equal(result.hasStateModeDemo, true)
  assert.equal(result.hasStateModePartial, true)
  assert.equal(result.hasEventApiDemo, true)
  assert.equal(result.hasEventApiPartial, true)
  assert.equal(result.hasOperationsDemo, true)
  assert.equal(result.hasOperationsPartial, true)
  assert.equal(result.hasOperationsGridPartial, true)
  assert.equal(result.hasOperationsScriptVar, true)
  assert.equal(result.hasOperationsScopedRuntime, true)
  assert.equal(result.hasSettlementDemo, true)
  assert.equal(result.hasSettlementPartial, true)
  assert.equal(result.hasSettlementGridPartial, true)
  assert.equal(result.hasSettlementScriptVar, true)
  assert.equal(result.hasReverseDemo, true)
  assert.equal(result.hasReversePartial, true)
  assert.equal(result.hasReverseGridPartial, true)
  assert.equal(result.hasReverseScriptVar, true)
  assert.equal(result.hasReverseClientFunction, true)
  assert.equal(result.hasPersistenceDemo, true)
  assert.equal(result.hasPersistencePartial, true)
  assert.equal(result.hasPersistenceGridPartial, true)
  assert.equal(result.hasPersistenceScriptVar, true)
  assert.equal(result.hasChannelLeaseDemo, true)
  assert.equal(result.hasChannelLeasePartial, true)
  assert.equal(result.hasChannelLeaseGridPartial, true)
  assert.equal(result.hasChannelLeaseScriptVar, true)
  assert.equal(result.hasSessionRouterDemo, true)
  assert.equal(result.hasSessionRouterPartial, true)
  assert.equal(result.hasSessionRouterGridPartial, true)
  assert.equal(result.hasSessionRouterScriptVar, true)
  assert.equal(result.hasTreeSchedulerDemo, true)
  assert.equal(result.hasTreeSchedulerPartial, true)
  assert.equal(result.hasTreeSchedulerGridPartial, true)
  assert.equal(result.hasTreeSchedulerScriptVar, true)
  assert.equal(result.callbackFlowTextColor, 'rgb(23, 32, 51)')
  assert.equal(result.callbackEmptyTextColor, 'rgb(23, 32, 51)')
  assert.equal(result.hasModalDemo, true)
  assert.ok(result.modalFrameworkCount >= Math.min(4, expectedFrameworkCount),
    `modalFrameworkCount ${result.modalFrameworkCount} should be >= ${Math.min(4, expectedFrameworkCount)} (report has ${expectedFrameworkCount} frameworks)`)
  assert.equal(result.modalUsesClientOwnedDrag, true)
  assert.equal(result.pageHasModalLocalStorageKey, true)
  await page.locator('[data-event-api-counter-demo="event-handler-api-counter"] [data-api-counter-button]').click()
  await page.waitForFunction(() => document.querySelector('[data-event-api-counter-demo="event-handler-api-counter"] [data-api-counter-value]')?.textContent === '1')
  await page.locator('[data-operations-console-demo="runtime-control-plane"] [data-ops-promote]').click()
  await page.waitForFunction(() => document.querySelector('[data-operations-console-demo="runtime-control-plane"] [data-ops-stage-value]')?.textContent === 'mitigate')
  await page.locator('[data-operations-console-demo="runtime-control-plane"] [data-ops-slo]').click()
  await page.waitForFunction(() => document.querySelector('[data-operations-console-demo="runtime-control-plane"] [data-ops-slo-value]')?.textContent?.includes('12.00K'))
  await page.locator('[data-settlement-workbench-demo="caller-transform"] [data-settlement-server-authorize]').click()
  await page.waitForFunction(() => document.querySelector('[data-settlement-workbench-demo="caller-transform"] [data-settlement-status]')?.textContent === 'authorized')
  await page.locator('[data-settlement-workbench-demo="caller-transform"] [data-settlement-client-authorize]').click()
  await page.waitForFunction(() => document.querySelector('[data-settlement-workbench-demo="caller-transform"] [data-settlement-client-result]')?.textContent?.includes('client-caller'))
  await page.locator('[data-reverse-channel-demo="server-to-client"] [data-reverse-send]').click()
  await page.waitForFunction(() => document.querySelector('[data-reverse-channel-demo="server-to-client"] .stdui-grid')?.textContent?.includes('adapter-invoke'))
  await page.locator('[data-persistence-control-demo="multi-patch"] [data-persistence-rotate]').click()
  await page.waitForFunction(() => new URL(location.href).searchParams.get('persistTenant') === 'edge-team')
  await page.waitForFunction(() => new URL(location.href).searchParams.get('persistView') === 'budget')
  await page.waitForFunction(() => document.cookie.includes('persist_density=normal'))
  await page.waitForFunction(() => localStorage.getItem('persist.panel') === 'ledger')
  await page.waitForFunction(() => document.querySelector('[data-persistence-control-demo="multi-patch"] [data-persistence-density]')?.textContent === 'normal')
  await page.locator('[data-channel-lease-demo="logical-transport"] [data-channel-lease-topic]').click()
  await page.waitForFunction(() => new URL(location.href).searchParams.get('leaseTopic') === 'runtime.health')
  await page.locator('[data-channel-lease-demo="logical-transport"] [data-channel-lease-mode]').click()
  await page.waitForFunction(() => new URL(location.href).searchParams.get('leaseMode') === 'fastest')
  await page.waitForFunction(() => document.querySelector('[data-channel-lease-demo="logical-transport"] [data-channel-lease-mode-value]')?.textContent === 'fastest')
  await page.locator('[data-channel-lease-demo="logical-transport"] [data-channel-lease-record]').click()
  await page.waitForFunction(() => document.querySelector('[data-channel-lease-demo="logical-transport"]')?.textContent?.includes('adapter-open-requested'))
  await page.locator('[data-session-router-demo="same-session-dispatch"] [data-session-router-send-b]').click()
  await page.waitForFunction(() => document.querySelector('[data-session-router-demo="same-session-dispatch"] [data-session-router-pane-b]')?.textContent === '1')
  await page.locator('[data-session-router-demo="same-session-dispatch"] [data-session-router-send-a]').click()
  await page.waitForFunction(() => document.querySelector('[data-session-router-demo="same-session-dispatch"] [data-session-router-pane-a]')?.textContent === '1')
  await page.locator('[data-session-router-demo="same-session-dispatch"] [data-session-router-reject]').click()
  await page.waitForFunction(() => document.querySelector('[data-session-router-demo="same-session-dispatch"]')?.textContent?.includes('auto-reject'))
  await page.locator('[data-tree-scheduler-demo="tree-builder-store"] [data-tree-scheduler-batch]').click()
  await page.waitForFunction(() => document.querySelector('[data-tree-scheduler-demo="tree-builder-store"] [data-tree-scheduler-ticks]')?.textContent === '1')
  await page.waitForFunction(() => document.querySelector('[data-tree-scheduler-demo="tree-builder-store"]')?.textContent?.includes('batch-proxy-mutation'))
  await page.locator('[data-tree-scheduler-demo="tree-builder-store"] [data-tree-scheduler-append]').click()
  await page.waitForFunction(() => document.querySelector('[data-tree-scheduler-demo="tree-builder-store"] [data-tree-scheduler-count]')?.textContent === '37')
  await page.locator('[data-state-mode-demo="cdn-friendly-state"] [data-hash-state-button]').click()
  await page.waitForFunction(() => location.hash.includes('demoDensity=wide') && document.querySelector('[data-state-mode-demo="cdn-friendly-state"] [data-hash-state-value]')?.textContent === 'hash: wide')
  await page.locator('[data-state-mode-demo="cdn-friendly-state"] [data-common-state-button]').click()
  await page.waitForFunction(() => localStorage.getItem('demo.commonDensity') === 'compact')
  console.log(`advanced-demo-playwright ok ${url}`)
} finally {
  await browser.close()
  if (child) {
    try { process.kill(-child.pid!, 'SIGTERM') } catch { /* process group may already be gone */ }
  }
}
process.exit(0)
