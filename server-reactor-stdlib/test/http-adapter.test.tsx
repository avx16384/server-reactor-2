/**
 * server-reactor-stdlib/test/http-adapter.test.ts
 *
 * Tests for the HTTP adapter abstraction layer.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import http from 'http'
import {
  createHttpServer,
  parseUrl,
  extractParams,
  buildRequestEvent,
  handleRequest,
  createExpressHandler,
  createFastifyHandler,
  type HttpServerOptions,
} from '../src/http-adapter.js'
import { createReactorCenter, getSidecarRegistry, jsx, textWriter, useClientValue, useEventHandler, useRequest, useResponse, useServerFunction, useValue, type WriterNode } from 'server-reactor'
import { HtmlPage, Json } from '../src/stdlib.js'

// ─── Unit tests: pure functions ─────────────────────────────────────────

describe('parseUrl', () => {
  it('parses path without query', () => {
    const result = parseUrl('/api/users')
    expect(result.path).toBe('/api/users')
    expect(result.query).toEqual({})
  })

  it('parses path with query', () => {
    const result = parseUrl('/api/users?active=true&role=admin')
    expect(result.path).toBe('/api/users')
    expect(result.query).toEqual({ active: 'true', role: 'admin' })
  })

  it('parses path with empty query value', () => {
    const result = parseUrl('/api/search?q=')
    expect(result.path).toBe('/api/search')
    expect(result.query).toEqual({ q: '' })
  })

  it('parses path with no value (flag param)', () => {
    const result = parseUrl('/api/flags?verbose')
    expect(result.path).toBe('/api/flags')
    expect(result.query).toEqual({ verbose: '' })
  })

  it('handles encoded values', () => {
    const result = parseUrl('/api?q=hello%20world')
    expect(result.query.q).toBe('hello world')
  })
})

describe('extractParams', () => {
  it('extracts numeric id from path', () => {
    expect(extractParams('/users/123')).toEqual({ id: '123' })
  })

  it('returns empty for non-parametric paths', () => {
    expect(extractParams('/api/users')).toEqual({})
  })

  it('extracts id with trailing slash', () => {
    expect(extractParams('/users/42/')).toEqual({ id: '42' })
  })
})

describe('buildRequestEvent', () => {
  it('builds a valid request:http event', () => {
    const event = buildRequestEvent('GET', '/api/users?active=true', undefined, { 'content-type': 'application/json' })
    expect(event.type).toBe('request:http')
    expect(event.data.method).toBe('GET')
    expect(event.data.path).toBe('/api/users')
    expect(event.data.query).toEqual({ active: 'true' })
    expect(event.data.headers['content-type']).toBe('application/json')
  })

  it('includes body when provided', () => {
    const event = buildRequestEvent('POST', '/api/orders', { productId: 1 })
    expect(event.data.body).toEqual({ productId: 1 })
  })

  it('extracts params from numeric path', () => {
    const event = buildRequestEvent('GET', '/api/users/5')
    expect(event.data.params.id).toBe('5')
  })
})

// ─── Integration tests: createHttpServer ────────────────────────────────

describe('createHttpServer', () => {
  it('starts and listens on specified port', async () => {
    const center = createReactorCenter('test-listen')
    center.register(['request:http'], () => textWriter('ok'))
    const { server, listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')
    expect(port).toBeGreaterThan(0)
    await close()
  })

  it('handles GET request and returns HTML', async () => {
    const center = createReactorCenter('test-get')
    center.register(['request:http'], () => textWriter('hello world'))

    const { server, listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const response = await fetch(`http://127.0.0.1:${port}/`)
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('hello world')

    await close()
  })

  it('handles API route and returns JSON content-type', async () => {
    const center = createReactorCenter('test-api')
    center.register(['request:http'], () => jsx('stream', { source: '{"pong":true}', cacheable: true }))

    const { server, listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const response = await fetch(`http://127.0.0.1:${port}/api/ping`)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/json')
    const body = await response.json()
    expect(body.pong).toBe(true)

    await close()
  })

  it('serves direct-mode JSON through the normal writer runtime', async () => {
    const center = createReactorCenter('test-direct-json-writer')
    center.register(['request:http'], () => (
      <jsonobj>
        <jsonprop name="accepted" value={true} />
      </jsonobj>
    ), { mode: 'direct' })

    const { listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const response = await fetch(`http://127.0.0.1:${port}/api/send`)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(await response.json()).toEqual({ accepted: true })

    await close()
  })

  it('honors response metadata from useResponse and ensure-response writers', async () => {
    const center = createReactorCenter('test-response-metadata')
    center.register(['request:http'], () => {
      const response = useResponse()
      response.headers!['X-Response-Hook'] = 'yes'
      return (
        <ensure-response code={202} headers={{ 'X-Response-Writer': 'outer' }} contentType="application/json">
          <ensure-response code={409} headers={{ 'X-Response-Writer': 'inner' }}>
            <jsonobj><jsonprop name="accepted" value={true} /></jsonobj>
          </ensure-response>
        </ensure-response>
      )
    }, { mode: 'direct' })

    const { listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const response = await fetch(`http://127.0.0.1:${port}/api/send`)
    expect(response.status).toBe(202)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.headers.get('X-Response-Hook')).toBe('yes')
    expect(response.headers.get('X-Response-Writer')).toBe('outer')
    expect(await response.json()).toEqual({ accepted: true })

    await close()
  })

  it('handles useServerFunction calls through /__rc/sfn_N', async () => {
    const center = createReactorCenter('test-http-sfn')
    center.register(['request:http'], () => {
      useServerFunction('saveData', async (data: any) => ({ ok: true, saved: data }))
      return textWriter('ready')
    })
    await center.dispatch(buildRequestEvent('GET', '/'))

    const event = buildRequestEvent('POST', '/__rc/sfn_0', { name: 'test' })
    let capturedStatus = 0
    let capturedBody = ''
    const handled = await handleRequest(center, event, event.data, (status, _headers, body) => {
      capturedStatus = status
      capturedBody = body
    })

    expect(handled).toBe(true)
    expect(capturedStatus).toBe(200)
    expect(JSON.parse(capturedBody)).toEqual({ __result: { ok: true, saved: { name: 'test' } } })
  })

  it('returns client value patches from sidecar handlers', async () => {
    const center = createReactorCenter('test-http-client-value-patch')
    center.register(['request:http'], () => {
      const [_pos, setPos] = useClientValue('dialog.pos', '0,0', {
        trigger: true,
        source: 'localStorage',
        driver: '{get:function(k){return localStorage.getItem(k.storageKey)},set:function(k,v){localStorage.setItem(k.storageKey,String(v))}}',
      } as any)
      const save = useEventHandler((value: any) => {
        setPos(String(value || '12,34'))
      }, [])
      return <button type="button" onClick={save}>Save</button>
    })
    await center.dispatch(buildRequestEvent('GET', '/'))

    const event = buildRequestEvent('POST', '/__rc/h_0', '20,45')
    let capturedStatus = 0
    let capturedBody = ''
    const handled = await handleRequest(center, event, event.data, (status, _headers, body) => {
      capturedStatus = status
      capturedBody = body
    })

    expect(handled).toBe(true)
    expect(capturedStatus).toBe(200)
    expect(JSON.parse(capturedBody)).toEqual({
      ok: true,
      __client: { localStorage: { 'dialog.pos': '20,45' } },
    })
  })

  it('uses the first non-null writer when multiple reactors match the event', async () => {
    const center = createReactorCenter('test-first-non-null')
    center.register(['request:http'], () => null)
    center.register(['request:http'], () => textWriter('handled'))

    const event = buildRequestEvent('GET', '/')
    let capturedStatus = 0
    let capturedBody = ''
    const handled = await handleRequest(center, event, event.data, (status, _headers, body) => {
      capturedStatus = status
      capturedBody = body
    })

    expect(handled).toBe(true)
    expect(capturedStatus).toBe(200)
    expect(capturedBody).toBe('handled')
  })

  it('returns 404 when no reactor matches', async () => {
    const center = createReactorCenter('test-404')
    // No reactors registered

    const { server, listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const response = await fetch(`http://127.0.0.1:${port}/`)
    expect(response.status).toBe(404)

    await close()
  })

  it('handles POST with JSON body', async () => {
    const center = createReactorCenter('test-post')
    center.register(['request:http'], () => <Json data={{ received: true }} />)

    const { server, listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const response = await fetch(`http://127.0.0.1:${port}/api/data`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'test' }),
    })
    expect(response.status).toBe(200)

    await close()
  })

  it('serves hook-backed API callback descriptors and accepts the returned callback URL', async () => {
    const center = createReactorCenter('test-http-callback-transfer')
    const registry = getSidecarRegistry('test-http-callback-transfer')
    center.register(['request:http'], () => {
      const req = useRequest()
      const received = useValue(0)
      const callback = useEventHandler((args?: any) => {
        received.value += Number(args?.amount ?? 1)
      }, [], { channel: 'ws-fallback' })
      const callbackId = (callback as any).__sidecarId as string
      const host = String(req.headers.host || req.headers.Host || '127.0.0.1')
      const link = registry.getBypassLink(callbackId, { baseUrl: `http://${host}` })
      return <Json data={{
        status: 'waiting',
        received: received.value,
        callback: {
          id: link?.id,
          method: link?.method,
          url: link?.url,
          channel: link?.channel,
          args: { event: 'payment.authorized', amount: 11 },
        },
      }} />
    })

    const { listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const firstResponse = await fetch(`http://127.0.0.1:${port}/api/callback-transfer`)
    expect(firstResponse.status).toBe(200)
    expect(firstResponse.headers.get('content-type')).toContain('application/json')
    const first = await firstResponse.json() as any
    expect(first).toMatchObject({
      status: 'waiting',
      received: 0,
      callback: {
        method: 'POST',
        channel: 'ws-fallback',
        args: { event: 'payment.authorized', amount: 11 },
      },
    })
    expect(first.callback.id).toMatch(/^h_/)
    expect(first.callback.url).toBe(`http://127.0.0.1:${port}/__rc/${first.callback.id}`)

    const callbackResponse = await fetch(first.callback.url, {
      method: first.callback.method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(first.callback.args),
    })
    expect(callbackResponse.status).toBe(200)
    expect(await callbackResponse.json()).toMatchObject({ ok: true })

    const secondResponse = await fetch(`http://127.0.0.1:${port}/api/callback-transfer`)
    const second = await secondResponse.json() as any
    expect(second.received).toBe(11)
    expect(second.callback.id).toBe(first.callback.id)

    await close()
  })

  it('handles query parameters', async () => {
    const center = createReactorCenter('test-query')
    center.register(['request:http'], () => {
      // Just return a simple response — the query parsing is tested in parseUrl
      return textWriter('ok')
    })

    const { server, listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    const response = await fetch(`http://127.0.0.1:${port}/api/search?q=hello`)
    expect(response.status).toBe(200)

    await close()
  })

  it('shuts down reactor center on close', async () => {
    const center = createReactorCenter('test-shutdown')
    center.register(['request:http'], () => textWriter('ok'))

    const { server, listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    // Verify it works
    const r1 = await fetch(`http://127.0.0.1:${port}/`)
    expect(r1.status).toBe(200)

    await close()

    // After close, server should not accept connections
    await expect(fetch(`http://127.0.0.1:${port}/`)).rejects.toThrow()
  })

  it('supports custom default headers', async () => {
    const center = createReactorCenter('test-headers')
    center.register(['request:http'], () => textWriter('ok'))

    const { server, listen, close } = createHttpServer(center, {
      port: 0,
      defaultHeaders: { 'X-Powered-By': 'reactor' },
    })
    const port = await listen(0, '127.0.0.1')

    const response = await fetch(`http://127.0.0.1:${port}/`)
    expect(response.headers.get('X-Powered-By')).toBe('reactor')

    await close()
  })

  it('handles server errors gracefully', async () => {
    const center = createReactorCenter('test-error')
    center.register(['request:http'], () => { throw new Error('boom') })

    const { server, listen, close } = createHttpServer(center, { port: 0 })
    const port = await listen(0, '127.0.0.1')

    // Center catches errors and pushes null → 404 (no reactor matched)
    const response = await fetch(`http://127.0.0.1:${port}/`)
    expect(response.status).toBe(404)

    await close()
  })
})
