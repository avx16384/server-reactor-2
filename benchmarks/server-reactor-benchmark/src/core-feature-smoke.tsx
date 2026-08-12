import assert from 'node:assert/strict'

import {
  createReactorCenter,
  executeWriterAsync,
  type ReactorCenter,
  type WriterContext,
  type WriterNode,
} from 'server-reactor'
import { Router, Route } from 'server-reactor-stdlib'
import { handleRequest } from 'server-reactor-stdlib/http-adapter'

import {
  CORE_FEATURE_BINARY_PAYLOAD,
  CoreFeatureDownloadDemo,
  CoreFeatureHtmlTemplateDemo,
  CoreFeatureJsonObjectDemo,
  CoreFeatureMultipartDemo,
} from './components/core-feature-demo.js'

type Mode = 'cached' | 'direct'

function CoreFeatureRoutes(): WriterNode {
  return (
    <Router>
      <Route path="/html/core-feature-demo" exact><CoreFeatureHtmlTemplateDemo /></Route>
      <Route path="/api/core-feature-jsonobj" exact><CoreFeatureJsonObjectDemo /></Route>
      <Route path="/api/core-feature-multipart" exact><CoreFeatureMultipartDemo /></Route>
      <Route path="/download/core-feature-binary" exact><CoreFeatureDownloadDemo /></Route>
    </Router>
  )
}

function makeRequest(url: string, init: { method?: string; body?: any; headers?: Record<string, string> } = {}) {
  const [path, queryStr] = url.split('?')
  const query: Record<string, string> = {}
  if (queryStr) {
    for (const pair of queryStr.split('&')) {
      const [key, value] = pair.split('=')
      query[decodeURIComponent(key)] = decodeURIComponent(value || '')
    }
  }
  return {
    method: init.method || 'GET',
    url,
    path,
    query,
    params: {},
    headers: init.headers || {},
    body: init.body,
  }
}

async function render(center: ReactorCenter, url: string, init: { method?: string; body?: any; headers?: Record<string, string> } = {}) {
  const request = makeRequest(url, init)
  const event = {
    type: 'request:http' as const,
    timestamp: Date.now(),
    source: 'core-feature-smoke',
    data: request,
  }
  const writers = await center.dispatch(event)
  const writer = writers.find(Boolean)
  assert.ok(writer, `no writer for ${url}`)

  const writerCtx: WriterContext = {
    request,
    response: { ...((writer as any)._response || {}), headers: { ...((writer as any)._response?.headers || {}) } },
  }
  const execResult = executeWriterAsync(writer, writerCtx)
  const result = execResult instanceof Promise ? await execResult : execResult
  return { result, response: writerCtx.response }
}

async function callServerFunction(center: ReactorCenter, body: any) {
  const request = {
    method: 'POST',
    url: '/__rc/sfn_0',
    path: '/__rc/sfn_0',
    query: {},
    params: {},
    headers: { 'content-type': 'application/json' },
    body,
  }
  const event = {
    type: 'request:http' as const,
    timestamp: Date.now(),
    source: 'core-feature-smoke',
    data: request,
  }
  let capturedStatus = 0
  let capturedHeaders: Record<string, string> = {}
  let capturedBody = ''
  const handled = await handleRequest(center, event, request, (status, headers, responseBody) => {
    capturedStatus = status
    capturedHeaders = headers
    capturedBody = responseBody
  })
  assert.equal(handled, true)
  return { status: capturedStatus, headers: capturedHeaders, body: capturedBody }
}

async function assertMode(mode: Mode) {
  const center = createReactorCenter(`core-feature-smoke-${mode}`)
  center.register(['request:http'], CoreFeatureRoutes, mode === 'direct' ? { mode: 'direct' } : undefined)

  const html = await render(center, '/html/core-feature-demo?view=full')
  assert.equal(html.response?.contentType, 'text/html; charset=utf-8')
  assert.equal(html.response?.headers?.['X-Core-Feature'], 'html-template-css')
  assert.match(html.result.html, /Core Feature Demo/)
  assert.match(html.result.html, /HTML Template Flow/)
  assert.match(html.result.html, /custom-frame/)
  assert.match(html.result.html, /child inherited scope/)
  assert.match(html.result.html, /nested child scope id:/)
  assert.match(html.result.html, /\.c\d+-panel/)
  assert.match(html.result.html, /Data Hooks And Providers/)
  assert.match(html.result.html, /useRedis/)
  assert.match(html.result.html, /useRedisCollection/)
  assert.match(html.result.html, /useQuery/)
  assert.match(html.result.html, /useSqliteTable/)
  assert.match(html.result.html, /useQueryValue dataFilter/)

  const serverFn = await callServerFunction(center, { smoke: mode })
  assert.equal(serverFn.status, 200)
  assert.match(serverFn.headers['Content-Type'] || serverFn.headers['content-type'] || '', /application\/json/)
  const serverFnBody = JSON.parse(serverFn.body)
  assert.equal(serverFnBody.__result.ok, true)
  assert.equal(serverFnBody.__result.feature, 'useServerEventHandler')
  assert.deepEqual(serverFnBody.__result.received, { smoke: mode })

  const json = await render(center, '/api/core-feature-jsonobj?scope=multi&format=jsonobj')
  assert.equal(json.response?.contentType, 'application/json')
  assert.equal(json.response?.headers?.['X-Core-Feature'], 'jsonobj')
  const parsed = JSON.parse(json.result.html)
  assert.equal(parsed.ok, true)
  assert.equal(parsed.feature, 'jsonobj')
  assert.equal(parsed.asyncComponent, 'resolved')
  assert.deepEqual(parsed.queryKeys, ['scope', 'format'])
  assert.equal(parsed.template.pluginPremergeTarget, 'customWriter')
  assert.equal(parsed.features.length, 7)

  const multipart = await render(center, '/api/core-feature-multipart', {
    method: 'POST',
    headers: { 'content-type': 'multipart/form-data; boundary=reactor-smoke' },
    body: {
      _multipartFields: {
        title: { fieldname: 'title', value: `report-${mode}`, isFile: false },
        upload: { fieldname: 'upload', filename: 'report.txt', mimetype: 'text/plain', data: Buffer.from('ok'), isFile: true },
      },
    },
  })
  assert.equal(multipart.response?.contentType, 'application/json')
  assert.equal(multipart.response?.headers?.['X-Core-Feature'], 'multipart-hook')
  const multipartBody = JSON.parse(multipart.result.html)
  assert.equal(multipartBody.ok, true)
  assert.equal(multipartBody.feature, 'useMultipart')
  assert.deepEqual(multipartBody.values, { title: `report-${mode}` })
  assert.equal(multipartBody.fieldCount, 2)
  assert.equal(multipartBody.fileCount, 1)
  assert.deepEqual(multipartBody.files[0], { fieldname: 'upload', filename: 'report.txt', mimetype: 'text/plain' })

  const binary = await render(center, '/download/core-feature-binary')
  assert.equal(binary.response?.contentType, 'application/octet-stream')
  assert.equal(binary.response?.headers?.['X-Core-Feature'], 'download-binary-stream')
  assert.match(binary.response?.headers?.['Content-Disposition'] || '', /server-reactor-core-demo\.bin/)
  assert.equal(binary.result.html, CORE_FEATURE_BINARY_PAYLOAD)

  center.shutdown()
}

await assertMode('cached')
await assertMode('direct')

console.log('core-feature-smoke ok')
