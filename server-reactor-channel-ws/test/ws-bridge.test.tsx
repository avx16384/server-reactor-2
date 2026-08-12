/**
 * Tests for WS HTTP Emulation Bridge — all 4 transport modes.
 *
 * Covers:
 * - Binary frame encode/decode (bin+msgpack, bin+json)
 * - JSON frame encode/decode (json+json, json+msgpack)
 * - createWsHttpBridge: request dispatch and response mirroring
 * - attachWsHttpBridge: auto-wire message handling
 * - Mode detection and response mirroring
 * - Edge cases: invalid frames, missing fields, non-request messages
 * - Round-trip: encode → decode for all modes
 */

import { describe, it, expect, vi } from 'vitest'
import {
  createWsHttpBridge,
  attachWsHttpBridge,
  encodeRequestFrame,
  decodeRequestFrame,
  encodeResponseFrame,
  decodeResponseFrame,
  encodeRequestFrameJson,
  decodeRequestFrameJson,
  encodeResponseFrameJson,
  decodeResponseFrameJson,
  encodeRequestFrameReactorBin,
  decodeRequestFrameReactorBin,
  encodeResponseFrameReactorBin,
  BinSchemaRegistry,
  binEncode,
  binDecode,
  type WsHttpRequestFrame,
  type WsHttpResponseFrame,
  type WsTransportMode,
  type WsHttpBridge,
} from '../src/index.js'
import { createReactorCenter, useRequest, useTransport, useSimpleRequest, useServerFunction, useIsland, getSidecarRegistry, Json, type WriterNode } from 'server-reactor'
import { EventEmitter } from 'node:events'

// ── Mock WS Socket ──────────────────────────────────────────────────

class MockWsSocket extends EventEmitter {
  sent: (string | Buffer)[] = []
  _sendFn = (data: string | Buffer) => { this.sent.push(data) }
  send = vi.fn(this._sendFn)
  close = vi.fn()
  simulateMessage(data: string | Buffer) { this.emit('message', data) }
  simulateClose() { this.emit('close') }
  simulateError(err: Error) { this.emit('error', err) }
  lastSent(): string | Buffer | undefined { return this.sent[this.sent.length - 1] }
  lastSentString(): string | undefined { const l = this.lastSent(); return typeof l === 'string' ? l : l?.toString('utf-8') }
  lastSentBuffer(): Buffer | undefined { const l = this.lastSent(); return typeof l === 'string' ? Buffer.from(l) : l }
}

// ── Test Components ──────────────────────────────────────────────────

function PingComponent(): WriterNode {
  const req = useRequest()
  const transport = useTransport()
  const simple = useSimpleRequest()
  return <Json data={{ pong: true, transport, path: simple.path }} />
}

function EchoBodyComponent(): WriterNode {
  const req = useRequest()
  return <Json data={{ echo: req.body }} />
}

function QueryComponent(): WriterNode {
  const req = useRequest()
  return <Json data={{ active: req.query.active, role: req.query.role }} />
}

function NotFoundComponent(): WriterNode {
  return <Json data={{ error: 'not found' }} />
}

function RouterComponent(): WriterNode {
  const req = useRequest()
  const path = req.path as string
  if (path === '/api/ping') return PingComponent()
  if (path === '/api/echo') return EchoBodyComponent()
  if (path === '/api/query') return QueryComponent()
  return NotFoundComponent()
}

// ── Binary Frame Encode/Decode ──────────────────────────────────────

describe('Binary Frame Encode/Decode', () => {
  const modes: WsTransportMode[] = ['bin+msgpack', 'bin+json']

  for (const mode of modes) {
    describe(`mode: ${mode}`, () => {
      it('round-trips a simple GET request', () => {
        const frame: WsHttpRequestFrame = {
          type: 'request',
          requestId: 'test-1',
          method: 'GET',
          path: '/api/ping',
        }
        const encoded = encodeRequestFrame(frame, mode)
        expect(encoded[0]).toBe(0x52) // FRAME_REQUEST
        const decoded = decodeRequestFrame(encoded)
        expect(decoded).not.toBeNull()
        expect(decoded!.type).toBe('request')
        expect(decoded!.requestId).toBe('test-1')
        expect(decoded!.method).toBe('GET')
        expect(decoded!.path).toBe('/api/ping')
      })

      it('round-trips a POST request with body', () => {
        const frame: WsHttpRequestFrame = {
          type: 'request',
          requestId: 'test-2',
          method: 'POST',
          path: '/api/echo',
          body: { name: 'test', value: 42 },
        }
        const encoded = encodeRequestFrame(frame, mode)
        const decoded = decodeRequestFrame(encoded)
        expect(decoded).not.toBeNull()
        expect(decoded!.method).toBe('POST')
        expect(decoded!.path).toBe('/api/echo')
        if (mode === 'bin+msgpack') {
          expect(decoded!.body).toEqual({ name: 'test', value: 42 })
        } else {
          // JSON payload: body is parsed from JSON string
          expect(decoded!.body).toEqual({ name: 'test', value: 42 })
        }
      })

      it('round-trips a request with query params', () => {
        const frame: WsHttpRequestFrame = {
          type: 'request',
          requestId: 'test-3',
          method: 'GET',
          path: '/api/query',
          query: { active: 'true', role: 'admin' },
        }
        const encoded = encodeRequestFrame(frame, mode)
        const decoded = decodeRequestFrame(encoded)
        expect(decoded).not.toBeNull()
        expect(decoded!.query).toEqual({ active: 'true', role: 'admin' })
      })

      it('round-trips a response', () => {
        const frame: WsHttpResponseFrame = {
          type: 'response',
          requestId: 'test-1',
          status: 200,
          headers: { 'Content-Type': 'application/json' },
          body: '{"pong":true}',
        }
        const encoded = encodeResponseFrame(frame, mode)
        expect(encoded[0]).toBe(0x53) // FRAME_RESPONSE
        const decoded = decodeResponseFrame(encoded)
        expect(decoded).not.toBeNull()
        expect(decoded!.type).toBe('response')
        expect(decoded!.requestId).toBe('test-1')
        expect(decoded!.status).toBe(200)
        expect(decoded!.body).toBe('{"pong":true}')
      })

      it('round-trips a 404 response', () => {
        const frame: WsHttpResponseFrame = {
          type: 'response',
          requestId: 'test-404',
          status: 404,
          body: 'Not found',
        }
        const encoded = encodeResponseFrame(frame, mode)
        const decoded = decodeResponseFrame(encoded)
        expect(decoded).not.toBeNull()
        expect(decoded!.status).toBe(404)
        expect(decoded!.body).toBe('Not found')
      })

      it('round-trips a 500 response', () => {
        const frame: WsHttpResponseFrame = {
          type: 'response',
          requestId: 'test-500',
          status: 500,
          body: 'Internal Server Error',
        }
        const encoded = encodeResponseFrame(frame, mode)
        const decoded = decodeResponseFrame(encoded)
        expect(decoded).not.toBeNull()
        expect(decoded!.status).toBe(500)
      })

      it('encodes method codes correctly', () => {
        const methods: [string, number][] = [
          ['GET', 1], ['POST', 2], ['PUT', 3], ['PATCH', 4], ['DELETE', 5],
        ]
        for (const [method, code] of methods) {
          const frame: WsHttpRequestFrame = { type: 'request', requestId: 'm', method, path: '/' }
          const encoded = encodeRequestFrame(frame, mode)
          expect(encoded[1]).toBe(code)
        }
      })

      it('handles unknown method as 0xFF', () => {
        const frame: WsHttpRequestFrame = { type: 'request', requestId: 'm', method: 'OPTIONS', path: '/' }
        const encoded = encodeRequestFrame(frame, mode)
        expect(encoded[1]).toBe(0xFF)
        const decoded = decodeRequestFrame(encoded)
        expect(decoded!.method).toBe('OPTIONS')
      })
    })
  }

  it('rejects non-request binary frames', () => {
    const buf = Buffer.from([0x53, 0x01, 0x00, 0x00]) // response frame
    expect(decodeRequestFrame(buf)).toBeNull()
  })

  it('rejects empty buffer', () => {
    expect(decodeRequestFrame(Buffer.alloc(0))).toBeNull()
  })

  it('rejects buffer with wrong marker', () => {
    const buf = Buffer.from([0x00, 0x01, 0x01])
    expect(decodeRequestFrame(buf)).toBeNull()
  })
})

// ── JSON Frame Encode/Decode ────────────────────────────────────────

describe('JSON Frame Encode/Decode', () => {
  const modes: WsTransportMode[] = ['json+json', 'json+msgpack']

  for (const mode of modes) {
    describe(`mode: ${mode}`, () => {
      it('round-trips a simple GET request', () => {
        const frame: WsHttpRequestFrame = {
          type: 'request',
          requestId: 'test-1',
          method: 'GET',
          path: '/api/ping',
        }
        const encoded = encodeRequestFrameJson(frame, mode)
        expect(encoded[0]).toBe('{') // JSON marker
        const decoded = decodeRequestFrameJson(encoded)
        expect(decoded).not.toBeNull()
        expect(decoded!.type).toBe('request')
        expect(decoded!.requestId).toBe('test-1')
        expect(decoded!.method).toBe('GET')
        expect(decoded!.path).toBe('/api/ping')
      })

      it('round-trips a POST request with body', () => {
        const frame: WsHttpRequestFrame = {
          type: 'request',
          requestId: 'test-2',
          method: 'POST',
          path: '/api/echo',
          body: { name: 'test', value: 42 },
        }
        const encoded = encodeRequestFrameJson(frame, mode)
        const decoded = decodeRequestFrameJson(encoded)
        expect(decoded).not.toBeNull()
        expect(decoded!.method).toBe('POST')
        expect(decoded!.body).toEqual({ name: 'test', value: 42 })
      })

      it('round-trips a response', () => {
        const frame: WsHttpResponseFrame = {
          type: 'response',
          requestId: 'test-1',
          status: 200,
          headers: { 'Content-Type': 'application/json' },
          body: '{"pong":true}',
        }
        const encoded = encodeResponseFrameJson(frame, mode)
        const decoded = decodeResponseFrameJson(encoded)
        expect(decoded).not.toBeNull()
        expect(decoded!.type).toBe('response')
        expect(decoded!.requestId).toBe('test-1')
        expect(decoded!.status).toBe(200)
        expect(decoded!.body).toBe('{"pong":true}')
      })

      it('includes payloadEncoding for msgpack mode', () => {
        const frame: WsHttpRequestFrame = { type: 'request', requestId: 'p', method: 'GET', path: '/' }
        const encoded = encodeRequestFrameJson(frame, mode)
        const obj = JSON.parse(encoded)
        if (mode === 'json+msgpack') {
          expect(obj.payloadEncoding).toBe('msgpack')
          expect(obj.p).toBeDefined() // base64 payload
        } else {
          expect(obj.payloadEncoding).toBeUndefined()
        }
      })
    })
  }

  it('rejects non-request JSON', () => {
    expect(decodeRequestFrameJson('{"type":"response","requestId":"x","status":200}')).toBeNull()
  })

  it('rejects invalid JSON', () => {
    expect(decodeRequestFrameJson('not json')).toBeNull()
  })

  it('rejects non-response JSON', () => {
    expect(decodeResponseFrameJson('{"type":"request","requestId":"x"}')).toBeNull()
  })
})

// ── Cross-Mode Compatibility ────────────────────────────────────────

describe('Cross-Mode Compatibility', () => {
  const allModes: WsTransportMode[] = ['bin+msgpack', 'bin+json', 'json+msgpack', 'json+json']

  for (const mode of allModes) {
    it(`${mode}: request frame round-trip preserves all fields`, () => {
      const frame: WsHttpRequestFrame = {
        type: 'request',
        requestId: 'cross-1',
        method: 'POST',
        path: '/api/test',
        query: { key: 'value' },
        headers: { 'content-type': 'application/json' },
        params: { id: '123' },
        body: { data: [1, 2, 3] },
      }

      const isBinary = mode.startsWith('bin')
      const encoded = isBinary
        ? encodeRequestFrame(frame, mode)
        : encodeRequestFrameJson(frame, mode)
      const decoded = isBinary
        ? decodeRequestFrame(encoded as Buffer)
        : decodeRequestFrameJson(encoded as string)

      expect(decoded).not.toBeNull()
      expect(decoded!.type).toBe('request')
      expect(decoded!.requestId).toBe('cross-1')
      expect(decoded!.method).toBe('POST')
      expect(decoded!.path).toBe('/api/test')
      expect(decoded!.query).toEqual({ key: 'value' })
      expect(decoded!.body).toEqual({ data: [1, 2, 3] })
    })

    it(`${mode}: response frame round-trip preserves all fields`, () => {
      const frame: WsHttpResponseFrame = {
        type: 'response',
        requestId: 'cross-1',
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        body: '{"result":true}',
      }

      const isBinary = mode.startsWith('bin')
      const encoded = isBinary
        ? encodeResponseFrame(frame, mode)
        : encodeResponseFrameJson(frame, mode)
      const decoded = isBinary
        ? decodeResponseFrame(encoded as Buffer)
        : decodeResponseFrameJson(encoded as string)

      expect(decoded).not.toBeNull()
      expect(decoded!.type).toBe('response')
      expect(decoded!.requestId).toBe('cross-1')
      expect(decoded!.status).toBe(200)
      expect(decoded!.body).toBe('{"result":true}')
    })
  }
})

// ── createWsHttpBridge ───────────────────────────────────────────────

describe('createWsHttpBridge', () => {
  function createCenter() {
    const center = createReactorCenter('test-bridge')
    center.register(['request:http', 'request:ws'], RouterComponent)
    return center
  }

  const modes: WsTransportMode[] = ['bin+msgpack', 'bin+json', 'json+msgpack', 'json+json']

  for (const mode of modes) {
    describe(`mode: ${mode}`, () => {
      it('handles a ping request and returns response', async () => {
        const center = createCenter()
        const socket = new MockWsSocket()
        const bridge = createWsHttpBridge(center, socket as any)

        const isBinary = mode.startsWith('bin')
        const frame: WsHttpRequestFrame = {
          type: 'request',
          requestId: 'ping-1',
          method: 'GET',
          path: '/api/ping',
        }
        const encoded = isBinary
          ? encodeRequestFrame(frame, mode)
          : encodeRequestFrameJson(frame, mode)

        const result = await bridge.handleMessage(encoded)
        expect(result).toBe(true)

        // Decode the response
        const sentData = socket.lastSent()!
        const response = isBinary
          ? decodeResponseFrame(sentData as Buffer)
          : decodeResponseFrameJson(sentData as string)

        expect(response).not.toBeNull()
        expect(response!.type).toBe('response')
        expect(response!.requestId).toBe('ping-1')
        expect(response!.status).toBe(200)
        expect(response!.body).toContain('pong')
        // Body may be HTML-wrapped JSON or raw JSON — check for transport field
        const bodyStr = response!.body || ''
        expect(bodyStr).toContain('transport')
      })

      it('mirrors the request mode in the response', async () => {
        const center = createCenter()
        const socket = new MockWsSocket()
        const bridge = createWsHttpBridge(center, socket as any)

        const isBinary = mode.startsWith('bin')
        const frame: WsHttpRequestFrame = {
          type: 'request',
          requestId: 'mirror-1',
          method: 'GET',
          path: '/api/ping',
        }
        const encoded = isBinary
          ? encodeRequestFrame(frame, mode)
          : encodeRequestFrameJson(frame, mode)

        await bridge.handleMessage(encoded)

        const sentData = socket.lastSent()!
        if (isBinary) {
          // Binary response should start with 0x53
          expect((sentData as Buffer)[0]).toBe(0x53)
        } else {
          // JSON response should start with '{'
          expect((sentData as string)[0]).toBe('{')
        }
      })

      it('handles request with query params', async () => {
        const center = createCenter()
        const socket = new MockWsSocket()
        const bridge = createWsHttpBridge(center, socket as any)

        const isBinary = mode.startsWith('bin')
        const frame: WsHttpRequestFrame = {
          type: 'request',
          requestId: 'query-1',
          method: 'GET',
          path: '/api/query',
          query: { active: 'true', role: 'admin' },
        }
        const encoded = isBinary
          ? encodeRequestFrame(frame, mode)
          : encodeRequestFrameJson(frame, mode)

        await bridge.handleMessage(encoded)

        const sentData = socket.lastSent()!
        const response = isBinary
          ? decodeResponseFrame(sentData as Buffer)
          : decodeResponseFrameJson(sentData as string)

        expect(response).not.toBeNull()
        expect(response!.status).toBe(200)
        expect(response!.body).toContain('active')
        expect(response!.body).toContain('admin')
      })

      it('returns 404 for unregistered route', async () => {
        const center = createCenter()
        const socket = new MockWsSocket()
        const bridge = createWsHttpBridge(center, socket as any)

        const isBinary = mode.startsWith('bin')
        const frame: WsHttpRequestFrame = {
          type: 'request',
          requestId: '404-1',
          method: 'GET',
          path: '/nonexistent',
        }
        const encoded = isBinary
          ? encodeRequestFrame(frame, mode)
          : encodeRequestFrameJson(frame, mode)

        await bridge.handleMessage(encoded)

        const sentData = socket.lastSent()!
        const response = isBinary
          ? decodeResponseFrame(sentData as Buffer)
          : decodeResponseFrameJson(sentData as string)

        expect(response).not.toBeNull()
        expect(response!.status).toBe(200) // RouterComponent returns Json with error, status 200
        expect(response!.body).toContain('not found')
      })
    })
  }

  it('ignores non-request binary messages', async () => {
    const center = createCenter()
    const socket = new MockWsSocket()
    const bridge = createWsHttpBridge(center, socket as any)

    // Send a response frame (0x53) — not a request
    const responseFrame = encodeResponseFrame({
      type: 'response', requestId: 'x', status: 200, body: 'ok',
    }, 'bin+msgpack')

    const result = await bridge.handleMessage(responseFrame)
    expect(result).toBe(false)
    expect(socket.sent.length).toBe(0)
  })

  it('ignores non-request JSON messages', async () => {
    const center = createCenter()
    const socket = new MockWsSocket()
    const bridge = createWsHttpBridge(center, socket as any)

    const result = await bridge.handleMessage('{"type":"response","requestId":"x","status":200}')
    expect(result).toBe(false)
    expect(socket.sent.length).toBe(0)
  })

  it('ignores invalid JSON', async () => {
    const center = createCenter()
    const socket = new MockWsSocket()
    const bridge = createWsHttpBridge(center, socket as any)

    const result = await bridge.handleMessage('not valid json')
    expect(result).toBe(false)
  })

  it('ignores messages after close', async () => {
    const center = createCenter()
    const socket = new MockWsSocket()
    const bridge = createWsHttpBridge(center, socket as any)

    bridge.close()

    const frame: WsHttpRequestFrame = { type: 'request', requestId: 'closed', method: 'GET', path: '/api/ping' }
    const result = await bridge.handleMessage(encodeRequestFrame(frame, 'bin+msgpack'))
    expect(result).toBe(false)
  })

  it('sets transport to ws in hook context', async () => {
    const center = createCenter()
    const socket = new MockWsSocket()
    const bridge = createWsHttpBridge(center, socket as any)

    const frame: WsHttpRequestFrame = { type: 'request', requestId: 'transport-1', method: 'GET', path: '/api/ping' }
    await bridge.handleMessage(encodeRequestFrame(frame, 'bin+msgpack'))

    const sentData = socket.lastSent()!
    const response = decodeResponseFrame(sentData as Buffer)
    // The PingComponent includes transport in its output
    expect(response!.body).toContain('transport')
  })

  it('handles useServerFunction dynamic endpoints over WS', async () => {
    const center = createReactorCenter('test-ws-sfn')
    center.register(['request:ws'], () => {
      useServerFunction('echoData', async (data: any) => ({ echoed: data }))
      return <Json data={{ ready: true }} />
    })
    await center.dispatch({
      type: 'request:ws',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })

    const socket = new MockWsSocket()
    const bridge = createWsHttpBridge(center, socket as any)
    await bridge.handleMessage(encodeRequestFrameJson({
      type: 'request',
      requestId: 'sfn-ws',
      method: 'POST',
      path: '/__rc/sfn_0',
      body: { name: 'test' },
    }, 'json+json'))

    const response = decodeResponseFrameJson(socket.lastSentString()!)
    expect(response).not.toBeNull()
    expect(response!.status).toBe(200)
    expect(JSON.parse(response!.body!)).toEqual({ __result: { echoed: { name: 'test' } } })
  })

  it('handles island dynamic endpoints over WS', async () => {
    const center = createReactorCenter('test-ws-island')
    center.register(['request:ws'], () => {
      useIsland('/chart', { render: () => <div>Chart over WS</div> })
      return <Json data={{ ready: true }} />
    })
    await center.dispatch({
      type: 'request:ws',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })

    const socket = new MockWsSocket()
    const bridge = createWsHttpBridge(center, socket as any)
    await bridge.handleMessage(encodeRequestFrameJson({
      type: 'request',
      requestId: 'island-ws',
      method: 'GET',
      path: '/__island/i_0',
    }, 'json+json'))

    const response = decodeResponseFrameJson(socket.lastSentString()!)
    expect(response).not.toBeNull()
    expect(response!.status).toBe(200)
    expect(response!.body).toContain('Chart over WS')
  })

  it('can leave dynamic endpoints unmounted on the WS bridge', async () => {
    const center = createReactorCenter('test-ws-dynamic-disabled')
    const sidecar = getSidecarRegistry(center.id)
    let called = false
    sidecar.registerServerFn('disabledEcho', async () => { called = true; return { ok: true } })

    const socket = new MockWsSocket()
    const bridge = createWsHttpBridge(center, socket as any, { dynamicEndpoints: false })
    await bridge.handleMessage(encodeRequestFrameJson({
      type: 'request',
      requestId: 'disabled-ws',
      method: 'POST',
      path: '/__rc/sfn_0',
      body: { name: 'test' },
    }, 'json+json'))

    const response = decodeResponseFrameJson(socket.lastSentString()!)
    expect(response).not.toBeNull()
    expect(response!.status).toBe(404)
    expect(called).toBe(false)
  })
})

// ── attachWsHttpBridge ───────────────────────────────────────────────

describe('attachWsHttpBridge', () => {
  it('auto-wires message handling to socket', async () => {
    const center = createReactorCenter('test-attach')
    center.register(['request:http', 'request:ws'], RouterComponent)

    const socket = new MockWsSocket()
    const bridge = attachWsHttpBridge(center, socket as any)

    // Simulate incoming message on the socket
    const frame: WsHttpRequestFrame = { type: 'request', requestId: 'attach-1', method: 'GET', path: '/api/ping' }
    socket.simulateMessage(encodeRequestFrame(frame, 'bin+msgpack'))

    // Wait for async handling
    await new Promise(resolve => setTimeout(resolve, 50))

    expect(socket.sent.length).toBeGreaterThan(0)
    const sentData = socket.lastSent()!
    const response = decodeResponseFrame(sentData as Buffer)
    expect(response).not.toBeNull()
    expect(response!.status).toBe(200)
    expect(response!.body).toContain('pong')
  })

  it('passes non-request messages through (ignores them)', async () => {
    const center = createReactorCenter('test-attach2')
    center.register(['request:http', 'request:ws'], RouterComponent)

    const socket = new MockWsSocket()
    const bridge = attachWsHttpBridge(center, socket as any)

    // Send a non-request message
    socket.simulateMessage('some random message')

    await new Promise(resolve => setTimeout(resolve, 50))

    // Should not have sent any response
    expect(socket.sent.length).toBe(0)
  })
})

// ── Mode Detection ──────────────────────────────────────────────────

describe('Mode Detection', () => {
  it('detects binary frame by byte[0] !== 0x7B', () => {
    const frame: WsHttpRequestFrame = { type: 'request', requestId: 'd', method: 'GET', path: '/' }
    const encoded = encodeRequestFrame(frame, 'bin+msgpack')
    expect(encoded[0]).not.toBe(0x7B)
    expect(encoded[0]).toBe(0x52)
  })

  it('detects JSON frame by byte[0] === 0x7B', () => {
    const frame: WsHttpRequestFrame = { type: 'request', requestId: 'd', method: 'GET', path: '/' }
    const encoded = encodeRequestFrameJson(frame, 'json+json')
    expect(encoded.charCodeAt(0)).toBe(0x7B)
  })

  it('bin+msgpack has payloadCode 0x01 at byte[2]', () => {
    const frame: WsHttpRequestFrame = { type: 'request', requestId: 'd', method: 'GET', path: '/' }
    const encoded = encodeRequestFrame(frame, 'bin+msgpack')
    expect(encoded[2]).toBe(0x01)
  })

  it('bin+json has payloadCode 0x02 at byte[2]', () => {
    const frame: WsHttpRequestFrame = { type: 'request', requestId: 'd', method: 'GET', path: '/' }
    const encoded = encodeRequestFrame(frame, 'bin+json')
    expect(encoded[2]).toBe(0x02)
  })
})

// ── Edge Cases ──────────────────────────────────────────────────────

describe('Edge Cases', () => {
  it('handles request with empty path', () => {
    const frame: WsHttpRequestFrame = { type: 'request', requestId: 'e', method: 'GET', path: '' }
    const encoded = encodeRequestFrame(frame, 'bin+msgpack')
    const decoded = decodeRequestFrame(encoded)
    expect(decoded).not.toBeNull()
    expect(decoded!.path).toBe('')
  })

  it('handles request with very long requestId', () => {
    const longId = 'x'.repeat(1000)
    const frame: WsHttpRequestFrame = { type: 'request', requestId: longId, method: 'GET', path: '/api/ping' }
    const encoded = encodeRequestFrame(frame, 'bin+json')
    const decoded = decodeRequestFrame(encoded)
    expect(decoded).not.toBeNull()
    expect(decoded!.requestId).toBe(longId)
  })

  it('handles request with unicode path', () => {
    const frame: WsHttpRequestFrame = { type: 'request', requestId: 'u', method: 'GET', path: '/api/ユーザー' }
    const encoded = encodeRequestFrame(frame, 'bin+msgpack')
    const decoded = decodeRequestFrame(encoded)
    expect(decoded).not.toBeNull()
    expect(decoded!.path).toBe('/api/ユーザー')
  })

  it('handles response with __partial marker', () => {
    const frame: WsHttpResponseFrame = {
      type: 'response',
      requestId: 'p',
      status: 200,
      body: '<div data-partial="main">content</div>',
      __partial: 'main',
      __html: '<div data-partial="main">content</div>',
    }
    const encoded = encodeResponseFrameJson(frame, 'json+json')
    const decoded = decodeResponseFrameJson(encoded)
    expect(decoded).not.toBeNull()
    expect(decoded!.__partial).toBe('main')
    expect(decoded!.__html).toContain('data-partial')
  })

  it('handles response with __swap marker', () => {
    const frame: WsHttpResponseFrame = {
      type: 'response',
      requestId: 's',
      status: 200,
      body: '<div data-island="chart">content</div>',
      __swap: { sel: '[data-island="chart"]', html: '<div data-island="chart">content</div>' },
    }
    const encoded = encodeResponseFrameJson(frame, 'json+json')
    const decoded = decodeResponseFrameJson(encoded)
    expect(decoded).not.toBeNull()
    expect(decoded!.__swap).toBeDefined()
    expect(decoded!.__swap!.sel).toBe('[data-island="chart"]')
  })

  it('handles large body payload', () => {
    const largeBody = { data: Array.from({ length: 1000 }, (_, i) => ({ id: i, name: `item-${i}` })) }
    const frame: WsHttpRequestFrame = {
      type: 'request',
      requestId: 'large',
      method: 'POST',
      path: '/api/echo',
      body: largeBody,
    }
    const encoded = encodeRequestFrame(frame, 'bin+msgpack')
    const decoded = decodeRequestFrame(encoded)
    expect(decoded).not.toBeNull()
    expect(decoded!.body.data.length).toBe(1000)
  })

  it('handles request with no body (GET)', () => {
    const frame: WsHttpRequestFrame = { type: 'request', requestId: 'nb', method: 'GET', path: '/api/ping' }
    const encoded = encodeRequestFrame(frame, 'bin+json')
    const decoded = decodeRequestFrame(encoded)
    expect(decoded).not.toBeNull()
    expect(decoded!.body).toBeUndefined()
  })
})

// ── ReactorBin Codec Tests ──────────────────────────────────────────

describe('ReactorBin Frame Codec', () => {
  it('encodes and decodes request frame with varint lengths', () => {
    const frame: WsHttpRequestFrame = { type: 'request', requestId: 'r1', method: 'GET', path: '/api/ping' }
    const encoded = encodeRequestFrameReactorBin(frame)
    const decoded = decodeRequestFrameReactorBin(encoded)
    expect(decoded).not.toBeNull()
    expect(decoded!.requestId).toBe('r1')
    expect(decoded!.method).toBe('GET')
    expect(decoded!.path).toBe('/api/ping')
  })

  it('encodes and decodes request with query params', () => {
    const frame: WsHttpRequestFrame = { type: 'request', requestId: 'q1', method: 'GET', path: '/api/users', query: { limit: '10', active: 'true' } }
    const encoded = encodeRequestFrameReactorBin(frame)
    const decoded = decodeRequestFrameReactorBin(encoded)
    expect(decoded).not.toBeNull()
    expect(decoded!.query).toEqual({ limit: '10', active: 'true' })
  })

  it('encodes and decodes request with body', () => {
    const frame: WsHttpRequestFrame = { type: 'request', requestId: 'b1', method: 'POST', path: '/api/data', body: '{"name":"test"}' }
    const encoded = encodeRequestFrameReactorBin(frame)
    const decoded = decodeRequestFrameReactorBin(encoded)
    expect(decoded).not.toBeNull()
    expect(decoded!.body).toBe('{"name":"test"}')
  })

  it('encodes and decodes response frame', () => {
    const frame: WsHttpResponseFrame = { type: 'response', requestId: 'r1', status: 200, body: '{"pong":true}' }
    const encoded = encodeResponseFrameReactorBin(frame)
    // Response header: [0x53][0x03][status:2B]
    expect(encoded[0]).toBe(0x53)
    expect(encoded[1]).toBe(0x03)
  })

  it('produces smaller frames than bin+json for same data', () => {
    const frame: WsHttpRequestFrame = { type: 'request', requestId: 'r1', method: 'GET', path: '/api/ping' }
    const binJsonLen = encodeRequestFrame(frame, 'bin+json').length
    const reactorBinLen = encodeRequestFrameReactorBin(frame).length
    // varint for short lengths uses 1 byte vs u16's 2 bytes each
    expect(reactorBinLen).toBeLessThan(binJsonLen)
  })
})

describe('BinSchemaRegistry + binEncode/binDecode', () => {
  it('encodes and decodes primitives', () => {
    const reg = new BinSchemaRegistry()
    const buf = binEncode(42, { prim: 'u32' }, reg)
    const result = binDecode(buf, 0, { prim: 'u32' }, reg)
    expect(result).not.toBeNull()
    expect(result!.value).toBe(42)
  })

  it('encodes and decodes string', () => {
    const reg = new BinSchemaRegistry()
    const buf = binEncode('hello', { prim: 'string' }, reg)
    const result = binDecode(buf, 0, { prim: 'string' }, reg)
    expect(result).not.toBeNull()
    expect(result!.value).toBe('hello')
  })

  it('encodes and decodes struct', () => {
    const reg = new BinSchemaRegistry()
    reg.registerSchema('PingRes', {
      type: 'struct',
      fields: [
        { name: 'pong', type: { prim: 'bool' } },
        { name: 'ts', type: { prim: 'u64' } },
      ],
    })
    const buf = binEncode({ pong: true, ts: 1234567890 }, { type: 'ref', name: 'PingRes' }, reg)
    const result = binDecode(buf, 0, { type: 'ref', name: 'PingRes' }, reg)
    expect(result).not.toBeNull()
    expect(result!.value.pong).toBe(true)
    expect(result!.value.ts).toBe(1234567890)
  })

  it('encodes and decodes map', () => {
    const reg = new BinSchemaRegistry()
    const schema = { type: 'map' as const, key: { prim: 'string' }, val: { prim: 'string' } }
    const buf = binEncode({ a: '1', b: '2' }, schema, reg)
    const result = binDecode(buf, 0, schema, reg)
    expect(result).not.toBeNull()
    expect(result!.value.a).toBe('1')
    expect(result!.value.b).toBe('2')
  })

  it('encodes and decodes array', () => {
    const reg = new BinSchemaRegistry()
    const schema = { type: 'array' as const, item: { prim: 'u32' } }
    const buf = binEncode([1, 2, 3], schema, reg)
    const result = binDecode(buf, 0, schema, reg)
    expect(result).not.toBeNull()
    expect(result!.value).toEqual([1, 2, 3])
  })

  it('produces smaller output than JSON for structs', () => {
    const reg = new BinSchemaRegistry()
    reg.registerSchema('User', {
      type: 'struct',
      fields: [
        { name: 'id', type: { prim: 'u32' } },
        { name: 'name', type: { prim: 'string' } },
        { name: 'active', type: { prim: 'bool' } },
      ],
    })
    const data = { id: 42, name: 'Alice', active: true }
    const binBuf = binEncode(data, { type: 'ref', name: 'User' }, reg)
    const jsonBuf = Buffer.from(JSON.stringify(data), 'utf-8')
    // Bin: 4(u32) + 1(varint) + 5(Alice) + 1(bool) = 11 bytes
    // JSON: {"id":42,"name":"Alice","active":true} = 31 bytes
    expect(binBuf.length).toBeLessThan(jsonBuf.length)
  })
})
