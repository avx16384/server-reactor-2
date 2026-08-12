import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import WebSocket from 'ws'

import { BENCHMARK_REPORT_SCHEMA, BENCHMARK_REPORT_SCHEMA_VERSION } from './report-schema.js'
import { startBenchmarkReportServer } from './report-server.js'

const jsonPath = resolve(process.cwd(), 'results/core-benchmark-results.json')
const reportPageSource = readFileSync(resolve(process.cwd(), 'src/report-page.tsx'), 'utf8')
const server = await startBenchmarkReportServer({ jsonPath, host: '127.0.0.1', port: 0 })

try {
  assert.equal(/const\s+\w+_DEMO_CODE\s*=\s*`/.test(reportPageSource), false)
  assert.match(reportPageSource, /\.benchmark-codeblock\{[^}]*overflow:auto/)
  assert.match(reportPageSource, /\.benchmark-codeblock\{[^}]*max-height:min\(70vh,42rem\)/)
  assert.match(reportPageSource, /\.benchmark-codeblock \[data-highlight=server\]\{[^}]*min-width:max-content/)

  const navHandlerFor = (html: string, page: string) => {
    const pattern = new RegExp(`<button[^>]*data-report-page="${page}"[^>]*onclick="__rc\\(&#39;(h_\\d+)&#39;,null,&#39;\\/report\\/__content&#39;\\)"`)
    return html.match(pattern)?.[1]
  }

  const partialButtonHandlerFor = (html: string, label: string, partialPath: string) => {
    const escapedPath = partialPath.replace(/\//g, '\\/')
    const pattern = new RegExp(`<button[^>]*onclick="__rc\\(&#39;(h_\\d+)&#39;,null,&#39;${escapedPath}&#39;\\)"[^>]*>${label}<\\/button>`)
    return html.match(pattern)?.[1]
  }

  const partialStructuredButtonHandlerFor = (html: string, partialPath: string, bodyPattern: RegExp) => {
    const escapedPath = partialPath.replace(/\//g, '\\/')
    const pattern = new RegExp(`<button[^>]*onclick="__rc\\(&#39;(h_\\d+)&#39;,(?:null|\\(function\\(e\\)\\{try\\{return JSON\\.parse\\(e\\.getAttribute\\(&#39;data-sidecar-args&#39;\\)\\|\\|&#39;null&#39;\\)\\}catch\\(_\\)\\{return null\\}\\}\\)\\(this\\)),&#39;${escapedPath}&#39;\\)"[^>]*>([\\s\\S]*?)<\\/button>`, 'g')
    for (const match of html.matchAll(pattern)) {
      if (bodyPattern.test(match[2] || '')) return match[1]
    }
    return undefined
  }

  const partialStructuredButtonArgsFor = (html: string, partialPath: string, bodyPattern: RegExp) => {
    const escapedPath = partialPath.replace(/\//g, '\\/')
    const pattern = new RegExp(`<button[^>]*data-sidecar-args="([^"]+)"[^>]*onclick="__rc\\(&#39;h_\\d+&#39;,\\(function\\(e\\)\\{try\\{return JSON\\.parse\\(e\\.getAttribute\\(&#39;data-sidecar-args&#39;\\)\\|\\|&#39;null&#39;\\)\\}catch\\(_\\)\\{return null\\}\\}\\)\\(this\\),&#39;${escapedPath}&#39;\\)"[^>]*>([\\s\\S]*?)<\\/button>`, 'g')
    for (const match of html.matchAll(pattern)) {
      if (!bodyPattern.test(match[2] || '')) continue
      return JSON.parse((match[1] || '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'))
    }
    return null
  }

  const loadHtml = async (path: string, expectCharts = true) => {
    const page = await fetch(new URL(path, server.url))
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-type') ?? '', /text\/html/)
    const html = await page.text()
    assert.match(html, /server-reactor benchmark dashboard/)
    assert.match(html, /Server Reactor standard runtime/)
    assert.doesNotMatch(html, /command <code>/)
    assert.match(html, /data-report-nav="server-event-partial"/)
    assert.match(html, /data-partial="\/report\/__content"/)
    assert.match(html, /onclick="__rc\(&#39;h_\d+&#39;,null,&#39;\/report\/__content&#39;\)"/)
    assert.match(html, /function __rc/)
    assert.equal(/<a\b/.test(html), false)
    assert.equal(/<form\b/.test(html), false)
    assert.equal(/stduiEditCell/i.test(html), false)
    assert.equal(/stduiAddRow/i.test(html), false)
    assert.equal(/window\.location/i.test(html), false)
    assert.equal(/document\.createElement/i.test(html), false)
    assert.equal(/core-benchmark-report/i.test(html), false)
    if (expectCharts) {
      assert.match(html, /data-chart-engine="echarts-ssr"/)
      assert.match(html, /<svg\b/)
    }
    return html
  }

  const assertNoClientRenderer = (html: string, options: { allowClientFunctionScript?: boolean } = {}) => {
    if (!options.allowClientFunctionScript) assert.equal(/cf_\d+/i.test(html), false)
    assert.equal(/__serverCall/i.test(html), false)
    assert.equal(/window\.location/i.test(html), false)
    if (!options.allowClientFunctionScript) assert.equal(/document\.createElement/i.test(html), false)
  }

  const query = new URLSearchParams()
  const clickPartial = async (handlerId: string, expectedPartial = '/report/__content', options: { allowClientFunctionScript?: boolean, args?: any } = {}) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    const queryString = query.toString()
    if (queryString) headers['X-Reactor-Query'] = queryString
    const partial = await fetch(new URL(`/__rc/${handlerId}`, server.url), {
      method: 'POST',
      headers,
      body: JSON.stringify(options.args ?? null),
    })
    const partialJson = await partial.json() as any
    assert.equal(partial.status, 200, JSON.stringify(partialJson))
    assert.equal(partialJson.__partial, expectedPartial)
    if (partialJson.__query) {
      for (const [key, value] of Object.entries(partialJson.__query)) {
        if (value === null || value === undefined) query.delete(key)
        else query.set(key, String(value))
      }
    }
    assertNoClientRenderer(partialJson.__html, options)
    if (expectedPartial === '/report/__content') {
      assert.match(partialJson.__html, /data-report-nav="server-event-partial"/)
      assert.match(partialJson.__html, /onclick="__rc\(&#39;h_\d+&#39;,null,&#39;\/report\/__content&#39;\)"/)
    }
    return partialJson
  }

  const wsClickPartial = async (handlerId: string, expectedPartial = '/report/__content') => {
    const socket = new WebSocket(server.url.replace(/^http/, 'ws') + '__reactor_ws')
    await new Promise<void>((resolveOpen, rejectOpen) => {
      socket.once('open', () => resolveOpen())
      socket.once('error', rejectOpen)
    })
    const queryPayload: Record<string, string> = {}
    query.forEach((value, key) => { queryPayload[key] = value })
    const response = await new Promise<any>((resolveMessage, rejectMessage) => {
      const timer = setTimeout(() => rejectMessage(new Error('ws sidecar timeout')), 3000)
      socket.once('message', data => {
        clearTimeout(timer)
        resolveMessage(JSON.parse(String(data)))
      })
      socket.once('error', err => {
        clearTimeout(timer)
        rejectMessage(err)
      })
      socket.send(JSON.stringify({
        type: 'request',
        requestId: `smoke-${handlerId}`,
        method: 'POST',
        path: `/__rc/${handlerId}`,
        query: queryPayload,
        headers: {
          'Content-Type': 'application/json',
          'X-Reactor-Partial': expectedPartial,
          'X-Reactor-Route': '/',
          'X-Reactor-Query': query.toString(),
        },
        body: null,
      }))
    }).finally(() => socket.close())
    assert.equal(response.status, 200)
    const payload = typeof response.body === 'string' ? JSON.parse(response.body) : response.body
    assert.equal(payload.__partial, expectedPartial)
    assertNoClientRenderer(payload.__html)
    assert.equal(/<html\b/.test(payload.__html), false)
    return payload
  }

  const html = await loadHtml('/')
  assert.match(html, /Pure API Page/)
  assert.match(html, /Pure API/)
  assert.match(html, /Runtime \/ Framework Coverage/)
  assert.match(html, /Average req\/s by runtime\/framework/)
  assert.match(html, /Comparison Contract/)
  assert.match(html, /Performance Interpretation/)
  assert.match(html, /Fastify rows are high because the API path is mostly lightweight routing/)
  assert.match(html, /JSON API routes compare normal API handlers/)
  assert.equal(/Benchmark Overview/.test(html), false)
  assert.equal(/data-report-page="overview"/.test(html), false)

  const queryHtml = await loadHtml('/?page=html-template')
  assert.match(queryHtml, /Complex HTML Template Page/)
  assert.match(queryHtml, /<button type="button" class="active" data-report-page="html-template"/)
  assert.equal(/Benchmark Overview/.test(queryHtml), false)
  assert.equal(/<h2>api<\/h2>/.test(queryHtml), false)

  const routedQueryHtml = await loadHtml('/api?page=html-template')
  assert.match(routedQueryHtml, /Complex HTML Template Page/)
  assert.match(routedQueryHtml, /<button type="button" class="active" data-report-page="html-template"/)
  assert.equal(/Pure API Page/.test(routedQueryHtml), false)

  const apiHtml = await loadHtml('/api')
  assert.match(apiHtml, /Pure API Page/)
  assert.match(apiHtml, /Native Runtime Context/)
  assert.match(apiHtml, /server-reactor-native-napi/)
  assert.match(apiHtml, /ops\/s/)
  assert.match(apiHtml, /<h2>api<\/h2>/)
  assert.match(apiHtml, /Comparison Contract/)
  assert.match(apiHtml, /JSON API routes compare normal API handlers/)
  assert.equal(/Ping and tiny fixed-response requests are isolated/.test(apiHtml), false)
  assert.equal(/<h2>template-html<\/h2>/.test(apiHtml), false)
  assert.equal(/<h2>api-micro<\/h2>/.test(apiHtml), false)
  assert.match(apiHtml, /<button type="button" class="detail-link" onclick="__rc\(&#39;h_\d+&#39;,null,&#39;\/report\/__content&#39;\)">open<\/button>/)
  assert.equal(/href="\/detail\//.test(apiHtml), false)
  const detailPath = `/detail/${encodeURIComponent('express::api::users-list')}`
  let currentReportHtml = apiHtml

  const htmlTemplateHandlerId = navHandlerFor(currentReportHtml, 'html-template')
  assert.ok(htmlTemplateHandlerId)
  const htmlTemplatePartialJson = await clickPartial(htmlTemplateHandlerId)
  currentReportHtml = htmlTemplatePartialJson.__html
  assert.deepEqual(htmlTemplatePartialJson.__query, { page: 'html-template' })
  assert.equal(query.get('page'), 'html-template')
  assert.match(htmlTemplatePartialJson.__html, /Complex HTML Template Page/)
  assert.match(htmlTemplatePartialJson.__html, /Native Runtime Context/)
  assert.match(htmlTemplatePartialJson.__html, /server-reactor-native-napi/)
  assert.match(htmlTemplatePartialJson.__html, /Comparison Contract/)
  assert.match(htmlTemplatePartialJson.__html, /Performance Interpretation/)
  assert.match(htmlTemplatePartialJson.__html, /not raw string concatenation handlers/)
  assert.match(htmlTemplatePartialJson.__html, /<h2>template-html<\/h2>/)
  assert.match(htmlTemplatePartialJson.__html, /data-report-page="html-template" onclick="__rc\(&#39;h_\d+&#39;,null,&#39;\/report\/__content&#39;\)">HTML Template/)

  const reactorFeatureHandlerId = navHandlerFor(currentReportHtml, 'reactor-feature')
  assert.ok(reactorFeatureHandlerId)
  const reactorFeaturePartialJson = await clickPartial(reactorFeatureHandlerId)
  currentReportHtml = reactorFeaturePartialJson.__html
  assert.deepEqual(reactorFeaturePartialJson.__query, { page: 'reactor-feature' })
  assert.equal(query.get('page'), 'reactor-feature')
  assert.match(reactorFeaturePartialJson.__html, /Reactor Feature Page/)
  assert.match(reactorFeaturePartialJson.__html, /Reactor-only feature probes cover the full writer runtime/)
  assert.match(reactorFeaturePartialJson.__html, /Core feature demo runs in cached and direct mode/)
  assert.match(reactorFeaturePartialJson.__html, /server-reactor-only capability probe/)

  const runtimeCompareHandlerId = navHandlerFor(currentReportHtml, 'runtime-compare')
  assert.ok(runtimeCompareHandlerId)
  const runtimeComparePartialJson = await clickPartial(runtimeCompareHandlerId)
  currentReportHtml = runtimeComparePartialJson.__html
  assert.deepEqual(runtimeComparePartialJson.__query, { page: 'runtime-compare' })
  assert.equal(query.get('page'), 'runtime-compare')
  assert.match(runtimeComparePartialJson.__html, /Runtime Comparison Page/)
  assert.match(runtimeComparePartialJson.__html, /standard runtime, custom\/direct runtime, plugin-generated runtime/)
  assert.match(runtimeComparePartialJson.__html, /API, complex API, mutation, normal page\/template, DataGrid/)
  assert.match(runtimeComparePartialJson.__html, /All runtime tracks use the same <code>WriterNode<\/code> model/)
  assert.match(runtimeComparePartialJson.__html, /Newest Runtime Track Status/)
  assert.match(runtimeComparePartialJson.__html, /one newest Server Reactor demo model/)
  assert.match(runtimeComparePartialJson.__html, /reactor-libreactor-sm/)
  assert.match(runtimeComparePartialJson.__html, /server-reactor-native-napi/)
  assert.match(runtimeComparePartialJson.__html, /Fastify/)
  assert.match(runtimeComparePartialJson.__html, /host adapters, bundle wrappers, or smoke harnesses/)
  assert.match(runtimeComparePartialJson.__html, /Same Route Coverage/)
  assert.match(runtimeComparePartialJson.__html, /zero missing count/)
  assert.match(runtimeComparePartialJson.__html, /Runtime Row Health/)
  assert.match(runtimeComparePartialJson.__html, /Duplicate route\/runtime rows/)
  assert.match(runtimeComparePartialJson.__html, /Rows with errors, timeouts, or non-2xx/)
  assert.match(runtimeComparePartialJson.__html, /Runtime Effective CPU \/ Threads/)
  assert.match(runtimeComparePartialJson.__html, /Effective CPU cores/)
  assert.match(runtimeComparePartialJson.__html, /Real CPU %/)
  assert.match(runtimeComparePartialJson.__html, /req\/s\/core/)
  assert.match(runtimeComparePartialJson.__html, /req\/s\/MB/)
  assert.match(runtimeComparePartialJson.__html, /Same Route Runtime Comparison/)
  assert.match(runtimeComparePartialJson.__html, /Native Primitive Measurements/)
  assert.match(runtimeComparePartialJson.__html, /HTTP Scenario Placement/)
  assert.match(runtimeComparePartialJson.__html, /Measured HTTP Runtime Matrix/)
  assert.match(runtimeComparePartialJson.__html, /CPU \/ Threads \/ Memory/)
  assert.match(runtimeComparePartialJson.__html, /All Measured Runtime Rows/)
  assert.match(runtimeComparePartialJson.__html, /Complex API \/ state/)
  assert.match(runtimeComparePartialJson.__html, /DataGrid mutation/)
  assert.match(runtimeComparePartialJson.__html, /Normal HTML page/)

  const nativeRuntimeHtml = await loadHtml('/native-runtime', false)
  assert.match(nativeRuntimeHtml, /Native Runtime Building-Block Page/)
  assert.match(nativeRuntimeHtml, /Native Runtime Scope/)
  assert.match(nativeRuntimeHtml, /server-reactor-native Benchmark Rows|No native benchmark rows/)

  const nativeRuntimeHandlerId = navHandlerFor(currentReportHtml, 'native-runtime')
  assert.ok(nativeRuntimeHandlerId)
  const nativeRuntimePartialJson = await clickPartial(nativeRuntimeHandlerId)
  currentReportHtml = nativeRuntimePartialJson.__html
  assert.deepEqual(nativeRuntimePartialJson.__query, { page: 'native-runtime' })
  assert.equal(query.get('page'), 'native-runtime')
  assert.match(nativeRuntimePartialJson.__html, /Native Runtime Building-Block Page/)
  assert.match(nativeRuntimePartialJson.__html, /All runtime tracks support the same <code>WriterNode<\/code> model/)
  assert.match(nativeRuntimePartialJson.__html, /standard runtime can extend custom writer nodes\/tags/)
  assert.equal(/Native \/ row/.test(nativeRuntimePartialJson.__html), false)

  const reportPopstateOverviewRes = await fetch(new URL('/report/__content', server.url), {
    headers: { 'X-Reactor-Partial': '/report/__content', 'X-Reactor-Route': '/' },
  })
  assert.equal(reportPopstateOverviewRes.status, 200)
  const reportPopstateOverviewHtml = await reportPopstateOverviewRes.text()
  assert.match(reportPopstateOverviewHtml, /Pure API Page/)
  assert.match(reportPopstateOverviewHtml, /Comparison Contract/)
  assert.equal(/data-animation-demo="server-event-patch"/.test(reportPopstateOverviewHtml), false)
  assert.equal(/Benchmark Overview/.test(reportPopstateOverviewHtml), false)

  const reportPopstateApiRes = await fetch(new URL('/report/__content', server.url), {
    headers: { 'X-Reactor-Partial': '/report/__content', 'X-Reactor-Route': '/api' },
  })
  assert.equal(reportPopstateApiRes.status, 200)
  const reportPopstateApiHtml = await reportPopstateApiRes.text()
  assert.match(reportPopstateApiHtml, /Pure API Page/)
  assert.match(reportPopstateApiHtml, /data-report-page="api" onclick="__rc\(&#39;h_\d+&#39;,null,&#39;\/report\/__content&#39;\)">API/)
  assert.equal(/Benchmark Overview/.test(reportPopstateApiHtml), false)

  const detailRes = await fetch(new URL(detailPath, server.url))
  assert.equal(detailRes.status, 200)
  const detailHtml = await detailRes.text()
  assert.match(detailHtml, /Benchmark Result Detail/)
  assert.match(detailHtml, /stdui-grid/)
  assert.match(detailHtml, /stdui-code/)
  assert.match(detailHtml, /benchmark-codeblock/)
  assert.match(detailHtml, /Key Code Index/)
  assert.match(detailHtml, /snippet_sort/)
  assert.match(detailHtml, /data-highlight="server"/)
  assert.match(detailHtml, /class="tok-(key|tag|str|num|template|call|op)"/)
  assert.match(detailHtml, /detail-source/)
  assert.equal(/data-report-nav="server-links"/.test(detailHtml), false)
  assert.equal(/class="back-link"/.test(detailHtml), false)
  assert.equal(/<a\b/.test(detailHtml), false)
  assert.equal(/function __rc/.test(detailHtml), false)

  const fastifyViewDetailRes = await fetch(new URL(`/detail/${encodeURIComponent('fastify-mvc::template-html::html-user-list')}`, server.url))
  assert.equal(fastifyViewDetailRes.status, 200)
  const fastifyViewDetailHtml = await fastifyViewDetailRes.text()
  assertNoClientRenderer(fastifyViewDetailHtml)
  assert.equal(/function __rc/.test(fastifyViewDetailHtml), false)
  assert.match(fastifyViewDetailHtml, /fastify-controller-view \(EJS\)/)
  assert.match(fastifyViewDetailHtml, /Uses @fastify\/view with EJS templates/)
  assert.match(fastifyViewDetailHtml, /templates\/users\.ejs/)
  assert.match(fastifyViewDetailHtml, /src\/servers\/fastify-mvc\.ts/)

  const datagridDetailRes = await fetch(new URL(`/detail/${encodeURIComponent('reactor-custom-noplugin::datagrid-mutation::html-datagrid-change-cell')}`, server.url))
  assert.equal(datagridDetailRes.status, 200)
  const datagridDetailHtml = await datagridDetailRes.text()
  assertNoClientRenderer(datagridDetailHtml)
  assert.match(datagridDetailHtml, /stdui-grid/)
  assert.match(datagridDetailHtml, /stdui-code/)
  assert.match(datagridDetailHtml, /src\/components\/datagrid\.tsx:\d+-\d+/)
  assert.match(datagridDetailHtml, /tok-key">export/)
  assert.match(datagridDetailHtml, /tok-key">function/)
  assert.match(datagridDetailHtml, /DataGridPage|DirectDataGridPage/)
  assert.match(datagridDetailHtml, /applyDataGridMutationFromRequest/)
  assert.match(datagridDetailHtml, /changeCell/)
  assert.match(datagridDetailHtml, /updated DataGrid UI/)
  assert.equal(/createReactorCenter, useRequest, useState/.test(datagridDetailHtml), false)

  const htmlTemplateHtml = await loadHtml('/html-template')
  assert.match(htmlTemplateHtml, /Complex HTML Template Page/)
  assert.match(htmlTemplateHtml, /not raw string concatenation handlers/)
  assert.match(htmlTemplateHtml, /<h2>template-html<\/h2>/)
  assert.match(htmlTemplateHtml, /<h2>template-dashboard<\/h2>/)
  assert.equal(/<h2>api-state<\/h2>/.test(htmlTemplateHtml), false)

  const complexApiHtml = await loadHtml('/complex-api')
  assert.match(complexApiHtml, /Complex \/ High Frequency Endpoint Page/)
  assert.match(complexApiHtml, /<h2>api-state<\/h2>/)
  assert.match(complexApiHtml, /<h2>api-complex-endpoint<\/h2>/)
  assert.equal(/<h2>template-dashboard<\/h2>/.test(complexApiHtml), false)

  const microHtml = await loadHtml('/micro')
  assert.match(microHtml, /Micro Overhead Page/)
  assert.match(microHtml, /<h2>api-micro<\/h2>/)

  const reactorFeatureHtml = await loadHtml('/reactor-feature')
  assert.match(reactorFeatureHtml, /Reactor Feature Page/)
  assert.match(reactorFeatureHtml, /<h2>reactor-feature<\/h2>/)
  assert.match(reactorFeatureHtml, /server-reactor-only capability probe/)

  const implementationHtml = await loadHtml('/implementation', false)
  assert.match(implementationHtml, /Implementation \/ Maintainability Page/)
  assert.match(implementationHtml, /Comparable Implementation Code/)
  assert.match(implementationHtml, /App implementation footprint/)
  assert.match(implementationHtml, /Plugin\/generated support/)
  assert.match(implementationHtml, /With-plugin rows keep plugin\/generated support in a separate column/)
  assert.match(implementationHtml, /impl_sort/)

  const contractsHtml = await loadHtml('/contracts', false)
  assert.match(contractsHtml, /Response Contract Page/)
  assert.match(contractsHtml, /Response Contract Checks/)
  assert.match(contractsHtml, /data-partial="\/report\/contracts\/matrix"/)
  assert.match(contractsHtml, /Category/)
  assert.match(contractsHtml, /data-sidecar-args="\{&quot;patch&quot;:\{&quot;contracts_/)
  assert.match(contractsHtml, /onclick="__rc\(&#39;h_\d+&#39;,\(function\(e\)\{try\{return JSON\.parse\(e\.getAttribute\(&#39;data-sidecar-args&#39;\)\|\|&#39;null&#39;\)\}catch\(_\)\{return null\}\}\)\(this\),&#39;\/report\/contracts\/matrix&#39;\)"/)
  assert.equal(/href="\?contracts_/.test(contractsHtml), false)
  assert.equal(/method="get"/.test(contractsHtml), false)

  for (const key of [...query.keys()]) query.delete(key)
  query.set('page', 'contracts')
  const contractSortHandlerId = partialStructuredButtonHandlerFor(contractsHtml, '/report/contracts/matrix', /Category/)
  assert.ok(contractSortHandlerId)
  const contractSortArgs = partialStructuredButtonArgsFor(contractsHtml, '/report/contracts/matrix', /Category/)
  assert.ok(contractSortArgs)
  const contractGridPartialJson = await clickPartial(contractSortHandlerId, '/report/contracts/matrix', { args: contractSortArgs })
  assert.deepEqual(contractGridPartialJson.__query, {
    contracts_sort: 'category',
    contracts_dir: 'asc',
    contracts_page: '1',
  })
  assert.equal(query.get('page'), 'contracts')
  assert.equal(query.get('contracts_sort'), 'category')
  assert.match(contractGridPartialJson.__html, /Response Contract Matrix/)
  assert.match(contractGridPartialJson.__html, /contracts_cols/)
  assert.match(contractGridPartialJson.__html, /contracts_q/)
  assert.match(contractGridPartialJson.__html, /stdui-grid-column-options/)
  assert.match(contractGridPartialJson.__html, /stdui-grid-summary-row/)
  assert.match(contractGridPartialJson.__html, /contracts_activeCell/)
  assert.match(contractGridPartialJson.__html, /contracts_expanded/)
  assert.equal(/data-report-nav="server-event-partial"/.test(contractGridPartialJson.__html), false)
  assert.equal(/<html/i.test(contractGridPartialJson.__html), false)
  assert.equal(/href="\?contracts_/.test(contractGridPartialJson.__html), false)
  assert.equal(/method="get"/.test(contractGridPartialJson.__html), false)

  const data = await fetch(new URL('/data', server.url))
  assert.equal(data.status, 200)
  assert.match(data.headers.get('content-type') ?? '', /application\/json/)
  const json = await data.json() as any
  assert.equal(json.benchmark, 'server-reactor-benchmark')
  assert.ok(Array.isArray(json.results))

  for (const alias of ['/benchmark.json', '/core-benchmark-results.json']) {
    const res = await fetch(new URL(alias, server.url))
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type') ?? '', /application\/json/)
  }

  const callbackApiRes = await fetch(new URL('/api/callback-transfer', server.url))
  assert.equal(callbackApiRes.status, 200)
  assert.match(callbackApiRes.headers.get('content-type') ?? '', /application\/json/)
  const callbackApi = await callbackApiRes.json() as any
  assert.equal(callbackApi.demo, 'cross-network-callback-transfer')
  assert.equal(callbackApi.state.hook, 'useValue')
  assert.equal(callbackApi.state.receivedCallbacks, 0)
  assert.equal(callbackApi.callback.method, 'POST')
  assert.equal(callbackApi.callback.channel, 'ws-fallback')
  assert.match(callbackApi.callback.url, /\/__rc\/h_\d+$/)
  const callbackPostRes = await fetch(callbackApi.callback.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event: 'payment.authorized', txId: 'tx_smoke' }),
  })
  assert.equal(callbackPostRes.status, 200)
  const callbackPost = await callbackPostRes.json() as any
  assert.equal(callbackPost.ok, true)
  const callbackApiAfterRes = await fetch(new URL('/api/callback-transfer', server.url))
  assert.equal(callbackApiAfterRes.status, 200)
  const callbackApiAfter = await callbackApiAfterRes.json() as any
  assert.equal(callbackApiAfter.state.receivedCallbacks, 1)

  const missing = await fetch(new URL('/missing', server.url))
  assert.equal(missing.status, 404)
  assert.match(missing.headers.get('content-type') ?? '', /text\/plain/)

  const allRuntimeJsonPath = resolve(process.cwd(), 'results/all-runtime-benchmark-results.json')
  if (existsSync(allRuntimeJsonPath)) {
    const allRuntimeServer = await startBenchmarkReportServer({ jsonPath: allRuntimeJsonPath, host: '127.0.0.1', port: 0 })
    try {
      const runtimeRes = await fetch(new URL('/runtime-compare', allRuntimeServer.url))
      assert.equal(runtimeRes.status, 200)
      const runtimeHtml = await runtimeRes.text()
      assert.match(runtimeHtml, /Runtime Comparison Page/)
      assert.match(runtimeHtml, /Report Schema/)
      assert.match(runtimeHtml, new RegExp(`schemaVersion<\\/td><td>${BENCHMARK_REPORT_SCHEMA_VERSION}<\\/td>`))
      assert.match(runtimeHtml, /schema\.name<\/td><td><code>server-reactor-benchmark-report<\/code><\/td>/)
      assert.match(runtimeHtml, /schema\.parityCommand<\/td><td><code>pnpm run test:reactor-all-runtimes<\/code><\/td>/)
      assert.match(runtimeHtml, /schema\.packageParityCommand<\/td><td><code>pnpm --filter server-reactor-benchmark test:all-runtimes<\/code><\/td>/)
      assert.match(runtimeHtml, /summaries\.runtimeCoverage/)
      assert.match(runtimeHtml, /summaries\.runtimeRowHealth/)
      assert.match(runtimeHtml, /schema\.parityCommand/)
      assert.match(runtimeHtml, /schema\.packageParityCommand/)
      assert.match(runtimeHtml, /Same-route coverage rows with expected, measured, missing/)
      assert.match(runtimeHtml, /Benchmark row-health summary listing duplicate route\/runtime rows/)
      assert.match(runtimeHtml, /Newest Runtime Track Status/)
      assert.match(runtimeHtml, /pnpm run test:reactor-all-runtimes/)
      assert.match(runtimeHtml, /pnpm --filter server-reactor-benchmark test:all-runtimes/)
      assert.match(runtimeHtml, /Same Route Coverage/)
      assert.match(runtimeHtml, /Runtime Row Health/)
      assert.match(runtimeHtml, /31\/31 expected same-route rows and zero missing rows/)
      assert.match(runtimeHtml, /Node-only reactor-feature probes stay outside its expected matrix/)
      assert.doesNotMatch(runtimeHtml, /Remaining missing cells/)
      assert.match(runtimeHtml, /Duplicate route\/runtime rows<\/td><td>0<\/td><td><span class="pill">ok<\/span>/)
      assert.match(runtimeHtml, /Rows with errors, timeouts, or non-2xx<\/td><td>0<\/td><td><span class="pill">ok<\/span>/)
      assert.match(runtimeHtml, /Runtime Effective CPU \/ Threads/)
      assert.match(runtimeHtml, /CPU percent \/ 100/)
      assert.match(runtimeHtml, /Effective CPU cores/)
      assert.match(runtimeHtml, /Real CPU %/)
      assert.doesNotMatch(runtimeHtml, /CPU Effect \/ Memory Effect/)
      assert.doesNotMatch(runtimeHtml, /Memory effect is average HTTP/)
      assert.match(runtimeHtml, /HTTP ratio<\/th><th>CPU effect<\/th><th>Memory effect<\/th><th>CPU cores/)
      assert.match(runtimeHtml, /exact row throughput/)
      assert.match(runtimeHtml, /req\/s\/core/)
      assert.match(runtimeHtml, /req\/s\/MB/)
      assert.match(runtimeHtml, /Same Route Runtime Comparison/)
      assert.match(runtimeHtml, /Native Primitive Measurements/)
      assert.match(runtimeHtml, /HTTP Scenario Placement/)
      assert.match(runtimeHtml, /CPU \/ Threads \/ Memory/)
      assert.match(runtimeHtml, /RSS memory by runtime process/)
      assert.match(runtimeHtml, /CPU percent by runtime process/)
      assert.match(runtimeHtml, /Thread count by runtime process/)
      assert.match(runtimeHtml, /Node standard\/cache\/custom rows marked <code>process<\/code>/)
      assert.match(runtimeHtml, /reactor-libreactor-sm/)
      assert.match(runtimeHtml, /This benchmark website is written and rendered by the Server Reactor standard runtime/)
      assert.doesNotMatch(runtimeHtml, /command <code>/)
      assert.match(runtimeHtml, /server-reactor-native-napi/)
      assert.match(runtimeHtml, /mixed-59-routes/)
      assert.match(runtimeHtml, /Fastify/)
      const nativePrimitiveIndex = runtimeHtml.indexOf('Native Primitive Measurements')
      const httpPlacementIndex = runtimeHtml.indexOf('HTTP Scenario Placement')
      assert.ok(nativePrimitiveIndex > -1, 'runtime compare has native primitive section')
      assert.ok(httpPlacementIndex > nativePrimitiveIndex, 'runtime compare keeps native primitives before HTTP placement')
      assert.match(runtimeHtml.slice(nativePrimitiveIndex, httpPlacementIndex), /server-reactor-native-napi/)
      assert.match(runtimeHtml.slice(nativePrimitiveIndex, httpPlacementIndex), /ops\/s/)
      assert.match(runtimeHtml.slice(httpPlacementIndex), /server-reactor-native-napi/)
      assert.match(runtimeHtml.slice(httpPlacementIndex), /native primitive row/)

      const nativeRes = await fetch(new URL('/native-runtime', allRuntimeServer.url))
      assert.equal(nativeRes.status, 200)
      const nativeHtml = await nativeRes.text()
      assert.match(nativeHtml, /Native Runtime Building-Block Page/)
      assert.match(nativeHtml, /server-reactor-native Benchmark Rows/)
      assert.match(nativeHtml, /Simple template fast path/)
      assert.match(nativeHtml, /SharedState set\+get/)
      assert.match(nativeHtml, /ops\/s/)
      assert.doesNotMatch(nativeHtml, /req\/s/)

      const allRuntimeDataRes = await fetch(new URL('/data', allRuntimeServer.url))
      assert.equal(allRuntimeDataRes.status, 200)
      const allRuntimeData = await allRuntimeDataRes.json() as any
      assert.ok((allRuntimeData.frameworks || []).some((row: any) => row.name === 'spidermonkey'))
      assert.ok((allRuntimeData.results || []).some((row: any) => row.framework === 'spidermonkey'))
      assert.ok((allRuntimeData.results || []).some((row: any) => row.framework === 'spidermonkey' && row.category === 'mixed' && row.route === 'mixed-59-routes'))
      assert.equal((allRuntimeData.results || []).some((row: any) => row.framework === 'server-reactor-native-napi'), false, 'native primitive rows stay outside HTTP result rows')
      assert.equal((allRuntimeData.results || []).every((row: any) => typeof row.requestsPerSec === 'number'), true, 'HTTP result rows use req/s throughput')
      assert.equal(allRuntimeData.schemaVersion, BENCHMARK_REPORT_SCHEMA_VERSION)
      assert.deepEqual(allRuntimeData.schema, BENCHMARK_REPORT_SCHEMA)
      assert.ok((allRuntimeData.summaries?.runtimeCoverage || []).some((row: any) => row.framework === 'spidermonkey' && row.missing === 0 && row.coverage === 1), 'data endpoint exposes libreactor-sm same-route coverage')
      assert.deepEqual(allRuntimeData.summaries?.runtimeRowHealth, { duplicateRouteRows: [], unhealthyRows: [] })
      assert.deepEqual((allRuntimeData.nativeBenchmarks || []).map((section: any) => section.title), ['Template Rendering', 'Escaping', 'Route Registry', 'Shared State'])
      assert.equal((allRuntimeData.nativeBenchmarks || []).every((section: any) => (section.rows || []).every((row: any) => row.unit === 'ops/s')), true, 'native primitive rows use ops/s units')
      assert.ok((allRuntimeData.nativeBenchmarks || []).length > 0)
    } finally {
      await allRuntimeServer.close()
    }
  }

  console.log(`report-server-smoke ok ${server.url}`)
} finally {
  await server.close()
}
