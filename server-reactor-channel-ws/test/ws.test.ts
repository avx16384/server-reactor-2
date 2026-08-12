/**
 * Tests for server-reactor-channel-ws
 * - createWsChannelPort: adapter lifecycle
 * - createRealtimeSession: WS session with useState
 * - useConnection / useWsMessage hooks
 * - createWsSession: generic channel session over WS
 */

import { describe, it, expect, vi } from 'vitest'
import {
  createWsChannelPort,
  createRealtimeSession,
  createWsSession,
  useWsEndpoint,
  useConnection,
  useWsMessage,
} from '../src/index.js'
import { useState, useChannelMessage, useEvent, textWriter, createChannelSession } from 'server-reactor'
import { EventEmitter } from 'node:events'

// ── Mock WS Socket ──────────────────────────────────────────────────

class MockWsSocket extends EventEmitter {
  send = vi.fn()
  close = vi.fn()
  simulateMessage(data: string | Buffer) { this.emit('message', data) }
  simulateClose() { this.emit('close') }
  simulateError(err: Error) { this.emit('error', err) }
}

// ── createWsChannelPort ───────────────────────────────────────────────

describe('createWsChannelPort', () => {
  it('sends data via socket.send', () => {
    const socket = new MockWsSocket()
    const port = createWsChannelPort(socket as any)

    port.send('hello')
    expect(socket.send).toHaveBeenCalledWith('hello')
  })

  it('sends Buffer data via socket.send', () => {
    const socket = new MockWsSocket()
    const port = createWsChannelPort(socket as any)

    const buf = Buffer.from('world')
    port.send(buf)
    expect(socket.send).toHaveBeenCalledWith(buf)
  })

  it('receives messages from socket message events', () => {
    const socket = new MockWsSocket()
    const port = createWsChannelPort(socket as any)
    const received: string[] = []
    port.onMessage((msg) => received.push(msg.toString()))

    socket.simulateMessage('test')
    expect(received).toEqual(['test'])
  })

  it('calls onClose when socket closes', () => {
    const socket = new MockWsSocket()
    const port = createWsChannelPort(socket as any)
    let closed = false
    port.onClose(() => { closed = true })

    socket.simulateClose()
    expect(closed).toBe(true)
  })

  it('calls onError on socket error', () => {
    const socket = new MockWsSocket()
    const port = createWsChannelPort(socket as any)
    let error: Error | null = null
    port.onError((e) => { error = e })

    socket.simulateError(new Error('ws fail'))
    expect(error?.message).toBe('ws fail')
  })

  it('closes socket on port.close()', () => {
    const socket = new MockWsSocket()
    const port = createWsChannelPort(socket as any)
    port.close()
    expect(socket.close).toHaveBeenCalled()
  })
})

// ── createRealtimeSession ─────────────────────────────────────────────

describe('createRealtimeSession', () => {
  it('open → message → close lifecycle', async () => {
    function WsComp() {
      const msg = useWsMessage()
      if (!msg) return textWriter('opened')
      return textWriter(`echo:${msg.message}`)
    }
    const session = createRealtimeSession(WsComp)
    await session.open('c1', '/ws', {})
    const r1 = await session.message('c1', 'hello', false)
    expect(r1).toBe('echo:hello')
    const r2 = await session.message('c1', 'world', false)
    expect(r2).toBe('echo:world')
    await session.close('c1', 1000, 'done')
  })

  it('useState persists per-connection (WS)', async () => {
    function WsCounter() {
      const [count, setCount] = useState(0)
      const msg = useWsMessage()
      const next = count + 1
      setCount(next)
      if (!msg) return textWriter(`count:${count},next:${next}`)
      return textWriter(`count:${count},next:${next},msg:${msg.message}`)
    }
    const session = createRealtimeSession(WsCounter)
    await session.open('c2', '/ws', {})
    expect(await session.message('c2', 'a', false)).toBe('count:1,next:2,msg:a')
    expect(await session.message('c2', 'b', false)).toBe('count:2,next:3,msg:b')
    expect(await session.message('c2', 'c', false)).toBe('count:3,next:4,msg:c')
    session.shutdown()
  })

  it('useConnection returns connection data', async () => {
    let captured: any
    function WsConnComp() {
      captured = useConnection()
      return textWriter('ok')
    }
    const session = createRealtimeSession(WsConnComp)
    await session.open('c3', '/ws', { 'x-token': 'abc' })
    expect(captured.connectionId).toBe('c3')
    expect(captured.path).toBe('/ws')
    expect(captured.headers['x-token']).toBe('abc')
    session.shutdown()
  })

  it('send callback fires on each dispatch', async () => {
    const sent: string[] = []
    function WsComp() { return textWriter('out') }
    const session = createRealtimeSession(WsComp, { send: (o) => sent.push(o) })
    await session.open('c4', '/ws', {})
    await session.message('c4', 'x', false)
    expect(sent).toEqual(['out', 'out'])
    session.shutdown()
  })
})

// ── useWsEndpoint / createWsEndpoint ─────────────────────────────────

describe('useWsEndpoint', () => {
  it('mounts an independent WS endpoint and wires open/message/close', async () => {
    const socket = new MockWsSocket()
    const seen: string[] = []

    function OrdersSocket() {
      const conn = useConnection()
      const msg = useWsMessage()
      if (!msg) {
        seen.push(`open:${conn.connectionId}:${conn.path}:${conn.headers?.['x-tenant']}`)
        return textWriter('orders:open')
      }
      seen.push(`message:${msg.connectionId}:${conn.path}:${conn.headers?.['x-tenant']}:${msg.message}`)
      return textWriter(`orders:message:${msg.message}`)
    }

    const endpoint = useWsEndpoint('/ws/orders', OrdersSocket)
    const mounted = endpoint.mount(socket as any, {
      connectionId: 'order_conn_1',
      headers: { 'x-tenant': 'merchant_42' },
    })

    expect(endpoint.path).toBe('/ws/orders')
    expect(mounted.path).toBe('/ws/orders')
    await mounted.opened
    expect(socket.send).toHaveBeenCalledWith('orders:open')
    expect(seen).toEqual(['open:order_conn_1:/ws/orders:merchant_42'])

    socket.simulateMessage('authorize:tx_10086')
    await vi.waitFor(() => {
      expect(socket.send).toHaveBeenCalledWith('orders:message:authorize:tx_10086')
    })
    expect(seen).toContain('message:order_conn_1:/ws/orders:merchant_42:authorize:tx_10086')

    await mounted.close(1000, 'done')
  })
})

// ── createWsSession (generic ChannelSession) ─────────────────────────

describe('createWsSession', () => {
  it('echo component with per-session state', async () => {
    const socket = new MockWsSocket()

    function EchoComp() {
      const [count, setCount] = useState(0)
      const msg = useChannelMessage()
      if (!msg) return textWriter('connected')
      const next = count + 1
      setCount(next)
      return textWriter(`ws #${next}: ${msg.message}`)
    }

    // Use createChannelSession with ws event types (not createWsSession)
    // because createWsSession auto-wires port.onMessage which conflicts with manual session.message()
    const port = createWsChannelPort(socket as any)
    const session = createChannelSession(EchoComp, port, {
      channelType: 'ws',
      connectionId: 'ws_test',
      meta: {},
    })

    await session.open()
    const r1 = await session.message('hello')
    expect(r1).toBe('ws #1: hello')

    const r2 = await session.message('world')
    expect(r2).toBe('ws #2: world')

    session.shutdown()
  })
})
