/**
 * Tests for server-reactor-channel-quic
 * - createQuicChannelPort: adapter lifecycle
 * - QuicStream interface
 */

import { describe, it, expect, vi } from 'vitest'
import { createQuicChannelPort, useQuicSocket, useQuicData } from '../src/index.js'
import { useState, useChannelMessage, useEvent, textWriter, createChannelSession } from 'server-reactor'
import { EventEmitter } from 'node:events'

// ── Mock QUIC Stream ─────────────────────────────────────────────────

class MockQuicStream extends EventEmitter {
  write = vi.fn()
  end = vi.fn()
  simulateData(data: Buffer) { this.emit('data', data) }
  simulateEnd() { this.emit('end') }
  simulateError(err: Error) { this.emit('error', err) }
}

// ── createQuicChannelPort ─────────────────────────────────────────────

describe('createQuicChannelPort', () => {
  it('sends data via stream.write', () => {
    const stream = new MockQuicStream()
    const port = createQuicChannelPort(stream as any)

    port.send('hello')
    expect(stream.write).toHaveBeenCalledTimes(1)
    const buf = stream.write.mock.calls[0][0] as Buffer
    expect(buf.toString()).toBe('hello')
  })

  it('sends Buffer data via stream.write', () => {
    const stream = new MockQuicStream()
    const port = createQuicChannelPort(stream as any)

    port.send(Buffer.from([0x01, 0x02]))
    const buf = stream.write.mock.calls[0][0] as Buffer
    expect(buf).toEqual(Buffer.from([0x01, 0x02]))
  })

  it('receives messages from stream data events', () => {
    const stream = new MockQuicStream()
    const port = createQuicChannelPort(stream as any)
    const received: Buffer[] = []
    port.onMessage((msg) => received.push(msg as Buffer))

    stream.simulateData(Buffer.from('hello'))
    expect(received.length).toBe(1)
    expect(received[0].toString()).toBe('hello')
  })

  it('calls onClose when stream ends', () => {
    const stream = new MockQuicStream()
    const port = createQuicChannelPort(stream as any)
    let closed = false
    port.onClose(() => { closed = true })

    stream.simulateEnd()
    expect(closed).toBe(true)
  })

  it('calls onError on stream error', () => {
    const stream = new MockQuicStream()
    const port = createQuicChannelPort(stream as any)
    let error: Error | null = null
    port.onError((e) => { error = e })

    stream.simulateError(new Error('quic fail'))
    expect(error?.message).toBe('quic fail')
  })

  it('closes stream on port.close()', () => {
    const stream = new MockQuicStream()
    const port = createQuicChannelPort(stream as any)
    port.close()
    expect(stream.end).toHaveBeenCalled()
  })
})

// ── QUIC Channel Session ─────────────────────────────────────────────

describe('QUIC channel session', () => {
  it('echo component with per-session state', async () => {
    const stream = new MockQuicStream()
    const sent: string[] = []

    function EchoComp() {
      const [count, setCount] = useState(0)
      const event = useEvent()
      // Custom event types: quic:message, not channel:message
      if (event.type !== 'quic:message') return textWriter('connected')
      const msgData = event.data as { message: string | Buffer; channelType: string; connectionId: string }
      const next = count + 1
      setCount(next)
      return textWriter(`quic #${next}: ${msgData.message}`)
    }

    const port = createQuicChannelPort(stream as any)
    const session = createChannelSession(EchoComp, port, {
      channelType: 'quic',
      connectionId: 'quic_test',
      meta: { remoteAddress: '127.0.0.1', remotePort: 443, streamId: 0 },
      eventTypes: { open: 'quic:open', message: 'quic:message', close: 'quic:close' },
    })

    // Capture output sent via port
    stream.write.mockImplementation((data: Buffer) => {
      sent.push(data.toString())
    })

    await session.open()
    expect(sent.length).toBe(1)
    expect(sent[0]).toBe('connected')

    // Directly call session.message (simulating what port.onMessage would do)
    const r1 = await session.message('hello')
    expect(r1).toBe('quic #1: hello')

    const r2 = await session.message('world')
    expect(r2).toBe('quic #2: world')

    session.shutdown()
  })
})
